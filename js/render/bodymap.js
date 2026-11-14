// Interactive body figure: each hotspot is a body system coloured by its status.
import { h, svg } from '../util.js';
import { STATUS, SYSTEM_BY_ID, SYSTEMS } from '../data/metrics.js';

// hotspot centres on a 200 × 420 figure
const SPOTS = {
  brain: [100, 30, 13], mind: [124, 44, 9], eyes: [100, 50, 9], neck: [100, 84, 10],
  heart: [112, 136, 13], lungs: [82, 128, 13], core: [100, 186, 14], arm: [40, 178, 11], legs: [84, 318, 13],
};

/**
 * @param systems assessment.systems (or null for a neutral figure)
 * @param onSelect called with the system id
 */
export function bodyMap(systems, onSelect, selected) {
  const byId = Object.fromEntries((systems || []).map((s) => [s.id, s]));
  const fig = svg('svg', { viewBox: '0 0 200 420', class: 'bodymap' });
  const body = { fill: 'rgba(95,212,255,0.07)', stroke: 'rgba(95,212,255,0.45)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' };
  fig.append(
    svg('ellipse', { cx: 100, cy: 44, rx: 26, ry: 31, ...body }),
    svg('path', { d: 'M88 73 L88 90 Q60 94 50 112 L34 200 Q30 214 40 216 Q50 216 52 204 L64 138 L66 232 L60 392 Q60 406 74 406 Q88 406 88 392 L98 262 L102 262 L112 392 Q112 406 126 406 Q140 406 140 392 L134 232 L136 138 L148 204 Q150 216 160 216 Q170 214 166 200 L150 112 Q140 94 112 90 L112 73 Z', ...body }),
    svg('path', { d: 'M66 150 Q100 162 134 150 M70 232 Q100 244 130 232', fill: 'none', stroke: 'rgba(95,212,255,0.2)', 'stroke-width': 1 }),
    svg('path', { d: 'M78 40 Q100 30 122 40 L122 56 Q100 66 78 56 Z', fill: 'rgba(95,212,255,0.12)', stroke: 'rgba(95,212,255,0.3)', 'stroke-width': 1 }),
  );
  for (const sys of SYSTEMS) {
    const sp = SPOTS[sys.spot];
    if (!sp) continue;
    const st = byId[sys.id]?.status || 'nodata', col = STATUS[st].hex, hot = STATUS[st].rank >= 2;
    const g = svg('g', { class: 'spot' + (selected === sys.id ? ' sel' : '') + (hot ? ' hot' : ''), tabindex: 0, role: 'button', 'aria-label': `${sys.name}: ${STATUS[st].word}` },
      svg('circle', { cx: sp[0], cy: sp[1], r: sp[2] + 5, fill: col, opacity: 0.16, class: 'halo' }),
      svg('circle', { cx: sp[0], cy: sp[1], r: sp[2] * 0.62, fill: col, stroke: '#0a1220', 'stroke-width': 1.5 }),
      svg('title', `${sys.name} — ${STATUS[st].word}`));
    const pick = () => onSelect?.(sys.id);
    g.addEventListener('click', pick);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    fig.append(g);
  }
  return fig;
}

/** Plain-language panel for one body system. */
export function systemPanel(sysId, assessment, extra) {
  const sys = SYSTEM_BY_ID[sysId], st = assessment?.systems.find((s) => s.id === sysId);
  const status = st?.status || 'nodata';
  return h('div.sys-panel',
    h('div.row.between', h('h3', sys.name), h('span.pill', { class: 's-' + status }, STATUS[status].word)),
    h('p', sys.plain),
    h('div.kv', h('span.k', 'In space'), h('span', sys.space)),
    h('div.kv', h('span.k', 'What helps'), h('span', sys.tip)),
    extra);
}
