// Derived indices: several weak signals fused into one explainable score (0–100).
import { clamp, map01 } from '../util.js';

function fuse(parts) {
  let sum = 0, wsum = 0;
  for (const [score, w] of parts) {
    if (score == null || Number.isNaN(score)) continue;
    sum += score * w; wsum += w;
  }
  return wsum > 0 ? clamp((sum / wsum) * 100, 0, 100) : NaN;
}
const has = (v) => v != null && !Number.isNaN(v);

/**
 * @param v    plain object of metric values (missing values allowed)
 * @param base personal baseline {hr, hrv} when available
 */
export function deriveIndices(v, base = {}) {
  const fatigueIdx = fuse([
    [has(v.perclos) ? map01(v.perclos, 5, 24) : null, 0.34],
    [has(v.blinkDur) ? map01(v.blinkDur, 220, 440) : null, 0.2],
    [has(v.sleep) ? map01(v.sleep, 7.6, 4.6) : null, 0.34],
    [has(v.yawns) ? map01(v.yawns, 0, 3) : null, 0.12],
  ]);
  const hrRef = has(base.hr) ? base.hr : 62;
  const hrvRef = has(base.hrv) ? base.hrv : 48;
  const stressIdx = fuse([
    [has(v.hr) ? map01(v.hr - hrRef, 3, 28) : null, 0.3],
    [has(v.hrv) ? map01((hrvRef - v.hrv) / hrvRef, 0.2, 0.65) : null, 0.12], // camera HRV is coarse: small weight, large drop needed
    [has(v.noseDT) ? map01(v.noseDT, 2.6, 5.2) : null, 0.22],
    [has(v.tension) ? map01(v.tension, 28, 75) : null, 0.18],
    [has(v.valence) ? map01(v.valence, 55, 22) : null, 0.08],
    [has(v.rr) ? map01(v.rr, 15.5, 24) : null, 0.08],
  ]);
  return { fatigueIdx, stressIdx };
}
