// Animated backdrop for the start screen: stars, the limb of the Earth turning below, and the
// space station crossing the sky. Purely decorative; it pauses when the tab is hidden.
import { fitCanvas, h, rng } from '../util.js';

const TAU = Math.PI * 2;

function drawStation(ctx, x, y, size, angle) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle); ctx.scale(size / 100, size / 100);
  // solar arrays: four pairs along the truss
  for (const tx of [-44, -30, 30, 44]) {
    for (const s of [-1, 1]) {
      const g = ctx.createLinearGradient(0, s * 4, 0, s * 30);
      g.addColorStop(0, '#d9a441'); g.addColorStop(1, '#8a5a1c');
      ctx.fillStyle = g; ctx.fillRect(tx - 5, s > 0 ? 4 : -30, 10, 26);
      ctx.strokeStyle = 'rgba(40,25,5,0.6)'; ctx.lineWidth = 0.6;
      for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.moveTo(tx - 5, s * (4 + k * 5.2)); ctx.lineTo(tx + 5, s * (4 + k * 5.2)); ctx.stroke(); }
    }
  }
  // truss, radiators, pressurised modules
  ctx.fillStyle = '#aeb9c7'; ctx.fillRect(-50, -1.6, 100, 3.2);
  ctx.fillStyle = '#e9eef5'; ctx.fillRect(-18, -14, 5, 12); ctx.fillRect(13, -14, 5, 12);
  ctx.fillStyle = '#d5dce6';
  ctx.beginPath(); ctx.roundRect(-4, -20, 8, 40, 3); ctx.fill();
  ctx.beginPath(); ctx.roundRect(-13, 6, 26, 6, 3); ctx.fill();
  ctx.beginPath(); ctx.roundRect(-9, -16, 18, 5, 2.5); ctx.fill();
  ctx.fillStyle = '#8f9bab'; ctx.fillRect(-2, 20, 4, 6);
  ctx.restore();
}

export function createSpaceBackdrop() {
  const canvas = h('canvas.space', { 'aria-hidden': 'true' });
  const r = rng(2026);
  const stars = Array.from({ length: 260 }, () => ({ x: r(), y: r() * 0.9, s: 0.4 + r() * 1.3, p: r() * TAU, f: 0.4 + r() * 1.6, c: r() < 0.15 ? '255,225,190' : r() < 0.3 ? '185,210,255' : '255,255,255' }));
  const clouds = Array.from({ length: 34 }, () => ({ a: r() * TAU, d: 0.9 + r() * 0.095, w: 0.02 + r() * 0.06, h: 0.004 + r() * 0.012, o: 0.1 + r() * 0.22 }));
  let alive = true;
  const t0 = performance.now();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const loop = (now) => {
    if (!alive) return;
    requestAnimationFrame(loop);
    if (!canvas.isConnected || document.hidden) return;
    const { ctx, w: W, h: H } = fitCanvas(canvas, 1.5);
    const t = reduce ? 12 : Math.max(0, (now - t0) / 1000);
    ctx.clearRect(0, 0, W, H);

    for (const s of stars) {
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(s.p + t * s.f));
      ctx.fillStyle = `rgba(${s.c},${(a * 0.85).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.s, 0, TAU); ctx.fill();
    }

    // Earth: a huge disc whose top edge arcs across the bottom of the screen
    const R = Math.max(W * 0.95, 900), cx = W * 0.5, cy = H + R - H * 0.17;
    const glow = ctx.createRadialGradient(cx, cy, R * 0.985, cx, cy, R * 1.06);
    glow.addColorStop(0, 'rgba(90,170,255,0.55)'); glow.addColorStop(0.35, 'rgba(70,140,255,0.16)'); glow.addColorStop(1, 'rgba(70,140,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 1.06, 0, TAU); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
    const body = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.9, R * 0.05, cx, cy, R);
    body.addColorStop(0, '#2f7fe0'); body.addColorStop(0.5, '#14427f'); body.addColorStop(1, '#061a36');
    ctx.fillStyle = body; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    // cloud bands drifting with the planet's rotation
    const rot = t * 0.012;
    for (const c of clouds) {
      const a = -Math.PI / 2 + ((c.a + rot) % 1.2) - 0.6; // keep them on the visible cap
      const px = cx + Math.cos(a) * R * c.d, py = cy + Math.sin(a) * R * c.d;
      ctx.fillStyle = `rgba(235,245,255,${c.o})`;
      ctx.beginPath(); ctx.ellipse(px, py, R * c.w, R * c.h, a + Math.PI / 2, 0, TAU); ctx.fill();
    }
    // night side creeping in from the right
    const night = ctx.createLinearGradient(cx - R * 0.1, 0, cx + R * 0.75, 0);
    night.addColorStop(0, 'rgba(2,6,14,0)'); night.addColorStop(1, 'rgba(2,6,14,0.82)');
    ctx.fillStyle = night; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    ctx.restore();
    ctx.strokeStyle = 'rgba(150,210,255,0.55)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();

    // the station: one pass every 46 s along a shallow arc, with a short light trail
    const u = ((t + 9) % 46) / 46, pos = (v) => [-0.12 * W + v * 1.24 * W, H * 0.3 - Math.sin(v * Math.PI) * H * 0.17 + v * H * 0.1];
    const [sx, sy] = pos(u), [qx, qy] = pos(u + 0.004);
    const trail = ctx.createLinearGradient(sx - 150, sy, sx, sy);
    trail.addColorStop(0, 'rgba(160,215,255,0)'); trail.addColorStop(1, 'rgba(160,215,255,0.3)');
    ctx.strokeStyle = trail; ctx.lineWidth = 1.2;
    ctx.beginPath(); const [bx, by] = pos(u - 0.09); ctx.moveTo(bx, by); ctx.quadraticCurveTo(...pos(u - 0.045), sx, sy); ctx.stroke();
    const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, 60);
    halo.addColorStop(0, 'rgba(170,220,255,0.22)'); halo.addColorStop(1, 'rgba(170,220,255,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(sx, sy, 60, 0, TAU); ctx.fill();
    drawStation(ctx, sx, sy, Math.max(64, W * 0.055), Math.atan2(qy - sy, qx - sx) + 0.35);
  };
  requestAnimationFrame(loop);
  return { el: canvas, destroy() { alive = false; } };
}
