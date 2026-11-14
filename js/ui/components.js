// Small shared UI pieces.
import { h } from '../util.js';
import { SOURCES, STATUS } from '../data/metrics.js';

export const pill = (status, text) => h('span.pill', { class: 's-' + status }, text ?? STATUS[status].label);
export const dot = (status) => h('span.dot', { class: 's-' + status, title: STATUS[status].label });
export const srcTag = (source) => h('span.src', { class: 'src-' + source, title: SOURCES[source].label }, SOURCES[source].tag);

export function avatar(crew, size = 44) {
  const initials = crew.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  const [r, g, b] = crew.skin;
  if (crew.photo) {
    return h('div.avatar.photo', { title: crew.name, style: { width: size + 'px', height: size + 'px', backgroundImage: `url("${crew.photo}")` } });
  }
  return h('div.avatar', { style: { width: size + 'px', height: size + 'px', fontSize: size * 0.36 + 'px', background: `linear-gradient(140deg, rgb(${r},${g},${b}), rgb(${r * 0.6 | 0},${g * 0.55 | 0},${b * 0.6 | 0}))` } }, initials);
}

export function panel(title, ...kids) {
  const head = Array.isArray(title) ? h('div.panel-h', ...title) : title ? h('div.panel-h', h('h3', title)) : null;
  return h('section.panel', head, ...kids);
}

export function segmented(options, value, onChange) {
  const el = h('div.seg');
  for (const o of options) {
    el.append(h('button', { class: o.value === value ? 'on' : '', title: o.title || '', onclick: () => onChange(o.value) }, o.label));
  }
  return el;
}

let toastHost = null;
export function toast(text, kind = 'info', ms = 4500) {
  toastHost ||= document.body.appendChild(h('div.toasts'));
  const t = h('div.toast', { class: 't-' + kind }, text);
  toastHost.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, ms);
}

export function modal(title, content, { wide = false } = {}) {
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const back = h('div.modal-back', { onclick: (e) => { if (e.target === back) close(); } },
    h('div.modal', { class: wide ? 'wide' : '', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div.modal-h', h('h2', title), h('button.icon', { onclick: close, 'aria-label': 'Close' }, '✕')),
      h('div.modal-b', content)));
  document.addEventListener('keydown', onKey);
  document.body.append(back);
  return { close };
}

export const go = (hash) => { location.hash = hash; };
export function timeAgo(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 36) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}
export function downloadJson(name, obj) {
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
