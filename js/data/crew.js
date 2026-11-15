// Crew roster, physiological "ground truth" per mission day, and seeded history.
//
// Every seeded crew member follows a scripted scenario so the demo can show how MIRROR-MED
// separates a normal day from a slow trend (fatigue, fluid shift) and from an acute change (fever).
import { clamp, gauss, hash, rng } from '../util.js';
import { METRICS } from './metrics.js';
import { deriveIndices } from '../analysis/indices.js';

export const MISSION_DAY_0 = 142;
export const HISTORY_DAYS = 30;

const BASE = {
  hr: 60, hrv: 50, rr: 14, blinkRate: 15, blinkDur: 225, gazeStab: 87, headMotion: 2.1, asym: 1.9, edema: 222,
  valence: 60, tension: 24, coreTemp: 36.8, noseDT: 2.1, spo2: 97.6, sto2: 67, perfIdx: 2.3, sbp: 114, dbp: 71,
  hydration: 55, dermal: 0.2, pupil: 3.9, plr: 236, sleep: 7.3, expressivity: 55, smile: 12,
};

export const CREW = [
  { id: 'vasquez', name: 'Elena Vasquez', code: 'CDR', role: 'Commander', age: 44, scenario: 'nominal',
    skin: [226, 176, 146], hair: '#2b1b14', hairStyle: 'long', fem: true, eye: '#5a3a22', suit: '#1f4f8f', streak: 23, points: 2140,
    base: { ...BASE, hr: 58, hrv: 52, rr: 13.5, blinkRate: 16, blinkDur: 220, gazeStab: 88, headMotion: 2.0, asym: 1.8, edema: 221, valence: 62, tension: 22, sbp: 112, dbp: 70, sleep: 7.4 } },
  { id: 'okafor', name: 'Marcus Okafor', code: 'FE-1', role: 'Flight Engineer', age: 39, scenario: 'fatigue',
    skin: [146, 100, 74], hair: '#0d0b0a', suit: '#1f4f8f', streak: 9, points: 1385,
    base: { ...BASE, hr: 62, hrv: 46, rr: 14.5, blinkRate: 14, blinkDur: 235, gazeStab: 86, headMotion: 2.4, asym: 2.1, edema: 228, valence: 58, tension: 26, coreTemp: 36.9, noseDT: 2.2, spo2: 97.4, sto2: 66, perfIdx: 2.1, sbp: 118, dbp: 74, hydration: 53, pupil: 4.0, plr: 242, sleep: 7.2 } },
  { id: 'tanaka', name: 'Aiko Tanaka', code: 'MS-1', role: 'Mission Specialist · Science', age: 36, scenario: 'fluid',
    skin: [238, 200, 170], hair: '#16110f', hairStyle: 'bob', fem: true, eye: '#3b2616', suit: '#1f4f8f', streak: 17, points: 1820,
    base: { ...BASE, hr: 60, hrv: 58, rr: 13, blinkRate: 18, blinkDur: 210, gazeStab: 90, headMotion: 1.8, asym: 1.6, edema: 214, valence: 64, tension: 20, coreTemp: 36.7, noseDT: 1.9, spo2: 98.1, sto2: 70, perfIdx: 2.6, sbp: 106, dbp: 66, hydration: 58, pupil: 4.2, plr: 228, sleep: 7.6 } },
  { id: 'novak', name: 'Liam Novak', code: 'PLT', role: 'Pilot', age: 41, scenario: 'infection',
    skin: [232, 190, 164], hair: '#6b4a2a', eye: '#4d7fa3', suit: '#1f4f8f', streak: 12, points: 1560,
    base: { ...BASE, hr: 61, hrv: 50, rr: 14, gazeStab: 87, headMotion: 2.2, asym: 2.0, edema: 225, sbp: 116, dbp: 72 } },
  { id: 'reyes', name: 'Sofia Reyes', code: 'MS-2', role: 'Mission Specialist · Systems', age: 34, scenario: 'lowmood',
    skin: [214, 164, 134], hair: '#5a3d26', suit: '#59616d', streak: 15, points: 1690, fem: true, eye: '#4a3020',
    base: { ...BASE, hr: 59, hrv: 54, rr: 13.8, blinkRate: 17, blinkDur: 215, gazeStab: 88, headMotion: 2.3, asym: 1.7, edema: 219, valence: 66, tension: 21, sbp: 108, dbp: 68, sleep: 7.5, expressivity: 60, smile: 14 } },
  { id: 'guest', name: 'Guest Subject', code: 'GUEST', role: 'Live demo profile — builds a baseline from your own sessions', age: null, scenario: 'nominal',
    skin: [222, 180, 150], hair: '#3a2a1e', suit: '#3b4a63', streak: 0, points: 0, noHistory: true,
    base: { ...BASE } },
];
// Portraits used by the simulated feed and the avatars. They are generated images of fictional
// people (not real astronauts), stored locally so the station works offline.
for (const c of CREW) if (!c.noHistory) c.photo = new URL(`../../media/crew/${c.id}.jpg`, import.meta.url).href;
export const CREW_BY_ID = Object.fromEntries(CREW.map((c) => [c.id, c]));

const ramp = (d, a, b) => clamp((d - a) / (b - a));

/** Scenario offsets from the personal baseline on a given mission day. */
const SCENARIOS = {
  nominal: () => ({}),
  // Sleep debt accumulating over ten days after a schedule shift.
  fatigue: (d) => {
    const k = ramp(d, 132, 142);
    return { sleep: -2.3 * k, perclosExtra: 10.5 * k, blinkDur: 135 * k, blinkRate: 5 * k, hrv: -9 * k, valence: -13 * k, tension: 9 * k,
      gazeStab: -8 * k, headMotion: 0.9 * k, plr: 26 * k, hr: 3 * k, yawnRate: 0.4 + 5 * k };
  },
  // Slowly increasing headward fluid shift — a SANS watch case.
  fluid: (d) => {
    const k = ramp(d, 124, 142);
    return { edema: 15 * k, plr: 30 * k, gazeStab: -5 * k, sbp: 6 * k, hydration: -3 * k };
  },
  // Mood sliding slowly over more than two weeks: flatter face, fewer smiles, slower movement,
  // shorter sleep. No single day looks alarming — only the pattern across days does.
  lowmood: (d) => {
    const k = ramp(d, 124, 140);
    return { valence: -17 * k, expressivity: -30 * k, smile: -12 * k, headMotion: -0.8 * k, sleep: -0.9 * k, hrv: -7 * k, tension: 5 * k, blinkRate: -3 * k, gazeStab: -3 * k };
  },
  // Acute onset over three days: early infection with a viral-type rash.
  infection: (d) => {
    const k = ramp(d, 139, 142);
    return { coreTemp: 1.0 * k, hr: 21 * k, hrv: -20 * k, rr: 4.5 * k, hydration: -13 * k, dermal: 3.9 * k, spo2: -1.6 * k, tension: 14 * k,
      valence: -15 * k, sleep: -1.2 * k, perfIdx: -0.7 * k, sbp: -4 * k, noseDT: 0.6 * k, sto2: -4 * k };
  },
};

/** Fraction of time the eyes are >=80% closed that ordinary blinks alone produce. See SynthFace for the blink shape. */
export const blinkPerclos = (ratePerMin, durMs) => (ratePerMin * 0.855 * durMs) / 600;

/**
 * Physiological truth for a crew member on a mission day: what a perfect sensor would read.
 * Deterministic in (crew, day) so history, simulation and tests agree.
 */
export function truthFor(crew, day) {
  const r = rng(hash(crew.id + ':' + day));
  const off = (SCENARIOS[crew.scenario] || SCENARIOS.nominal)(day);
  const t = {};
  for (const [id, b] of Object.entries(crew.base)) {
    t[id] = b + (off[id] || 0) + gauss(r) * (METRICS[id]?.sd ?? 0) * 0.75;
  }
  t.spo2 = clamp(t.spo2, 80, 99.6);
  t.sto2 = clamp(t.sto2, 30, 85);
  t.sleep = clamp(t.sleep, 2.5, 9.5);
  t.dermal = Math.max(0, Math.round(t.dermal));
  t.hrv = Math.max(8, t.hrv);
  t.perfIdx = Math.max(0.2, t.perfIdx);
  t.blinkRate = clamp(t.blinkRate, 4, 40);
  t.blinkDur = clamp(t.blinkDur, 120, 600);
  t.gazeStab = clamp(t.gazeStab, 30, 98);
  t.headMotion = Math.max(0.6, t.headMotion);
  t.asym = Math.max(0.3, t.asym);
  t.valence = clamp(t.valence, 5, 95);
  t.tension = clamp(t.tension, 3, 95);
  t.expressivity = clamp(t.expressivity, 8, 95);
  t.smile = clamp(t.smile, 0, 40);
  t.perclosExtra = Math.max(0, (off.perclosExtra || 0) + 0.4 + gauss(r) * 0.5);
  t.perclos = blinkPerclos(t.blinkRate, t.blinkDur) + t.perclosExtra;
  t.yawnRate = Math.max(0, off.yawnRate ?? 0.4); // yawns per 10 minutes
  t.yawns = Math.max(0, Math.round(t.yawnRate * 0.25 + gauss(r) * 0.35));
  Object.assign(t, deriveIndices(t, crew.base));
  return t;
}

/** Thirty days of stored briefings so trends and baselines exist on first launch. */
export function seedSessions(crew, today = MISSION_DAY_0, now = Date.now()) {
  if (crew.noHistory) return [];
  const out = [];
  for (let day = today - HISTORY_DAYS; day < today; day++) {
    const truth = truthFor(crew, day);
    const r = rng(hash('meas:' + crew.id + ':' + day));
    const metrics = {};
    for (const id of Object.keys(METRICS)) {
      if (truth[id] == null || Number.isNaN(truth[id])) continue;
      const m = METRICS[id];
      const noise = m.source === 'der' || id === 'yawns' || id === 'dermal' || id === 'sleep' ? 0 : gauss(r) * m.sd * 0.2;
      metrics[id] = { v: +(truth[id] + noise).toFixed(3), q: +(0.82 + r() * 0.15).toFixed(2) };
    }
    const d = new Date(now - (today - day) * 86400000);
    d.setHours(7, 30 + Math.floor(r() * 12), 0, 0);
    out.push({
      id: `seed-${crew.id}-${day}`, crewId: crew.id, day, ts: d.getTime(), durationSec: 600, source: 'seed', metrics,
      quality: { lock: 0.97, light: 0.9, motion: 0.92, snr: 0.85, overall: +(0.86 + r() * 0.08).toFixed(2) },
      ack: { by: 'CMO', ts: d.getTime() + 3600000 },
    });
  }
  return out;
}

/** Parameters that make the synthetic face behave like this truth. Inverse of the measurement formulas. */
export function synthParams(truth, crew) {
  const bd = truth.tension / 100;
  const net = (truth.valence - 50 + 25 * bd) / (truth.valence >= 50 - 25 * bd ? 60 : 70); // >0 smile, <0 frown
  return {
    skin: crew.skin, hair: crew.hair, suit: crew.suit, hairStyle: crew.hairStyle, fem: crew.fem, eye: crew.eye,
    hr: truth.hr, rmssd: truth.hrv, rr: truth.rr,
    blinkRate: truth.blinkRate, blinkDur: truth.blinkDur / 1000, perclosExtra: truth.perclosExtra, yawnRate: truth.yawnRate,
    gazeSd: (100 - truth.gazeStab) / 450,
    headMotion: truth.headMotion,
    droop: (truth.asym * 0.84) / 60,
    halfWidth: (truth.edema * 0.84) / 200,
    smile: net, tension: bd,
    smileFrac: truth.smile / 100, exprRate: (truth.expressivity / 100) * 0.5, // 0.5 = Facial EXPRESSIVE_RATE
    flush: clamp((truth.coreTemp - 37.2) / 1.5), shadow: clamp((7 - truth.sleep) / 3),
  };
}
