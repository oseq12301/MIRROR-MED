// Canvas charts: sparkline, trend chart with baseline band, live scope, spectrum, ring gauge.
import { clamp, fitCanvas, fmt, h, svg } from '../util.js';
import { STATUS } from '../data/metrics.js';

const FONT = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Tiny inline trend. values may contain nulls. */
export function sparkline(values, { color = '#5fd4ff', w = 96, hh = 26, band = null } = {}) {
  const c = h('canvas.spark', { style: { width: w + 'px', height: hh + 'px' } });
  requestAnimationFrame(() => {
    const { ctx, w: W, h: H } = fitCanvas(c);
    const vs = values.filter((v) => v != null && !Number.isNaN(v));
    if (vs.length < 2) return;
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (band) { lo = Math.min(lo, band[0]); hi = Math.max(hi, band[1]); }
    const pad = (hi - lo) * 0.15 || 1; lo -= pad; hi += pad;
    const X = (i) => 2 + (i / (values.length - 1)) * (W - 6), Y = (v) => H - 3 - ((v - lo) / (hi - lo)) * (H - 6);
    if (band) { ctx.fillStyle = 'rgba(95,212,255,0.1)'; ctx.fillRect(0, Y(band[1]), W, Y(band[0]) - Y(band[1])); }
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.beginPath();
    let started = false;
    values.forEach((v, i) => { if (v == null || Number.isNaN(v)) return; started ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)); started = true; });
    ctx.stroke();
    const last = vs[vs.length - 1];
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(X(values.length - 1), Y(last), 2.5, 0, Math.PI * 2); ctx.fill();
  });
  return c;
}

/**
 * Trend chart over mission days.
 * @param points [{day, v, status, q}]  @param opts {unit, dec, base:{mean,sd}, bands, title}
 */
export function trendChart(points, opts = {}) {
  const tip = h('div.chart-tip');
  const c = h('canvas');
  const wrap = h('div.chart', { style: { height: (opts.height || 220) + 'px' } }, c, tip);
  const draw = () => {
    const { ctx, w: W, h: H } = fitCanvas(c);
    ctx.clearRect(0, 0, W, H);
    const pts = points.filter((p) => p.v != null);
    if (pts.length < 1) { ctx.fillStyle = css('--muted'); ctx.font = `12px ${FONT}`; ctx.fillText('No data yet', 12, 24); return; }
    const L = 46, R = 12, T = 12, B = 24;
    let lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v));
    const base = opts.base;
    if (base) { lo = Math.min(lo, base.mean - 2.6 * base.sd); hi = Math.max(hi, base.mean + 2.6 * base.sd); }
    const n = opts.bands?.n;
    if (n) { if (n[0] != null && n[0] > lo - (hi - lo)) lo = Math.min(lo, n[0]); if (n[1] != null && n[1] < hi + (hi - lo)) hi = Math.max(hi, n[1]); }
    const pad = (hi - lo) * 0.1 || 1; lo -= pad; hi += pad;
    const d0 = points[0].day, d1 = points[points.length - 1].day;
    const X = (d) => L + ((d - d0) / (d1 - d0 || 1)) * (W - L - R), Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    // reference range and personal baseline band
    if (n) {
      ctx.fillStyle = 'rgba(61,220,151,0.05)';
      const y1 = n[1] != null ? Y(n[1]) : T, y0 = n[0] != null ? Y(n[0]) : H - B;
      ctx.fillRect(L, Math.max(T, y1), W - L - R, Math.min(H - B, y0) - Math.max(T, y1));
      ctx.strokeStyle = 'rgba(61,220,151,0.35)'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1;
      for (const v of n) if (v != null && v > lo && v < hi) { ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(W - R, Y(v)); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    if (base) {
      ctx.fillStyle = 'rgba(95,212,255,0.11)';
      ctx.fillRect(L, Y(base.mean + 2 * base.sd), W - L - R, Y(base.mean - 2 * base.sd) - Y(base.mean + 2 * base.sd));
      ctx.strokeStyle = 'rgba(95,212,255,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, Y(base.mean)); ctx.lineTo(W - R, Y(base.mean)); ctx.stroke();
    }
    // axes
    ctx.font = `10px ${FONT}`; ctx.fillStyle = css('--muted'); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i <= 4; i++) {
      const v = lo + ((hi - lo) * i) / 4;
      ctx.fillText(fmt(v, opts.dec ?? 0), L - 6, Y(v));
      ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(W - R, Y(v)); ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const stepD = Math.max(1, Math.ceil((d1 - d0) / 8));
    for (let d = d0; d <= d1; d += stepD) ctx.fillText('MD ' + d, X(d), H - B + 7);
    // series
    ctx.strokeStyle = '#9fb6d3'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.day), Y(p.v)) : ctx.moveTo(X(p.day), Y(p.v))));
    ctx.stroke();
    pts.forEach((p, i) => {
      const last = i === pts.length - 1;
      ctx.fillStyle = STATUS[p.status]?.hex || '#9fb6d3';
      ctx.beginPath(); ctx.arc(X(p.day), Y(p.v), last ? 5 : 3, 0, Math.PI * 2); ctx.fill();
      if (last) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    });
    c._hit = pts.map((p) => ({ x: X(p.day), y: Y(p.v), p }));
  };
  c.addEventListener('mousemove', (e) => {
    const r = c.getBoundingClientRect(), x = e.clientX - r.left;
    const best = (c._hit || []).reduce((a, b) => (!a || Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a), null);
    if (!best) return;
    tip.style.display = 'block';
    tip.style.left = clamp(best.x + 10, 0, r.width - 150) + 'px'; tip.style.top = Math.max(0, best.y - 44) + 'px';
    tip.textContent = `MD ${best.p.day} · ${fmt(best.p.v, opts.dec ?? 0)} ${opts.unit || ''} · ${STATUS[best.p.status]?.label || ''}`;
  });
  c.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
  requestAnimationFrame(draw);
  const ro = new ResizeObserver(draw);
  ro.observe(wrap);
  wrap._destroy = () => ro.disconnect();
  return wrap;
}

/** Rolling waveform (values around ±1). Call the returned draw(values) every frame. */
export function scope(canvas, { color = '#3ddc97', range = 1.6, fill = true } = {}) {
  return (values) => {
    const { ctx, w: W, h: H } = fitCanvas(canvas);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x < W; x += 24) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
    if (!values || values.length < 2) return;
    const Y = (v) => H / 2 - (clamp(v, -range, range) / range) * (H / 2 - 4);
    ctx.beginPath();
    for (let i = 0; i < values.length; i++) { const x = (i / (values.length - 1)) * W; i ? ctx.lineTo(x, Y(values[i])) : ctx.moveTo(x, Y(values[i])); }
    ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.stroke();
    if (fill) { ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, color + '33'); g.addColorStop(1, color + '00'); ctx.fillStyle = g; ctx.fill(); }
  };
}

/** Static strip from a stored wave array. */
export function waveStrip(values, opts = {}) {
  const c = h('canvas', { style: { width: '100%', height: (opts.height || 70) + 'px', display: 'block' } });
  requestAnimationFrame(() => scope(c, opts)(values));
  return c;
}

/** Pulse spectrum bars (64 bins, 0.5–3.5 Hz) with the detected rate marked. */
export function spectrumBars(canvas) {
  return (bins, hr) => {
    const { ctx, w: W, h: H } = fitCanvas(canvas);
    ctx.clearRect(0, 0, W, H);
    if (!bins) return;
    const bw = W / bins.length;
    for (let i = 0; i < bins.length; i++) {
      const f = 0.5 + (i / 63) * 3, near = hr && Math.abs(f * 60 - hr) < 5;
      ctx.fillStyle = near ? '#3ddc97' : 'rgba(95,212,255,0.45)';
      const bh = Math.sqrt(bins[i]) * (H - 14);
      ctx.fillRect(i * bw + 0.5, H - 12 - bh, Math.max(1, bw - 1), bh);
    }
    ctx.font = `9px ${FONT}`; ctx.fillStyle = css('--muted'); ctx.textBaseline = 'bottom';
    for (const bpm of [40, 80, 120, 160, 200]) { ctx.textAlign = 'center'; ctx.fillText(String(bpm), ((bpm / 60 - 0.5) / 3) * W, H); }
  };
}

/** Ring gauge as SVG. value 0–100. */
export function ring(value, { size = 120, color = '#3ddc97', label = '', sub = '' } = {}) {
  const r = size / 2 - 9, c = 2 * Math.PI * r, v = clamp((value ?? 0) / 100);
  return h('div.ring', { style: { width: size + 'px', height: size + 'px' } },
    svg('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size },
      svg('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: 'rgba(255,255,255,0.08)', 'stroke-width': 8 }),
      svg('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: color, 'stroke-width': 8, 'stroke-linecap': 'round', 'stroke-dasharray': `${c * v} ${c}`, transform: `rotate(-90 ${size / 2} ${size / 2})`, style: `filter: drop-shadow(0 0 6px ${color}88)` })),
    h('div.ring-in', h('div.ring-v', value == null ? '—' : String(Math.round(value))), label && h('div.ring-l', label), sub && h('div.ring-s', sub)));
}
