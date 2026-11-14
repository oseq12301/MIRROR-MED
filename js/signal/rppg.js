// Remote photoplethysmography: recover the pulse wave from the mean skin colour of the face.
//
// Algorithm: POS ("plane orthogonal to skin", Wang et al. 2017) with overlap-add, followed by a
// band-pass filter. Heart rate comes from the spectral peak; beat-to-beat intervals for HRV come
// from interpolated peaks of the filtered wave.
import { clamp, map01, Ring, std } from '../util.js';
import { Biquad, dominant, peakShare, spectrum } from './dsp.js';

const WIN = 48;            // POS window (~1.6 s at 30 fps)
const HR_LO = 0.7, HR_HI = 3.3; // 42–198 BPM
const KEEP = 1500;
const FS = 30;            // internal sampling rate after resampling
const HRV_Q = 0.55;
const MIN_AMPLITUDE = 3e-5;

export class RPPG {
  constructor() {
    this.t = []; this.r = []; this.g = []; this.b = []; this.h = [];
    this.wave = new Ring(360);      // filtered pulse wave for display, normalised to about ±1
    this.hr = NaN; this.conf = 0; this.pulse = 0; this.fs = FS; this._prev = null; this._next = 0;
    this.bins = new Float32Array(64); // display spectrum 0.5–3.5 Hz
    this.ibis = [];                 // accepted inter-beat intervals {t, ibi} in seconds
    this.rmssd = NaN;
    this._bp = null;
    this._amp = 1e-3; this._lastEst = -1; this._done = 0; this._lastHrv = -1; this.nDiffs = 0;
  }

  /** Call after a tracking gap: the colour signal is no longer continuous. */
  gap() {
    this.t.length = this.r.length = this.g.length = this.b.length = this.h.length = 0;
    this._bp = null; this._done = 0; this._prev = null;
  }

  /** @param t seconds; rgb mean skin colour [r,g,b] in 0–255 */
  push(t, rgb) {
    // Cameras and browsers deliver frames at uneven intervals (and sometimes at 60 fps).
    // Resample onto a fixed 30 Hz grid so the filters and beat timing see uniform samples.
    const p = this._prev;
    if (!p || t - p.t > 0.5 || t <= p.t) {
      if (p) this.gap();
      this._prev = { t, rgb }; this._next = t;
    }
    const q = this._prev;
    while (this._next <= t) {
      const f = t > q.t ? (this._next - q.t) / (t - q.t) : 0;
      this._sample(this._next, q.rgb[0] + (rgb[0] - q.rgb[0]) * f, q.rgb[1] + (rgb[1] - q.rgb[1]) * f, q.rgb[2] + (rgb[2] - q.rgb[2]) * f);
      this._next += 1 / FS;
    }
    this._prev = { t, rgb };
  }

  _sample(t, r, g, b) {
    this.t.push(t); this.r.push(r); this.g.push(g); this.b.push(b); this.h.push(0);
    const n = this.t.length;
    if (n >= WIN) {
      this._pos(n - WIN);
      this._emit(n - WIN); // that sample has now received every overlapping window
    }
    if (n > KEEP) {
      const cut = n - KEEP + 300;
      for (const a of [this.t, this.r, this.g, this.b, this.h]) a.splice(0, cut);
    }
    if (t - this._lastEst > 0.5) { this._lastEst = t; this._estimate(); }
  }

  _pos(s) {
    const { r, g, b, h } = this;
    let mr = 0, mg = 0, mb = 0;
    for (let i = s; i < s + WIN; i++) { mr += r[i]; mg += g[i]; mb += b[i]; }
    mr /= WIN; mg /= WIN; mb /= WIN;
    if (mr < 1 || mg < 1 || mb < 1) return;
    const s1 = new Float64Array(WIN), s2 = new Float64Array(WIN);
    for (let i = 0; i < WIN; i++) {
      const rn = r[s + i] / mr, gn = g[s + i] / mg, bn = b[s + i] / mb;
      s1[i] = gn - bn; s2[i] = gn + bn - 2 * rn;
    }
    const sd1 = std(s1), sd2 = std(s2);
    const alpha = sd2 > 1e-9 ? sd1 / sd2 : 0;
    let m = 0;
    for (let i = 0; i < WIN; i++) { s1[i] += alpha * s2[i]; m += s1[i]; }
    m /= WIN;
    for (let i = 0; i < WIN; i++) h[s + i] += s1[i] - m;
  }

  _emit(i) {
    if (!this._bp) { this._bp = Biquad.bandpass(this.fs, 1.5, 0.75); this._hp = Biquad.highpass(this.fs, 0.6); }
    const y = this._bp.process(this._hp.process(this.h[i]));
    this._done++;
    this._amp += (Math.abs(y) - this._amp) * Math.max(0.02, 1 / (this._done + 1));
    const yn = clamp(y / (this._amp * 1.6 + 1e-9), -2, 2);
    this.pulse = yn;
    this.wave.push(yn);
  }

  _estimate() {
    const n = this.h.length - WIN + 1; // samples with complete overlap-add
    if (n < this.fs * 6) { this.conf = 0; return; }
    const len = Math.min(n, Math.round(this.fs * 12));
    const x = this.h.slice(n - len, n);
    // A real pulse changes skin colour by roughly 0.1–1 %. Anything far below that (a photo, a frozen
    // frame) is numerical noise, and a spectrum of noise always has some "peak".
    if (std(x) < MIN_AMPLITUDE) { this.conf = 0; this.hr = NaN; return; }
    const { power, df } = spectrum(x, this.fs, 2048);
    const prev = this.hr && this.conf > 0.3 ? this.hr / 60 : null;
    const pk = dominant(power, df, HR_LO, HR_HI, prev ? (f) => 0.35 + Math.exp(-((f - prev) ** 2) / (2 * 0.3 * 0.3)) : null);
    if (!pk) { this.conf = 0; return; }
    const share = peakShare(power, df, pk.f, 0.14, 0.6, 4.0);
    this.conf = map01(share, 0.22, 0.62);
    const bpm = pk.f * 60;
    this.hr = Number.isNaN(this.hr) ? bpm : this.hr + (bpm - this.hr) * (0.25 + 0.5 * this.conf);
    // display spectrum
    let mx = 1e-12;
    for (let k = 0; k < 64; k++) {
      const f = 0.5 + (k / 63) * 3.0;
      const v = power[Math.round(f / df)] || 0;
      this.bins[k] = v; if (v > mx) mx = v;
    }
    for (let k = 0; k < 64; k++) this.bins[k] /= mx;
    if (this.t[this.t.length - 1] - this._lastHrv > 2) { this._lastHrv = this.t[this.t.length - 1]; this._hrv(); }
  }

  /**
   * Beat-to-beat variability (RMSSD) from the retained signal (up to ~50 s).
   * A zero-phase band-pass centred on the measured pulse rate removes the dicrotic harmonic that
   * would otherwise create double peaks, without shifting beat timing. Peaks are refined to
   * sub-frame precision by parabolic interpolation.
   */
  _hrv() {
    const n = this.h.length - WIN + 1;
    if (n < FS * 15 || !(this.conf > 0.3)) return;
    const f0 = this.hr / 60, period = FS / f0;
    const run = (x) => { const bp = Biquad.bandpass(FS, f0, HRV_Q), o = new Float64Array(x.length); for (let i = 0; i < x.length; i++) o[i] = bp.process(x[i]); return o; };
    const y = run(run(Float64Array.from(this.h.slice(0, n))).reverse()).reverse();
    const floor = 0.3 * std(y), peaks = [];
    for (let i = FS * 2; i < n - FS * 2; i++) {
      if (!(y[i] > y[i - 1] && y[i] >= y[i + 1] && y[i] > floor)) continue;
      const den = y[i - 1] - 2 * y[i] + y[i + 1];
      const p = { t: (i + (den ? (0.5 * (y[i - 1] - y[i + 1])) / den : 0)) / FS, v: y[i] };
      const last = peaks[peaks.length - 1];
      if (last && p.t - last.t < (0.55 * period) / FS) { if (p.v > last.v) peaks[peaks.length - 1] = p; } else peaks.push(p);
    }
    const ibi = [];
    for (let i = 1; i < peaks.length; i++) ibi.push(peaks[i].t - peaks[i - 1].t);
    if (ibi.length < 10) return;
    const med = ibi.slice().sort((a, b) => a - b)[ibi.length >> 1];
    const ok = ibi.map((v) => Math.abs(v - med) < 0.3 * med);
    let s = 0, k = 0;
    for (let i = 1; i < ibi.length; i++) { if (ok[i] && ok[i - 1]) { const d = (ibi[i] - ibi[i - 1]) * 1000; s += d * d; k++; } }
    this.ibis = ibi;
    this.nDiffs = k;
    this.rmssd = k >= 8 ? Math.sqrt(s / k) : NaN;
  }
}
