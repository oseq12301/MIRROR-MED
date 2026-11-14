// Eyelid and gaze analysis from face landmarks: EAR, blinks, PERCLOS, fixation stability.
import { clamp, median, percentile, Ring, std } from '../util.js';

const BLINK_ON = 0.6;    // eyelid counts as "closing" below 60% of the open-eye EAR
const BLINK_OFF = 0.66;
const P80 = 0.48;        // ≈ 80% closed (closed EAR is roughly a third of open EAR)

export class Ocular {
  constructor() {
    this.ear = NaN; this.ref = NaN; this.closed = false; this.openness = 1;
    this.blinks = 0; this.durations = []; this.longClosures = 0;
    this.tracked = 0; this.closedTime = 0;
    this.trace = new Ring(240);
    this.gx = 0; this.gy = 0; this.gazeStab = NaN; this.stabSamples = [];
    this._recent = []; this._k = 0; this._start = -1; this._lastT = -1;
    this._gbuf = []; this._lastStab = 0; this.events = [];
  }
  get blinkRate() { return this.tracked > 8 ? (this.blinks / this.tracked) * 60 : NaN; }
  get blinkDur() { return this.durations.length ? (this.durations.reduce((a, b) => a + b, 0) / this.durations.length) * 1000 : NaN; }
  get perclos() { return this.tracked > 5 ? (this.closedTime / this.tracked) * 100 : NaN; }
  get stability() { return this.stabSamples.length ? median(this.stabSamples) : NaN; }

  push(t, geo) {
    const dt = this._lastT < 0 ? 0 : Math.min(0.2, t - this._lastT);
    this._lastT = t;
    const ear = (geo.earL + geo.earR) / 2;
    this.ear = ear;
    this.trace.push(ear);
    // open-eye reference: 90th percentile of the last ~20 s
    this._recent.push(ear);
    if (this._recent.length > 600) this._recent.shift();
    if (this._k++ % 15 === 0 || Number.isNaN(this.ref)) this.ref = percentile(this._recent, 0.9);
    const rel = this.ref > 0.01 ? ear / this.ref : 1;
    this.openness = clamp((rel - 0.33) / 0.67);
    this.tracked += dt;
    if (rel < P80) this.closedTime += dt;

    if (!this.closed && rel < BLINK_ON) { this.closed = true; this._start = t; }
    else if (this.closed && rel > BLINK_OFF) {
      this.closed = false;
      const d = t - this._start;
      if (d >= 0.05 && d < 0.8) { this.blinks++; this.durations.push(d); this.events.push({ t, type: 'blink', d }); }
      else if (d >= 0.8) { this.longClosures++; this.events.push({ t, type: 'closure', d }); }
    }

    // gaze: iris offset inside the eye opening, in eye-width units along the eye axes
    const ex = geo.ex, ey = geo.ey;
    const one = (iris, inner, outer) => {
      const cx = (inner[0] + outer[0]) / 2, cy = (inner[1] + outer[1]) / 2;
      const w = Math.hypot(inner[0] - outer[0], inner[1] - outer[1]) || 1;
      const dx = iris.x - cx, dy = iris.y - cy;
      return [(dx * ex[0] + dy * ex[1]) / w, (dx * ey[0] + dy * ey[1]) / w];
    };
    const a = one(geo.irisL, geo.a.canthusL, geo.a.outerL), b = one(geo.irisR, geo.a.canthusR, geo.a.outerR);
    this.gx = (a[0] + b[0]) / 2; this.gy = (a[1] + b[1]) / 2;
    if (rel > 0.75) this._gbuf.push([t, this.gx, this.gy]);
    while (this._gbuf.length && t - this._gbuf[0][0] > 1.5) this._gbuf.shift();
    if (t - this._lastStab > 1 && this._gbuf.length > 20) {
      this._lastStab = t;
      // fixational jitter: remove the slow component (pursuit, reading) with a 0.5 s moving average
      const xs = this._gbuf.map((g) => g[1]), ys = this._gbuf.map((g) => g[2]);
      const hp = (v) => v.map((x, i) => {
        let s = 0, k = 0;
        for (let j = Math.max(0, i - 7); j <= Math.min(v.length - 1, i + 7); j++) { s += v[j]; k++; }
        return x - s / k;
      });
      const sd = Math.hypot(std(hp(xs)), std(hp(ys))) / 0.966;
      const stab = clamp(100 - 450 * sd, 0, 100);
      this.stabSamples.push(stab);
      this.gazeStab = this.gazeStab ? this.gazeStab + (stab - this.gazeStab) * 0.3 : stab;
    }
  }
}
