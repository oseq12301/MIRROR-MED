// Well-being over time: patterns that only exist across many days.
//
// A single briefing cannot tell a tired day from accumulating fatigue, or a quiet morning from a
// mood that has been sliding for two weeks. This module looks at the last days of sessions and
// asks, for a handful of markers, on how many days each was clearly worse than this person's own
// earlier norm. A day counts toward a pattern only when several markers agree; a pattern is
// reported only when enough days count. One bad day never triggers anything.
//
// This is SCREENING, not diagnosis: explainable rules on markers described in the behavioural
// literature (reduced positive affect, flattened expression, psychomotor slowing, disturbed
// sleep). The output is a reason to talk to someone, never a label.
import { mean, std } from '../util.js';
import { METRICS } from '../data/metrics.js';

const MIN_Q = 0.35;
const Z_BAD = 1.25;           // how far (in personal SDs) a marker must be on the wrong side to count for a day
const REF_SESSIONS = 10;      // the earliest sessions before the window form the reference norm
const MIN_REF = 5;

// dir: which side is "worse" for this pattern (not always the metric's own direction —
// reduced head movement is a slowing sign here, although more movement is the usual concern).
export const PATTERNS = [
  { id: 'mood', name: 'Low-mood signs', window: 14, emerging: 5, sustained: 10, need: 2, core: ['expressivity', 'smile'], minMarkers: 3,
    markers: [['valence', 'low'], ['expressivity', 'low'], ['smile', 'low'], ['headMotion', 'low'], ['sleep', 'low']],
    what: 'Less positive expression, a flatter and less animated face, slower movement and shorter sleep, persisting across days.' },
  { id: 'fatigue', name: 'Accumulating fatigue', window: 10, emerging: 4, sustained: 7, need: 2, minMarkers: 2,
    markers: [['perclos', 'high'], ['blinkDur', 'high'], ['sleep', 'low']], // independent signals only: a derived index would count the same evidence twice
    what: 'Eyelid closure, slow blinks and short sleep on most recent days: sleep debt rather than one bad night.' },
  { id: 'stress', name: 'Sustained stress load', window: 10, emerging: 4, sustained: 7, need: 2, minMarkers: 2,
    markers: [['tension', 'high'], ['hrv', 'low'], ['noseDT', 'high'], ['hr', 'high']],
    what: 'Autonomic and facial stress markers elevated on most recent days.' },
];

const srcClass = (s) => (s === 'camera' ? 'camera' : 'synthetic');

/** Latest session of each mission day, oldest first, restricted to the feed type of the current session. */
function byDay(sessions) {
  const cur = sessions[sessions.length - 1];
  const days = new Map();
  for (const s of sessions) if (srcClass(s.source) === srcClass(cur.source)) days.set(s.day, s);
  return [...days.values()].sort((a, b) => a.day - b.day);
}

/**
 * @param sessions all sessions of one crew member up to and including the one being assessed
 * @returns {{ready:boolean, patterns:Array}} one entry per pattern with level none | emerging | sustained
 */
export function wellbeing(sessions) {
  if (!sessions.length) return { ready: false, patterns: [] };
  const days = byDay(sessions);
  const patterns = PATTERNS.map((P) => {
    const win = days.slice(-P.window), before = days.slice(0, Math.max(0, days.length - win.length)).slice(0, REF_SESSIONS);
    const out = { id: P.id, name: P.name, what: P.what, window: P.window, level: 'none', days: 0, observed: win.length, strip: [], markers: [], ready: before.length >= MIN_REF && win.length >= P.emerging };
    if (!out.ready) return out;
    const stat = {};
    for (const [id, dir] of P.markers) {
      const ref = before.filter((s) => s.metrics[id]?.q >= MIN_Q).map((s) => s.metrics[id].v);
      if (ref.length < MIN_REF) continue;
      stat[id] = { dir, mean: mean(ref), sd: Math.max(std(ref), METRICS[id].floor * 0.7), flagged: 0, lastZ: null };
    }
    for (const s of win) {
      const hits = [];
      let seen = 0;
      for (const [id, st] of Object.entries(stat)) {
        const m = s.metrics[id];
        if (!m || m.q < MIN_Q) continue;
        seen++;
        const z = (m.v - st.mean) / st.sd;
        st.lastZ = z;
        if ((st.dir === 'low' ? -z : z) >= Z_BAD) { hits.push(id); st.flagged++; }
      }
      const counts = hits.length >= P.need && (!P.core || hits.some((id) => P.core.includes(id)));
      if (counts) out.days++;
      out.strip.push({ day: s.day, n: hits.length, hit: counts, nodata: seen === 0, hits });
    }
    out.markers = Object.entries(stat).map(([id, st]) => ({ id, dir: st.dir, flagged: st.flagged, z: st.lastZ, ref: st.mean }))
      .sort((a, b) => b.flagged - a.flagged);
    const recent = out.strip.slice(-7).filter((d) => d.hit).length;
    const strong = out.markers.filter((m) => m.flagged >= Math.ceil(P.emerging / 2)).length;
    if (out.days >= P.sustained && strong >= P.minMarkers) out.level = 'sustained';
    // "emerging" must be current: most of the counted days lie in the last week
    else if (out.days >= P.emerging && recent >= Math.min(P.emerging, 4) - 1 && strong >= 2) out.level = 'emerging';
    return out;
  });
  return { ready: patterns.some((p) => p.ready), patterns };
}
