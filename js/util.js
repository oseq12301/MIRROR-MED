// Shared helpers: math, statistics, seeded randomness, events, ring buffers, tiny DOM builder.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Normalise x from [a,b] to [0,1], clamped. Works for a > b (inverted scales). */
export const map01 = (x, a, b) => clamp((x - a) / (b - a));

export function mean(a) {
  if (!a.length) return NaN;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
}
export function std(a) {
  if (a.length < 2) return 0;
  const m = mean(a);
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
  return Math.sqrt(s / (a.length - 1));
}
export function percentile(a, p) {
  if (!a.length) return NaN;
  const s = Array.from(a).sort((x, y) => x - y);
  const i = clamp(p, 0, 1) * (s.length - 1);
  const lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
export const median = (a) => percentile(a, 0.5);

/** Least-squares line through ys sampled at x = 0..n-1. */
export function linreg(ys) {
  const n = ys.length;
  if (n < 2) return { slope: 0, intercept: ys[0] ?? 0 };
  const mx = (n - 1) / 2, my = mean(ys);
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (i - mx) * (ys[i] - my); den += (i - mx) * (i - mx); }
  const slope = den ? num / den : 0;
  return { slope, intercept: my - slope * mx };
}

/** FNV-1a string hash -> uint32. */
export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
/** Deterministic PRNG (mulberry32). Returns a function producing floats in [0,1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Standard normal sample from a uniform generator. */
export function gauss(r) {
  let u = 0;
  while (u === 0) u = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

export const fmt = (v, d = 0) => (v == null || Number.isNaN(v) ? '—' : Number(v).toFixed(d));
export const signed = (v, d = 0) => (v == null || Number.isNaN(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d));
export function mmss(sec) {
  const s = Math.max(0, Math.floor(sec));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
export const uid = (p = 'id') => p + '-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);

export class Emitter {
  constructor() { this._h = new Map(); }
  on(evt, fn) {
    if (!this._h.has(evt)) this._h.set(evt, new Set());
    this._h.get(evt).add(fn);
    return () => this._h.get(evt)?.delete(fn);
  }
  emit(evt, ...args) {
    const set = this._h.get(evt);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(...args); } catch (e) { console.error(`[emit ${evt}]`, e); }
    }
  }
}

/** Fixed-size float ring buffer; index 0 is the oldest retained sample. */
export class Ring {
  constructor(n) { this.buf = new Float32Array(n); this.n = n; this.count = 0; this.head = 0; }
  push(v) { this.buf[this.head] = v; this.head = (this.head + 1) % this.n; if (this.count < this.n) this.count++; }
  get length() { return this.count; }
  at(i) { return this.buf[(this.head - this.count + i + this.n * 2) % this.n]; }
  latest() { return this.count ? this.at(this.count - 1) : NaN; }
  /** Copy of the newest k samples (oldest first). */
  last(k = this.count) {
    k = Math.min(k, this.count);
    const out = new Float32Array(k);
    for (let i = 0; i < k; i++) out[i] = this.at(this.count - k + i);
    return out;
  }
  clear() { this.count = 0; this.head = 0; }
}

// ---------------------------------------------------------------- DOM

function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
function applyProps(el, props, isSvg) {
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.setAttribute('class', ((el.getAttribute('class') || '') + ' ' + v).trim());
    else if (k === 'style' && typeof v === 'object') {
      for (const [p, val] of Object.entries(v)) (p.startsWith('--') ? el.style.setProperty(p, val) : (el.style[p] = val));
    }
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (!isSvg && k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}
const isProps = (p) => p && typeof p === 'object' && !(p instanceof Node) && !Array.isArray(p);

/** h('div.panel.wide', {onclick}, child, [children]) -> HTMLElement */
export function h(tag, props, ...kids) {
  const [head, ...cls] = tag.split('.');
  const [t, id] = head.split('#');
  const el = document.createElement(t || 'div');
  if (id) el.id = id;
  if (cls.length) el.className = cls.join(' ');
  if (isProps(props)) applyProps(el, props, false); else kids.unshift(props);
  append(el, kids);
  return el;
}
export function svg(tag, props, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (isProps(props)) applyProps(el, props, true); else kids.unshift(props);
  append(el, kids);
  return el;
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

/** Size a canvas backing store to its CSS box. Returns drawing metrics in CSS pixels. */
export function fitCanvas(canvas, maxDpr = 2) {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const w = Math.max(1, Math.round(canvas.clientWidth)), hh = Math.max(1, Math.round(canvas.clientHeight));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h: hh, dpr };
}
/** Append children with the same rules as h(): arrays are flattened, null / false are skipped. */
export function add(el, ...kids) { append(el, kids); return el; }
