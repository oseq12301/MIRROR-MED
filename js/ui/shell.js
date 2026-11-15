// Application frame: top bar with mission context, live-session indicator, role switch, settings.
import { clear, h, mmss, svg } from '../util.js';
import { store } from '../store.js';
import { engine } from '../core/engine.js';
import { MISSIONS, SOURCES } from '../data/metrics.js';
import { go, modal, segmented, toast } from './components.js';

export const logo = (size = 30) => svg('svg', { viewBox: '0 0 40 40', width: size, height: size, class: 'logo' },
  svg('circle', { cx: 20, cy: 20, r: 17, fill: 'none', stroke: 'currentColor', 'stroke-width': 2 }),
  svg('path', { d: 'M20 3 A17 17 0 0 1 20 37', fill: 'currentColor', opacity: 0.18 }),
  svg('path', { d: 'M8 21 h7 l3 -8 l4 15 l3 -7 h7', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

export function delayText(sec) {
  return sec < 5 ? `${sec.toFixed(1)} s` : `${Math.round(sec / 60)} min`;
}

export function openSettings() {
  const body = h('div.settings');
  const render = () => {
    clear(body);
    const s = store.settings;
    body.append(
      h('label', 'Video feed'),
      segmented([{ value: 'camera', label: 'Live camera' }, { value: 'sim', label: 'Simulated crew feed' }], s.source, (v) => { store.setSetting('source', v); render(); }),
      h('p.hint', s.source === 'camera'
        ? 'Your webcam is analysed on this device. Nothing is uploaded. If no camera is available the simulated feed is used.'
        : 'A synthetic astronaut whose pulse, blinks, breathing and expression follow each crew member’s scripted condition. It runs through the same analysis pipeline as a real camera.'),
      h('label', 'Briefing length'),
      segmented([{ value: 30, label: '30 s' }, { value: 60, label: '1 min' }, { value: 120, label: '2 min' }, { value: 600, label: '10 min' }], s.briefingSec, (v) => { store.setSetting('briefingSec', v); render(); }),
      h('p.hint', 'A real daily planning conference lasts 10–15 minutes. Short lengths are for demonstrations.'),
      h('label', 'Mission profile'),
      segmented(Object.values(MISSIONS).map((m) => ({ value: m.id, label: m.short })), store.state.mission.profile, (v) => { store.setMission(v); render(); }),
      h('p.hint', `${store.mission.name} — ${store.mission.ground}`),
      h('label', 'Demo controls'),
      h('div.row',
        h('button.btn', { onclick: () => { store.advanceDay(); toast(`Mission day advanced to MD ${store.day}`); render(); } }, `Advance to mission day ${store.day + 1}`),
        h('button.btn.danger', { onclick: () => { if (confirm('Erase all sessions, notes and orders and restore the demo data?')) { store.reset(); toast('Demo data restored'); render(); } } }, 'Reset demo data')),
      h('label', 'Where the numbers come from'),
      h('div.legend', ...Object.entries(SOURCES).map(([k, v]) => h('div.row', h('span.src', { class: 'src-' + k }, v.tag), h('span', v.label)))),
      h('p.hint', 'MIRROR-MED is a hackathon prototype, not a medical device. Reference ranges are indicative.'));
  };
  render();
  modal('Station settings', body);
}

/** Show the role picker. It lives on the start screen below the hero, so from anywhere else go there first. */
export function switchRole() {
  const picker = document.getElementById('roles');
  if (picker) { picker.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  go('#/?roles=1');
}

export function mountShell(root) {
  const missionChip = h('button.chip', { title: 'Mission profile', onclick: openSettings });
  const liveChip = h('button.chip.live', { style: { display: 'none' } });
  const roleChip = h('button.chip.role', { title: 'Switch role', onclick: switchRole });
  const main = h('main#main');
  root.append(
    h('header.topbar',
      h('a.brand', { href: '#/' }, logo(), h('div', h('div.brand-n', 'MIRROR-MED'), h('div.brand-s', 'Autonomous Astronaut Health Monitoring Station'))),
      h('div.top-mid', missionChip, liveChip),
      h('div.top-right', roleChip,
        h('button.btn.ghost', { onclick: switchRole }, 'Switch role'),
        h('button.icon', { onclick: openSettings, 'aria-label': 'Settings', title: 'Settings' }, '⚙'))),
    main,
    h('footer.foot', 'Prototype · NASA Space Apps Challenge 2026 · Not a medical device · Values tagged SIM / SHIP are simulated'));

  let role = null;
  const refresh = () => {
    const m = store.mission;
    clear(missionChip).append(h('b', m.short), ` · MD ${m.day} · ${m.gravity} · Earth link ${delayText(m.commDelaySec)}`);
    roleChip.textContent = role === 'medic' ? 'MEDICAL OFFICER' : role === 'astro' ? 'ASTRONAUT' : 'SELECT ROLE';
    roleChip.dataset.role = role || '';
  };
  const tick = () => {
    const s = engine.session;
    if (engine.state === 'idle' || !s) { liveChip.style.display = 'none'; return; }
    liveChip.style.display = '';
    const c = store.crew(s.crewId);
    liveChip.textContent = engine.state === 'starting' ? '◌ STARTING SENSORS' : `● LIVE · ${c?.code} · ${mmss(s.elapsed)} / ${mmss(s.durationSec)}${engine.remote ? ' · REMOTE' : ''}`;
    liveChip.onclick = () => go(role === 'astro' ? `#/astro/${s.crewId}/briefing` : '#/medic/live');
  };
  setInterval(tick, 500);
  engine.on('state', tick);
  store.subscribe(refresh);
  refresh();
  return { main, setRole(r) { role = r; refresh(); document.body.dataset.role = r || ''; } };
}
