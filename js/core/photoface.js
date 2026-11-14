// Simulated crew feed built on a portrait photo. The face tracker finds the landmarks in the
// still image once; after that the picture is brought to life by the same scripted physiology
// that drives the drawn model: head sway, breathing, eyelids that really close, and a pulse
// that tints the skin so the rPPG pipeline can measure it from the pixels.
//
// A still photo cannot change its facial geometry, so the few quantities a scenario needs to
// control (face width for edema, mouth droop for asymmetry, expression) are applied to the
// landmark anchors numerically. Everything from this feed is, and is labelled as, simulated.
import { clamp, gauss } from '../util.js';
import { geoFromLandmarks } from './geometry.js';
import { SynthFace } from './synthface.js';
import { loadTracker } from './tracker.js';

const FW = 640, FH = 480, TAU = Math.PI * 2;
const OVERSCAN = 1.06;   // drawn slightly enlarged so sway never exposes the frame edge
const TARGET_IOD = 74;   // eye spacing in frame pixels after cropping

// Eyelid landmark rings. lower[i] sits under upper[6 - i]; from/to are the corners the upper lid spans.
const LIDS = [
  { lower: [7, 163, 144, 145, 153, 154, 155], upper: [173, 157, 158, 159, 160, 161, 246], from: 133, to: 33, iris: 468 },
  { lower: [382, 381, 380, 374, 373, 390, 249], upper: [466, 388, 387, 386, 385, 384, 398], from: 263, to: 362, iris: 473 },
];

function loadImage(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('portrait not found: ' + url));
    img.src = url;
  });
}

export class PhotoFace extends SynthFace {
  /** Load the portrait, locate the face, and return a ready feed. Rejects if no face is found. */
  static async create(url, params, seed) {
    const [img, tracker] = await Promise.all([loadImage(url), loadTracker()]);
    const W = img.naturalWidth, H = img.naturalHeight;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.getContext('2d').drawImage(img, 0, 0);
    let res = null;
    for (let i = 0; i < 4 && !res; i++) res = tracker.detect(c, performance.now()); // video mode may need a frame to lock on
    if (!res) throw new Error('no face found in portrait');
    const lm = res.landmarks, L = lm[468], R = lm[473];
    const iod = Math.hypot((R.x - L.x) * W, (R.y - L.y) * H);
    // 4:3 crop that puts the eyes at the same scale and height as the drawn model
    let cw = Math.min(W, (iod * FW) / TARGET_IOD), ch = cw * 0.75;
    if (ch > H) { ch = H; cw = ch / 0.75; }
    const x0 = clamp(((L.x + R.x) / 2) * W - cw / 2, 0, W - cw), y0 = clamp(((L.y + R.y) / 2) * H - ch * 0.4, 0, H - ch);
    const base = new Float32Array(lm.length * 3);
    for (let i = 0; i < lm.length; i++) {
      base[i * 3] = ((lm[i].x * W - x0) / cw) * FW; base[i * 3 + 1] = ((lm[i].y * H - y0) / ch) * FH; base[i * 3 + 2] = ((lm[i].z * W) / cw) * FW;
    }
    return new PhotoFace(img, { x0, y0, cw, ch }, base, tracker.edges, params, seed);
  }

  constructor(img, crop, base, edges, params, seed) {
    super(params, seed);
    this.img = img; this.crop = crop; this.base = base; this.edges = edges;
    const P = (i) => [base[i * 3], base[i * 3 + 1]];
    const l = P(468), r = P(473);
    this.iod0 = Math.hypot(r[0] - l[0], r[1] - l[1]);
    this.c0 = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2 + 0.5 * this.iod0];
    this.colors = null; this.tf = null; this.lids = [];
  }

  step(t) {
    const p = this.p, r = this.rand, m = this._advance(t), b = this.base, n = b.length / 3;
    const roll = (m.roll * Math.PI) / 180, sc = OVERSCAN * (1 + 0.004 * m.breath), cos = Math.cos(roll) * sc, sin = Math.sin(roll) * sc;
    const dx = m.yaw * 0.9 + 3 * Math.sin(0.19 * t), dy = m.pitch * 0.7 + 0.024 * this.iod0 * m.breath, c = this.c0;
    this.tf = { roll, sc, dx, dy };
    const T = (x, y) => [c[0] + (x - c[0]) * cos - (y - c[1]) * sin + dx, c[1] + (x - c[0]) * sin + (y - c[1]) * cos + dy];

    const q = new Float32Array(b); // this frame's landmarks, still in the photo's own pose
    const close = 0.92 * this.closure;
    this.lids = LIDS.map((e) => {
      const orig = e.upper.map((i) => T(b[i * 3], b[i * 3 + 1])), moved = [];
      e.upper.forEach((u, k) => {
        const lo = e.lower[6 - k];
        q[u * 3] += (b[lo * 3] - b[u * 3]) * close; q[u * 3 + 1] += (b[lo * 3 + 1] - b[u * 3 + 1]) * close;
        moved.push(T(q[u * 3], q[u * 3 + 1]));
      });
      // eyes cannot move in a photo; the gaze jitter of the script is applied to the iris landmarks only
      const w = Math.hypot(b[e.from * 3] - b[e.to * 3], b[e.from * 3 + 1] - b[e.to * 3 + 1]);
      for (let k = 0; k < 5; k++) { q[(e.iris + k) * 3] += m.gx * w; q[(e.iris + k) * 3 + 1] += m.gy * w; }
      return { poly: [T(b[e.from * 3], b[e.from * 3 + 1]), ...orig, T(b[e.to * 3], b[e.to * 3 + 1]), ...moved.slice().reverse()], lash: moved, orig };
    });
    const lm = new Array(n);
    for (let i = 0; i < n; i++) { const [x, y] = T(q[i * 3], q[i * 3 + 1]); lm[i] = { x: x / FW, y: y / FH, z: (q[i * 3 + 2] * sc) / FW }; }
    const g = geoFromLandmarks(lm, null, FW, FH, this.edges);

    // scripted quantities a still image cannot express
    const a = g.a, dot = (u, v) => u[0] * v[0] + u[1] * v[1], along = (pt, v, d) => [pt[0] + v[0] * d, pt[1] + v[1] * d];
    g.pose = { yaw: m.yaw, pitch: m.pitch, roll: m.roll };
    const bn = () => gauss(r) * 0.015;
    g.blend = { smile: Math.max(0, p.smile + bn()), frown: Math.max(0, -p.smile + bn()), browDown: clamp(p.tension + bn()), browUp: 0, jawOpen: this.jaw, mouthPress: clamp(p.tension + bn()), squint: clamp(p.tension + bn()) };
    if (this.jaw > 0) g.mar = Math.max(g.mar, this.jaw * 0.6);
    const mid = [(a.sideL[0] + a.sideR[0]) / 2, (a.sideL[1] + a.sideR[1]) / 2], half = (((p.halfWidth * 200) / 0.84 / 100) * g.iod) / 2;
    a.sideL = along(mid, g.ex, -half); a.sideR = along(mid, g.ex, half);
    const iL = [g.irisL.x, g.irisL.y], iR = [g.irisR.x, g.irisR.y], em = a.eyeMid;
    a.browR = along(a.browR, g.ey, dot([a.browL[0] - iL[0], a.browL[1] - iL[1]], g.ey) - dot([a.browR[0] - iR[0], a.browR[1] - iR[1]], g.ey));
    const lid = Math.abs(g.earL - g.earR) / Math.max(g.earL, g.earR, 0.1);
    const droop = Math.max(0, ((p.droop * 60) / 0.84 / 100 - 0.03 * lid) / 0.6) * g.iod;
    a.mouthR = along(a.mouthR, g.ey, dot([a.mouthL[0] - em[0], a.mouthL[1] - em[1]], g.ey) + droop - dot([a.mouthR[0] - em[0], a.mouthR[1] - em[1]], g.ey));
    this.s = { geo: g };
    return g;
  }

  draw(ctx) {
    const p = this.p, g = this.s.geo, { roll, sc, dx, dy } = this.tf, c = this.c0, k = g.iod / TARGET_IOD;
    ctx.fillStyle = '#0b111b'; ctx.fillRect(0, 0, FW, FH);
    ctx.save();
    ctx.translate(c[0] + dx, c[1] + dy); ctx.rotate(roll); ctx.scale(sc, sc); ctx.translate(-c[0], -c[1]);
    ctx.drawImage(this.img, this.crop.x0, this.crop.y0, this.crop.cw, this.crop.ch, 0, 0, FW, FH);
    ctx.restore();

    if (!this.colors) {
      const avg = (x, y, w, hh) => {
        const d = ctx.getImageData(clamp(Math.round(x), 0, FW - w), clamp(Math.round(y), 0, FH - hh), w, hh).data;
        let r = 0, gg = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
        const n = d.length / 4;
        return [r / n, gg / n, b / n];
      };
      const f = g.roi.forehead;
      // eyelid colour: the skin just above each upper lid
      this.colors = { skin: avg(f.x, f.y, Math.round(f.w), Math.round(f.h)), lids: this.lids.map((l) => { const u = l.orig[3]; return avg(u[0] - 4, u[1] - 0.16 * g.iod - 3, 8, 6); }) };
    }
    const skin = this.colors.skin, path = (pts) => { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); };

    // pulse: a soft green-weighted tint whose reach breathes with every heartbeat. Moving the
    // gradient (not its opacity) changes the mean skin colour smoothly, like real blood volume does.
    ctx.save();
    path(g.oval); ctx.clip();
    const n = g.a.noseTip, R = 2.5 * g.iod * (1 + 0.13 * (this.pulse / 1.3));
    const pg = ctx.createRadialGradient(n[0], n[1], 0, n[0], n[1], R);
    pg.addColorStop(0, `rgba(${skin[0] | 0},255,${skin[2] | 0},0.1)`); pg.addColorStop(1, `rgba(${skin[0] | 0},255,${skin[2] | 0},0)`);
    ctx.fillStyle = pg; ctx.fillRect(g.box.x - 20, g.box.y - 20, g.box.w + 40, g.box.h + 40);
    if (p.flush > 0.02) { ctx.fillStyle = `rgba(255,70,50,${0.09 * p.flush})`; ctx.fillRect(g.box.x - 20, g.box.y - 20, g.box.w + 40, g.box.h + 40); }
    if (p.shadow > 0.05) {
      for (const l of this.lids) {
        const u = l.orig[3], y = u[1] + 0.3 * g.iod, sg = ctx.createRadialGradient(u[0], y, 0, u[0], y, 0.26 * g.iod);
        sg.addColorStop(0, `rgba(50,25,60,${0.3 * p.shadow})`); sg.addColorStop(1, 'rgba(50,25,60,0)');
        ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(u[0], y, 0.26 * g.iod, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();

    // eyelids
    if (this.closure > 0.02) {
      this.lids.forEach((l, i) => {
        const col = this.colors.lids[i];
        path(l.poly); ctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`; ctx.fill();
        ctx.strokeStyle = 'rgba(25,14,10,0.85)'; ctx.lineWidth = 1.8 * k; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.beginPath(); l.lash.forEach((q, j) => (j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
      });
    }
  }
}
