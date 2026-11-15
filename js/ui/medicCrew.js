// Medical Officer detailed report for one crew member: findings with reasoning, every measurement
// with baseline / reference / quality / source, trends, session signals, orders and notes.
import { clear, fmt, h, signed } from '../util.js';
import { store } from '../store.js';
import { METRICS, SOURCES, STATUS, STATUS_ORDER, SYSTEMS } from '../data/metrics.js';
import { EXAMS } from '../data/knowledge.js';
import { assessSession, refText } from '../analysis/assess.js';
import { medicalExport } from '../analysis/report.js';
import { ring, sparkline, trendChart, waveStrip } from '../render/charts.js';
import { avatar, dot, downloadJson, go, panel, pill, srcTag, timeAgo, toast } from './components.js';
import { delayText } from './shell.js';

const FEED = { seed: 'Stored briefing', sim: 'Simulated crew feed', camera: 'Live camera' };

export function medicCrew({ id }, query = {}) {
  const crew = store.crew(id);
  const el = h('div.view.medic-crew');
  if (!crew) { el.append(h('p', 'Unknown crew member.')); return { el, role: 'medic' }; }
  let sid = query.s || null, metric = null, charts = [];

  const render = () => {
    charts.forEach((c) => c._destroy?.()); charts = [];
    const keep = document.scrollingElement?.scrollTop;
    clear(el);
    const all = store.sessions(id);
    const ses = (sid && store.session(id, sid)) || store.latest(id);
    el.append(h('button.link.back', { onclick: () => go('#/medic') }, '← Crew board'));
    if (!ses) {
      el.append(h('div.page-head', h('div.row', avatar(crew, 56), h('div', h('h1', crew.name), h('p.muted', crew.role)))),
        panel('No sessions yet', h('p', 'This profile has no stored briefings. Start an observation session or let the crew member join the briefing.'),
          h('button.btn.primary', { onclick: () => go(`#/medic/live?crew=${id}`) }, 'Open live sensor array')));
      return;
    }
    const a = assessSession(id, ses), m = store.mission, col = STATUS[a.overall].hex;
    metric ||= a.findings[0]?.evidence[0]?.id || 'hr';
    const orders = store.orders(id), notes = store.notes(id);
    const upTo = all.filter((s) => s.ts <= ses.ts);
    const isOrdered = (exam) => orders.some((o) => o.exam === exam && o.status === 'ordered');

    // ------------------------------------------------ header
    el.append(h('div.page-head',
      h('div.row', avatar(crew, 56), h('div', h('h1', crew.name), h('p.muted', `${crew.code} · ${crew.role}${crew.age ? ` · ${crew.age} y` : ''}`))),
      h('div.row.wrap',
        h('select', { 'aria-label': 'Session', onchange: (e) => { sid = e.target.value; metric = null; render(); } },
          ...all.slice().reverse().map((s) => h('option', { value: s.id, selected: s.id === ses.id }, `MD ${s.day} · ${new Date(s.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${FEED[s.source]}`))),
        ses.ack ? h('span.ack', `✓ Reviewed by ${ses.ack.by}`) : h('button.btn.primary', { onclick: () => { store.ack(id, ses.id); toast('Report acknowledged'); } }, 'Acknowledge report'),
        h('button.btn', { onclick: () => downloadJson(`mirror-med_${crew.id}_MD${ses.day}.json`, medicalExport(crew, ses, a, m, notes, orders)) }, 'Export JSON'),
        h('button.btn.ghost', { onclick: () => window.print() }, 'Print'))));

    // ------------------------------------------------ summary strip
    const q = ses.quality || {};
    const qbar = (label, v) => h('div.q-r', h('span', label), h('div.meter', h('div.meter-f', { style: { width: Math.round((v ?? 0) * 100) + '%' } })), h('span.mono', v == null ? '—' : Math.round(v * 100) + '%'));
    el.append(h('div.summary',
      h('section.panel.sum-status', { style: { '--c': col } },
        ring(a.readiness, { size: 118, color: col, label: 'READINESS' }),
        h('div', pill(a.overall), h('h2', a.findings[0]?.title || 'No findings'),
          h('p.muted', `${a.counts.measured} signals measured · ${a.counts.flagged} flagged · ${a.findings.length} finding${a.findings.length === 1 ? '' : 's'}`),
          h('p.muted', `MD ${ses.day} · ${FEED[ses.source]} · ${ses.durationSec >= 120 ? Math.round(ses.durationSec / 60) + ' min' : ses.durationSec + ' s'} · ${timeAgo(ses.ts)}`))),
      h('section.panel.sum-esc', { class: 'e-' + a.escalation.level },
        h('div.sub', 'RECOMMENDED ESCALATION'), h('h3', a.escalation.title), h('p', a.escalation.medic),
        h('div.row.wrap',
          h('button.btn', { class: a.overallRank >= 2 ? 'primary' : '', onclick: () => {
            const e = store.escalate(id, ses.id, a.findings.map((f) => f.title).join('; ') || 'Routine summary');
            toast(e.delaySec > 60 ? `Data packet queued. Signal reaches Earth in ${delayText(e.delaySec)}; reply not before ${Math.round((e.delaySec * 2) / 60)} min.` : 'Summary sent to the flight surgeon over the real-time link.', 'ok', 7000);
          } }, 'Send summary to flight surgeon'),
          h('span.muted', `Earth link ${delayText(m.commDelaySec)} one way`))),
      h('section.panel.sum-q',
        h('div.sub', 'DATA QUALITY'), qbar('Face lock', q.lock), qbar('Lighting', q.light), qbar('Stillness', q.motion), qbar('Pulse SNR', q.snr),
        a.quality.issues.length ? h('ul.issues', ...a.quality.issues.map((i) => h('li', i))) : null,
        a.baseline.building ? h('p.hint', `Baseline building: ${a.baseline.ready}/${a.baseline.total} signals have a personal baseline.`) : h('p.hint', `Personal baseline available for ${a.baseline.ready}/${a.baseline.total} signals.`))));

    // ------------------------------------------------ systems
    el.append(h('div.systems', ...a.systems.filter((s) => s.measured).map((s) => h('div.sys', { class: 's-' + s.status },
      h('div.row.between', h('b', SYSTEMS.find((x) => x.id === s.id).short), dot(s.status)),
      h('div.sys-n', s.name), h('div.meter', h('div.meter-f', { style: { width: s.score + '%', background: STATUS[s.status].hex } })), h('div.mono', `${Math.round(s.score)}/100`)))));

    // ------------------------------------------------ findings
    el.append(panel('Findings and reasoning',
      a.findings.length ? h('div.findings', ...a.findings.map((f) => {
        const st = STATUS_ORDER[f.severity];
        return h('article.finding', { class: 's-' + st },
          h('div.f-h', pill(st), h('h3', f.title)),
          h('p', f.rationale),
          h('div.chips', ...f.evidence.map((e) => h('button.echip', { class: 's-' + e.status, title: 'Show trend', onclick: () => { if (METRICS[e.id]) { metric = e.id; render(); document.getElementById('trend')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } } }, e.text))),
          f.risk ? h('p.f-risk', 'NASA HRP: ', h('a', { href: f.risk.url, target: '_blank', rel: 'noopener' }, f.risk.name)) : null,
          h('div.f-med',
            h('div.sub', 'SUGGESTED FOLLOW-UP'),
            h('div.row.wrap', ...f.medic.followUps.map((x) => h('button.btn.sm', { disabled: isOrdered(x), title: `${EXAMS[x].device} · ${EXAMS[x].mins} min — ${EXAMS[x].why}`, onclick: () => { store.addOrder(id, x, f.title, ses.id); toast(`Ordered: ${EXAMS[x].name}. It now appears on ${crew.name.split(' ')[0]}’s task list.`, 'ok'); } }, isOrdered(x) ? `✓ ${EXAMS[x].name}` : `+ ${EXAMS[x].name}`))),
            h('p.muted', f.medic.note)),
          h('details', h('summary', 'What the astronaut was told'), h('p', h('b', f.astronaut.title), ' — ', f.astronaut.text)));
      })) : h('p.ok-line', '✓ No pattern of concern. Individual signals are within reference ranges and personal baseline.')));

    // ------------------------------------------------ well-being over time (patterns across days)
    const wb = a.wellbeing;
    if (wb?.ready) {
      const LV = { none: ['nominal', 'NO PATTERN'], emerging: ['watch', 'EMERGING'], sustained: ['attention', 'SUSTAINED'] };
      const ORDER = { mood: ['pmc', 'phq'], fatigue: ['actigraphy', 'cognition'], stress: ['pmc'] };
      const showTrend = (mid) => { metric = mid; render(); document.getElementById('trend')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
      el.append(panel([h('h3', 'Well-being over time'), h('span.muted', 'patterns across days · screening, not a diagnosis')],
        h('div.wb', ...wb.patterns.filter((p) => p.ready).map((p) => h('div.wb-row', { class: 'wb-' + p.level },
          h('div.wb-head', h('b', p.name), pill(LV[p.level][0], LV[p.level][1]),
            h('div.muted', p.level === 'none' ? `No pattern in the last ${p.observed} days` : `Present on ${p.days} of the last ${p.observed} days`)),
          h('div.wb-strip', ...p.strip.map((d) => h('span', {
            class: d.nodata ? 'nd' : d.hit ? 'hit' : d.n ? 'one' : 'ok',
            title: `MD ${d.day}: ${d.nodata ? 'no data' : d.hits.length ? d.hits.map((x) => METRICS[x].abbr).join(', ') + ' off personal norm' : 'all markers normal'}`,
          }, String(d.day).slice(-2)))),
          h('div.wb-side',
            h('div.chips', ...p.markers.map((mk) => h('button.echip', { class: mk.flagged >= p.emerging ? 's-attention' : mk.flagged ? 's-watch' : 's-nominal', title: 'Show trend', onclick: () => showTrend(mk.id) },
              `${METRICS[mk.id].abbr} ${mk.dir === 'low' ? '↓' : '↑'} ${mk.flagged}/${p.observed} d`))),
            p.level !== 'none' ? h('div.row.wrap', ...ORDER[p.id].map((x) => h('button.btn.sm', { disabled: isOrdered(x), onclick: () => { store.addOrder(id, x, p.name, ses.id); toast(`Ordered: ${EXAMS[x].name}`, 'ok'); } },
              isOrdered(x) ? `✓ ${EXAMS[x].name}` : `+ ${EXAMS[x].name}`))) : null)))),
        h('p.hint', 'Each square is one mission day: orange = several markers off this person’s own norm that day, yellow = one marker, green = none. A pattern needs many such days; one bad day never counts. Facial signals are indirect indicators of mood — a reason to talk, not a conclusion.')));
    }

    // ------------------------------------------------ measurement table
    const table = h('table.mtable',
      h('thead', h('tr', ...['Signal', 'Value', 'Personal baseline', 'Δ', 'Reference', 'Status', 'Source', 'Quality', '14 days'].map((x) => h('th', x)))));
    for (const sys of SYSTEMS) {
      const ids = sys.metrics.filter((mid) => a.metrics[mid]);
      if (!ids.length) continue;
      const st = a.systems.find((s) => s.id === sys.id);
      table.append(h('tbody',
        h('tr.grp', h('td', { colSpan: 9 }, dot(st.status), ` ${sys.name}`)),
        ...ids.map((mid) => {
          const e = a.metrics[mid], d = METRICS[mid];
          const hist = upTo.slice(-14).map((s) => s.metrics[mid]?.v ?? null);
          return h('tr', { class: (metric === mid ? 'sel ' : '') + 's-' + e.status, tabindex: 0, onclick: () => { metric = mid; render(); }, onkeydown: (ev) => { if (ev.key === 'Enter') { metric = mid; render(); } } },
            h('td', h('b', d.name), h('span.abbr', d.abbr)),
            h('td.num', e.v == null ? '—' : h('span', h('b', fmt(e.v, d.dec)), ' ', h('span.unit', d.unit))),
            h('td.num', e.base ? `${fmt(e.base.mean, d.dec)} ± ${fmt(e.base.sd, Math.max(1, d.dec))}` : h('span.muted', 'building')),
            h('td.num', e.z != null ? h('span', { class: Math.abs(e.z) >= 2.5 ? 'dev' : '' }, `${signed(e.delta, d.dec)} (${signed(e.z, 1)}σ)`, e.trend?.concerning ? h('span.tr', { title: 'Moving the wrong way over the last week' }, e.trend.dir === 'up' ? ' ↗' : ' ↘') : null) : '—'),
            h('td.num', refText(d)),
            h('td', e.info ? h('span.muted', 'info') : pill(e.status)),
            h('td', srcTag(d.source)),
            h('td', h('div.meter.q', { title: e.reason || '' }, h('div.meter-f', { style: { width: Math.round(e.q * 100) + '%' } }))),
            h('td', sparkline(hist, { color: STATUS[e.status].hex, w: 92, hh: 22 })));
        })));
    }
    el.append(panel([h('h3', 'All measurements'), h('span.muted', 'Select a row to see its trend')], h('div.table-wrap', table),
      h('p.hint.legend-line', ...Object.entries(SOURCES).map(([k, v]) => h('span', srcTag(k), ' ', v.label)))));

    // ------------------------------------------------ trend explorer
    const d = METRICS[metric], e = a.metrics[metric];
    const pts = upTo.slice(-31).map((s) => ({ day: s.day, v: s.metrics[metric]?.v ?? null, status: assessSession(id, s).metrics[metric].status }));
    const chart = trendChart(pts, { unit: d.unit, dec: d.dec, base: e.base, bands: d.bands, height: 240 });
    charts.push(chart);
    el.append(h('section.panel', { id: 'trend' },
      h('div.panel-h', h('h3', `Trend · ${d.name}`), srcTag(d.source), h('span.muted', 'shaded band: personal baseline ± 2σ · dashed: reference range')),
      h('div.trend-pick', ...['hr', 'hrv', 'rr', 'spo2', 'coreTemp', 'sleep', 'perclos', 'blinkDur', 'fatigueIdx', 'stressIdx', 'valence', 'expressivity', 'smile', 'edema', 'hydration', 'plr', 'sbp'].map((mid) =>
        h('button', { class: 'tp' + (mid === metric ? ' on' : ''), onclick: () => { metric = mid; render(); } }, dot(a.metrics[mid].status), METRICS[mid].abbr))),
      chart,
      h('div.trend-note', h('p', h('b', 'What it is: '), d.desc), h('p', h('b', 'Why it matters in spaceflight: '), d.space))));

    // ------------------------------------------------ session signals
    if (ses.wave?.length) {
      el.append(panel([h('h3', 'Session signals'), srcTag('cam')],
        h('div.split',
          h('div', h('div.sub', 'rPPG pulse wave — last 10 s of the session'), waveStrip(ses.wave, { color: '#3ddc97', height: 84 })),
          h('div', h('div.sub', 'Heart rate during the session (BPM)'), sparkline(ses.hrTrace || [], { color: '#3ddc97', w: 420, hh: 84 }))),
        h('div.row.wrap', h('span.mchip', `${ses.blinks ?? 0} blinks`), h('span.mchip', `${ses.longClosures ?? 0} prolonged closures`), h('span.mchip', `${ses.quality?.fps ?? '—'} fps`),
          ...(ses.alerts || []).map((al) => h('span.mchip.crit', `⚠ ${al.text}`))),
        ses.events?.length ? h('details', h('summary', 'Session event log'), h('div.log', ...ses.events.map((ev) => h('div.log-r', { class: 'l-' + ev.type }, h('span.mono', fmt(ev.t, 0) + ' s'), h('span', ev.text))))) : null));
    }

    // ------------------------------------------------ orders and notes
    const noteBox = h('textarea', { rows: 3, placeholder: 'Clinical note — visible only in the medical console' });
    el.append(h('div.split',
      panel('Follow-up orders',
        orders.length ? h('div.order-list', ...orders.slice().reverse().map((o) => h('div.order-r', { class: o.status },
          h('div', h('b', EXAMS[o.exam].name), h('div.muted', `MD ${o.day} · ${o.reason}`), o.result ? h('div', 'Result: ', o.result) : null),
          o.status === 'ordered'
            ? h('button.btn.sm', { onclick: () => { const r = prompt(`Result of “${EXAMS[o.exam].name}”`, 'Normal'); if (r !== null) store.setOrder(id, o.id, 'done', r); } }, 'Record result')
            : h('span.ack', '✓ done'))))
          : h('p.muted', 'No orders. Use the follow-up buttons inside a finding, or add one here.'),
        h('div.row.wrap',
          h('select', { id: 'exam-pick' }, ...Object.entries(EXAMS).map(([k, v]) => h('option', { value: k }, v.name))),
          h('button.btn.sm', { onclick: () => { const k = el.querySelector('#exam-pick').value; store.addOrder(id, k, 'Ordered by Medical Officer', ses.id); } }, 'Order exam'))),
      panel('Clinical notes',
        h('div.notes', ...(notes.length ? notes.slice().reverse().map((n) => h('div.note', h('div.muted', `MD ${n.day} · ${n.author} · ${timeAgo(n.ts)}`), h('p', n.text))) : [h('p.muted', 'No notes yet.')])),
        noteBox,
        h('button.btn', { onclick: () => { const t = noteBox.value.trim(); if (t) store.addNote(id, t); } }, 'Add note'))));

    if (keep) requestAnimationFrame(() => { document.scrollingElement.scrollTop = keep; });
  };
  render();
  const off = store.subscribe(render);
  return { el, role: 'medic', destroy() { off(); charts.forEach((c) => c._destroy?.()); } };
}
