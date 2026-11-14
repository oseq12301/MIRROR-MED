// Medical Officer landing page: crew triage board, alerts, environment, live-session control.
import { clear, fmt, h, mmss, signed } from '../util.js';
import { store } from '../store.js';
import { engine } from '../core/engine.js';
import { METRICS, STATUS, STATUS_ORDER as STATUS_KEYS } from '../data/metrics.js';
import { assessSession } from '../analysis/assess.js';
import { sparkline } from '../render/charts.js';
import { avatar, dot, go, panel, pill, timeAgo } from './components.js';
import { delayText } from './shell.js';

function vital(a, id) {
  const e = a.metrics[id], m = METRICS[id];
  return h('div.cv', { title: m.name },
    h('span.cv-k', m.abbr),
    h('span.cv-v', dot(e.status), fmt(e.v, m.dec)),
    h('span.cv-d', e.z != null && Math.abs(e.z) >= 1 ? `${signed(e.z, 1)}σ` : ''));
}

export function medicOverview() {
  const el = h('div.view.medic-overview');
  let pick = store.roster[0].id;
  const render = () => {
    clear(el);
    const m = store.mission;
    const rows = store.roster.map((c) => { const s = store.latest(c.id); return { c, s, a: assessSession(c.id, s) }; });
    rows.sort((x, y) => (y.a?.overallRank ?? -1) - (x.a?.overallRank ?? -1) || (x.a?.readiness ?? 0) - (y.a?.readiness ?? 0));
    const alerts = rows.flatMap((r) => (r.a?.findings || []).filter((f) => f.severity >= 1).map((f) => ({ ...f, crew: r.c, ses: r.s })))
      .sort((x, y) => y.severity - x.severity);
    const lastReal = rows.map((r) => r.s).filter((s) => s?.env).sort((x, y) => y.ts - x.ts)[0];
    const env = lastReal?.env || { co2: 2.6, cabinT: 22.4, humidity: 42, radDay: m.radDay, doseCum: m.radDay * m.day, kp: 2 };
    const live = engine.session;

    el.append(
      h('div.page-head',
        h('div', h('h1', 'Crew health board'), h('p.muted', `Mission day ${m.day} · ${m.name} · ${m.vehicle}`)),
        h('div.row', h('button.btn', { onclick: () => go('#/medic/live') }, 'Live sensor array'))),
      h('div.overview',
        h('div.crew-cards', ...rows.map(({ c, s, a }) => {
          if (!a) return h('button.crew-card.empty', { onclick: () => go(`#/medic/crew/${c.id}`) }, h('div.cc-head', avatar(c, 46), h('div', h('div.cc-n', c.name), h('div.cc-r', c.role))), h('p.muted', 'No sessions yet.'));
          const hist = store.sessions(c.id).slice(-12);
          const ready = hist.map((x) => assessSession(c.id, x).readiness);
          const pending = store.orders(c.id).filter((o) => o.status === 'ordered').length;
          return h('button.crew-card', { class: 's-' + a.overall, onclick: () => go(`#/medic/crew/${c.id}`) },
            h('div.cc-head', avatar(c, 46),
              h('div.cc-id', h('div.cc-n', c.name), h('div.cc-r', `${c.code} · ${c.role}`)),
              h('div.cc-st', pill(a.overall), h('div.cc-ready', h('b', a.readiness), ' readiness'))),
            h('div.cc-vitals', vital(a, 'hr'), vital(a, 'spo2'), vital(a, 'coreTemp'), vital(a, 'sleep'), vital(a, 'fatigueIdx'), vital(a, 'stressIdx')),
            a.findings.length
              ? h('ul.cc-find', ...a.findings.slice(0, 2).map((f) => h('li', dot(STATUS_KEYS[f.severity]), f.title)))
              : h('p.cc-ok', '✓ No findings — all patterns within personal baseline'),
            h('div.cc-foot',
              h('span', `MD ${s.day} · ${s.source === 'seed' ? 'briefing' : s.source === 'sim' ? 'simulated feed' : 'live camera'} · ${timeAgo(s.ts)}`),
              h('span', s.ack ? '✓ reviewed' : h('b.warn', 'awaiting review')),
              pending ? h('span', `${pending} order${pending > 1 ? 's' : ''} open`) : null,
              sparkline(ready, { color: STATUS[a.overall].hex, w: 84, hh: 22 })));
        })),
        h('aside.side',
          panel('Live session',
            live
              ? h('div', h('div.live-now', h('span.pulse-dot'), h('b', `${store.crew(live.crewId)?.name}`), h('span.mono', ` ${mmss(live.elapsed)} / ${mmss(live.durationSec)}`)),
                h('button.btn.primary', { onclick: () => go('#/medic/live') }, 'Open live monitor →'))
              : h('div',
                h('p.muted', 'No briefing in progress. Sessions normally start when an astronaut joins the briefing; you can also start an observation session.'),
                h('div.row',
                  h('select', { onchange: (e) => { pick = e.target.value; } }, ...store.roster.map((c) => h('option', { value: c.id, selected: c.id === pick }, `${c.code} — ${c.name}`))),
                  h('button.btn.primary', { onclick: () => { engine.start({ crewId: pick }); go('#/medic/live'); } }, 'Start observation')))),
          panel('Open findings',
            alerts.length ? h('div.alerts', ...alerts.map((f) => h('button.alert', { class: 's-' + STATUS_KEYS[f.severity], onclick: () => go(`#/medic/crew/${f.crew.id}`) },
              h('span.al-c', f.crew.code), h('span.al-t', f.title), h('span.al-s', STATUS[STATUS_KEYS[f.severity]].label))))
              : h('p.muted', 'No open findings.')),
          panel('Environment',
            h('div.env',
              envRow('Cabin ppCO₂', `${fmt(env.co2, 1)} mmHg`, env.co2 > 4 ? 'watch' : 'nominal'),
              envRow('Cabin temperature', `${fmt(env.cabinT, 1)} °C`, 'nominal'),
              envRow('Humidity', `${env.humidity ?? 42} %`, 'nominal'),
              envRow('Radiation today', `${fmt(env.radDay, 2)} mSv`, 'nominal'),
              envRow('Mission dose', `${fmt(m.radDay * m.day, 0)} mSv`, 'nominal'),
              envRow('Earth link, one way', delayText(m.commDelaySec), m.commDelaySec > 60 ? 'watch' : 'nominal')),
            h('p.hint', 'Vehicle telemetry is simulated in this prototype.')),
          panel('Flight surgeon link',
            store.state.escalations.length
              ? h('div.alerts', ...store.state.escalations.slice(-4).reverse().map((e) => h('div.esc', h('b', store.crew(e.crewId)?.code), ` MD ${e.day} · sent ${timeAgo(e.ts)} · `, e.delaySec > 60 ? `reply not before ${Math.round((e.delaySec * 2) / 60)} min` : 'real-time link')))
              : h('p.muted', m.ground)))));
  };
  const envRow = (k, v, st) => h('div.env-r', dot(st), h('span', k), h('b.mono', v));
  render();
  const offs = [store.subscribe(render), engine.on('state', render)];
  const iv = setInterval(() => { if (engine.session) render(); }, 2000);
  return { el, role: 'medic', destroy() { offs.forEach((f) => f()); clearInterval(iv); } };
}
