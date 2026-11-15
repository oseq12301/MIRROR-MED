// Face-level signals from landmarks: head motion, asymmetry, edema index, affect, yawns, breathing.
import { clamp, linreg, map01, median } from '../util.js';
import { dominant, peakShare, spectrum } from './dsp.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

/** Left–right asymmetry in percent of inter-ocular distance. */
export function asymmetry(geo) {
  const a = geo.a, mid = [(geo.irisL.x + geo.irisR.x) / 2, (geo.irisL.y + geo.irisR.y) / 2];
  const droop = Math.abs(dot(sub(a.mouthL, mid), geo.ey) - dot(sub(a.mouthR, mid), geo.ey)) / geo.iod;
  const brow = Math.abs(dot(sub(a.browL, [geo.irisL.x, geo.irisL.y]), geo.ey) - dot(sub(a.browR, [geo.irisR.x, geo.irisR.y]), geo.ey)) / geo.iod;
  const lid = Math.abs(geo.earL - geo.earR) / Math.max(geo.earL, geo.earR, 0.1);
  return 100 * (0.6 * droop + 0.3 * brow + 0.03 * lid);
}
/** Face width at cheek level relative to eye spacing (×100). */
export const edemaIndex = (geo) => (100 * Math.hypot(geo.a.sideR[0] - geo.a.sideL[0], geo.a.sideR[1] - geo.a.sideL[1])) / geo.iod;
export const valenceOf = (b) => clamp(50 + 60 * b.smile - 70 * b.frown - 25 * b.browDown, 0, 100);
export const tensionOf = (b) => clamp(100 * (0.55 * b.browDown + 0.25 * b.mouthPress + 0.2 * b.squint), 0, 100);

/** Expression movement (summed channel change per second) that maps to an expressivity of 100. */
export const EXPRESSIVE_RATE = 0.5;

export class Facial {
  constructor() {
    this.pose = { yaw: 0, pitch: 0, roll: 0 }; this.headMotion = NaN; this.motionNow = 0;
    this.asym = NaN; this.edema = NaN; this.valence = NaN; this.tension = NaN; this.yawns = 0; this.mar = 0;
    this.s = { motion: [], asym: [], edema: [], valence: [], tension: [] };
    this._lastT = -1; this._sp = null; this._yawnStart = -1; this._acc = 0; this.events = [];
    // facial animation: how much the expression moves, and how often it breaks into a smile
    this.expressivity = NaN; this.smile = NaN;
    this._ema = null; this._act = 0; this._actT = 0; this._smiles = []; this._sT = 0;
  }
  /** Share of the session spent smiling: time clearly above this person's own resting expression. */
  _smileShare() {
    if (this._smiles.length < 30) return NaN;
    const rest = median(this._smiles);
    let k = 0;
    for (const v of this._smiles) if (v > rest + 0.2) k++;
    return (100 * k) / this._smiles.length;
  }
  finals() {
    const med = (a) => (a.length ? median(a) : NaN);
    return { headMotion: med(this.s.motion), asym: med(this.s.asym), edema: med(this.s.edema), valence: med(this.s.valence), tension: med(this.s.tension), yawns: this.yawns,
      expressivity: this.expressivity, smile: this._smileShare() };
  }
  push(t, geo) {
    const dt = this._lastT < 0 ? 0 : Math.min(0.2, t - this._lastT);
    this._lastT = t;
    this.pose = geo.pose;
    // smooth the pose before differentiating: landmark jitter would otherwise dominate
    if (!this._sp) this._sp = { ...geo.pose };
    else if (dt > 0) {
      const k = 1 - Math.exp(-dt / 0.25);
      const p = this._sp, n = { yaw: p.yaw + (geo.pose.yaw - p.yaw) * k, pitch: p.pitch + (geo.pose.pitch - p.pitch) * k, roll: p.roll + (geo.pose.roll - p.roll) * k };
      this.motionNow = (Math.abs(n.yaw - p.yaw) + Math.abs(n.pitch - p.pitch) + Math.abs(n.roll - p.roll)) / dt;
      this._sp = n;
      this.headMotion = Number.isNaN(this.headMotion) ? this.motionNow : this.headMotion + (this.motionNow - this.headMotion) * (1 - Math.exp(-dt / 2));
    }
    const b = geo.blend;
    const ema = (cur, v, a = 0.08) => (Number.isNaN(cur) ? v : cur + (v - cur) * a);
    this.valence = ema(this.valence, valenceOf(b));
    this.tension = ema(this.tension, tensionOf(b));
    // Expressivity: total movement of the expression channels per second. Each channel is smoothed
    // first so tracker jitter does not count as movement. A flat, unchanging face scores near zero.
    const ch = [b.smile, b.frown, b.browDown, b.browUp, b.jawOpen, b.mouthPress, b.squint];
    if (!this._ema) this._ema = ch.slice();
    else if (dt > 0) {
      const k = 1 - Math.exp(-dt / 0.3);
      for (let i = 0; i < ch.length; i++) { const n = this._ema[i] + (ch[i] - this._ema[i]) * k; this._act += Math.abs(n - this._ema[i]); this._ema[i] = n; }
      this._actT += dt;
      if (this._actT > 3) this.expressivity = clamp((100 * (this._act / this._actT)) / EXPRESSIVE_RATE, 0, 100);
    }
    this._sT += dt;
    if (this._sT >= 0.1) { this._sT = 0; this._smiles.push(b.smile); if (this._smiles.length % 10 === 0) this.smile = this._smileShare(); }
    const frontal = Math.abs(geo.pose.yaw) < 12 && Math.abs(geo.pose.roll) < 15;
    if (frontal) { this.asym = ema(this.asym, asymmetry(geo), 0.05); this.edema = ema(this.edema, edemaIndex(geo), 0.05); }
    // yawn: mouth wide open for more than 1.2 s
    this.mar = geo.mar;
    if (geo.mar > 0.45) { if (this._yawnStart < 0) this._yawnStart = t; }
    else {
      if (this._yawnStart > 0 && t - this._yawnStart > 1.2) { this.yawns++; this.events.push({ t, type: 'yawn' }); }
      this._yawnStart = -1;
    }
    this._acc += dt;
    if (this._acc >= 0.5) {
      this._acc = 0;
      if (!Number.isNaN(this.headMotion)) this.s.motion.push(this.headMotion);
      if (frontal && !Number.isNaN(this.asym)) { this.s.asym.push(this.asym); this.s.edema.push(this.edema); }
      this.s.valence.push(this.valence); this.s.tension.push(this.tension);
    }
  }
}

/** Respiration rate from the slow vertical motion of the head (0.13–0.5 Hz). */
export class Resp {
  constructor() { this.t = []; this.y = []; this.rate = NaN; this.conf = 0; this._last = 0; }
  push(t, geo) {
    this.t.push(t); this.y.push(geo.a.noseBridge[1] / geo.iod);
    while (this.t.length && t - this.t[0] > 40) { this.t.shift(); this.y.shift(); }
    if (t - this._last < 1 || t - this.t[0] < 12) return;
    this._last = t;
    // resample to 6 Hz by bin averaging
    const fs = 6, t0 = this.t[0], n = Math.floor((t - t0) * fs);
    const acc = new Float64Array(n), cnt = new Float64Array(n);
    for (let i = 0; i < this.t.length; i++) {
      const k = Math.min(n - 1, Math.floor((this.t[i] - t0) * fs));
      acc[k] += this.y[i]; cnt[k]++;
    }
    const x = [];
    for (let k = 0; k < n; k++) x.push(cnt[k] ? acc[k] / cnt[k] : x[x.length - 1] ?? 0);
    const { slope, intercept } = linreg(x);
    for (let k = 0; k < n; k++) x[k] -= intercept + slope * k;
    const { power, df } = spectrum(x, fs, 1024);
    const pk = dominant(power, df, 0.13, 0.5);
    if (!pk) { this.conf = 0; return; }
    this.conf = map01(peakShare(power, df, pk.f, 0.035, 0.08, 0.7, false), 0.2, 0.6);
    const r = pk.f * 60;
    this.rate = Number.isNaN(this.rate) ? r : this.rate + (r - this.rate) * (0.2 + 0.5 * this.conf);
  }
}
