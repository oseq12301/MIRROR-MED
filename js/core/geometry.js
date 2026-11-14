// FaceGeo: one description of the face that every analyser and renderer consumes, whether it
// came from MediaPipe landmarks (real camera) or from the synthetic crew feed.
//
// All coordinates are pixels in the mirrored analysis frame (fw × fh). "L" / "R" are SCREEN sides;
// because the frame is mirrored, screen-left is also the subject's left, like in a real mirror.
import { clamp } from '../util.js';

// MediaPipe Face Mesh indices. The frame is mirrored before detection, so MediaPipe's "right eye"
// set (33…) lands on the screen-left side.
export const MP = {
  oval: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
  eyeL: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  eyeR: [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398],
  earL: [33, 160, 158, 133, 153, 144],
  earR: [362, 385, 387, 263, 373, 380],
  lipsO: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
  lipsI: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191],
  browL: [70, 63, 105, 66, 107],
  browR: [336, 296, 334, 293, 300],
  irisL: 468, irisR: 473,
};

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Eye aspect ratio from six points: outer, upper×2, inner, lower×2. */
export function ear6(p1, p2, p3, p4, p5, p6) {
  return (dist(p2, p6) + dist(p3, p5)) / (2 * dist(p1, p4) || 1);
}

/** Fill in everything that follows from the primary anchors. */
export function finishGeo(g) {
  const a = g.a, L = [g.irisL.x, g.irisL.y], R = [g.irisR.x, g.irisR.y];
  g.iod = dist(L, R) || 1;
  g.ex = [(R[0] - L[0]) / g.iod, (R[1] - L[1]) / g.iod];
  g.ey = [-g.ex[1], g.ex[0]];
  a.forehead = [a.glabella[0] + (a.top[0] - a.glabella[0]) * 0.55, a.glabella[1] + (a.top[1] - a.glabella[1]) * 0.55];
  const cl = mid(a.outerL, a.mouthL), cr = mid(a.outerR, a.mouthR);
  a.cheekL = [cl[0] - 0.1 * g.iod * g.ex[0], cl[1] - 0.1 * g.iod * g.ex[1]];
  a.cheekR = [cr[0] + 0.1 * g.iod * g.ex[0], cr[1] + 0.1 * g.iod * g.ex[1]];
  a.mouthC = mid(a.mouthL, a.mouthR);
  a.eyeMid = mid(L, R);
  g.mar = dist(a.lipTop, a.lipBot) / (dist(a.mouthL, a.mouthR) || 1);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of g.oval) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  g.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  g.cx = (x0 + x1) / 2; g.cy = (y0 + y1) / 2;
  const rect = (c, w, h) => ({ x: c[0] - w / 2, y: c[1] - h / 2, w, h });
  g.roi = { forehead: rect(a.forehead, 0.9 * g.iod, 0.32 * g.iod), cheekL: rect(a.cheekL, 0.42 * g.iod, 0.42 * g.iod), cheekR: rect(a.cheekR, 0.42 * g.iod, 0.42 * g.iod) };
  return g;
}

/** Point in face coordinates: u along the eye line, v down the face, in inter-ocular units from the eye midpoint. */
export function facePoint(g, u, v) {
  const o = g.a.eyeMid, s = g.iod;
  return [o[0] + (u * g.ex[0] + v * g.ey[0]) * s, o[1] + (u * g.ex[1] + v * g.ey[1]) * s];
}

/**
 * @param lm    478 normalised MediaPipe landmarks ({x,y,z})
 * @param cats  blendshape categories [{categoryName, score}] or null
 * @param edges Uint16Array of index pairs (tessellation), shared and static
 */
export function geoFromLandmarks(lm, cats, fw, fh, edges) {
  const n = lm.length;
  const pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pts[i * 3] = lm[i].x * fw; pts[i * 3 + 1] = lm[i].y * fh; pts[i * 3 + 2] = lm[i].z * fw; }
  const P = (i) => [pts[i * 3], pts[i * 3 + 1]];
  const poly = (ids) => ids.map(P);
  const iris = (c) => {
    const p = P(c);
    let r = 0;
    for (let k = 1; k <= 4; k++) r += dist(p, P(c + k));
    return { x: p[0], y: p[1], r: r / 4 };
  };
  const b = {};
  if (cats) for (const c of cats) b[c.categoryName] = c.score;
  const avg = (k) => ((b[k + 'Left'] || 0) + (b[k + 'Right'] || 0)) / 2;
  const g = {
    fw, fh, pts, edges,
    oval: poly(MP.oval), eyeL: poly(MP.eyeL), eyeR: poly(MP.eyeR), lipsO: poly(MP.lipsO), lipsI: poly(MP.lipsI),
    browLine: [poly(MP.browL), poly(MP.browR)],
    irisL: iris(MP.irisL), irisR: iris(MP.irisR),
    earL: ear6(...MP.earL.map(P)), earR: ear6(...MP.earR.map(P)),
    a: {
      outerL: P(33), canthusL: P(133), canthusR: P(362), outerR: P(263),
      noseTip: P(1), noseBridge: P(6), glabella: P(9), top: P(10), chin: P(152),
      mouthL: P(61), mouthR: P(291), lipTop: P(13), lipBot: P(14),
      sideL: P(234), sideR: P(454), browL: P(105), browR: P(334),
    },
    blend: {
      smile: avg('mouthSmile'), frown: avg('mouthFrown'), browDown: avg('browDown'), browUp: b.browInnerUp || 0,
      jawOpen: b.jawOpen || 0, mouthPress: avg('mouthPress'), squint: avg('eyeSquint'),
    },
  };
  finishGeo(g);
  const sides = mid(g.a.sideL, g.a.sideR), half = dist(g.a.sideL, g.a.sideR) / 2 || 1;
  const off = ((g.a.noseTip[0] - sides[0]) * g.ex[0] + (g.a.noseTip[1] - sides[1]) * g.ex[1]) / half;
  g.pose = {
    yaw: (Math.asin(clamp(off, -1, 1)) * 180) / Math.PI,
    pitch: (Math.atan2(pts[152 * 3 + 2] - pts[10 * 3 + 2], dist(g.a.top, g.a.chin) || 1) * 180) / Math.PI,
    roll: (Math.atan2(g.ex[1], g.ex[0]) * 180) / Math.PI,
  };
  return g;
}

/** Mean colour of a rectangle of the frame (clamped to the frame). Returns [r,g,b,count]. */
export function meanRGB(ctx, r, fw, fh) {
  const x = Math.max(0, Math.round(r.x)), y = Math.max(0, Math.round(r.y));
  const w = Math.min(fw - x, Math.round(r.w)), h = Math.min(fh - y, Math.round(r.h));
  if (w < 2 || h < 2) return null;
  const d = ctx.getImageData(x, y, w, h).data;
  let sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < d.length; i += 4) { sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; }
  const n = d.length / 4;
  return [sr / n, sg / n, sb / n, n];
}
