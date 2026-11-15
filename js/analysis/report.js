// Report builders. The same assessment feeds two very different documents:
// a plain-language summary for the astronaut and a full clinical record for the Medical Officer.
import { fmt } from '../util.js';
import { METRICS, rankOf, SOURCES } from '../data/metrics.js';
import { ACTIONS, EXAMS } from '../data/knowledge.js';
import { refText } from './assess.js';

const HEAD = {
  nominal: { title: 'You’re good to go.', sub: 'Everything measured today is in your normal range.' },
  watch: { title: 'Mostly on track.', sub: 'One thing to keep an eye on today.' },
  attention: { title: 'A few readings need attention.', sub: 'Nothing urgent — but please follow today’s actions.' },
  critical: { title: 'Please see the Medical Officer now.', sub: 'One reading needs to be checked right away.' },
};

/** What the astronaut sees: no jargon, at most a handful of points, concrete actions. */
export function astronautReport(crew, session, a) {
  const head = { ...HEAD[a.overall] };
  if (a.overall === 'watch' && a.findings.length > 1) head.sub = 'A couple of things to keep an eye on today.';
  const word = (id) => {
    const e = a.metrics[id];
    if (e.status === 'nodata') return { text: 'not measured', status: 'nodata' };
    return { text: rankOf(e.status) === 0 ? 'normal for you' : rankOf(e.status) === 1 ? 'slightly off' : 'outside your range', status: e.status };
  };
  const vital = (id, label, value) => ({ id, label, value: a.metrics[id].v == null ? '—' : value, ...word(id) });
  const m = a.metrics;
  const vitals = [
    vital('hr', 'Heart rate', `${fmt(m.hr.v)} BPM`),
    vital('rr', 'Breathing', `${fmt(m.rr.v)} / min`),
    vital('spo2', 'Blood oxygen', `${fmt(m.spo2.v)}%`),
    vital('coreTemp', 'Temperature', `${fmt(m.coreTemp.v, 1)} °C`),
    vital('sbp', 'Blood pressure', `${fmt(m.sbp.v)}/${fmt(m.dbp.v)}`),
    vital('sleep', 'Sleep', `${fmt(m.sleep.v, 1)} h`),
    vital('valence', 'Mood signal', m.valence.v == null ? '—' : m.valence.v >= 55 ? 'positive' : m.valence.v >= 38 ? 'neutral' : 'low'),
    vital('fatigueIdx', 'Alertness', m.fatigueIdx.v == null ? '—' : m.fatigueIdx.v <= 35 ? 'alert' : m.fatigueIdx.v <= 52 ? 'a bit tired' : 'tired'),
  ];
  const observations = a.findings.slice(0, 4).map((f) => ({
    id: f.id, system: f.system, status: ['nominal', 'watch', 'attention', 'critical'][f.severity],
    title: f.astronaut.title, text: f.astronaut.text,
    // metric descriptions carry technical abbreviations in brackets for the medical view; drop them here
    how: f.evidence.slice(0, 3).map((e) => METRICS[e.id]?.desc?.replace(/\s*\([^)]*[A-Z]{3,}[^)]*\)/g, '')).filter((x, i, arr) => x && arr.indexOf(x) === i),
  }));
  if (!observations.length) {
    observations.push({ id: 'ok', system: 'cardio', status: 'nominal', title: 'Steady heart, breathing and oxygen', text: 'Your vital signs match your personal baseline.', how: [] });
    if (m.fatigueIdx.v != null) observations.push({ id: 'ok2', system: 'fatigue', status: 'nominal', title: 'You look well rested', text: 'No signs of sleepiness in your eyes during the briefing.', how: [] });
  }
  const ids = [];
  for (const f of a.findings) for (const id of f.astronaut.actions) if (!ids.includes(id)) ids.push(id);
  if (!ids.includes('exercise') && a.overallRank < 3 && !ids.includes('rest')) ids.push('exercise');
  if (!a.findings.length) ids.push('recheck');
  const actions = ids.slice(0, 6).map((id) => ({ id, ...ACTIONS[id] }));
  const summary = a.baseline.building
    ? `MIRROR-MED checked ${a.counts.measured} health signals during your briefing. Your personal baseline is still being built, so today’s readings are compared with general healthy ranges.`
    : `MIRROR-MED checked ${a.counts.measured} health signals during your briefing — ${a.counts.nominal} are in your normal range.`;
  return { head, summary, vitals, observations, actions, escalation: a.escalation, readiness: a.readiness, overall: a.overall };
}

/** Structured export of the full medical record (JSON download / downlink packet). */
export function medicalExport(crew, session, a, mission, notes, orders) {
  return {
    system: 'MIRROR-MED', generated: new Date().toISOString(),
    disclaimer: 'Prototype. Values tagged SIM / SHIP are simulated. Not a medical device.',
    mission: { profile: mission.name, day: session.day, vehicle: mission.vehicle, commDelaySec: mission.commDelaySec },
    crew: { id: crew.id, name: crew.name, role: crew.role },
    session: { id: session.id, timestamp: new Date(session.ts).toISOString(), durationSec: session.durationSec, feed: session.source, quality: session.quality, environment: session.env },
    overall: a.overall, readiness: a.readiness, escalation: a.escalation,
    findings: a.findings.map((f) => ({
      id: f.id, title: f.title, severity: ['nominal', 'watch', 'attention', 'critical'][f.severity], rationale: f.rationale,
      evidence: f.evidence.map((e) => e.text), hrpRisk: f.risk?.name || null,
      suggestedFollowUp: f.medic.followUps.map((x) => EXAMS[x].name), note: f.medic.note,
    })),
    measurements: Object.values(a.metrics).filter((e) => e.v != null).map((e) => {
      const d = METRICS[e.id];
      return {
        id: e.id, name: d.name, value: e.v, unit: d.unit, status: e.status, quality: e.q, source: SOURCES[d.source].tag, simulated: SOURCES[d.source].real === false,
        reference: refText(d), baselineMean: e.base ? +e.base.mean.toFixed(2) : null, baselineSd: e.base ? +e.base.sd.toFixed(2) : null, z: e.z != null ? +e.z.toFixed(2) : null,
      };
    }),
    notes: notes.map((n) => ({ day: n.day, author: n.author, text: n.text })),
    orders: orders.map((o) => ({ exam: EXAMS[o.exam].name, status: o.status, day: o.day, reason: o.reason })),
  };
}
