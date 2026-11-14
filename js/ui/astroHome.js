// Astronaut home: one big action (start the briefing), last result, today's actions, wellness streak.
import { clear, fmt, h } from '../util.js';
import { store } from '../store.js';
import { engine } from '../core/engine.js';
import { STATUS } from '../data/metrics.js';
import { EXAMS } from '../data/knowledge.js';
import { assessSession } from '../analysis/assess.js';
import { astronautReport } from '../analysis/report.js';
import { bodyMap, systemPanel } from '../render/bodymap.js';
import { ring, sparkline } from '../render/charts.js';
import { avatar, go, panel, pill, timeAgo } from './components.js';

export function badgesFor(crewId) {
  const g = store.game(crewId), ses = store.sessions(crewId);
  const sleepOk = ses.slice(-5).filter((s) => s.metrics.sleep?.v >= 7).length;
  const doneToday = Object.keys(store.doneToday(crewId)).length;
  return [
    { id: 'streak3', icon: '◆', name: 'Consistent', desc: '3 briefings in a row', on: g.streak >= 3 },
    { id: 'streak7', icon: '◈', name: 'Iron routine', desc: '7 briefings in a row', on: g.streak >= 7 },
    { id: 'streak21', icon: '✦', name: 'Orbit veteran', desc: '21 briefings in a row', on: g.streak >= 21 },
    { id: 'sleep', icon: '☾', name: 'Sleep guardian', desc: '7 h+ sleep on 4 of the last 5 nights', on: sleepOk >= 4 },
    { id: 'actions', icon: '✓', name: 'Countermeasure pro', desc: 'Three actions completed today', on: doneToday >= 3 },
  ];
}

/** Checklist of today's actions; shared with the report view. */
export function actionList(crewId, actions) {
  const done = store.doneToday(crewId);
  return h('div.actions', ...actions.map((a) => h('label.action', { class: done[a.id] ? 'done' : '' },
    h('input', { type: 'checkbox', checked: !!done[a.id], onchange: () => store.toggleAction(crewId, a.id, a.pts) }),
    h('span.a-icon', a.icon),
    h('span.a-body', h('span.a-t', a.text), h('span.a-d', a.detail)),
    a.pts ? h('span.a-pts', `+${a.pts}`) : null)));
}

export function astroHome({ id }) {
  const crew = store.crew(id);
  const el = h('div.view.astro-home');
  if (!crew) { el.append(h('p', 'Unknown crew member.')); return { el, role: 'astro' }; }
  let selected = null;

  const render = () => {
    clear(el);
    const last = store.latest(id), a = assessSession(id, last), rep = a ? astronautReport(crew, last, a) : null;
    const g = store.game(id), today = last && last.day === store.day && last.source !== 'seed';
    const orders = store.orders(id).filter((o) => o.status === 'ordered');
    const busyOther = engine.busy && engine.session?.crewId !== id;
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const hist = store.sessions(id).slice(-14);
    const series = (mid) => hist.map((s) => s.metrics[mid]?.v ?? null);
    const col = a ? STATUS[a.overall].hex : '#5fd4ff';
    if (a && !selected) selected = a.findings[0]?.system || 'cardio';

    el.append(
      h('div.astro-head',
        avatar(crew, 56),
        h('div', h('h1', `${hello}, ${crew.name.split(' ')[0]}`), h('p.muted', `${crew.role} · Mission day ${store.day} · ${store.mission.vehicle}`)),
        h('div.streak', h('div.streak-n', `${g.streak}`), h('div.streak-l', 'day streak')),
        h('div.streak', h('div.streak-n', fmt(g.points)), h('div.streak-l', 'wellness points'))),

      h('div.grid.astro-grid',
        h('section.panel.cta', { class: today ? 'done' : '' },
          h('div.cta-k', today ? 'TODAY’S CHECK IS COMPLETE' : 'DAILY BRIEFING'),
          h('h2', today ? 'Your health summary is ready' : 'Your health check runs by itself'),
          h('p', today
            ? 'MIRROR-MED observed you during the briefing. Nothing else is needed today unless an action is listed below.'
            : 'Start the briefing and just follow it. The camera array reads your pulse, breathing, eyes and skin in the background — there is nothing to measure, press or confirm.'),
          h('div.row',
            today && h('button.btn.primary.big', { onclick: () => go(`#/astro/${id}/report/${last.id}`) }, 'View my summary →'),
            h('button.btn.big', { class: today ? '' : 'primary', disabled: busyOther, onclick: () => go(`#/astro/${id}/briefing`) },
              engine.busy && engine.session?.crewId === id ? 'Return to briefing →' : today ? 'Run the briefing again' : '▶  Start daily briefing')),
          busyOther && h('p.hint', 'Another crew member’s session is in progress.'),
          h('p.hint', `Feed: ${store.settings.source === 'camera' ? 'live camera' : 'simulated crew feed'} · length ${store.settings.briefingSec >= 60 ? store.settings.briefingSec / 60 + ' min' : store.settings.briefingSec + ' s'} · all processing stays on board`)),

        panel('Readiness',
          rep
            ? h('div.ready',
              ring(a.readiness, { size: 132, color: col, label: 'READINESS' }),
              h('div', pill(a.overall), h('p.ready-t', rep.head.title), h('p.muted', `From briefing MD ${last.day} · ${timeAgo(last.ts)}`),
                h('button.link', { onclick: () => go(`#/astro/${id}/report/${last.id}`) }, 'Open summary')))
            : h('p.muted', 'No check yet. Your first briefing starts your personal baseline.')),

        panel('Today’s actions',
          rep ? actionList(id, rep.actions) : h('p.muted', 'Actions appear after your first briefing.'),
          orders.length ? h('div.orders',
            h('div.sub', 'Requested by the Medical Officer'),
            ...orders.map((o) => h('div.order', h('span.a-icon', '✚'), h('span.a-body', h('span.a-t', EXAMS[o.exam].name), h('span.a-d', `${EXAMS[o.exam].device} · about ${EXAMS[o.exam].mins} min`))))) : null),

        panel('Your body today',
          a ? h('div.body-wrap',
            bodyMap(a.systems, (sid) => { selected = sid; render(); }, selected),
            h('div.body-side',
              systemPanel(selected, a),
              h('p.hint', 'Tap a point on the figure to learn what is monitored and why it matters in space.')))
            : h('p.muted', 'The body map lights up after your first briefing.')),

        panel('Last 14 days',
          hist.length > 1 ? h('div.mini-trends',
            ...[['sleep', 'Sleep', 'h', 1, '#b48cff'], ['hr', 'Resting heart rate', 'BPM', 0, '#3ddc97'], ['fatigueIdx', 'Fatigue index', '', 0, '#f5c542'], ['stressIdx', 'Stress index', '', 0, '#ff8a3d']].map(([mid, name, unit, dec, c]) =>
              h('div.mini', h('div.mini-n', name), sparkline(series(mid), { color: c, w: 150, hh: 34 }), h('div.mini-v', `${fmt(last.metrics[mid]?.v, dec)} ${unit}`))))
            : h('p.muted', 'Trends appear after a few briefings.')),

        panel('Wellness badges',
          h('div.badges', ...badgesFor(id).map((b) => h('div.badge', { class: b.on ? 'on' : '', title: b.desc }, h('span.b-i', b.icon), h('span.b-n', b.name), h('span.b-d', b.desc)))),
          h('p.hint', 'Points come from attending briefings and completing your daily actions.'))));
  };
  render();
  const off = store.subscribe(render);
  return { el, role: 'astro', destroy: off };
}
