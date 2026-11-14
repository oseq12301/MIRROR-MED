// Minimal DSP toolkit: FFT, windowed power spectrum, biquad filters.

/** In-place radix-2 FFT. re/im are Float64Array of power-of-two length. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/** Hann-windowed, mean-removed, zero-padded power spectrum. Returns {power, df}. */
export function spectrum(x, fs, nfft = 2048) {
  const n = Math.min(x.length, nfft);
  const re = new Float64Array(nfft), im = new Float64Array(nfft);
  let m = 0;
  for (let i = 0; i < n; i++) m += x[x.length - n + i];
  m /= n || 1;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    re[i] = (x[x.length - n + i] - m) * w;
  }
  fft(re, im);
  const power = new Float64Array(nfft / 2);
  for (let i = 0; i < nfft / 2; i++) power[i] = re[i] * re[i] + im[i] * im[i];
  return { power, df: fs / nfft };
}

/** Dominant frequency in [fLo, fHi] with parabolic interpolation. prior(f) optionally re-weights candidates. */
export function dominant(power, df, fLo, fHi, prior) {
  const i0 = Math.max(1, Math.ceil(fLo / df)), i1 = Math.min(power.length - 2, Math.floor(fHi / df));
  let best = -1, bestScore = -Infinity;
  for (let i = i0; i <= i1; i++) {
    if (power[i] < power[i - 1] || power[i] < power[i + 1]) continue;
    const score = power[i] * (prior ? prior(i * df) : 1);
    if (score > bestScore) { bestScore = score; best = i; }
  }
  if (best < 0) return null;
  const a = power[best - 1], b = power[best], c = power[best + 1];
  const den = a - 2 * b + c;
  const off = den ? (0.5 * (a - c)) / den : 0;
  return { f: (best + off) * df, bin: best, p: b };
}

/** Share of band power concentrated around f0 (and optionally its first harmonic). */
export function peakShare(power, df, f0, halfWidth, fLo, fHi, harmonic = true) {
  let inPeak = 0, total = 0;
  const i0 = Math.max(1, Math.floor(fLo / df)), i1 = Math.min(power.length - 1, Math.ceil(fHi / df));
  for (let i = i0; i <= i1; i++) {
    const f = i * df;
    total += power[i];
    if (Math.abs(f - f0) <= halfWidth || (harmonic && Math.abs(f - 2 * f0) <= halfWidth)) inPeak += power[i];
  }
  return total > 0 ? inPeak / total : 0;
}

/** Second-order IIR section (RBJ cookbook). */
export class Biquad {
  constructor(b0, b1, b2, a1, a2) { Object.assign(this, { b0, b1, b2, a1, a2 }); this.reset(); }
  reset() { this.x1 = this.x2 = this.y1 = this.y2 = 0; }
  process(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
  static bandpass(fs, f0, q) {
    const w = (2 * Math.PI * f0) / fs, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    return new Biquad(al / a0, 0, -al / a0, (-2 * Math.cos(w)) / a0, (1 - al) / a0);
  }
  static lowpass(fs, f0, q = Math.SQRT1_2) {
    const w = (2 * Math.PI * f0) / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    return new Biquad((1 - c) / 2 / a0, (1 - c) / a0, (1 - c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0);
  }
  static highpass(fs, f0, q = Math.SQRT1_2) {
    const w = (2 * Math.PI * f0) / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    return new Biquad((1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0);
  }
}
