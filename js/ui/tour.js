// Guided demo tour: a bar at the bottom of every screen that tells a first-time visitor what
// they are looking at, what to try, and takes them to the next part of the product.
import { clear, h } from '../util.js';
import { store } from '../store.js';
import { engine } from '../core/engine.js';
import { go, toast } from './components.js';

const KEY = 'mirror-med/tour';
const HERO = 'okafor'; // the crew member whose story the tour follows (accumulating sleep debt)

export const STEPS = [
  { id: 'briefing', short: 'Briefing', match: /^#\/astro\/okafor\/briefing/, go: () => `#/astro/${HERO}/briefing?src=camera`,
    title: 'You are the astronaut — just attend the briefing',
    look: 'Allow the camera: you sit in for flight engineer Marcus Okafor. Click nothing. While the briefing plays, the mirror reads your real pulse, breathing and eyes through eight sensor layers. No camera? A simulated astronaut steps in automatically.',
    try: 'Click a layer name under the mirror (Pulse, Thermal, Ocular…) to hold it. The summary appears by itself when the briefing ends.' },
  { id: 'summary', short: 'Astronaut summary', match: /^#\/astro\/okafor\/report/, go: () => `#/astro/${HERO}/report/${store.latest(HERO)?.id}`,
    title: 'The astronaut gets a simple summary',
    look: 'One status, plain language, no clinical numbers. Marcus has been sleeping less for ten days — MIRROR-MED flags the fatigue and says exactly what to do today.',
    try: 'Tick an action to earn wellness points. Click the points on the body figure. Open “How was this measured?”.' },
  { id: 'board', short: 'Medical console', match: /^#\/medic\/?$/, go: () => '#/medic',
    title: 'The Medical Officer sees the whole crew',
    look: 'Same data, different role: the crew is sorted by urgency. Each card shows the finding, key vitals and how far they are from that person’s own baseline.',
    try: 'Notice Marcus’s new session is “awaiting review”. Four other crew members carry their own stories (fever, fluid shift, a mood sliding over weeks, nominal).' },
  { id: 'report', short: 'Detailed report', match: /^#\/medic\/crew\/okafor/, go: () => `#/medic/crew/${HERO}`,
    title: 'The detailed medical report',
    look: 'Findings with reasoning and evidence, the related NASA risk, then every measurement with baseline, reference range, data quality and source (CAM = measured, SIM = simulated).',
    try: 'Click “+ Cognition battery” to order a follow-up exam. Scroll down and click a table row to see its 30-day trend. Try “Send summary to flight surgeon”. Afterwards open Sofia Reyes from the crew board: her “Well-being over time” panel shows a mood pattern that only exists across days.' },
  { id: 'live', short: 'Live sensor array', match: /^#\/medic\/live/, go: () => '#/medic/live?auto=novak&src=camera&grid=1',
    title: 'Eight cameras, one face, real time',
    look: 'Every imaging layer at once: face mesh, pulse, thermal, vascular, oxygenation, UV skin, 3D depth and eye tracking, with live telemetry on the right. Cyan values are measured from your camera; violet ones are simulated sensors.',
    try: 'Click a tile to enlarge it. Then press the “Hypoxia event” button at the top and watch the live alert fire.' },
];

let idx = Number(sessionStorage.getItem(KEY) ?? -1);
let bar = null;

// Minimised = collapsed to a small pill. There is deliberately no way to close the tour from the
// bar: visitors should reach the end. A new step always opens expanded so its instructions are seen.
let min = sessionStorage.getItem(KEY + ':min') === '1';

function setMin(v) {
  min = v;
  if (v) sessionStorage.setItem(KEY + ':min', '1'); else sessionStorage.removeItem(KEY + ':min');
  render();
}

function set(i) {
  if (i !== idx) { min = false; sessionStorage.removeItem(KEY + ':min'); }
  idx = i;
  if (i < 0) sessionStorage.removeItem(KEY); else sessionStorage.setItem(KEY, String(i));
  render();
}

/** Stop a session this window is hosting so the next step can start its own. */
function endSession() { if (engine.busy && !engine.remote) engine.stop({ save: true }); }

function next() {
  const s = STEPS[idx];
  if (s.id === 'briefing' && engine.running && !engine.remote && engine.session?.crewId === HERO) {
    if (engine.session.elapsed < 13) { toast('Give the sensors a few more seconds…'); return; }
    engine.stop({ save: true }); // the briefing screen opens the summary by itself
    return;
  }
  endSession();
  if (idx >= STEPS.length - 1) { set(-1); go('#/'); toast('Tour complete. Explore freely — or run it again from the start screen.', 'ok'); return; }
  const from = roleOf(idx), to = roleOf(idx + 1);
  set(idx + 1);
  go(STEPS[idx].go());
  if (from !== to) roleChange(to);
}

const FIRST_MEDIC = 2; // steps before this one are seen as the astronaut, the rest as the Medical Officer
const roleOf = (i) => (i < FIRST_MEDIC ? 'astro' : 'medic');
const ROLE_NAME = { astro: 'Astronaut', medic: 'Medical Officer' };

/** Full-screen card that makes the change of role impossible to miss. */
function roleChange(to) {
  const card = h('div.role-change', { class: 'to-' + to },
    h('div.rc-box',
      h('div.rc-k', 'ROLE CHANGE'),
      h('div.rc-row', h('span.rc-from', ROLE_NAME[to === 'medic' ? 'astro' : 'medic']), h('span.rc-arrow', '→'), h('span.rc-to', ROLE_NAME[to])),
      h('p', to === 'medic'
        ? 'Same session, same data — now through the eyes of the crew’s Medical Officer: full detail instead of a simple summary.'
        : 'Back to the astronaut’s simple view.')));
  document.body.append(card);
  setTimeout(() => { card.classList.add('out'); setTimeout(() => card.remove(), 500); }, 2300);
  card.addEventListener('click', () => card.remove());
}
function back() {
  if (idx <= 0) return;
  endSession();
  set(idx - 1);
  go(STEPS[idx].go());
}

function nextLabel() {
  const s = STEPS[idx];
  if (idx === STEPS.length - 1) return 'Finish tour ✓';
  if (s.id === 'briefing' && engine.running && engine.session?.crewId === HERO) return 'Skip to summary →';
  if (roleOf(idx) !== roleOf(idx + 1)) return `Next: switch to ${ROLE_NAME[roleOf(idx + 1)]} →`;
  return `Next: ${STEPS[idx + 1].short} →`;
}

function render() {
  if (!bar) return;
  const on = idx >= 0;
  document.body.classList.toggle('touring', on);
  document.body.classList.toggle('tour-min', on && min);
  bar.style.display = on ? '' : 'none';
  if (!on) return;
  const s = STEPS[idx];
  const dots = h('div.tour-steps', ...STEPS.map((x, i) => h('span', { class: i === idx ? 'on' : i < idx ? 'past' : '', title: x.short }, String(i + 1))));
  const role = h('span.tour-role', { class: 'r-' + roleOf(idx) }, `AS ${ROLE_NAME[roleOf(idx)].toUpperCase()}`);
  const nextBtn = h('button.btn.primary', { onclick: next }, nextLabel());
  bar.classList.toggle('min', min);
  if (min) {
    clear(bar).append(
      dots,
      h('button.tour-pill', { onclick: () => setMin(false), title: 'Show tour instructions' },
        h('span.tour-k', `DEMO ${idx + 1}/${STEPS.length}`), role, h('span.tour-pt', s.title)),
      h('div.tour-btns', nextBtn,
        h('button.icon', { onclick: () => setMin(false), title: 'Show tour instructions', 'aria-label': 'Show tour instructions' }, '▴')));
    return;
  }
  clear(bar).append(
    dots,
    h('div.tour-text',
      h('div.tour-t', h('span.tour-k', `DEMO TOUR · ${idx + 1} / ${STEPS.length}`), role, s.title),
      h('div.tour-l', s.look),
      h('div.tour-y', h('b', 'Try: '), s.try)),
    h('div.tour-btns',
      idx > 0 ? h('button.btn.ghost', { onclick: back }, '← Back') : null,
      nextBtn,
      h('button.icon', { onclick: () => setMin(true), title: 'Minimise — the tour keeps going', 'aria-label': 'Minimise the tour' }, '—')));
}

export const tour = {
  get active() { return idx >= 0; },
  start(i = 0) {
    endSession();
    store.setSetting('autoCycle', true);
    set(i);
    go(STEPS[i].go());
  },
  /** Keep the tour in step with wherever the user actually is. */
  sync(hash) {
    if (idx < 0) return;
    const j = STEPS.findIndex((s) => s.match.test(hash));
    if (j >= 0 && j !== idx) set(j); else render();
  },
  mount() {
    bar = document.body.appendChild(h('div.tour', { role: 'region', 'aria-label': 'Demo tour' }));
    engine.on('state', render);
    render();
  },
};
