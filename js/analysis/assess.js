// Health assessment: turns one session's measurements into statuses, findings and an escalation
// level. Three ideas drive it:
//   1. Personal baseline first — a value is judged against this astronaut's own recent history.
//   2. Patterns over single numbers — a finding needs corroborating signals; one stray reading
//      does not raise the overall status. This keeps false alarms (and alarm fatigue) down.
//   3. Autonomy — the escalation advice depends on how far away Earth is.
import { clamp, fmt, linreg, mean, signed, std } from '../util.js';
import { METRICS, METRIC_IDS, rankOf, statusFromRank, SYSTEMS } from '../data/metrics.js';
import { RISKS } from '../data/knowledge.js';
import { store } from '../store.js';
import { wellbeing } from './wellbeing.js';

const MIN_Q = 0.35;
const srcClass = (s) => (s === 'camera' ? 'camera' : 'synthetic');

/**
 * Personal baseline for one metric from earlier sessions.
 * Camera-measured metrics are only compared with sessions from the same kind of feed.
 * When there is enough history the most recent week is left out, so a slow drift cannot hide
 * inside its own baseline.
 */
export function baselineOf(id, prior, source) {
  const m = METRICS[id];
  if (!m || m.info) return null;
  const pool = m.source === 'cam' || m.source === 'der' ? prior.filter((s) => srcClass(s.source) === srcClass(source)) : prior;
  const vals = pool.filter((s) => s.metrics[id] && s.metrics[id].q >= MIN_Q).map((s) => s.metrics[id].v);
  const use = (vals.length >= 14 ? vals.slice(0, -7) : vals).slice(-21);
  if (use.length < 3) return null;
  return { mean: mean(use), sd: Math.max(std(use), m.floor), n: use.length };
}

export function bandStatus(m, v) {
  const b = m.bands;
  if (!b) return null;
  const inside = (r) => (r[0] == null || v >= r[0]) && (r[1] == null || v <= r[1]);
  if (inside(b.n)) return 'nominal';
  if (inside(b.w)) return 'watch';
  if (inside(b.a)) return 'attention';
  return b.crit ? 'critical' : 'attention';
}
const badZ = (m, z) => (m.dir === 'high' ? z : m.dir === 'low' ? -z : Math.abs(z));
function baseStatus(m, z) {
  const zz = badZ(m, z);
  return zz >= 4 ? 'attention' : zz >= 2.5 ? 'watch' : 'nominal';
}

/** Short human-readable reference range for a metric. */
export function refText(m) {
  const b = m.bands;
  if (!b) return 'personal baseline only';
  const [lo, hi] = b.n;
  if (lo != null && hi != null) return `${lo}–${hi}`;
  return lo != null ? `≥ ${lo}` : `≤ ${hi}`;
}

export function assess(crew, session, prior, mission) {
  const metrics = {};
  for (const id of METRIC_IDS) {
    const m = METRICS[id], rec = session.metrics[id];
    if (!rec) { metrics[id] = { id, v: null, q: 0, status: 'nodata', reason: 'not measured' }; continue; }
    const e = { id, v: rec.v, q: rec.q };
    e.base = baselineOf(id, prior, session.source);
    if (e.base) { e.delta = rec.v - e.base.mean; e.z = e.delta / e.base.sd; }
    const hist = prior.filter((s) => s.metrics[id]?.q >= MIN_Q).slice(-6).map((s) => s.metrics[id].v);
    if (hist.length >= 4 && !m.info) {
      const slope = linreg([...hist, rec.v]).slope;
      const scaled = (slope * hist.length) / (e.base?.sd || m.floor);
      e.trend = { slope, dir: scaled > 1 ? 'up' : scaled < -1 ? 'down' : 'flat', concerning: badZ(m, scaled) > 1.5 };
    }
    if (m.info) { e.status = 'nominal'; e.info = true; }
    else if (rec.q < MIN_Q) { e.status = 'nodata'; e.reason = 'signal quality too low'; }
    else {
      e.abs = bandStatus(m, rec.v);
      // derived indices already live on an absolute 0–100 scale and embed the baseline themselves;
      // judging them against a near-zero personal mean would turn measurement noise into flags
      e.rel = e.base && m.source !== 'der' ? baseStatus(m, e.z) : null;
      const r = Math.max(rankOf(e.abs ?? 'nominal'), rankOf(e.rel ?? 'nominal'));
      e.status = statusFromRank(r);
      e.reason = r === 0 ? 'within range' : rankOf(e.rel ?? 'nominal') >= rankOf(e.abs ?? 'nominal') ? 'deviation from personal baseline' : 'outside reference range';
    }
    metrics[id] = e;
  }

  const PEN = { watch: 12, attention: 30, critical: 55 };
  const systems = SYSTEMS.map((sys) => {
    const ms = sys.metrics.map((id) => metrics[id]).filter((e) => e.status !== 'nodata' && !e.info);
    const pens = ms.map((e) => PEN[e.status] || 0).sort((a, b) => b - a);
    const rank = ms.reduce((a, e) => Math.max(a, rankOf(e.status)), ms.length ? 0 : -1);
    const score = ms.length ? clamp(100 - (pens[0] || 0) - 0.4 * pens.slice(1).reduce((a, b) => a + b, 0), 0, 100) : null;
    return { id: sys.id, name: sys.name, status: rank < 0 ? 'nodata' : statusFromRank(rank), score, measured: ms.length };
  });

  const ctx = { crew, session, mission, metrics, covered: new Set(), wellbeing: wellbeing([...prior, session]) };
  const findings = deriveFindings(ctx).sort((a, b) => b.severity - a.severity);
  const overallRank = findings.reduce((a, f) => Math.max(a, f.severity), 0);
  const readiness = Math.round(clamp(100 - 0.5 * systems.reduce((a, s) => a + (s.score == null ? 0 : 100 - s.score), 0), 5, 100));
  const measured = METRIC_IDS.filter((id) => metrics[id].status !== 'nodata' && !metrics[id].info);
  const q = session.quality || {};
  const quality = { ...q, issues: [] };
  if (q.lock != null && q.lock < 0.6) quality.issues.push('Face was out of view for part of the session.');
  if (q.light != null && q.light < 0.5) quality.issues.push('Lighting was poor — colour-based signals are less reliable.');
  if (q.motion != null && q.motion < 0.5) quality.issues.push('A lot of head movement reduced signal quality.');
  if (q.snr != null && q.snr < 0.4 && session.source !== 'seed') quality.issues.push('Pulse signal was weak; heart-rate values are low-confidence.');
  const baselineReady = measured.filter((id) => metrics[id].base).length;

  return {
    overall: statusFromRank(overallRank), overallRank, readiness, metrics, systems, findings, quality,
    escalation: escalationFor(overallRank, mission), wellbeing: ctx.wellbeing,
    counts: {
      measured: measured.length, nominal: measured.filter((id) => metrics[id].status === 'nominal').length,
      flagged: measured.filter((id) => rankOf(metrics[id].status) >= 1).length, nodata: METRIC_IDS.length - measured.length - 1,
    },
    baseline: { ready: baselineReady, total: measured.length, building: baselineReady < measured.length * 0.5 },
  };
}

// ------------------------------------------------------------------ findings

function deriveFindings(c) {
  const M = (id) => c.metrics[id];
  const R = (id) => Math.max(0, rankOf(M(id).status));
  const has = (id) => M(id).status !== 'nodata';
  const up = (id) => has(id) && (M(id).z ?? 0) >= 2;     // clearly above personal baseline
  const down = (id) => has(id) && (M(id).z ?? 0) <= -2;
  const ev = (id) => {
    const e = M(id), m = METRICS[id];
    c.covered.add(id);
    let t = `${m.abbr} ${fmt(e.v, m.dec)} ${m.unit}`;
    if (e.base) t += ` · baseline ${fmt(e.base.mean, m.dec)} (${signed(e.z, 1)}σ)`;
    return { id, text: t, status: e.status };
  };
  const evs = (ids, minRank = 1) => ids.filter((id) => has(id) && R(id) >= minRank).map(ev);
  const count = (ids, minRank = 1) => ids.filter((id) => R(id) >= minRank).length;
  const trendNote = (id) => (M(id).trend?.concerning ? `${METRICS[id].abbr} has been moving the wrong way over the last week.` : null);
  const out = [];
  const add = (f) => { f.risk = f.risk ? { key: f.risk, ...RISKS[f.risk] } : null; out.push(f); };
  const s = c.session;

  // ---- acute neurological red flag
  if (R('asym') >= 2) {
    add({ id: 'neuro', system: 'ocular', severity: R('asym'), title: 'New facial asymmetry', risk: null,
      evidence: [ev('asym'), ...evs(['plr', 'pupil', 'gazeStab'])],
      rationale: 'One side of the face is positioned differently from the other and from this crew member’s baseline. A sudden asymmetry must be treated as a possible neurological event until examined.',
      astronaut: { title: 'Your face looks different on one side', text: 'The camera sees a difference between the left and right side of your face that was not there before. This needs a quick hands-on check.', actions: ['seeMedic'] },
      medic: { followUps: ['neuro', 'bp', 'ecg'], note: 'Perform a FAST screen (face, arm, speech, time) now. If confirmed, treat as time-critical and contact the flight surgeon immediately.' } });
  }

  // ---- oxygenation
  if (R('spo2') >= 1) {
    add({ id: 'hypoxia', system: 'resp', severity: R('spo2'), title: 'Low oxygen saturation', risk: 'hypoxia',
      evidence: [ev('spo2'), ...evs(['sto2', 'rr', 'hr', 'perfIdx'])],
      rationale: `Imaging SpO₂ is below the expected range${R('sto2') >= 1 ? ' and tissue oxygenation agrees' : ''}. Possible causes: local CO₂ pocket or low ppO₂, respiratory illness, or sensor artefact. Cabin ppCO₂ at session time: ${fmt(s.env?.co2, 1)} mmHg.`,
      astronaut: { title: 'Your blood oxygen is lower than normal', text: 'The sensors read less oxygen in your blood than usual. It may be the air where you are sitting, so let’s check it properly.', actions: R('spo2') >= 2 ? ['oxygen', 'seeMedic'] : ['oxygen'] },
      medic: { followUps: ['oximeter', 'cabin'], note: 'Confirm with a contact oximeter. If below 90% is confirmed: supplemental O₂ per protocol and inspect ventilation in the crew member’s work area.' } });
  }

  // ---- fever / immune
  const hot = has('coreTemp') && R('coreTemp') >= 1 && (M('coreTemp').v > 37.0 || up('coreTemp'));
  if (hot) {
    const corro = ['hr', 'rr'].filter(up).length + (R('dermal') >= 1 ? 1 : 0) + (down('hrv') ? 1 : 0);
    add({ id: 'febrile', system: 'thermo', severity: Math.max(R('coreTemp'), corro >= 2 ? 2 : 1), title: 'Raised temperature — possible early infection', risk: 'immune',
      evidence: [ev('coreTemp'), ...['hr', 'rr', 'hrv', 'dermal', 'hydration', 'spo2', 'sto2', 'perfIdx', 'tension', 'valence', 'sleep', 'stressIdx'].filter((id) => has(id) && (R(id) >= 1 || Math.abs(M(id).z ?? 0) >= 2)).map(ev)],
      rationale: `Estimated core temperature is elevated${corro ? ` with ${corro} corroborating sign${corro > 1 ? 's' : ''} (heart rate, breathing, HRV or skin)` : ''}. ${R('dermal') >= 1 ? 'New skin lesions under UV suggest a viral-type rash; latent virus reactivation is documented in spaceflight. ' : ''}${trendNote('coreTemp') || ''}`,
      astronaut: { title: 'Your temperature is up', text: 'Your body temperature is higher than your normal and your heart is beating faster. This can be the start of an infection — catching it early makes it easier to handle.', actions: ['temp', 'rest', 'hydrate', 'hygiene', ...(R('dermal') >= 1 ? ['skincheck'] : [])] },
      medic: { followUps: ['temp', 'saliva', ...(R('dermal') >= 1 ? ['skin'] : []), ...(R('spo2') >= 1 ? ['oximeter'] : [])], note: 'Confirm with oral thermometer. Review the medical kit options with the flight surgeon. Consider light duty and separating shared items for 48 h.' } });
  }

  // ---- fatigue
  const fatMembers = ['sleep', 'perclos', 'blinkDur'];
  // Short sleep counts on its own: a rested-looking face can still hide accumulated sleep debt.
  const eyes = R('perclos') >= 1 || R('blinkDur') >= 1, shortSleep = R('sleep') >= 2 && !hot; // fever already explains a bad night
  if (R('fatigueIdx') >= 1 || count(fatMembers) >= 2 || shortSleep) {
    const sev = Math.min(2, count([...fatMembers, 'fatigueIdx']) >= 2 ? Math.max(R('fatigueIdx'), R('perclos'), R('sleep')) : shortSleep ? 2 : 1);
    const extra = [];
    if (s.longClosures) extra.push({ id: 'perclos', text: `${s.longClosures} prolonged eye closure${s.longClosures > 1 ? 's' : ''} (> 0.8 s)`, status: 'attention' });
    if (M('yawns').v) extra.push({ id: 'yawns', text: `${M('yawns').v} yawn${M('yawns').v > 1 ? 's' : ''} during the briefing`, status: 'watch' });
    add({ id: 'fatigue', system: 'fatigue', severity: sev, title: 'Fatigue and sleep debt', risk: 'sleep',
      evidence: [...evs(['fatigueIdx', 'sleep', 'perclos', 'blinkDur', 'blinkRate', 'hrv', 'plr', 'gazeStab']), ...extra],
      rationale: `${eyes ? 'Oculomotor drowsiness markers (eyelid closure, blink duration) are elevated' : 'Eyelid and blink measures are still within range'}${has('sleep') ? `${eyes ? ' and' : ', but'} last night’s sleep was ${fmt(M('sleep').v, 1)} h` : ''}.${[trendNote('perclos'), trendNote('sleep')].filter(Boolean).join(' ')} The pattern fits accumulated sleep debt rather than a single bad night.`.trim(),
      astronaut: { title: 'You are showing signs of fatigue', text: eyes
        ? `Your blinks are slower and your eyelids are closing more than usual${has('sleep') ? `, and you slept about ${fmt(M('sleep').v, 1)} hours` : ''}. Tired crew make more mistakes without noticing.`
        : `You slept about ${fmt(M('sleep').v, 1)} hours, and your sleep has been getting shorter. Your eyes do not show it yet, but sleep debt builds quietly.`,
        actions: sev >= 2 && eyes ? ['sleep', 'defer', 'nap', 'light', 'caffeine'] : ['sleep', 'light', 'caffeine'] },
      medic: { followUps: ['cognition', 'actigraphy'], note: sev >= 2 ? 'Clear for safety-critical tasks only after a PVT check. Discuss schedule relief and sleep-shift plan with the commander and flight surgeon.' : 'Reinforce sleep hygiene; re-check at the next briefing.' } });
  }

  // ---- stress / behavioural (skipped when fever or hypoxia already explains the autonomic signs)
  const stressSigns = count(['tension', 'valence', 'noseDT']);
  const autonomicExplained = hot || out.some((f) => f.id === 'hypoxia');
  if ((R('stressIdx') >= 1 || stressSigns >= 2) && !(autonomicExplained && stressSigns < 2)) {
    add({ id: 'stress', system: 'behavior', severity: Math.min(2, Math.max(R('stressIdx'), stressSigns >= 2 ? 1 : 0, R('noseDT'))), title: 'Elevated stress load', risk: 'behavior',
      evidence: evs(['stressIdx', 'noseDT', 'tension', 'valence', 'hr', 'hrv', 'rr', 'sbp', 'pupil']),
      rationale: 'Autonomic and facial markers point the same way: heart rate above baseline with reduced variability, nasal skin cooling in the thermal image and increased facial tension.',
      astronaut: { title: 'Your stress level looks high', text: 'Your pulse, skin temperature and expression suggest your body is under more stress than usual. That is normal on a long mission — and worth easing early.', actions: ['breathing', 'exercise', 'family', 'workload'] },
      medic: { followUps: ['pmc', 'saliva', ...(R('sbp') >= 1 ? ['bp'] : [])], note: 'Private check-in recommended. Review workload and recent schedule changes.' } });
  }

  // ---- headward fluid shift / SANS watch
  if (has('edema') && R('edema') >= 1 && (M('edema').z ?? 0) > 0) {
    add({ id: 'fluid', system: 'fluid', severity: Math.min(2, R('edema')), title: 'Headward fluid shift above baseline — SANS watch', risk: 'sans',
      evidence: [ev('edema'), ...evs(['plr', 'gazeStab', 'sbp', 'pupil'])],
      rationale: `Facial edema index is well above this crew member’s in-flight baseline. ${trendNote('edema') || ''} Sustained headward fluid shift is the leading hypothesis for Spaceflight Associated Neuro-ocular Syndrome; the camera cannot see the retina, so confirmation needs dedicated eye imaging. Cabin ppCO₂: ${fmt(s.env?.co2, 1)} mmHg.`,
      astronaut: { title: 'More facial puffiness than usual', text: 'More fluid has moved toward your head than your usual in-flight level. It is common in weightlessness, but we keep an eye on it because it can affect vision.', actions: ['vision', 'exercise'] },
      medic: { followUps: ['oct', 'acuity', 'tonometry', 'ultrasound'], note: 'Schedule OCT and fundoscopy this week. Consider a lower-body negative pressure or thigh-cuff session per countermeasure protocol.' } });
  }

  // ---- cardiovascular (when not already explained by fever or hypoxia)
  const explained = out.some((f) => f.id === 'febrile' || f.id === 'hypoxia' || f.id === 'stress');
  const cv = Math.max(R('sbp'), R('dbp'), explained ? 0 : R('hr') >= 2 ? R('hr') : 0, explained ? 0 : R('hrv') >= 2 ? R('hrv') : 0);
  if (cv >= 1) {
    add({ id: 'cardio', system: 'cardio', severity: cv, title: 'Cardiovascular readings outside usual range', risk: 'cardio',
      evidence: evs(['hr', 'hrv', 'sbp', 'dbp', 'perfIdx']),
      rationale: 'Heart-rate or blood-pressure estimates differ from baseline without another finding that explains them. Camera-based values are screening estimates and need contact confirmation.',
      astronaut: { title: 'Your heart readings are a little off', text: 'Your pulse or blood-pressure estimate is outside your usual range. A quick cuff measurement will tell us more.', actions: ['breathing', 'hydrate'] },
      medic: { followUps: ['bp', 'ecg', ...(cv >= 2 ? ['ultrasound'] : [])], note: 'Confirm with cuff and ECG before acting on camera estimates.' } });
  }

  // ---- sensorimotor
  if (R('gazeStab') >= 1 && R('headMotion') >= 1 && !out.some((f) => f.id === 'fatigue' || f.id === 'neuro')) {
    add({ id: 'sensorimotor', system: 'ocular', severity: Math.min(2, Math.min(R('gazeStab'), R('headMotion'))), title: 'Reduced gaze and postural stability', risk: 'sensor',
      evidence: evs(['gazeStab', 'headMotion']),
      rationale: 'Both fixation stability and head stability are reduced, a combination seen during vestibular re-adaptation.',
      astronaut: { title: 'Your balance system is working harder', text: 'Your eyes and head were less steady than usual. Move your head slowly and tell the Medical Officer if you feel dizzy.', actions: ['vision'] },
      medic: { followUps: ['balance'], note: 'Check for dizziness or motion sickness; review medication use.' } });
  }

  // ---- skin & hydration
  if (R('hydration') >= 1 && !hot) {
    add({ id: 'hydration', system: 'skin', severity: Math.min(2, R('hydration')), title: 'Low skin hydration', risk: 'nutrition',
      evidence: evs(['hydration', 'perfIdx']),
      rationale: 'Skin water content is below baseline; in a dry cabin with blunted thirst this usually reflects low fluid intake.',
      astronaut: { title: 'You may be running dry', text: 'Your skin is less hydrated than usual. In space you do not feel thirsty the way you do on Earth.', actions: ['hydrate'] },
      medic: { followUps: ['urine'], note: 'Check fluid intake log.' } });
  }
  if (R('dermal') >= 1 && !hot) {
    add({ id: 'dermal', system: 'skin', severity: Math.min(2, R('dermal')), title: 'New skin lesions under UV imaging', risk: 'microbe',
      evidence: evs(['dermal']),
      rationale: 'UV fluorescence shows new spots. Skin rash is one of the most frequently reported in-flight medical events.',
      astronaut: { title: 'New spots on your skin', text: 'The UV camera picked up a few new spots. Have a look and take a photo so we can follow them.', actions: ['skincheck', 'hygiene'] },
      medic: { followUps: ['skin'], note: 'Inspect and photograph; ask about itching, new hygiene products or contact with payload materials.' } });
  }

  // ---- environment
  if (s.env?.co2 > 4) {
    add({ id: 'co2', system: 'resp', severity: 1, title: 'Cabin CO₂ elevated during session', risk: 'hypoxia',
      evidence: [{ id: 'rr', text: `ppCO₂ ${fmt(s.env.co2, 1)} mmHg`, status: 'watch' }],
      rationale: 'Elevated CO₂ causes headache and reduced cognitive performance and is discussed as a contributor to SANS.',
      astronaut: { title: 'The air here has more CO₂ than ideal', text: 'Move closer to a ventilation outlet and report any headache.', actions: ['oxygen'] },
      medic: { followUps: ['cabin'], note: 'Check scrubber status with flight control.' } });
  }

  // ---- patterns that only exist across many days (see wellbeing.js). Screening, not diagnosis.
  const wb = Object.fromEntries((c.wellbeing?.patterns || []).map((p) => [p.id, p]));
  const dayText = (p) => `on ${p.days} of the last ${p.observed} days`;
  const markerEv = (p) => p.markers.filter((m) => m.flagged > 0).map((m) => {
    c.covered.add(m.id);
    return { id: m.id, text: `${METRICS[m.id].abbr} ${m.dir === 'low' ? 'below' : 'above'} personal norm on ${m.flagged} of ${p.observed} days`, status: m.flagged >= p.emerging ? 'attention' : 'watch' };
  });
  const mood = wb.mood;
  if (mood && mood.level !== 'none') {
    const sustained = mood.level === 'sustained';
    add({ id: 'mood', system: 'behavior', severity: sustained ? 2 : 1, risk: 'behavior',
      title: sustained ? 'Sustained low-mood signs — two-week pattern' : 'Early low-mood signs over several days',
      evidence: markerEv(mood),
      rationale: `Several mood-related markers have been on the wrong side of this crew member’s own norm ${dayText(mood)}. ${mood.what} No single session stands out — the signal is the persistence. This is a screening result, not a diagnosis: facial expression is an indirect and imperfect indicator of mood.`,
      astronaut: { title: sustained ? 'You have seemed flatter than usual for a while' : 'You have seemed a little flatter lately',
        text: `Over the past ${sustained ? 'two weeks' : 'several days'} your face has been less animated and you have smiled less than is usual for you. That is common on a long mission and nothing to be ashamed of — it is simply worth talking about early.`,
        actions: ['talk', 'family', 'exercise', 'light'] },
      medic: { followUps: ['pmc', 'phq', 'actigraphy'], note: 'Screening signal only. Recommend a private check-in and a validated mood questionnaire before drawing any conclusion. Review workload, sleep and contact with home.' } });
  }
  const fat = wb.fatigue, fatF = out.find((f) => f.id === 'fatigue');
  if (fat && fat.level !== 'none' && !hot) { // a few bad nights during a fever are part of the illness
    if (fatF) fatF.rationale += ` Across days: fatigue markers were elevated ${dayText(fat)} (${fat.level} pattern).`;
    else {
      add({ id: 'fatigue-trend', system: 'fatigue', severity: 1, title: 'Fatigue signs keep recurring', risk: 'sleep',
        evidence: markerEv(fat),
        rationale: `Today’s session is unremarkable, but fatigue markers were elevated ${dayText(fat)}. ${fat.what}`,
        astronaut: { title: 'Tiredness keeps coming back', text: 'You looked rested today, but on several recent days your eyes showed signs of tiredness. A steady sleep routine helps more than one long night.', actions: ['sleep', 'light', 'caffeine'] },
        medic: { followUps: ['actigraphy', 'cognition'], note: 'Review the sleep schedule of the last ten days.' } });
    }
  }
  const str = wb.stress, strF = out.find((f) => f.id === 'stress');
  // fever, sleep debt and low mood all move the same autonomic markers; do not report them twice as "stress"
  if (str && str.level !== 'none' && !out.some((f) => ['febrile', 'fatigue', 'mood'].includes(f.id))) {
    if (strF) strF.rationale += ` Across days: stress markers were elevated ${dayText(str)} (${str.level} pattern).`;
    else {
      add({ id: 'stress-trend', system: 'behavior', severity: 1, title: 'Stress markers elevated on most recent days', risk: 'behavior',
        evidence: markerEv(str),
        rationale: `Today’s session is unremarkable, but stress markers were elevated ${dayText(str)}. ${str.what}`,
        astronaut: { title: 'You have been running tense lately', text: 'On several recent days your body showed signs of stress. Small daily resets work better than waiting for a day off.', actions: ['breathing', 'exercise', 'workload'] },
        medic: { followUps: ['pmc'], note: 'Check in on workload and recent events.' } });
    }
  }

  // ---- anything that no pattern explained. A lone deviation from baseline is only a "watch":
  // it becomes more than that only when the value is also outside the absolute reference range.
  const loose = METRIC_IDS.filter((id) => R(id) >= 2 && !c.covered.has(id));
  if (loose.length) {
    add({ id: 'isolated', system: METRICS[loose[0]].system, severity: Math.max(1, ...loose.map((id) => Math.max(0, rankOf(M(id).abs ?? 'nominal')))), title: 'Isolated reading outside range', risk: null,
      evidence: loose.map(ev),
      rationale: 'These values are clearly out of range but do not fit a recognised pattern. Repeat the measurement before drawing conclusions.',
      astronaut: { title: 'One reading needs a second look', text: 'One of today’s readings was unusual. It may simply be a measurement glitch; we will check it again.', actions: ['recheck'] },
      medic: { followUps: [], note: 'Repeat at the next briefing or confirm with a contact device.' } });
  }

  // ---- a live alert outranks the session average: a short dip to a dangerous value must not
  // be averaged away by the minutes of normal readings around it.
  const ALERTS = {
    spo2: { finding: 'hypoxia', metric: 'spo2', system: 'resp', exams: ['oximeter', 'cabin'] },
    temp: { finding: 'febrile', metric: 'coreTemp', system: 'thermo', exams: ['temp'] },
    asym: { finding: 'neuro', metric: 'asym', system: 'ocular', exams: ['neuro'] },
    hr: { finding: 'cardio', metric: 'hr', system: 'cardio', exams: ['ecg', 'bp'] },
  };
  for (const al of s.alerts || []) {
    const def = ALERTS[al.id];
    if (!def) continue;
    const e = { id: def.metric, text: `Live alert at ${Math.round(al.t)} s — ${al.text}`, status: 'critical' };
    const f = out.find((x) => x.id === def.finding);
    if (f) {
      f.severity = 3; f.evidence.unshift(e);
      if (!f.astronaut.actions.includes('seeMedic')) f.astronaut.actions.push('seeMedic');
    } else {
      add({ id: 'alert-' + al.id, system: def.system, severity: 3, title: `Safety limit crossed during the session`, risk: null, evidence: [e],
        rationale: 'A critical threshold was crossed during the session although the session average is within range. Treat it as real until a confirmatory measurement says otherwise.',
        astronaut: { title: 'One reading crossed a safety limit', text: 'During the briefing one of your readings briefly crossed a safety limit. It needs to be checked now.', actions: ['seeMedic'] },
        medic: { followUps: def.exams, note: 'Confirm immediately with a contact device.' } });
    }
  }
  return out;
}

function escalationFor(rank, mission) {
  const rt = Math.round((mission.commDelaySec * 2) / 60), far = mission.commDelaySec > 60;
  return [
    { level: 'none', title: 'No escalation', astronaut: 'No need to contact anyone. Your next automatic check is tomorrow’s briefing.', medic: 'Routine review. No action required.' },
    { level: 'self', title: 'Self-care and re-check', astronaut: 'Follow the actions below. The Medical Officer can see this report and will look at tomorrow’s result.', medic: 'Review within 24 hours. Re-check at the next briefing.' },
    { level: 'cmo', title: 'Medical Officer review today', astronaut: 'The Medical Officer has your detailed report and will see you today. Until then, follow the actions below.',
      medic: far ? `Examine today and order confirmatory tests. Send a store-and-forward summary to the flight surgeon (reply expected after ~${rt} min at the earliest).` : 'Examine today and order confirmatory tests. Brief the flight surgeon at the next private medical conference.' },
    { level: 'surgeon', title: 'Immediate evaluation', astronaut: 'Stop your current task and go to the Medical Officer now. They already have your data.',
      medic: far ? `Start the onboard emergency protocol now — a reply from Earth takes at least ${rt} minutes. Transmit the data packet immediately.` : 'Evaluate immediately and open a private medical conference with the flight surgeon.' },
  ][rank];
}

// ------------------------------------------------------------------ cached access for the UI

const cache = new Map();
store.subscribe((what) => { if (what !== 'local') cache.clear(); });
export function assessSession(crewId, session) {
  if (!session) return null;
  const prior = store.prior(crewId, session);
  const key = `${session.id}|${store.state.mission.profile}|${prior.length}`;
  if (!cache.has(key)) cache.set(key, assess(store.crew(crewId), session, prior, store.mission));
  return cache.get(key);
}
export const assessLatest = (crewId) => assessSession(crewId, store.latest(crewId));
