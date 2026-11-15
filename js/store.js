// Persistent application state (localStorage). Everything stays on the device: on a spacecraft
// there is no cloud to depend on. Other tabs are kept in sync through the `storage` event.
import { Emitter, uid } from './util.js';
import { CREW, CREW_BY_ID, MISSION_DAY_0, seedSessions } from './data/crew.js';
import { MISSIONS } from './data/metrics.js';

const KEY = 'mirror-med/v5';

function freshState() {
  const now = Date.now();
  const sessions = {}, game = {}, notes = {}, orders = {};
  for (const c of CREW) {
    sessions[c.id] = seedSessions(c, MISSION_DAY_0, now);
    game[c.id] = { points: c.points, streak: c.streak, lastDay: c.noHistory ? null : MISSION_DAY_0 - 1, done: {} };
    notes[c.id] = [];
    orders[c.id] = [];
  }
  notes.tanaka.push({ id: uid('n'), ts: now - 5 * 86400000, day: MISSION_DAY_0 - 5, author: 'CMO', text: 'Facial edema index trending up for a week. No visual complaints. Continue monitoring; consider OCT if the trend persists.' });
  notes.okafor.push({ id: uid('n'), ts: now - 2 * 86400000, day: MISSION_DAY_0 - 2, author: 'CMO', text: 'Sleep shifted for cargo vehicle docking ops. Reports difficulty falling asleep.' });
  return {
    version: 5,
    mission: { profile: 'iss', day: MISSION_DAY_0 },
    settings: { source: 'camera', briefingSec: 60, autoCycle: true },
    sessions, game, notes, orders, escalations: [],
  };
}

class Store extends Emitter {
  constructor() {
    super();
    this.state = this.load();
    window.addEventListener('storage', (e) => {
      if (e.key === KEY) { this.state = this.load(); this.emit('change', 'remote'); }
    });
  }
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s.version === 5) return s;
      }
    } catch (e) { console.warn('State load failed, reseeding', e); }
    const s = freshState();
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: run in memory */ }
    return s;
  }
  reload() { this.state = this.load(); this.emit('change', 'remote'); }
  save(what = 'local') {
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch (e) { console.warn('State save failed', e); }
    this.emit('change', what);
  }
  reset() { this.state = freshState(); this.save('reset'); }
  subscribe(fn) { return this.on('change', fn); }

  // ---- read
  get mission() { return { ...MISSIONS[this.state.mission.profile], day: this.state.mission.day }; }
  get day() { return this.state.mission.day; }
  get settings() { return this.state.settings; }
  crew(id) { return CREW_BY_ID[id]; }
  get roster() { return CREW; }
  sessions(id) { return this.state.sessions[id] || []; }
  session(id, sid) { return this.sessions(id).find((s) => s.id === sid); }
  latest(id) { const s = this.sessions(id); return s[s.length - 1] || null; }
  /** Sessions strictly before the given one, oldest first. */
  prior(id, session) { const all = this.sessions(id); const i = all.indexOf(session); return i < 0 ? all.filter((s) => s.ts < session.ts) : all.slice(0, i); }
  notes(id) { return this.state.notes[id] || []; }
  orders(id) { return this.state.orders[id] || []; }
  game(id) { return this.state.game[id]; }
  doneToday(id) { return this.game(id).done[this.day] || {}; }

  // ---- write
  setMission(profile) { this.state.mission.profile = profile; this.save(); }
  setSetting(k, v) { this.state.settings[k] = v; this.save(); }
  advanceDay() { this.state.mission.day += 1; this.save(); }
  addSession(crewId, session) {
    this.state.sessions[crewId].push(session);
    const g = this.game(crewId);
    if (g.lastDay !== session.day) {
      g.streak = g.lastDay === session.day - 1 ? g.streak + 1 : 1;
      g.lastDay = session.day;
      g.points += 50;
    }
    this.save('session');
  }
  ack(crewId, sid, by = 'CMO') { const s = this.session(crewId, sid); if (s) { s.ack = { by, ts: Date.now() }; this.save(); } }
  addNote(crewId, text, author = 'CMO') {
    this.state.notes[crewId].push({ id: uid('n'), ts: Date.now(), day: this.day, author, text });
    this.save();
  }
  addOrder(crewId, exam, reason, sessionId) {
    if (this.orders(crewId).some((o) => o.exam === exam && o.status === 'ordered')) return;
    this.state.orders[crewId].push({ id: uid('o'), ts: Date.now(), day: this.day, exam, reason, sessionId, status: 'ordered' });
    this.save();
  }
  setOrder(crewId, orderId, status, result) {
    const o = this.orders(crewId).find((x) => x.id === orderId);
    if (o) { o.status = status; if (result !== undefined) o.result = result; o.doneTs = Date.now(); this.save(); }
  }
  escalate(crewId, sessionId, summary) {
    const m = this.mission;
    const e = { id: uid('e'), ts: Date.now(), day: this.day, crewId, sessionId, summary, delaySec: m.commDelaySec, status: 'sent' };
    this.state.escalations.push(e);
    this.save();
    return e;
  }
  toggleAction(crewId, actionId, pts) {
    const g = this.game(crewId);
    const d = (g.done[this.day] ||= {});
    if (d[actionId]) { delete d[actionId]; g.points -= pts; } else { d[actionId] = true; g.points += pts; }
    this.save();
  }
}

export const store = new Store();
