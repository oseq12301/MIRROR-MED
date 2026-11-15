// Monitoring engine: owns the camera (or the synthetic feed), runs every analyser on each frame,
// and turns a briefing into one stored session. A single instance lives for the whole app, so
// monitoring keeps running while the user moves between the astronaut and medical views.
import { clamp, Emitter, hash, map01, mean, median, uid } from '../util.js';
import { store } from '../store.js';
import { synthParams, truthFor } from '../data/crew.js';
import { deriveIndices } from '../analysis/indices.js';
import { baselineOf } from '../analysis/assess.js';
import { geoFromLandmarks, meanRGB } from './geometry.js';
import { SynthFace } from './synthface.js';
import { PhotoFace } from './photoface.js';
import { loadTracker } from './tracker.js';
import { AdvancedSensors } from './sensors.js';
import { RPPG } from '../signal/rppg.js';
import { Ocular } from '../signal/ocular.js';
import { Facial, Resp } from '../signal/facial.js';

export const FW = 640, FH = 480, SW = 240, SH = 180;
const ADV = ['coreTemp', 'noseDT', 'spo2', 'sto2', 'perfIdx', 'hydration', 'pupil', 'plr', 'sbp', 'dbp'];

/** Demo anomalies the Medical Officer can inject into a running session. */
export const INJECTIONS = {
  hypoxia: { label: 'Hypoxia event', sensors: { spo2: 88, sto2: 44, perfIdx: 0.8 }, synth: { hr: 104, rr: 23 } },
  stress: { label: 'Acute stress', sensors: { noseDT: 5.1, sbp: 142, dbp: 92, pupil: 5.6 }, synth: { hr: 98, rmssd: 16, rr: 21, tension: 0.72, smile: -0.35 } },
  neuro: { label: 'Facial droop (neuro)', sensors: { plr: 345 }, synth: { droop: 0.2 } },
  fever: { label: 'Fever spike', sensors: { coreTemp: 38.7, hydration: 36 }, synth: { hr: 101, rr: 21, flush: 1 } },
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

class Engine extends Emitter {
  constructor() {
    super();
    this.state = 'idle';     // idle | starting | running
    this.remote = false;     // true while mirroring a session hosted by another window
    this.packet = null; this.live = null; this.session = null; this.notice = null;
    this.events = []; this.alerts = [];
    [this.frame, this.fctx] = makeCanvas(FW, FH);
    [this.small, this.sctx] = makeCanvas(SW, SH);
    this._tick = this._tick.bind(this);
  }
  get running() { return this.state === 'running'; }
  get busy() { return this.state !== 'idle'; }
  _setState(s) { this.state = s; this.emit('state', s, this.session); }

  log(type, text) {
    const e = { t: this.session?.elapsed ?? 0, type, text };
    this.events.push(e);
    if (this.events.length > 200) this.events.shift();
    this.emit('event', e);
  }

  /** Start passive monitoring for one crew member. Resolves once frames are flowing. */
  async start({ crewId, source = store.settings.source, durationSec = store.settings.briefingSec } = {}) {
    if (this.state !== 'idle' || this.remote) return false;
    const crew = store.crew(crewId);
    if (!crew) return false;
    this.crew = crew;
    this.truth = truthFor(crew, store.day);
    this.notice = null; this.events = []; this.alerts = []; this.packet = null; this.live = null;
    this.session = { id: uid('ses'), crewId, day: store.day, startedAt: Date.now(), durationSec, source, elapsed: 0, progress: 0 };
    this._setState('starting');
    this.rppg = new RPPG(); this.ocular = new Ocular(); this.facial = new Facial(); this.resp = new Resp();
    this.acc = { hr: [], rr: [], light: [], motion: [] };
    for (const k of ADV) this.acc[k] = [];
    this.faceT = 0; this.n = 0; this.fps = 30; this._geo = null; this._vt = -1; this._lost = false; this._accT = 0; this._alertT = 0;
    this.synth = null; this.tracker = null; this._simPending = false;

    if (source === 'camera') {
      try {
        this.log('sys', 'Requesting camera…');
        await this._openCamera();
        this.log('sys', 'Loading face tracker…');
        this.tracker = await loadTracker();
        this.log('sys', `Face tracker ready (${this.tracker.delegate})`);
      } catch (e) {
        this._closeCamera();
        if (this.state !== 'starting') return false;
        source = this.session.source = 'sim';
        this.notice = `Camera feed unavailable (${e.message || e.name || e}). Showing the simulated crew feed instead.`;
        this.log('warn', this.notice);
      }
    }
    if (this.state !== 'starting') { this._closeCamera(); return false; }
    if (source === 'sim') {
      this.synth = await this._makeSim();
      if (this.state !== 'starting') return false;
    }
    this.sensors = new AdvancedSensors(this.truth, store.mission, hash('adv:' + crew.id + ':' + store.day));
    const prior = store.sessions(crewId);
    this.base = { hr: baselineOf('hr', prior, source)?.mean, hrv: baselineOf('hrv', prior, source)?.mean };
    this.t0 = performance.now(); this.lastT = 0;
    this._setState('running');
    this.log('sys', `Monitoring started · ${source === 'sim' ? 'simulated crew feed' : 'live camera'}`);
    this._raf = requestAnimationFrame(this._tick);
    return true;
  }

  /** Simulated feed for the current crew member: their portrait brought to life, or the drawn model if that fails. */
  async _makeSim() {
    const params = synthParams(this.truth, this.crew), seed = hash(this.crew.id + ':' + store.day);
    if (this.crew.photo) {
      try {
        const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('portrait feed timed out')), 12000));
        return await Promise.race([PhotoFace.create(this.crew.photo, params, seed), timeout]);
      } catch (e) { console.warn('Portrait feed unavailable, using the drawn model:', e.message || e); }
    }
    return new SynthFace(params, seed);
  }

  /** Give up waiting for the camera and continue with the simulated feed. */
  skipCamera() { this._skip?.(new Error('skipped by operator')); }

  async _openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera API needs http://localhost or https');
    const skip = new Promise((_, rej) => { this._skip = rej; });
    const gum = navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    let abandoned = false;
    // if the operator skips while the permission prompt is open, release the camera when it arrives
    gum.then((st) => { if (abandoned) st.getTracks().forEach((t) => t.stop()); }, () => {});
    let stream;
    try { stream = await Promise.race([gum, skip]); } catch (e) { abandoned = true; throw e; }
    this.stream = stream;
    const v = this.video = document.createElement('video');
    v.muted = true; v.playsInline = true; v.srcObject = stream;
    await Promise.race([v.play(), skip]);
    this._skip = null;
  }
  _closeCamera() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null; this.video = null; this._skip = null;
  }

  inject(kind) {
    const inj = INJECTIONS[kind];
    if (!inj || !this.running || this.remote) return;
    this.sensors.inject(inj.sensors);
    if (this.synth) Object.assign(this.synth.p, inj.synth);
    this.log('warn', `Demo anomaly injected: ${inj.label}`);
  }

  _tick(now) {
    if (this.state !== 'running' || this.remote) return;
    this._raf = requestAnimationFrame(this._tick);
    const t = (now - this.t0) / 1000, s = this.session;
    s.elapsed = t; s.progress = clamp(t / s.durationSec);
    let geo = null, fresh = false;
    if (this.synth) { geo = this.synth.step(t); this.synth.draw(this.fctx); fresh = true; }
    else {
      const v = this.video;
      if (v && v.readyState >= 2 && v.currentTime !== this._vt) {
        this._vt = v.currentTime; fresh = true;
        // mirrored "cover" crop into the 4:3 analysis frame
        const vw = v.videoWidth, vh = v.videoHeight, ar = FW / FH;
        const sw = vw / vh > ar ? vh * ar : vw, sh = vw / vh > ar ? vh : vw / ar;
        this.fctx.save(); this.fctx.translate(FW, 0); this.fctx.scale(-1, 1);
        this.fctx.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, FW, FH);
        this.fctx.restore();
        try {
          const res = this.tracker.detect(this.frame, now);
          if (res) geo = geoFromLandmarks(res.landmarks, res.blend, FW, FH, this.tracker.edges);
        } catch (e) { console.warn('tracker error', e); }
      }
    }
    if (fresh) this._process(t, geo);
    // A camera that never shows a face (covered lens, empty seat, wrong device) is as good as no
    // camera: after ten seconds continue with the simulated feed instead of ending empty-handed.
    // The camera keeps running until the portrait feed is ready, so the drawn model never flashes up.
    if (!this.synth && !this._simPending && this.faceT === 0 && t > 10) {
      this._simPending = true;
      const id = s.id;
      this._makeSim().then((feed) => {
        if (this.session?.id !== id || this.state !== 'running') return;
        this._closeCamera();
        this.synth = feed; s.source = 'sim'; this._lost = false;
        this.rppg.gap();
        this.notice = 'No face was found in the camera image. Showing the simulated crew feed instead.';
        this.log('warn', this.notice);
        this.emit('notice', this.notice);
      });
    }
    if (t >= s.durationSec) this._finish();
  }

  _process(t, geo) {
    const dt = clamp(t - this.lastT, 0.001, 0.25);
    this.lastT = t;
    this.fps += (1 / dt - this.fps) * 0.05;
    this.sctx.drawImage(this.frame, 0, 0, SW, SH);
    const small = this.sctx.getImageData(0, 0, SW, SH);
    let lum = 0, k = 0;
    for (let i = 0; i < small.data.length; i += 4 * 23) { lum += small.data[i] * 0.3 + small.data[i + 1] * 0.59 + small.data[i + 2] * 0.11; k++; }
    lum = lum / k / 255;

    let rgb = null, light = 0;
    if (geo) {
      if (this._lost) { this._lost = false; this.log('sys', 'Face lock re-acquired'); }
      this.faceT += dt;
      let r = 0, g = 0, b = 0, n = 0;
      for (const roi of Object.values(geo.roi)) {
        const m = meanRGB(this.fctx, roi, FW, FH);
        if (m) { r += m[0] * m[3]; g += m[1] * m[3]; b += m[2] * m[3]; n += m[3]; }
      }
      if (n) { rgb = [r / n, g / n, b / n]; this.rppg.push(t, rgb); const y = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11; light = Math.min(map01(y, 25, 75), map01(y, 252, 215)); }
      this.ocular.push(t, geo); this.facial.push(t, geo); this.resp.push(t, geo);
      for (const src of [this.ocular, this.facial]) {
        for (const e of src.events.splice(0)) {
          if (e.type === 'blink') this.log('blink', `Blink · ${Math.round(e.d * 1000)} ms`);
          else if (e.type === 'closure') this.log('warn', `Prolonged eye closure · ${e.d.toFixed(1)} s`);
          else if (e.type === 'yawn') this.log('warn', 'Yawn detected');
        }
      }
    } else if (!this._lost && t > 1) { this._lost = true; this.rppg.gap(); this.log('warn', 'Face lock lost — hold position'); }

    const o = this.ocular, f = this.facial, rp = this.rppg;
    this.sensors.update(dt, { lum, pulse: rp.pulse, tension: Number.isNaN(f.tension) ? 25 : f.tension, closed: o.closed });
    const lock = t > 0 ? this.faceT / t : 0;
    const motionQ = 1 - map01(Number.isNaN(f.headMotion) ? 0 : f.headMotion, 7, 28);
    const sizeQ = geo ? map01(geo.iod, 32, 70) : 0;
    const L = {
      t, face: !!geo, fps: this.fps, source: this.session.source, lum, rgb,
      hr: rp.hr, hrConf: rp.conf, pulse: rp.pulse, hrv: rp.rmssd, rr: this.resp.rate, rrConf: this.resp.conf,
      ear: o.ear, earL: geo?.earL, earR: geo?.earR, earRef: o.ref, closed: o.closed, openness: o.openness, blinks: o.blinks,
      blinkRate: o.blinkRate, blinkDur: o.blinkDur, perclos: o.perclos, gx: o.gx, gy: o.gy, gazeStab: o.gazeStab,
      pose: f.pose, headMotion: f.headMotion, asym: f.asym, edema: f.edema, valence: f.valence, tension: f.tension, expressivity: f.expressivity, smile: f.smile, yawns: f.yawns, mar: f.mar,
      ...this.sensors.v, env: this.sensors.env,
      q: { lock, light, motion: motionQ, size: sizeQ, snr: rp.conf, overall: lock * (0.3 * light + 0.25 * motionQ + 0.2 * sizeQ + 0.25 * rp.conf) },
      wave: rp.wave.last(300), earTrace: o.trace.last(240), bins: rp.bins,
    };
    Object.assign(L, deriveIndices(L, this.base));
    this.live = L;

    this._accT += dt;
    if (this._accT >= 0.5 && geo) {
      this._accT = 0;
      if (rp.conf > 0 && !Number.isNaN(rp.hr)) this.acc.hr.push({ v: rp.hr, q: rp.conf });
      if (!Number.isNaN(this.resp.rate)) this.acc.rr.push({ v: this.resp.rate, q: this.resp.conf });
      this.acc.light.push(light); this.acc.motion.push(motionQ);
      for (const id of ADV) this.acc[id].push(this.sensors.v[id]);
    }
    if (t - this._alertT > 1) { this._alertT = t; this._checkAlerts(L); }

    this.packet = { n: ++this.n, t, canvas: this.frame, small, geo, fw: FW, fh: FH };
    this.emit('frame', this.packet, L);
  }

  _checkAlerts(L) {
    const rules = [
      ['spo2', L.spo2 < 90, `SpO₂ ${L.spo2.toFixed(0)}% — below 90%`],
      ['temp', L.coreTemp >= 38.5, `Core temperature ${L.coreTemp.toFixed(1)} °C`],
      ['asym', L.asym > 9, `New facial asymmetry ${L.asym?.toFixed(1)}% — neurological screen`],
      ['hr', L.hrConf > 0.5 && (L.hr > 125 || L.hr < 40), `Heart rate ${Math.round(L.hr)} BPM`],
    ];
    for (const [id, hit, text] of rules) {
      if (hit && !this.alerts.some((a) => a.id === id)) {
        const a = { id, t: L.t, text };
        this.alerts.push(a);
        this.log('alert', text);
        this.emit('alert', a);
      }
    }
  }

  /** End the session now. save=false discards it. */
  stop({ save = true } = {}) {
    if (this.remote) return;
    if (this.state === 'starting') { this._skip?.(new Error('cancelled')); this._cleanup(); return; }
    if (this.state !== 'running') return;
    if (save) this._finish(); else { this.emit('cancelled', this.session); this._cleanup(); }
  }

  _finish() {
    const s = this.session, el = s.elapsed, lock = el > 0 ? this.faceT / el : 0;
    if (el < 12 || lock < 0.1) {
      this.emit('cancelled', s, el < 12 ? 'Session too short to analyse.' : 'No face was visible to the sensors.');
      this._cleanup();
      return;
    }
    const metrics = {};
    const put = (id, v, q) => { if (v != null && !Number.isNaN(v)) metrics[id] = { v: +(+v).toFixed(3), q: +clamp(q).toFixed(2) }; };
    const o = this.ocular, f = this.facial.finals(), rp = this.rppg;

    const hrOk = this.acc.hr.filter((x) => x.q >= 0.35);
    const hrSet = (hrOk.length >= 4 ? hrOk : this.acc.hr).slice(-Math.max(4, Math.ceil(this.acc.hr.length * 0.7)));
    const hrQ = hrSet.length ? mean(hrSet.map((x) => x.q)) : 0;
    if (hrSet.length) put('hr', median(hrSet.map((x) => x.v)), hrQ * lock);
    put('hrv', rp.rmssd, Math.min(0.7, hrQ) * clamp((rp.nDiffs || 0) / 15) * lock);
    const rrSet = this.acc.rr.slice(-Math.max(3, Math.ceil(this.acc.rr.length * 0.5)));
    if (rrSet.length) put('rr', median(rrSet.map((x) => x.v)), mean(rrSet.map((x) => x.q)) * lock);
    const span = map01(o.tracked, 10, 40);
    put('blinkRate', o.blinkRate, lock * span);
    put('blinkDur', o.blinkDur, lock * (o.durations.length >= 3 ? 0.9 : 0.4));
    put('perclos', o.perclos, lock * span);
    put('gazeStab', o.stability, lock * 0.9);
    put('headMotion', f.headMotion, lock * 0.9);
    put('asym', f.asym, lock * 0.85);
    put('edema', f.edema, lock * 0.85);
    put('valence', f.valence, lock * 0.8);
    put('tension', f.tension, lock * 0.8);
    put('expressivity', f.expressivity, lock * 0.75);
    put('smile', f.smile, lock * map01(el, 20, 50) * 0.8);
    put('yawns', f.yawns, lock);
    for (const id of ADV) if (this.acc[id].length) put(id, mean(this.acc[id]), 0.92 * lock);
    put('dermal', this.sensors.v.dermal, 0.9 * lock);
    put('sleep', this.sensors.sleep, 0.95);
    const vals = Object.fromEntries(Object.entries(metrics).map(([k, m]) => [k, m.v]));
    const d = deriveIndices(vals, this.base);
    put('fatigueIdx', d.fatigueIdx, Math.min(metrics.perclos?.q ?? 0.5, 0.9));
    put('stressIdx', d.stressIdx, Math.min(metrics.hr?.q ?? 0.4, 0.9));

    const record = {
      id: s.id, crewId: s.crewId, day: s.day, ts: Date.now(), durationSec: Math.round(el), source: s.source, mission: store.state.mission.profile,
      metrics, env: { ...this.sensors.env },
      quality: {
        lock: +lock.toFixed(2), light: +(mean(this.acc.light) || 0).toFixed(2), motion: +(mean(this.acc.motion) || 0).toFixed(2), snr: +hrQ.toFixed(2), fps: Math.round(this.fps),
        overall: +(lock * (0.3 * (mean(this.acc.light) || 0) + 0.3 * (mean(this.acc.motion) || 0) + 0.4 * hrQ)).toFixed(2),
      },
      wave: Array.from(rp.wave.last(300), (x) => +x.toFixed(2)),
      hrTrace: this.acc.hr.map((x) => Math.round(x.v)),
      events: this.events.filter((e) => e.type !== 'blink').slice(-40),
      alerts: this.alerts.slice(), blinks: o.blinks, longClosures: o.longClosures,
    };
    store.addSession(s.crewId, record);
    this.log('sys', 'Session complete — reports generated');
    this.emit('complete', record);
    this._cleanup();
  }

  _cleanup() {
    cancelAnimationFrame(this._raf);
    this._closeCamera();
    this.synth = null;
    this.packet = null; this.live = null; this.session = null;
    this._setState('idle');
  }
}

export const engine = new Engine();
