// Sensor-layer renderers. Every layer draws the same face in a different imaging modality.
//
// Honesty rule used throughout: anything measured live from the RGB camera is drawn in CYAN/GREEN,
// anything produced by a simulated sensor is drawn in VIOLET. The false-colour images of the
// thermal / NIR / UV / hyperspectral layers are synthesised from the tracked face geometry plus
// the simulated sensor values — they show what such a camera would add, not real measurements.
import { clamp, fmt, rng } from '../util.js';
import { facePoint } from '../core/geometry.js';
import { LUT, lutCss } from './palettes.js';

const SW = 240, SH = 180, TAU = Math.PI * 2;
const REAL = '#5fd4ff', OK = '#3ddc97', SIM = '#c4a6ff', WARN = '#ffb347', WHITE = '#e8f1fb';
const FONT = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { canvas: c, ctx: c.getContext('2d', { willReadFrequently: true }) };
}
const maskC = mk(SW, SH);
const outC = {};
let cur = { packet: null };

/** Per-frame shared work: luminance and a soft face (+neck) mask at low resolution. */
function prep(p) {
  if (cur.packet === p) return cur;
  cur = { packet: p, done: {}, lum: new Uint8Array(SW * SH), mask: null };
  const d = p.small.data, lum = cur.lum;
  for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
  const g = p.geo;
  if (g) {
    const k = SW / g.fw, x = maskC.ctx, ch = g.a.chin;
    x.clearRect(0, 0, SW, SH);
    x.filter = 'blur(2px)';
    x.fillStyle = 'rgba(255,255,255,0.5)';
    x.beginPath(); x.ellipse(ch[0] * k, (ch[1] + 0.45 * g.iod) * k, 0.72 * g.iod * k, 0.9 * g.iod * k, 0, 0, TAU); x.fill();
    x.fillStyle = '#fff';
    x.beginPath(); g.oval.forEach((q, i) => (i ? x.lineTo(q[0] * k, q[1] * k) : x.moveTo(q[0] * k, q[1] * k))); x.closePath(); x.fill();
    x.filter = 'none';
    const md = x.getImageData(0, 0, SW, SH).data, mask = (cur.mask = new Uint8Array(SW * SH));
    for (let i = 0; i < mask.length; i++) mask[i] = md[i * 4 + 3];
  }
  return cur;
}

/**
 * Generic false-colour pass. Background pixels map luminance through lutB; face pixels map
 * (base + regional blobs + luminance detail) through lutF; the soft mask blends between them.
 */
function pixelLayer(id, p, cfg) {
  const c = prep(p);
  const o = (outC[id] ||= mk(SW, SH));
  if (c.done[id]) return o.canvas;
  const img = (o.img ||= o.ctx.createImageData(SW, SH)), u32 = (o.u32 ||= new Uint32Array(img.data.buffer));
  const { lum, mask } = c, lutB = cfg.lutB.u32, lutF = cfg.lutF.u32, rB = cfg.lutB.rgb, rF = cfg.lutF.rgb;
  const blobs = cfg.blobs || [], nb = blobs.length;
  for (let y = 0, i = 0; y < SH; y++) {
    for (let x = 0; x < SW; x++, i++) {
      const l = lum[i] / 255, m = mask ? mask[i] / 255 : 0;
      const bi = clamp(cfg.b0 + cfg.b1 * l, 0, 1) * 255 | 0;
      if (m < 0.02) { u32[i] = lutB[bi]; continue; }
      let f = cfg.f0 + cfg.f1 * (l - 0.5);
      for (let b = 0; b < nb; b++) {
        const q = blobs[b], dx = x - q[0], dy = y - q[1], e = (dx * dx + dy * dy) * q[2];
        if (e < 7) f += q[3] * Math.exp(-e);
      }
      const fi = clamp(f, 0, 1) * 255 | 0;
      if (m > 0.98) { u32[i] = lutF[fi]; continue; }
      const r = rB[bi * 3] + (rF[fi * 3] - rB[bi * 3]) * m, gg = rB[bi * 3 + 1] + (rF[fi * 3 + 1] - rB[bi * 3 + 1]) * m, bb = rB[bi * 3 + 2] + (rF[fi * 3 + 2] - rB[bi * 3 + 2]) * m;
      u32[i] = (255 << 24) | (bb << 16) | (gg << 8) | r;
    }
  }
  o.ctx.putImageData(img, 0, 0);
  c.done[id] = true;
  return o.canvas;
}
/** blob helper: anchor in frame px, sigma in inter-ocular units, amplitude in palette units */
const blob = (g, pt, sigma, amp) => { const k = SW / g.fw, s = sigma * g.iod * k; return [pt[0] * k, pt[1] * k, 1 / (2 * s * s), amp]; };

// ---------------------------------------------------------------- drawing helpers

function tag(ctx, u, x, y, text, color = REAL, align = 'left', size = 11) {
  const px = Math.max(9, size * u);
  ctx.font = `600 ${px}px ${FONT}`;
  const w = ctx.measureText(text).width, pad = px * 0.45, hh = px * 1.55;
  const x0 = align === 'right' ? x - w - 2 * pad : align === 'center' ? x - w / 2 - pad : x;
  ctx.fillStyle = 'rgba(4,10,20,0.74)'; ctx.fillRect(x0, y - hh / 2, w + 2 * pad, hh);
  ctx.fillStyle = color; ctx.fillRect(x0, y - hh / 2, Math.max(1.5, 2 * u), hh);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(text, x0 + pad + 1, y + px * 0.05);
  return { x: x0, w: w + 2 * pad, h: hh };
}
/** Marker on the face with a leader line to a label placed dx,dy away. */
function callout(ctx, u, pt, dx, dy, text, color) {
  const x = pt[0], y = pt[1], lx = x + dx * u, ly = y + dy * u;
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, 1.2 * u);
  ctx.beginPath(); ctx.arc(x, y, 4 * u, 0, TAU); ctx.moveTo(x - 7 * u, y); ctx.lineTo(x + 7 * u, y); ctx.moveTo(x, y - 7 * u); ctx.lineTo(x, y + 7 * u); ctx.stroke();
  ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(lx, ly); ctx.stroke(); ctx.globalAlpha = 1;
  tag(ctx, u, lx, ly, text, color, dx < 0 ? 'right' : 'left');
}
function trace(ctx, pts, k, close = true) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) (i ? ctx.lineTo(pts[i][0] * k, pts[i][1] * k) : ctx.moveTo(pts[i][0] * k, pts[i][1] * k));
  if (close) ctx.closePath();
}
const S = (pt, k) => [pt[0] * k, pt[1] * k];
function brackets(ctx, x, y, w, h, len, color, lw) {
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.beginPath();
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    ctx.moveTo(cx + sx * len, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * len);
  }
  ctx.stroke();
}
function meshPath(ctx, g, k) {
  const e = g.edges, p = g.pts;
  ctx.beginPath();
  if (!e) return;
  for (let i = 0; i < e.length; i += 2) { ctx.moveTo(p[e[i] * 3] * k, p[e[i] * 3 + 1] * k); ctx.lineTo(p[e[i + 1] * 3] * k, p[e[i + 1] * 3 + 1] * k); }
}
function colorBar(ctx, u, W, H, lut, lo, hi, unit, color) {
  const bw = 9 * u, bh = H * 0.5, x = W - 22 * u, y = H * 0.24;
  for (let i = 0; i < bh; i++) { ctx.fillStyle = lutCss(lut, 1 - i / bh); ctx.fillRect(x, y + i, bw, 1.5); }
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1; ctx.strokeRect(x, y, bw, bh);
  ctx.font = `600 ${Math.max(8, 9.5 * u)}px ${FONT}`; ctx.fillStyle = color; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 3; i++) ctx.fillText(fmt(hi - ((hi - lo) * i) / 3, 0), x - 4 * u, y + (bh * i) / 3);
  ctx.textAlign = 'center'; ctx.fillText(unit, x + bw / 2, y - 10 * u);
}
const num = (v, d = 0) => (v == null || Number.isNaN(v) ? '––' : Number(v).toFixed(d));

// ---------------------------------------------------------------- layers

const VEINS = [
  [[-0.08, -0.32], [-0.13, -0.68], [-0.2, -0.98], [-0.27, -1.3]],
  [[0.1, -0.32], [0.15, -0.7], [0.1, -1.0], [0.2, -1.32]],
  [[-0.2, -0.98], [-0.4, -1.12], [-0.55, -1.3]],
  [[-0.55, -0.42], [-0.76, -0.72], [-0.74, -1.02]],
  [[0.55, -0.42], [0.79, -0.7], [0.75, -1.0]],
  [[-0.2, 0.08], [-0.3, 0.42], [-0.5, 0.78], [-0.63, 1.12]],
  [[0.2, 0.08], [0.31, 0.42], [0.5, 0.78], [0.63, 1.12]],
  [[-0.3, 0.42], [-0.12, 0.62], [-0.1, 0.86]],
  [[0.31, 0.42], [0.13, 0.62], [0.1, 0.86]],
  [[-0.78, 0.02], [-0.88, 0.36], [-0.82, 0.7]],
  [[0.78, 0.02], [0.88, 0.36], [0.82, 0.7]],
];
const uvRand = rng(77);
const PORES = Array.from({ length: 70 }, () => [(uvRand() - 0.5) * 0.7, -1.05 + uvRand() * 1.9, 0.6 + uvRand() * 1.2]);
const DRY = Array.from({ length: 26 }, () => [(uvRand() < 0.5 ? -1 : 1) * (0.35 + uvRand() * 0.45), 0.05 + uvRand() * 0.9, 0.06 + uvRand() * 0.07]);
const LESIONS = [[-0.62, 0.55], [0.58, 0.35], [-0.3, -0.85], [0.7, 0.8], [-0.75, 0.15], [0.25, -1.0], [-0.45, 1.0], [0.4, 1.05]];

const DRAW = {
  visible(ctx, W, H, p, L, g, k, u, compact) {
    ctx.drawImage(p.canvas, 0, 0, W, H);
    if (!g) return;
    ctx.lineWidth = Math.max(0.5, 0.7 * u); ctx.strokeStyle = 'rgba(95,212,255,0.24)';
    meshPath(ctx, g, k); ctx.stroke();
    ctx.lineWidth = Math.max(1, 1.5 * u); ctx.strokeStyle = 'rgba(95,212,255,0.9)';
    trace(ctx, g.oval, k); ctx.stroke();
    ctx.strokeStyle = 'rgba(232,241,251,0.85)';
    for (const poly of [g.eyeL, g.eyeR, g.lipsO]) { trace(ctx, poly, k); ctx.stroke(); }
    for (const b of g.browLine) { trace(ctx, b, k, false); ctx.stroke(); }
    const b = g.box, m = 0.08 * b.w;
    brackets(ctx, (b.x - m) * k, (b.y - m) * k, (b.w + 2 * m) * k, (b.h + 2 * m) * k, 16 * u, OK, Math.max(1.5, 2 * u));
    // head direction vector from the nose tip
    const n = S(g.a.noseTip, k), yaw = (g.pose.yaw * Math.PI) / 180, pit = (g.pose.pitch * Math.PI) / 180;
    ctx.strokeStyle = WARN; ctx.lineWidth = Math.max(1.5, 2 * u);
    ctx.beginPath(); ctx.moveTo(n[0], n[1]); ctx.lineTo(n[0] + Math.sin(yaw) * g.iod * k * 1.6, n[1] + Math.sin(pit) * g.iod * k * 1.6); ctx.stroke();
    if (compact) { tag(ctx, u, 8 * u, H - 14 * u, `RR ${num(L.rr, 1)}  ASYM ${num(L.asym, 1)}%`, REAL); return; }
    // symmetry axis
    ctx.setLineDash([5 * u, 5 * u]); ctx.strokeStyle = 'rgba(95,212,255,0.6)'; ctx.lineWidth = Math.max(1, u);
    ctx.beginPath(); ctx.moveTo(...S(g.a.top, k)); ctx.lineTo(...S(g.a.chin, k)); ctx.stroke(); ctx.setLineDash([]);
    const bx = (b.x + b.w + m) * k + 10 * u, by = b.y * k;
    tag(ctx, u, bx, by + 8 * u, `YAW ${num(g.pose.yaw)}°  PITCH ${num(g.pose.pitch)}°  ROLL ${num(g.pose.roll)}°`, WARN);
    tag(ctx, u, bx, by + 30 * u, `HEAD SWAY ${num(L.headMotion, 1)} °/s`, REAL);
    tag(ctx, u, bx, by + 52 * u, `ASYMMETRY ${num(L.asym, 1)} %`, REAL);
    tag(ctx, u, bx, by + 74 * u, `AFFECT ${num(L.valence)}  TENSION ${num(L.tension)}`, REAL);
    tag(ctx, u, bx, by + 96 * u, `RESP ${num(L.rr, 1)} /min`, REAL);
    tag(ctx, u, (b.x - m) * k, (b.y - m) * k - 12 * u, `FACE LOCK · ${g.pts.length / 3} LANDMARKS`, OK);
  },

  rppg(ctx, W, H, p, L, g, k, u, compact) {
    ctx.drawImage(p.canvas, 0, 0, W, H);
    const pulse = L.pulse || 0;
    if (g) {
      // each beat flushes the face: the real colour change, amplified so the eye can see it
      ctx.save(); trace(ctx, g.oval, k); ctx.clip();
      ctx.fillStyle = `rgba(255,20,60,${clamp(0.1 + 0.17 * pulse, 0, 0.4)})`; ctx.fillRect(0, 0, W, H);
      ctx.restore();
      ctx.lineWidth = Math.max(1, 1.5 * u);
      for (const [name, r] of Object.entries(g.roi)) {
        ctx.strokeStyle = OK; ctx.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k);
        ctx.fillStyle = 'rgba(61,220,151,0.12)'; ctx.fillRect(r.x * k, r.y * k, r.w * k, r.h * k);
        if (!compact) tag(ctx, u, r.x * k, r.y * k - 9 * u, name === 'forehead' ? 'ROI FOREHEAD' : 'ROI CHEEK', OK, 'left', 9);
      }
    }
    // pulse strip
    const sh = (compact ? 0.24 : 0.2) * H, sy = H - sh - 6 * u, sx = 8 * u, sw = W - 16 * u;
    ctx.fillStyle = 'rgba(4,10,20,0.72)'; ctx.fillRect(sx, sy, sw, sh);
    ctx.strokeStyle = 'rgba(61,220,151,0.25)'; ctx.lineWidth = 1; ctx.strokeRect(sx, sy, sw, sh);
    const wv = L.wave;
    if (wv && wv.length > 2) {
      ctx.strokeStyle = OK; ctx.lineWidth = Math.max(1.2, 1.8 * u); ctx.lineJoin = 'round';
      ctx.beginPath();
      const pw = sw * (compact ? 1 : 0.74);
      for (let i = 0; i < wv.length; i++) { const x = sx + (i / (wv.length - 1)) * pw, y = sy + sh / 2 - wv[i] * sh * 0.3; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    }
    const bpm = L.hrConf > 0.05 ? num(L.hr) : '––';
    if (compact) tag(ctx, u, sx + 4 * u, sy - 10 * u, `HR ${bpm} BPM`, OK);
    else {
      ctx.font = `700 ${30 * u}px ${FONT}`; ctx.fillStyle = OK; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(bpm, sx + sw - 44 * u, sy + sh * 0.42);
      ctx.font = `600 ${10 * u}px ${FONT}`; ctx.fillText('BPM', sx + sw - 10 * u, sy + sh * 0.42);
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(sx + sw - 112 * u, sy + sh * 0.76, 102 * u, 4 * u);
      ctx.fillStyle = OK; ctx.fillRect(sx + sw - 112 * u, sy + sh * 0.76, 102 * u * clamp(L.hrConf || 0), 4 * u);
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(232,241,251,0.7)'; ctx.fillText('rPPG · POS', sx + 6 * u, sy + 10 * u);
      if (g) tag(ctx, u, 10 * u, sy - 14 * u, `HRV ${num(L.hrv)} ms   BP est. ${num(L.sbp)}/${num(L.dbp)} (SIM)`, SIM);
    }
  },

  thermal(ctx, W, H, p, L, g, k, u, compact) {
    const lo = 24, span = 14, T = (t) => (t - lo) / span;
    const base = (L.foreheadT ?? 34.4) - 0.6;
    const cfg = { lutB: LUT.iron, lutF: LUT.iron, b0: T(24.6), b1: 4.8 / span, f0: T(base), f1: 3.4 / span, blobs: [] };
    if (g) {
      const a = g.a, d = (t) => (t - base) / span;
      cfg.blobs = [
        blob(g, a.canthusL, 0.17, d(L.canthusT ?? 36) * 1.25), blob(g, a.canthusR, 0.17, d(L.canthusT ?? 36) * 1.25),
        blob(g, a.forehead, 0.5, d(L.foreheadT ?? 34.4)), blob(g, a.noseTip, 0.19, d(L.noseT ?? 32.3)),
        blob(g, a.mouthC, 0.2, d(L.lipT ?? 34.9)), blob(g, a.chin, 0.28, -0.5 / span),
        blob(g, a.cheekL, 0.3, d(L.cheekT ?? 33.7)), blob(g, a.cheekR, 0.3, d(L.cheekT ?? 33.7)),
      ];
    }
    ctx.drawImage(pixelLayer('thermal', p, cfg), 0, 0, W, H);
    if (!g) return;
    if (compact) { tag(ctx, u, 8 * u, H - 14 * u, `T-CORE ${num(L.coreTemp, 1)}°C`, SIM); return; }
    const a = g.a;
    callout(ctx, u, S(a.canthusL, k), -70, -46, `CANTHUS ${num(L.canthusT, 1)}°`, WHITE);
    callout(ctx, u, S(a.forehead, k), 86, -40, `FOREHEAD ${num(L.foreheadT, 1)}°`, WHITE);
    callout(ctx, u, S(a.noseTip, k), 100, 8, `NOSE TIP ${num(L.noseT, 1)}°  Δ${num(L.noseDT, 1)}`, WHITE);
    callout(ctx, u, S(a.cheekL, k), -84, 34, `CHEEK ${num(L.cheekT, 1)}°`, WHITE);
    colorBar(ctx, u, W, H, 'iron', lo, lo + span, '°C', WHITE);
    tag(ctx, u, 10 * u, H - 40 * u, `CORE TEMP (est.) ${num(L.coreTemp, 1)} °C`, SIM, 'left', 13);
    tag(ctx, u, 10 * u, H - 16 * u, `NASAL GRADIENT ${num(L.noseDT, 1)} °C · stress marker`, SIM);
  },

  nir(ctx, W, H, p, L, g, k, u, compact, time) {
    const pulse = L.pulse || 0;
    ctx.drawImage(pixelLayer('nir', p, { lutB: LUT.nir, lutF: LUT.nir, b0: 0.06, b1: 0.72, f0: 0.66 + 0.025 * pulse, f1: 0.42, blobs: [] }), 0, 0, W, H);
    if (!g) return;
    // superficial veins: NIR is absorbed by blood, so vessels appear dark
    ctx.save(); trace(ctx, g.oval, k); ctx.clip();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const pass of [[5.2, 'rgba(0,26,14,0.28)'], [2.4, 'rgba(0,14,8,0.62)']]) {
      ctx.lineWidth = (pass[0] + 0.7 * pulse) * (g.iod * k) / 90; ctx.strokeStyle = pass[1];
      for (const v of VEINS) {
        ctx.beginPath();
        v.forEach((q, i) => { const s = S(facePoint(g, q[0] * Math.cos((g.pose.yaw * Math.PI) / 180) + g.pose.yaw * 0.004, q[1]), k); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); });
        ctx.stroke();
      }
    }
    ctx.restore();
    if (compact) { tag(ctx, u, 8 * u, H - 14 * u, `SpO₂ ${num(L.spo2)}%`, SIM); return; }
    callout(ctx, u, S(facePoint(g, -0.18, -0.9), k), -90, -30, 'SUPRATROCHLEAR V.', WHITE);
    callout(ctx, u, S(facePoint(g, 0.42, 0.62), k), 96, 20, 'FACIAL V.', WHITE);
    const col = L.spo2 < 90 ? '#ff4d6a' : L.spo2 < 94 ? WARN : SIM;
    tag(ctx, u, 10 * u, H - 64 * u, `SpO₂ ${num(L.spo2)} %`, col, 'left', 16);
    tag(ctx, u, 10 * u, H - 38 * u, `PERFUSION INDEX ${num(L.perfIdx, 1)} %`, SIM);
    const ratio = 0.4 + (100 - (L.spo2 ?? 98)) * 0.03 + 0.01 * Math.sin(time * 3);
    tag(ctx, u, 10 * u, H - 16 * u, `R = AC/DC(760) ÷ AC/DC(940) = ${num(ratio, 2)}`, SIM);
  },

  hyper(ctx, W, H, p, L, g, k, u, compact, time) {
    const s = ((L.sto2 ?? 67) - 40) / 45;
    const cfg = { lutB: LUT.gray, lutF: LUT.turbo, b0: 0.02, b1: 0.6, f0: s + 0.02 * (L.pulse || 0), f1: 0.16, blobs: [] };
    if (g) {
      const a = g.a;
      cfg.blobs = [blob(g, a.cheekL, 0.3, 0.09), blob(g, a.cheekR, 0.3, 0.09), blob(g, a.mouthC, 0.2, 0.12), blob(g, a.noseTip, 0.16, 0.05),
        blob(g, [g.irisL.x, g.irisL.y], 0.2, -0.12), blob(g, [g.irisR.x, g.irisR.y], 0.2, -0.12), blob(g, a.forehead, 0.45, 0.03), blob(g, a.chin, 0.25, -0.05)];
    }
    ctx.drawImage(pixelLayer('hyper', p, cfg), 0, 0, W, H);
    if (!g) return;
    if (compact) { tag(ctx, u, 8 * u, H - 14 * u, `StO₂ ${num(L.sto2)}%`, SIM); return; }
    const v = L.sto2 ?? 67;
    callout(ctx, u, S(g.a.cheekR, k), 80, 30, `CHEEK StO₂ ${num(v + 4)}%`, WHITE);
    callout(ctx, u, S(g.a.forehead, k), -96, -34, `FOREHEAD ${num(v + 1.4)}%`, WHITE);
    callout(ctx, u, S([g.irisL.x, g.irisL.y + 0.22 * g.iod], k), -92, 26, `PERIORBITAL ${num(v - 5.4)}%`, WHITE);
    colorBar(ctx, u, W, H, 'turbo', 40, 85, 'StO₂ %', WHITE);
    // schematic absorption spectra with the sampled bands
    const gx = 10 * u, gy = H - 96 * u, gw = 190 * u, gh = 64 * u;
    ctx.fillStyle = 'rgba(4,10,20,0.74)'; ctx.fillRect(gx, gy, gw, gh);
    const curve = (fn, col) => { ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, 1.4 * u); ctx.beginPath(); for (let i = 0; i <= 50; i++) { const t = i / 50, y = gy + gh - 6 * u - fn(t) * (gh - 14 * u); i ? ctx.lineTo(gx + t * gw, y) : ctx.moveTo(gx + t * gw, y); } ctx.stroke(); };
    curve((t) => 0.25 + 0.6 * Math.exp(-((t - 0.1) ** 2) / 0.004) + 0.55 * Math.exp(-((t - 0.18) ** 2) / 0.003) + 0.22 * t, '#ff6b6b');
    curve((t) => 0.3 + 0.75 * Math.exp(-((t - 0.13) ** 2) / 0.008) + 0.18 * Math.exp(-((t - 0.58) ** 2) / 0.004) - 0.1 * t, '#6fa8ff');
    const band = (time * 0.35) % 1;
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(gx + band * gw, gy, Math.max(1, 1.5 * u), gh);
    ctx.font = `600 ${Math.max(8, 9 * u)}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = '#ff6b6b'; ctx.fillText('HbO₂', gx + 5 * u, gy + 4 * u); ctx.fillStyle = '#6fa8ff'; ctx.fillText('Hb', gx + 40 * u, gy + 4 * u);
    ctx.fillStyle = 'rgba(232,241,251,0.75)'; ctx.fillText(`${Math.round(510 + band * 430)} nm`, gx + gw - 46 * u, gy + 4 * u);
    tag(ctx, u, 10 * u, H - 16 * u, `TISSUE OXYGENATION ${num(L.sto2)} %`, SIM, 'left', 13);
  },

  uv(ctx, W, H, p, L, g, k, u, compact, time) {
    const cfg = { lutB: LUT.uv, lutF: LUT.uv, b0: 0.03, b1: 0.34, f0: 0.5, f1: 0.5, blobs: [] };
    if (g) cfg.blobs = [blob(g, g.a.noseTip, 0.3, 0.1), blob(g, g.a.forehead, 0.42, 0.08), blob(g, g.a.chin, 0.25, 0.04)];
    ctx.drawImage(pixelLayer('uv', p, cfg), 0, 0, W, H);
    if (!g) return;
    const s = (g.iod * k) / 90, hyd = L.hydration ?? 55, les = Math.min(LESIONS.length, L.dermal ?? 0);
    ctx.save(); trace(ctx, g.oval, k); ctx.clip();
    // porphyrin fluorescence in pores (orange) — sebaceous T-zone
    ctx.fillStyle = 'rgba(255,150,70,0.85)';
    for (const q of PORES) { const c = S(facePoint(g, q[0], q[1]), k); ctx.beginPath(); ctx.arc(c[0], c[1], q[2] * s, 0, TAU); ctx.fill(); }
    // dry patches fluoresce pale blue-white; more of them as hydration drops
    const nDry = Math.round(clamp((62 - hyd) / 30) * DRY.length);
    for (let i = 0; i < nDry; i++) {
      const q = DRY[i], c = S(facePoint(g, q[0], q[1]), k), r = q[2] * g.iod * k * 1.6;
      const gr = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], r);
      gr.addColorStop(0, 'rgba(210,235,255,0.5)'); gr.addColorStop(1, 'rgba(210,235,255,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, TAU); ctx.fill();
    }
    for (let i = 0; i < les; i++) {
      const c = S(facePoint(g, LESIONS[i][0], LESIONS[i][1]), k);
      ctx.fillStyle = 'rgba(255,60,150,0.9)'; ctx.beginPath(); ctx.arc(c[0], c[1], 3.4 * s, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#ff5fa8'; ctx.lineWidth = Math.max(1, 1.3 * u);
    for (let i = 0; i < les; i++) {
      const c = S(facePoint(g, LESIONS[i][0], LESIONS[i][1]), k), r = (9 + 2 * Math.sin(time * 4 + i)) * s;
      ctx.strokeRect(c[0] - r, c[1] - r, 2 * r, 2 * r);
      if (!compact) { ctx.font = `600 ${Math.max(8, 9 * u)}px ${FONT}`; ctx.fillStyle = '#ff5fa8'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText(`L${i + 1}`, c[0] + r + 2, c[1] - r); }
    }
    if (compact) { tag(ctx, u, 8 * u, H - 14 * u, `HYD ${num(hyd)}%  LESIONS ${les}`, SIM); return; }
    tag(ctx, u, 10 * u, H - 62 * u, `SKIN HYDRATION ${num(hyd)} %`, hyd < 38 ? WARN : SIM, 'left', 13);
    tag(ctx, u, 10 * u, H - 38 * u, `LESIONS FLAGGED ${les}`, les > 1 ? '#ff5fa8' : SIM);
    tag(ctx, u, 10 * u, H - 16 * u, 'ORANGE: PORE FLUORESCENCE · PALE: DRY PATCH', WHITE, 'left', 9);
  },

  depth(ctx, W, H, p, L, g, k, u, compact, time) {
    ctx.drawImage(p.canvas, 0, 0, W, H);
    ctx.fillStyle = 'rgba(3,7,16,0.86)'; ctx.fillRect(0, 0, W, H);
    if (!g) return;
    const P = g.pts, n = P.length / 3;
    let z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) { const z = P[i * 3 + 2]; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const zr = z1 - z0 || 1, near = (z) => 1 - (z - z0) / zr; // nearer the camera = warmer
    if (g.edges) {
      const B = 7, e = g.edges, paths = Array.from({ length: B }, () => new Path2D());
      for (let i = 0; i < e.length; i += 2) {
        const a = e[i] * 3, b = e[i + 1] * 3, q = paths[Math.min(B - 1, (near((P[a + 2] + P[b + 2]) / 2) * B) | 0)];
        q.moveTo(P[a] * k, P[a + 1] * k); q.lineTo(P[b] * k, P[b + 1] * k);
      }
      ctx.lineWidth = Math.max(0.6, 0.9 * u);
      paths.forEach((q, i) => { ctx.strokeStyle = lutCss('turbo', 0.1 + (0.85 * (i + 0.5)) / B, 0.85); ctx.stroke(q); });
    }
    const step = n > 300 ? 2 : 1, r = Math.max(0.8, 1.2 * u);
    for (let i = 0; i < n; i += step) { ctx.fillStyle = lutCss('turbo', 0.1 + 0.85 * near(P[i * 3 + 2])); ctx.fillRect(P[i * 3] * k - r, P[i * 3 + 1] * k - r, 2 * r, 2 * r); }
    // structured-light sweep
    const b = g.box, sy = (b.y + ((time * 0.4) % 1) * b.h) * k;
    ctx.save(); trace(ctx, g.oval, k); ctx.clip();
    const sg = ctx.createLinearGradient(0, sy - 14 * u, 0, sy + 2 * u);
    sg.addColorStop(0, 'rgba(95,212,255,0)'); sg.addColorStop(1, 'rgba(95,212,255,0.55)');
    ctx.fillStyle = sg; ctx.fillRect(b.x * k, sy - 14 * u, b.w * k, 16 * u);
    ctx.restore();
    // the measurement itself: face width against eye spacing
    const a = S(g.a.sideL, k), c = S(g.a.sideR, k);
    ctx.strokeStyle = REAL; ctx.lineWidth = Math.max(1, 1.4 * u); ctx.setLineDash([4 * u, 4 * u]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.moveTo(g.irisL.x * k, g.irisL.y * k); ctx.lineTo(g.irisR.x * k, g.irisR.y * k); ctx.stroke(); ctx.setLineDash([]);
    if (compact) { tag(ctx, u, 8 * u, H - 14 * u, `EDEMA IDX ${num(L.edema)}`, REAL); return; }
    tag(ctx, u, (a[0] + c[0]) / 2, a[1] + 16 * u, 'FACE WIDTH', REAL, 'center', 9);
    tag(ctx, u, 10 * u, H - 62 * u, `FACIAL EDEMA INDEX ${num(L.edema)}`, REAL, 'left', 13);
    tag(ctx, u, 10 * u, H - 38 * u, `WIDTH ÷ EYE SPACING × 100 · relief ${num((zr / g.iod) * 63)} mm`, REAL);
    tag(ctx, u, 10 * u, H - 16 * u, 'SUB-MM VOLUME CHANGE NEEDS THE DEPTH CAMERA (SIM)', SIM, 'left', 9);
  },

  ocular(ctx, W, H, p, L, g, k, u, compact) {
    ctx.drawImage(p.canvas, 0, 0, W, H);
    if (!g) return;
    const pupil = L.pupil ?? 4;
    ctx.lineWidth = Math.max(1, 1.5 * u);
    for (const [poly, iris, ear, side] of [[g.eyeL, g.irisL, g.earL, -1], [g.eyeR, g.irisR, g.earR, 1]]) {
      ctx.strokeStyle = REAL; trace(ctx, poly, k); ctx.stroke();
      ctx.beginPath(); ctx.arc(iris.x * k, iris.y * k, iris.r * k, 0, TAU); ctx.stroke();
      ctx.strokeStyle = SIM; ctx.beginPath(); ctx.arc(iris.x * k, iris.y * k, iris.r * k * (pupil / 11.7), 0, TAU); ctx.stroke();
      // gaze vector
      ctx.strokeStyle = WARN;
      ctx.beginPath(); ctx.moveTo(iris.x * k, iris.y * k);
      ctx.lineTo((iris.x + ((L.gx || 0) * g.ex[0] + (L.gy || 0) * g.ey[0]) * g.iod * 5) * k, (iris.y + ((L.gx || 0) * g.ex[1] + (L.gy || 0) * g.ey[1]) * g.iod * 5) * k); ctx.stroke();
      if (!compact) tag(ctx, u, (iris.x + side * 0.42 * g.iod) * k, (iris.y - 0.34 * g.iod) * k, `EAR ${num(ear, 2)}`, REAL, side < 0 ? 'right' : 'left', 10);
    }
    if (L.closed) tag(ctx, u, g.a.eyeMid[0] * k, (g.a.eyeMid[1] - 0.6 * g.iod) * k, 'BLINK', WARN, 'center', 12);
    if (compact) { tag(ctx, u, 8 * u, H - 14 * u, `PERCLOS ${num(L.perclos, 1)}%  ⌀${num(pupil, 1)}mm`, REAL); return; }
    // magnified eye insets
    const bw = W * 0.29, bh = bw * 0.56, by = H - bh - 10 * u, cs = p.canvas.width / p.fw, sw = 0.82 * g.iod, shh = sw * 0.56;
    [[g.irisL, g.a.canthusL, g.a.outerL, 10 * u], [g.irisR, g.a.canthusR, g.a.outerR, W - bw - 10 * u]].forEach(([iris, inner, outer, bx], i) => {
      const cx = (inner[0] + outer[0]) / 2, cy = (inner[1] + outer[1]) / 2, z = bw / sw;
      ctx.drawImage(p.canvas, (cx - sw / 2) * cs, (cy - shh / 2) * cs, sw * cs, shh * cs, bx, by, bw, bh);
      ctx.strokeStyle = REAL; ctx.lineWidth = Math.max(1, 1.5 * u); ctx.strokeRect(bx, by, bw, bh);
      const ix = bx + (iris.x - cx + sw / 2) * z, iy = by + (iris.y - cy + shh / 2) * z;
      ctx.save(); ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
      ctx.beginPath(); ctx.arc(ix, iy, iris.r * z, 0, TAU); ctx.stroke();
      ctx.strokeStyle = SIM; ctx.beginPath(); ctx.arc(ix, iy, iris.r * z * (pupil / 11.7), 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(95,212,255,0.5)'; ctx.beginPath(); ctx.moveTo(ix - bw, iy); ctx.lineTo(ix + bw, iy); ctx.moveTo(ix, iy - bh); ctx.lineTo(ix, iy + bh); ctx.stroke();
      ctx.restore();
      tag(ctx, u, bx, by - 10 * u, `${i ? 'RIGHT' : 'LEFT'} EYE · PUPIL ${num(pupil, 1)} mm`, SIM, 'left', 9);
    });
    // eyelid trace between the insets
    const tx = bw + 20 * u, tw = W - 2 * bw - 40 * u, tr = L.earTrace;
    ctx.fillStyle = 'rgba(4,10,20,0.74)'; ctx.fillRect(tx, by, tw, bh);
    if (tr && tr.length > 2 && L.earRef) {
      ctx.strokeStyle = REAL; ctx.lineWidth = Math.max(1, 1.4 * u); ctx.beginPath();
      for (let i = 0; i < tr.length; i++) { const x = tx + (i / (tr.length - 1)) * tw, y = by + bh - 6 * u - clamp(tr[i] / (L.earRef * 1.15)) * (bh - 24 * u); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    }
    ctx.font = `600 ${Math.max(8, 9 * u)}px ${FONT}`; ctx.fillStyle = 'rgba(232,241,251,0.75)'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('EYELID OPENING', tx + 5 * u, by + 4 * u);
    ctx.textAlign = 'right'; ctx.fillStyle = REAL; ctx.fillText(`${L.blinks ?? 0} BLINKS`, tx + tw - 5 * u, by + 4 * u);
    tag(ctx, u, tx, by - 10 * u, `PERCLOS ${num(L.perclos, 1)}%  ·  ${num(L.blinkRate)} /min  ·  GAZE ${num(L.gazeStab)}%`, REAL, 'left', 9);
  },
};

function noFace(ctx, W, H, u, time) {
  const a = 0.55 + 0.35 * Math.sin(time * 4);
  brackets(ctx, W * 0.3, H * 0.16, W * 0.4, H * 0.62, 26 * u, `rgba(255,179,71,${a})`, Math.max(1.5, 2.5 * u));
  tag(ctx, u, W / 2, H * 0.9, 'ACQUIRING FACE LOCK…', WARN, 'center', 12);
}

/** Draw one sensor layer for a frame packet into a 4:3 canvas area of W×H CSS pixels. */
export function renderLayer(ctx, W, H, p, live, id, { compact = false, time = 0 } = {}) {
  const g = p.geo, k = W / p.fw, u = W / 640;
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  (DRAW[id] || DRAW.visible)(ctx, W, H, p, live || {}, g, k, u, compact, time);
  if (!g) noFace(ctx, W, H, u, time);
  ctx.restore();
}

/** Standby picture shown while no session is running. */
export function renderIdle(ctx, W, H, time, text = 'SENSOR ARRAY STANDBY') {
  const u = W / 640;
  ctx.fillStyle = '#060b14'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(95,212,255,0.07)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x < W; x += 32 * u) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 0; y < H; y += 32 * u) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  const cx = W / 2, cy = H * 0.46, r = H * 0.2;
  ctx.strokeStyle = 'rgba(95,212,255,0.35)'; ctx.lineWidth = Math.max(1, 1.5 * u);
  ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.74, r, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(95,212,255,0.8)';
  ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.74, r, 0, time * 1.2, time * 1.2 + 1.1); ctx.stroke();
  const sy = cy - r + ((time * 0.35) % 1) * 2 * r;
  ctx.fillStyle = 'rgba(95,212,255,0.35)'; ctx.fillRect(cx - r * 0.8, sy, r * 1.6, Math.max(1, 1.5 * u));
  ctx.font = `600 ${Math.max(9, 12 * u)}px ${FONT}`; ctx.fillStyle = 'rgba(160,190,225,0.8)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + r + 30 * u);
}
