// Synthetic crew feed: a procedurally drawn astronaut whose pulse, blinks, breathing, gaze and
// expression follow a scripted physiology. The picture goes through exactly the same analysis
// pipeline as a real camera, so the simulated feed doubles as an end-to-end test signal.
import { clamp, gauss, rng } from '../util.js';
import { ear6, finishGeo } from './geometry.js';

const FW = 640, FH = 480, A = 88;         // A = pixels per head unit (head half-width ≈ 1 unit)
const EX = 0.42, EY = -0.12, EW = 0.2, EH = 0.085, EZ = 0.3, RY = 1.32, MY = 0.66;
const TAU = Math.PI * 2;

function buildMesh() {
  const pts = [[0, 0]], edges = [], start = [0];
  const RINGS = 7;
  for (let i = 1; i <= RINGS; i++) {
    const n = 6 * i, s = pts.length;
    start.push(s);
    for (let j = 0; j < n; j++) {
      const th = (j / n) * TAU - Math.PI / 2, rho = i / RINGS;
      pts.push([rho * Math.cos(th), rho * Math.sin(th)]);
      edges.push(s + j, s + ((j + 1) % n));
      const pn = 6 * (i - 1);
      edges.push(s + j, pn ? start[i - 1] + (Math.round((j * (i - 1)) / i) % pn) : 0);
    }
  }
  return { pts, edges: new Uint16Array(edges) };
}

function makeBackground() {
  const c = document.createElement('canvas');
  c.width = FW; c.height = FH;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, FW, FH);
  g.addColorStop(0, '#141c2b'); g.addColorStop(0.5, '#1c2638'); g.addColorStop(1, '#0d131f');
  x.fillStyle = g; x.fillRect(0, 0, FW, FH);
  // wall panels
  x.strokeStyle = 'rgba(160,190,230,0.13)'; x.lineWidth = 2;
  for (const [px, py, pw, ph] of [[18, 20, 150, 200], [18, 236, 150, 226], [472, 20, 150, 130], [472, 166, 150, 150], [472, 332, 150, 130], [184, 20, 272, 56]]) {
    x.fillStyle = 'rgba(255,255,255,0.025)';
    x.beginPath(); x.roundRect(px, py, pw, ph, 10); x.fill(); x.stroke();
  }
  // porthole with Earth limb
  x.save();
  x.beginPath(); x.arc(92, 118, 58, 0, TAU); x.clip();
  x.fillStyle = '#02040a'; x.fillRect(30, 50, 130, 130);
  const e = x.createRadialGradient(60, 250, 120, 60, 250, 160);
  e.addColorStop(0, '#1f6fd6'); e.addColorStop(0.75, '#2d8cff'); e.addColorStop(0.93, '#9fd4ff'); e.addColorStop(1, 'rgba(120,190,255,0)');
  x.fillStyle = e; x.fillRect(30, 50, 130, 130);
  x.restore();
  x.strokeStyle = '#3a4860'; x.lineWidth = 7; x.beginPath(); x.arc(92, 118, 60, 0, TAU); x.stroke();
  x.strokeStyle = 'rgba(200,220,255,0.25)'; x.lineWidth = 1.5; x.beginPath(); x.arc(92, 118, 65, 0, TAU); x.stroke();
  // handrail, labels, equipment
  x.strokeStyle = '#c9a23a'; x.lineWidth = 6; x.lineCap = 'round';
  x.beginPath(); x.moveTo(488, 300); x.lineTo(606, 300); x.stroke();
  x.fillStyle = 'rgba(190,210,240,0.45)'; x.font = '600 11px Consolas, monospace';
  x.fillText('NODE 2 · STBD', 200, 52); x.fillText('MED-CAM 01', 372, 52); x.fillText('CHeCS', 488, 44); x.fillText('O2 / N2', 488, 190);
  x.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 4; i++) x.fillRect(488, 60 + i * 20, 118, 12);
  for (let i = 0; i < 5; i++) x.fillRect(488 + i * 24, 206, 16, 80);
  x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, 0, FW, FH);
  return c;
}

export class SynthFace {
  constructor(params, seed = 1) {
    this.p = { ...params };
    this.rand = rng(seed);
    this.fw = FW; this.fh = FH;
    this.mesh = buildMesh();
    this.bg = makeBackground();
    this.t = 0;
    this.beatStart = 0; this.ibi = this._ibi(); this.pulse = 0;
    this.lid = null; this.jawEv = null; this.closure = 0; this.jaw = 0;
    this.nextBlink = 0.6 + this.rand() * 1.5;
    this.nextSlow = this._slowGap() * (0.25 + this.rand() * 0.5);
    this.nextYawn = this._yawnGap() * (0.3 + this.rand() * 0.5);
    this.ph = [this.rand() * TAU, this.rand() * TAU, this.rand() * TAU, this.rand() * TAU];
    this.s = null;
  }
  _ibi() { return clamp(60 / this.p.hr + gauss(this.rand) * (this.p.rmssd / 1000 / Math.SQRT2), 0.3, 1.8); }
  _slowGap() { const perMin = (this.p.perclosExtra * 0.6) / 1.6; return perMin > 0.05 ? 60 / perMin : 1e9; }
  _yawnGap() { return this.p.yawnRate > 0.05 ? 600 / this.p.yawnRate : 1e9; }

  /** Advance to time t (seconds) and return the FaceGeo for this frame. */
  step(t) {
    const p = this.p, r = this.rand;
    this.t = t;
    while (t >= this.beatStart + this.ibi) { this.beatStart += this.ibi; this.ibi = this._ibi(); }
    const ph = (t - this.beatStart) / this.ibi;
    this.pulse = Math.sin(TAU * ph) + 0.35 * Math.sin(2 * TAU * ph - 0.6);

    // eyelids: ordinary blinks, plus slow closures when drowsy
    if (!this.lid) {
      if (t >= this.nextSlow) { this.lid = { t0: t, dur: 1.6 / 0.576 }; this.nextSlow = t + this._slowGap() * (0.7 + r() * 0.6); }
      else if (t >= this.nextBlink) { this.lid = { t0: t, dur: p.blinkDur / 0.674 }; }
    }
    if (this.lid) {
      const u = (t - this.lid.t0) / this.lid.dur;
      if (u >= 1) {
        // time spent in slow closures is not available for blinking; keep the scripted rate anyway
        const free = clamp(1 - (2.78 * 60) / this._slowGap() / 60, 0.4, 1);
        this.lid = null; this.closure = 0;
        this.nextBlink = t + Math.max(0.15, (60 / p.blinkRate) * free * (0.6 + r() * 0.8) - p.blinkDur / 0.674);
      }
      else this.closure = u < 0.3 ? u / 0.3 : u < 0.55 ? 1 : (1 - u) / 0.45;
    }
    // yawns
    if (!this.jawEv && t >= this.nextYawn) { this.jawEv = { t0: t }; this.nextYawn = t + this._yawnGap() * (0.7 + r() * 0.6); }
    if (this.jawEv) {
      const u = t - this.jawEv.t0;
      this.jaw = u < 1 ? u * 0.9 : u < 3 ? 0.9 : u < 4 ? (4 - u) * 0.9 : 0;
      if (u >= 4) this.jawEv = null;
    } else this.jaw = 0;

    // head pose: slow sway whose mean angular speed equals the scripted head-motion value
    const M = p.headMotion * (Math.PI / 2), w1 = TAU * 0.11, w2 = TAU * 0.07, w3 = TAU * 0.05;
    const yaw = ((0.5 * M) / w1) * Math.sin(w1 * t + this.ph[0]);
    const pitch = ((0.3 * M) / w2) * Math.sin(w2 * t + this.ph[1]);
    const roll = ((0.2 * M) / w3) * Math.sin(w3 * t + this.ph[2]);
    const breath = Math.sin((TAU * p.rr * t) / 60 + this.ph[3]);
    const cx = FW / 2 + 5 * Math.sin(0.19 * t + this.ph[1]);
    const cy = FH * 0.45 + A * 0.02 * breath;
    const gs = p.gazeSd / Math.SQRT2;
    const gx = 0.03 * Math.sin(0.37 * t) + gauss(r) * gs, gy = 0.02 * Math.sin(0.23 * t + 1) + gauss(r) * gs;

    const Y = (yaw * Math.PI) / 180, Pp = (pitch * Math.PI) / 180, Rr = (roll * Math.PI) / 180;
    const cY = Math.cos(Y), sY = Math.sin(Y), cP = Math.cos(Pp), sP = Math.sin(Pp), cR = Math.cos(Rr), sR = Math.sin(Rr);
    const G = (x, y, z) => {
      const x1 = x * cY + z * sY, z1 = -x * sY + z * cY, y1 = y * cP - z1 * sP;
      return [cx + (x1 * cR - y1 * sR) * A, cy + (x1 * sR + y1 * cR) * A];
    };
    const W = p.halfWidth;
    const h = EH * (1 - 0.92 * this.closure);
    const eye = (sx) => {
      const top = [], bot = [];
      for (let k = 0; k <= 8; k++) {
        const u = -1 + k / 4, x = sx * EX + u * EW, dy = h * (1 - u * u);
        top.push(G(x, EY - dy, EZ)); bot.push(G(x, EY + dy, EZ));
      }
      const poly = [...top, ...bot.reverse().slice(1, -1)];
      const q = (u, s) => G(sx * EX + u * EW, EY + s * h * (1 - u * u), EZ);
      const outer = q(sx, 0), inner = q(-sx, 0);
      return { poly, outer, inner, ear: ear6(q(-1, 0), q(-0.5, -1), q(0.5, -1), q(1, 0), q(0.5, 1), q(-0.5, 1)) };
    };
    const eL = eye(-1), eR = eye(1);
    const iris = (sx) => { const c = G(sx * EX + gx * 2 * EW, EY + gy * 2 * EW, EZ); return { x: c[0], y: c[1], r: 0.088 * A }; };
    const smile = p.smile, mouthY = (x) => MY - 0.07 * smile * (x / 0.3) ** 2;
    const lipsO = [], lipsI = [], up = [], lo = [], upI = [], loI = [];
    for (let k = 0; k <= 10; k++) {
      const x = -0.3 + 0.06 * k, e = 1 - (x / 0.3) ** 2, y0 = mouthY(x) + (x > 0 ? p.droop * (x / 0.3) : 0);
      up.push(G(x, y0 - 0.05 * e, 0.4)); lo.push(G(x, y0 + (0.065 + this.jaw * 0.36) * e, 0.4));
      upI.push(G(x, y0 - 0.004 * e, 0.4)); loI.push(G(x, y0 + (0.004 + this.jaw * 0.36) * e, 0.4));
    }
    lipsO.push(...up, ...lo.reverse().slice(1, -1)); lipsI.push(...upI, ...loI.reverse().slice(1, -1));
    const browY = -0.36 + 0.05 * p.tension;
    // u < 0 is the inner end of the brow; tension pulls it down
    const brow = (sx) => [-0.24, -0.12, 0, 0.12, 0.22].map((u) => G(sx * (EX + u), browY - 0.05 * (1 - (u / 0.24) ** 2) + (u < 0 ? 0.05 * p.tension * Math.abs(u / 0.24) : 0), 0.32));
    const oval = [];
    for (let k = 0; k < 36; k++) { const th = (k / 36) * TAU - Math.PI / 2; oval.push(G(W * 1.003 * Math.cos(th), RY * Math.sin(th), 0)); }
    const n = this.mesh.pts.length, pts = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const [ux, uy] = this.mesh.pts[i], x = ux * W, y = uy * RY, rho2 = ux * ux + uy * uy;
      const z = 0.55 * Math.sqrt(Math.max(0, 1 - rho2)) + 0.3 * Math.exp(-(x * x) / 0.02 - ((y - 0.2) ** 2) / 0.06);
      const q = G(x, y, z);
      pts[i * 3] = q[0]; pts[i * 3 + 1] = q[1]; pts[i * 3 + 2] = -(-x * sY + z * cY) * A;
    }
    const bn = () => gauss(r) * 0.015;
    const geo = finishGeo({
      fw: FW, fh: FH, pts, edges: this.mesh.edges,
      oval, eyeL: eL.poly, eyeR: eR.poly, lipsO, lipsI, browLine: [brow(-1), brow(1)],
      irisL: iris(-1), irisR: iris(1), earL: eL.ear, earR: eR.ear,
      a: {
        outerL: eL.outer, canthusL: eL.inner, canthusR: eR.inner, outerR: eR.outer,
        noseTip: G(0, 0.3, 0.62), noseBridge: G(0, -0.12, 0.42), glabella: G(0, -0.3, 0.4), top: G(0, -RY, 0), chin: G(0, RY, 0.05),
        mouthL: G(-0.3, mouthY(-0.3), 0.36), mouthR: G(0.3, mouthY(0.3) + p.droop, 0.36),
        lipTop: G(0, MY - 0.004, 0.4), lipBot: G(0, MY + 0.004 + this.jaw * 0.36, 0.4),
        sideL: G(-W, 0.1, 0), sideR: G(W, 0.1, 0), browL: G(-EX, browY - 0.05, 0.32), browR: G(EX, browY - 0.05, 0.32),
      },
      blend: {
        smile: Math.max(0, smile + bn()), frown: Math.max(0, -smile + bn()), browDown: clamp(p.tension + bn()), browUp: 0,
        jawOpen: this.jaw, mouthPress: clamp(p.tension + bn()), squint: clamp(p.tension + bn()),
      },
      pose: { yaw, pitch, roll },
    });
    this.s = { cx, cy, roll: Rr, breath, G, W, geo, cY };
    return geo;
  }

  /** Paint the current frame (call after step). */
  draw(ctx) {
    const p = this.p, s = this.s, g = s.geo, t = this.t;
    const skin = (k, add = [0, 0, 0]) => `rgb(${clamp(p.skin[0] * k + add[0], 0, 255) | 0},${clamp(p.skin[1] * k + add[1], 0, 255) | 0},${clamp(p.skin[2] * k + add[2], 0, 255) | 0})`;
    const path = (pts, close = true) => { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); if (close) ctx.closePath(); };
    ctx.drawImage(this.bg, 0, 0);
    // status LEDs
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = Math.sin(t * (1.3 + i * 0.7) + i) > 0.2 ? (i === 2 ? '#ffb347' : '#46e6a0') : '#1b2a3a';
      ctx.beginPath(); ctx.arc(498 + i * 14, 150, 3, 0, TAU); ctx.fill();
    }
    // torso
    const tx = FW / 2 + (s.cx - FW / 2) * 0.5, sh = s.cy + 1.74 * A - s.breath * 2.5;
    const sg = ctx.createLinearGradient(0, sh, 0, FH);
    sg.addColorStop(0, p.suit); sg.addColorStop(1, '#0c1830');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(tx - 2.5 * A, FH); ctx.bezierCurveTo(tx - 2.4 * A, sh + 0.6 * A, tx - 1.6 * A, sh + 0.1 * A, tx - 0.55 * A, sh);
    ctx.lineTo(tx + 0.55 * A, sh); ctx.bezierCurveTo(tx + 1.6 * A, sh + 0.1 * A, tx + 2.4 * A, sh + 0.6 * A, tx + 2.5 * A, FH);
    ctx.closePath(); ctx.fill();
    // neck
    ctx.fillStyle = skin(0.7);
    ctx.beginPath(); ctx.roundRect(tx - 0.4 * A, s.cy + 0.85 * A, 0.8 * A, 1.05 * A, 14); ctx.fill();
    ctx.strokeStyle = '#c6d0de'; ctx.lineWidth = 0.08 * A;
    ctx.beginPath(); ctx.ellipse(tx, sh + 0.06 * A, 0.6 * A, 0.17 * A, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#d9e2ee'; ctx.beginPath(); ctx.arc(tx + 1.15 * A, sh + 0.75 * A, 0.2 * A, 0, TAU); ctx.fill();
    ctx.fillStyle = '#b3272d'; ctx.beginPath(); ctx.arc(tx + 1.15 * A, sh + 0.75 * A, 0.12 * A, 0, TAU); ctx.fill();
    // hair behind, ears
    const W = s.W * 1.003 * A, top = g.a.top;
    ctx.fillStyle = p.hair;
    ctx.beginPath(); ctx.ellipse(s.cx + (top[0] - s.cx) * 0.12, s.cy - 0.14 * A, W + 0.07 * A, RY * A, s.roll, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = skin(0.8);
    for (const sx of [-1, 1]) { const e = s.G(sx * (s.W + 0.03), 0.02, -0.3); ctx.beginPath(); ctx.ellipse(e[0], e[1], 0.1 * A, 0.2 * A, s.roll, 0, TAU); ctx.fill(); }
    // head: the pulse moves the shading gradient, which shifts green more than red and blue —
    // the same chromatic signature a real blood-volume pulse leaves in skin
    const k = 1 + 0.075 * this.pulse * 0.6 + 0.01 * Math.sin(t * 0.7);
    const fl = [20 * p.flush, -5 * p.flush, -6 * p.flush];
    const hg = ctx.createRadialGradient(s.cx - 0.22 * A, s.cy - 0.4 * A, 0.1 * A, s.cx, s.cy, 1.5 * A * k);
    hg.addColorStop(0, `rgb(${clamp(p.skin[0] * 1.03 + fl[0], 0, 255) | 0},${clamp(p.skin[1] * 1.1 + fl[1], 0, 255) | 0},${clamp(p.skin[2] * 1.05 + fl[2], 0, 255) | 0})`);
    hg.addColorStop(1, `rgb(${(p.skin[0] * 0.82 + fl[0]) | 0},${(p.skin[1] * 0.74 + fl[1]) | 0},${(p.skin[2] * 0.79 + fl[2]) | 0})`);
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.ellipse(s.cx, s.cy, W, RY * A, s.roll, 0, TAU); ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = p.hair;
    ctx.beginPath(); ctx.ellipse(top[0], top[1], W * 0.98, 0.3 * A, s.roll, 0, TAU); ctx.fill();
    ctx.restore();
    // cheeks
    for (const c of [g.a.cheekL, g.a.cheekR]) {
      const cg = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], 0.3 * A);
      cg.addColorStop(0, `rgba(200,70,70,${0.1 + 0.16 * p.flush})`); cg.addColorStop(1, 'rgba(200,70,70,0)');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(c[0], c[1], 0.3 * A, 0, TAU); ctx.fill();
    }
    // eyes
    for (const [poly, iris] of [[g.eyeL, g.irisL], [g.eyeR, g.irisR]]) {
      if (p.shadow > 0.05) {
        const c = poly[4];
        ctx.fillStyle = `rgba(70,40,80,${0.22 * p.shadow})`;
        ctx.beginPath(); ctx.ellipse(c[0], c[1] + 0.2 * A, 0.22 * A, 0.09 * A, s.roll, 0, TAU); ctx.fill();
      }
      path(poly); ctx.fillStyle = '#f3f0ea'; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#4a3020'; ctx.beginPath(); ctx.arc(iris.x, iris.y, iris.r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#0a0706'; ctx.beginPath(); ctx.arc(iris.x, iris.y, iris.r * 0.45, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(iris.x - iris.r * 0.3, iris.y - iris.r * 0.35, iris.r * 0.16, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = skin(0.42); ctx.lineWidth = 0.028 * A; ctx.lineJoin = 'round';
      path(poly.slice(0, 9), false); ctx.stroke();
    }
    // brows
    ctx.strokeStyle = p.hair; ctx.lineWidth = 0.06 * A; ctx.lineCap = 'round';
    for (const b of g.browLine) { path(b, false); ctx.stroke(); }
    // nose
    const nb = s.G(0.05, -0.08, 0.42), nm = s.G(0.11, 0.2, 0.52), nt = s.G(0.02, 0.34, 0.6);
    ctx.strokeStyle = skin(0.62); ctx.lineWidth = 0.022 * A;
    ctx.beginPath(); ctx.moveTo(nb[0], nb[1]); ctx.quadraticCurveTo(nm[0], nm[1], nt[0], nt[1]); ctx.stroke();
    ctx.fillStyle = skin(0.5);
    for (const sx of [-1, 1]) { const q = s.G(sx * 0.085, 0.345, 0.52); ctx.beginPath(); ctx.ellipse(q[0], q[1], 0.03 * A, 0.016 * A, 0, 0, TAU); ctx.fill(); }
    // mouth
    path(g.lipsO); ctx.fillStyle = `rgb(${(p.skin[0] * 0.8) | 0},${(p.skin[1] * 0.5) | 0},${(p.skin[2] * 0.52) | 0})`; ctx.fill();
    path(g.lipsI);
    if (this.jaw > 0.04) { ctx.fillStyle = '#2a0e10'; ctx.fill(); } else { ctx.strokeStyle = skin(0.38); ctx.lineWidth = 0.015 * A; ctx.stroke(); }
  }
}
