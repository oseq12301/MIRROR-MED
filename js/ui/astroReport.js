// Astronaut summary: one status, a few plain sentences, concrete actions. No clinical tables.
import { clear, h } from '../util.js';
import { store } from '../store.js';
import { STATUS, SYSTEM_BY_ID } from '../data/metrics.js';
import { assessSession } from '../analysis/assess.js';
import { astronautReport } from '../analysis/report.js';
import { bodyMap, systemPanel } from '../render/bodymap.js';
import { ring } from '../render/charts.js';
import { go, panel, pill } from './components.js';
import { actionList } from './astroHome.js';

export function astroReport({ id, sid }) {
  const crew = store.crew(id);
  const el = h('div.view.astro-report');
  let selected = null;
  const render = () => {
    clear(el);
    const ses = store.session(id, sid) || store.latest(id);
    if (!crew || !ses) { el.append(h('p', 'Report not found.'), h('button.btn', { onclick: () => go(`#/astro/${id}`) }, 'Back')); return; }
    const a = assessSession(id, ses), r = astronautReport(crew, ses, a), col = STATUS[a.overall].hex;
    selected ||= a.findings[0]?.system || 'cardio';
    const g = store.game(id);
    el.append(
      h('button.link.back', { onclick: () => go(`#/astro/${id}`) }, '← Home'),
      h('section.banner', { class: 's-' + a.overall, style: { '--c': col } },
        ring(a.readiness, { size: 150, color: col, label: 'READINESS' }),
        h('div.banner-t',
          h('div.banner-k', `YOUR HEALTH SUMMARY · MISSION DAY ${ses.day}`),
          h('h1', r.head.title), h('p.banner-s', r.head.sub), h('p.muted', r.summary)),
        h('div.banner-r', pill(a.overall, STATUS[a.overall].word), h('div.muted', `+50 points · ${g.streak}-day streak`))),

      h('div.vitals', ...r.vitals.map((v) => h('div.vital', { class: 's-' + v.status },
        h('div.vital-l', v.label), h('div.vital-v', v.value), h('div.vital-w', h('span.dot', { class: 's-' + v.status }), v.text)))),

      h('div.grid.report-grid',
        panel('What we noticed',
          h('div.obs', ...r.observations.map((o) => h('div.ob', { class: 's-' + o.status },
            h('div.ob-h', h('span.dot', { class: 's-' + o.status }), h('b', o.title), h('span.ob-sys', SYSTEM_BY_ID[o.system]?.name || '')),
            h('p', o.text),
            o.how.length ? h('details', h('summary', 'How was this measured?'), h('ul', ...o.how.map((x) => h('li', x)))) : null)))),

        panel('What to do today',
          actionList(id, r.actions),
          h('div.escal', { class: 'e-' + r.escalation.level },
            h('div.sub', 'Do I need to talk to someone?'), h('b', r.escalation.title), h('p', r.escalation.astronaut))),

        panel('Your body today',
          h('div.body-wrap',
            bodyMap(a.systems, (s) => { selected = s; render(); }, selected),
            h('div.body-side', systemPanel(selected, a), h('p.hint', 'Tap any point to see what it means.')))),

        panel('About this check',
          h('p', `Measured automatically during a ${ses.durationSec >= 120 ? Math.round(ses.durationSec / 60) + '-minute' : ses.durationSec + '-second'} briefing. You did not have to do anything.`),
          a.quality.issues.length ? h('ul.issues', ...a.quality.issues.map((i) => h('li', i))) : h('p.muted', 'Signal quality was good.'),
          a.baseline.building ? h('p.hint', 'Your personal baseline is still being built. After a few briefings MIRROR-MED compares you with yourself rather than with general ranges.') : null,
          h('p.hint', 'This is a screening aid. Some sensors in this prototype are simulated. It does not replace the Medical Officer.'))));
  };
  render();
  const off = store.subscribe(render);
  return { el, role: 'astro', destroy: off };
}
