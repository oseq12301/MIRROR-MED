// In-browser test suite (no build tools needed). Open tests/index.html through the local server.
import { gauss, hash, rng } from '../js/util.js';
import { dominant, spectrum } from '../js/signal/dsp.js';
import { RPPG } from '../js/signal/rppg.js';
import { Ocular } from '../js/signal/ocular.js';
import { Facial, Resp } from '../js/signal/facial.js';
import { SynthFace } from '../js/core/synthface.js';
import { meanRGB } from '../js/core/geometry.js';
import { CREW_BY_ID, MISSION_DAY_0, seedSessions, synthParams, truthFor } from '../js/data/crew.js';
import { METRICS, MISSIONS } from '../js/data/metrics.js';
import { assess, bandStatus } from '../js/analysis/assess.js';
import { astronautReport } from '../js/analysis/report.js';

const results = [];
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
function near(actual, expected, tol, label) {
  if (!(Math.abs(actual - expected) <= tol)) throw new Error(`${label}: got ${Number(actual).toFixed(2)}, expected ${Number(expected).toFixed(2)} ± ${tol}`);
  return `${label} ${Number(actual).toFixed(1)} (target ${Number(expected).toFixed(1)})`;
}
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };

/** Today's session as a perfect sensor would record it. */
function todaySession(crew, day = MISSION_DAY_0) {
  const t = truthFor(crew, day), metrics = {};
  for (const id of Object.keys(METRICS)) if (t[id] != null && !Number.isNaN(t[id])) metrics[id] = { v: t[id], q: 0.9 };
  return { id: 'today-' + crew.id, crewId: crew.id, day, ts: Date.now(), durationSec: 600, source: 'sim', metrics, env: { co2: 2.6 }, quality: { lock: 1, light: 0.9, motion: 0.9, snr: 0.9 } };
}
const assessToday = (id, mission = 'iss') => {
  const crew = CREW_BY_ID[id], ses = todaySession(crew);
  return { crew, ses, a: assess(crew, ses, seedSessions(crew), { ...MISSIONS[mission], day: MISSION_DAY_0 }) };
};

// ---------------------------------------------------------------- signal processing

test('FFT finds a 1.2 Hz tone', () => {
  const fs = 30, x = Array.from({ length: 360 }, (_, i) => Math.sin(2 * Math.PI * 1.2 * (i / fs)) + 0.3 * Math.sin(2 * Math.PI * 0.2 * (i / fs)));
  const { power, df } = spectrum(x, fs);
  return near(dominant(power, df, 0.7, 3.3).f, 1.2, 0.02, 'peak Hz');
});

function synthRgb(hr, rmssd, seconds, seed, fpsJitter = true) {
  const r = rng(seed), out = [];
  let t = 0, beat = 0, ibi = 60 / hr;
  while (t < seconds) {
    while (t >= beat + ibi) { beat += ibi; ibi = 60 / hr + gauss(r) * (rmssd / 1000 / Math.SQRT2); }
    const ph = (t - beat) / ibi, p = Math.sin(2 * Math.PI * ph) + 0.35 * Math.sin(4 * Math.PI * ph - 0.6);
    const light = 1 + 0.03 * Math.sin(0.9 * t); // slow illumination change the algorithm must reject
    out.push([t, [(190 + 0.6 * p) * light + gauss(r) * 0.15, (140 + 1.3 * p) * light + gauss(r) * 0.15, (120 + 0.5 * p) * light + gauss(r) * 0.15]]);
    t += fpsJitter ? 1 / 30 + (r() - 0.5) * 0.012 : 1 / 30;
  }
  return out;
}
for (const [hr, rmssd] of [[56, 55], [72, 40], [104, 18]]) {
  test(`rPPG recovers ${hr} BPM and HRV from an uneven-frame-rate colour signal`, () => {
    const rp = new RPPG();
    for (const [t, rgb] of synthRgb(hr, rmssd, 60, hr)) rp.push(t, rgb);
    ok(rp.conf > 0.6, `confidence too low: ${rp.conf.toFixed(2)}`);
    return near(rp.hr, hr, 2, 'HR') + ' · ' + near(rp.rmssd, rmssd, Math.max(12, rmssd * 0.4), 'RMSSD');
  });
}
test('rPPG reports low confidence on pure noise', () => {
  const rp = new RPPG(), r = rng(5);
  for (let i = 0; i < 900; i++) rp.push(i / 30, [180 + gauss(r) * 2, 140 + gauss(r) * 2, 120 + gauss(r) * 2]);
  ok(rp.conf < 0.45, `confidence on noise should be low, got ${rp.conf.toFixed(2)}`);
  return `confidence ${rp.conf.toFixed(2)}`;
});

test('rPPG refuses to report a heart rate for a frozen image', () => {
  const rp = new RPPG();
  for (let i = 0; i < 900; i++) rp.push(i / 30, [181.25, 139.5, 118.75]);
  ok(rp.conf === 0 && Number.isNaN(rp.hr), `a still photo has no pulse, got ${rp.hr} BPM at confidence ${rp.conf}`);
  return 'no heart rate';
});

// ---------------------------------------------------------------- full pipeline on the synthetic feed

function runPipeline(crewId, seconds = 60) {
  const crew = CREW_BY_ID[crewId], truth = truthFor(crew, MISSION_DAY_0);
  const face = new SynthFace(synthParams(truth, crew), hash(crewId));
  const c = document.createElement('canvas');
  c.width = 640; c.height = 480;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const rp = new RPPG(), oc = new Ocular(), fa = new Facial(), re = new Resp();
  for (let i = 0; i < seconds * 30; i++) {
    const t = i / 30, geo = face.step(t);
    face.draw(ctx);
    let r = 0, g = 0, b = 0, n = 0;
    for (const roi of Object.values(geo.roi)) { const m = meanRGB(ctx, roi, 640, 480); r += m[0] * m[3]; g += m[1] * m[3]; b += m[2] * m[3]; n += m[3]; }
    rp.push(t, [r / n, g / n, b / n]); oc.push(t, geo); fa.push(t, geo); re.push(t, geo);
  }
  return { truth, rp, oc, f: fa.finals(), re };
}
for (const id of ['vasquez', 'okafor', 'novak']) {
  test(`Pixels → measurements: synthetic ${id} is measured close to the scripted physiology`, () => {
    const { truth, rp, oc, f, re } = runPipeline(id, 75);
    return [
      near(rp.hr, truth.hr, 3, 'HR'), near(rp.rmssd, truth.hrv, Math.max(14, truth.hrv * 0.45), 'HRV'), near(re.rate, truth.rr, 1.5, 'RR'),
      near(oc.blinkRate, truth.blinkRate, 3.5, 'blink/min'), near(oc.blinkDur, truth.blinkDur, 45, 'blink ms'), near(oc.perclos, truth.perclos, 3.5, 'PERCLOS'),
      near(oc.stability, truth.gazeStab, 5, 'gaze'), near(f.headMotion, truth.headMotion, 0.5, 'sway'), near(f.asym, truth.asym, 0.5, 'asym'),
      near(f.edema, truth.edema, 2.5, 'edema'), near(f.valence, truth.valence, 5, 'affect'), near(f.tension, truth.tension, 5, 'tension'),
      near(f.expressivity, truth.expressivity, 8, 'expressivity'), near(f.smile, truth.smile, 5, 'smile %'),
    ].join(' · ');
  });
}

// ---------------------------------------------------------------- assessment logic

test('Reference bands classify values', () => {
  ok(bandStatus(METRICS.spo2, 97) === 'nominal', 'SpO2 97 should be nominal');
  ok(bandStatus(METRICS.spo2, 92) === 'attention', 'SpO2 92 should be attention');
  ok(bandStatus(METRICS.spo2, 88) === 'critical', 'SpO2 88 should be critical');
  ok(bandStatus(METRICS.hr, 72) === 'nominal' && bandStatus(METRICS.hr, 130) === 'critical', 'HR bands');
  ok(bandStatus(METRICS.sleep, 5.4) === 'attention', 'Sleep 5.4 h should be attention');
  return 'ok';
});
test('History is seeded with 30 sessions per crew member; the guest profile starts empty', () => {
  ok(seedSessions(CREW_BY_ID.vasquez).length === 30, '30 sessions expected');
  ok(seedSessions(CREW_BY_ID.guest).length === 0, 'guest has no history');
  return 'ok';
});
test('Nominal crew member: no findings, no escalation', () => {
  const { a } = assessToday('vasquez');
  ok(a.overall === 'nominal', `overall ${a.overall}; findings: ${a.findings.map((f) => f.id)}`);
  ok(a.escalation.level === 'none', 'no escalation expected');
  return `readiness ${a.readiness}, ${a.counts.flagged} isolated flags`;
});
test('Sleep-debt scenario is recognised as fatigue needing Medical Officer review', () => {
  const { a } = assessToday('okafor');
  const f = a.findings.find((x) => x.id === 'fatigue');
  ok(f, `fatigue finding missing; got ${a.findings.map((x) => x.id)}`);
  ok(f.severity === 2 && a.overall === 'attention', `expected attention, got ${a.overall}`);
  ok(f.medic.followUps.includes('cognition'), 'cognition test should be suggested');
  ok(a.escalation.level === 'cmo', 'should escalate to the Medical Officer');
  return `readiness ${a.readiness}; evidence: ${f.evidence.length} signals`;
});
test('Fluid-shift scenario raises a SANS watch with eye imaging suggested', () => {
  const { a } = assessToday('tanaka');
  const f = a.findings.find((x) => x.id === 'fluid');
  ok(f, `fluid finding missing; got ${a.findings.map((x) => x.id)}`);
  ok(f.medic.followUps.includes('oct'), 'OCT should be suggested');
  ok(a.metrics.edema.base && a.metrics.edema.z > 2.5, 'edema should deviate from personal baseline');
  return `edema z = ${a.metrics.edema.z.toFixed(1)}σ, overall ${a.overall}`;
});
test('Acute infection scenario: fever pattern, not mislabelled as stress', () => {
  const { a } = assessToday('novak');
  ok(a.findings[0].id === 'febrile', `top finding should be febrile, got ${a.findings.map((x) => x.id)}`);
  ok(a.overallRank >= 2, 'at least attention');
  ok(!a.findings.some((x) => x.id === 'cardio'), 'tachycardia is explained by fever, no separate cardio finding');
  return `overall ${a.overall}, findings: ${a.findings.map((x) => x.id).join(', ')}`;
});
test('A single stray reading does not raise the overall status', () => {
  const crew = CREW_BY_ID.vasquez, ses = todaySession(crew);
  const base = seedSessions(crew), mission = { ...MISSIONS.iss, day: MISSION_DAY_0 };
  ses.metrics.blinkRate.v = 25.5; // clearly above this person's usual 16, but inside the healthy range
  const a = assess(crew, ses, base, mission);
  ok(a.metrics.blinkRate.status === 'watch', `the metric itself should be on watch, got ${a.metrics.blinkRate.status}`);
  ok(a.overall === 'nominal', `overall should stay nominal, got ${a.overall}`);
  ses.metrics.blinkRate.v = 31; // far from baseline, still alone: worth a note, never an alarm
  const b = assess(crew, ses, base, mission);
  ok(b.overall === 'watch', `a lone large deviation should be a watch, got ${b.overall}`);
  return 'small deviation → nominal overall; large lone deviation → watch';
});
test('Hypoxia is critical and triggers immediate evaluation', () => {
  const crew = CREW_BY_ID.vasquez, ses = todaySession(crew);
  ses.metrics.spo2.v = 87; ses.metrics.sto2.v = 44;
  const a = assess(crew, ses, seedSessions(crew), { ...MISSIONS.iss, day: MISSION_DAY_0 });
  ok(a.overall === 'critical' && a.findings[0].id === 'hypoxia', `got ${a.overall} / ${a.findings[0]?.id}`);
  ok(a.escalation.level === 'surgeon', 'immediate escalation');
  return 'critical';
});
// ---------------------------------------------------------------- patterns across days

const pattern = (a, id) => a.wellbeing.patterns.find((p) => p.id === id);
test('Mood sliding over two weeks is recognised as a sustained pattern — as screening, not diagnosis', () => {
  const { crew, ses, a } = assessToday('reyes');
  const p = pattern(a, 'mood'), f = a.findings.find((x) => x.id === 'mood');
  ok(p.level === 'sustained', `expected sustained, got ${p.level} (${p.days}/${p.observed} days)`);
  ok(f && f.severity === 2, `mood finding should need attention; findings: ${a.findings.map((x) => x.id + ':' + x.severity)}`);
  ok(f.medic.followUps.includes('phq') && f.medic.followUps.includes('pmc'), 'questionnaire and private conference should be suggested');
  ok(/not a diagnosis/i.test(f.rationale), 'the medical text must say it is not a diagnosis');
  const text = JSON.stringify(astronautReport(crew, ses, a));
  ok(!/depress|diagnos|disorder/i.test(text), 'the astronaut must not be given a clinical label');
  ok(!a.findings.some((x) => x.id === 'isolated'), 'mood markers should be explained by the pattern, not listed as stray readings');
  return `${p.days}/${p.observed} days · markers: ${p.markers.filter((m) => m.flagged).map((m) => m.id + ' ' + m.flagged).join(', ')}`;
});
test('The mood pattern is absent a week into the slide and emerging before it is sustained', () => {
  const crew = CREW_BY_ID.reyes, mission = { ...MISSIONS.iss, day: MISSION_DAY_0 };
  const levelOn = (day) => {
    const ses = todaySession(crew, day);
    return pattern(assess(crew, ses, seedSessions(crew, day), mission), 'mood').level;
  };
  const seq = [128, 134, 142].map(levelOn);
  ok(seq[0] === 'none', `day 128 should show no pattern yet, got ${seq[0]}`);
  ok(seq[1] !== 'none', `day 134 should show at least an emerging pattern, got ${seq[1]}`);
  ok(seq[2] === 'sustained', `day 142 should be sustained, got ${seq[2]}`);
  return seq.join(' → ');
});
test('Sleep-debt scenario shows accumulating fatigue across days, and no mood pattern', () => {
  const { a } = assessToday('okafor');
  ok(pattern(a, 'fatigue').level === 'sustained', `fatigue pattern: ${pattern(a, 'fatigue').level}`);
  ok(pattern(a, 'mood').level === 'none', `tiredness must not be read as low mood, got ${pattern(a, 'mood').level}`);
  return `fatigue on ${pattern(a, 'fatigue').days}/${pattern(a, 'fatigue').observed} days`;
});
test('Healthy crew member: no pattern, even with one bad day in the window', () => {
  const crew = CREW_BY_ID.vasquez, ses = todaySession(crew), hist = seedSessions(crew);
  const bad = hist[hist.length - 3].metrics;
  bad.valence.v -= 25; bad.expressivity.v -= 30; bad.smile.v = 0; bad.sleep.v = 4.8; bad.perclos.v += 12; bad.blinkDur.v += 150;
  const a = assess(crew, ses, hist, { ...MISSIONS.iss, day: MISSION_DAY_0 });
  for (const p of a.wellbeing.patterns) ok(p.level === 'none', `${p.id} should be none, got ${p.level} (${p.days} days)`);
  ok(a.overall === 'nominal', `overall ${a.overall}`);
  return a.wellbeing.patterns.map((p) => `${p.id} ${p.days}d`).join(' · ');
});

test('A live alert during the session is not averaged away', () => {
  const crew = CREW_BY_ID.vasquez, ses = todaySession(crew);
  ses.metrics.spo2.v = 95.5; // session average looks fine…
  ses.alerts = [{ id: 'spo2', t: 41, text: 'SpO₂ 88% — below 90%' }]; // …but it dipped below 90%
  const a = assess(crew, ses, seedSessions(crew), { ...MISSIONS.iss, day: MISSION_DAY_0 });
  ok(a.overall === 'critical', `expected critical, got ${a.overall}`);
  ok(astronautReport(crew, ses, a).actions.some((x) => x.id === 'seeMedic'), 'astronaut must be sent to the Medical Officer');
  return a.findings[0].title;
});
test('Escalation advice adapts to the communication delay', () => {
  const near_ = assessToday('novak', 'iss').a.escalation.medic, far = assessToday('novak', 'mars').a.escalation.medic;
  ok(near_ !== far && /28 min/.test(far), `Mars advice should mention the 28-minute round trip: ${far}`);
  return far;
});
test('Low signal quality yields "no data" instead of a status', () => {
  const crew = CREW_BY_ID.vasquez, ses = todaySession(crew);
  ses.metrics.hr = { v: 140, q: 0.1 };
  const a = assess(crew, ses, seedSessions(crew), { ...MISSIONS.iss, day: MISSION_DAY_0 });
  ok(a.metrics.hr.status === 'nodata', 'unreliable HR must not be judged');
  return 'ok';
});
test('Camera sessions are not judged against a synthetic-feed baseline', () => {
  const crew = CREW_BY_ID.vasquez, ses = { ...todaySession(crew), source: 'camera' };
  const a = assess(crew, ses, seedSessions(crew), { ...MISSIONS.iss, day: MISSION_DAY_0 });
  ok(a.metrics.hr.base === null, 'no baseline for camera HR yet');
  ok(a.metrics.coreTemp.base !== null, 'sensor-independent metrics keep their baseline');
  return 'ok';
});
test('Astronaut report is short and jargon-free', () => {
  const { crew, ses, a } = assessToday('okafor');
  const r = astronautReport(crew, ses, a);
  ok(r.observations.length <= 4 && r.actions.length <= 6, 'too much content for the astronaut');
  ok(!/PERCLOS|RMSSD|σ/.test(JSON.stringify(r.observations)), 'clinical jargon leaked into the astronaut report');
  ok(r.actions.some((x) => x.id === 'sleep'), 'sleep action expected');
  return `${r.observations.length} observations, ${r.actions.length} actions`;
});

// ---------------------------------------------------------------- runner

const list = document.getElementById('out');
(async () => {
  for (const [name, fn] of tests) {
    const t0 = performance.now();
    let res;
    try { res = { name, pass: true, info: await fn() }; } catch (e) { res = { name, pass: false, info: e.message }; console.error(name, e); }
    res.ms = Math.round(performance.now() - t0);
    results.push(res);
    const li = document.createElement('li');
    li.className = res.pass ? 'pass' : 'fail';
    li.textContent = `${res.pass ? 'PASS' : 'FAIL'}  ${name} — ${res.info} (${res.ms} ms)`;
    list.append(li);
    await new Promise((r) => setTimeout(r));
  }
  const failed = results.filter((r) => !r.pass).length;
  document.getElementById('sum').textContent = `${results.length - failed} / ${results.length} passed`;
  window.__tests = { done: true, failed, results };
})();
