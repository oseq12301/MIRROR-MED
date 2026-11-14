// The daily briefing as the astronaut sees it. Monitoring starts by itself and needs no input:
// the left side is the actual briefing, the right side is the "mirror" showing what the sensor
// array is looking at.
import { clear, fmt, h, mmss } from '../util.js';
import { store } from '../store.js';
import { engine } from '../core/engine.js';
import { LAYERS } from '../data/knowledge.js';
import { createMirror } from '../render/mirror.js';
import { go, toast } from './components.js';
import { delayText } from './shell.js';

function slides(crew) {
  const m = store.mission, env = engine.sensors?.env || { co2: 2.6, cabinT: 22.4, radDay: m.radDay, doseCum: m.radDay * m.day, kp: 2, humidity: 42 };
  const stat = (k, v, s) => h('div.stat', h('div.stat-k', k), h('div.stat-v', v), s && h('div.stat-s', s));
  const bar = (k, pct, txt) => h('div.cons', h('div.row.between', h('span', k), h('span.mono', txt)), h('div.meter', h('div.meter-f', { style: { width: pct + '%' } })));
  const line = (t, what, who, on) => h('div.tl', { class: on ? 'on' : '' }, h('span.tl-t', t), h('span.tl-w', what), h('span.tl-who', who));
  return [
    { k: 'MISSION STATUS', t: `Mission day ${m.day} — ${m.vehicle}`, body: () => h('div.stats',
      stat('Location', m.where), stat('Gravity', m.gravity), stat('Earth link delay', delayText(m.commDelaySec), 'one way'),
      stat('Crew', '4 aboard', 'all present'), stat('Next cargo vehicle', '12 days'), stat('Vehicle status', 'Nominal', 'no open cautions')) },
    { k: 'TODAY’S TIMELINE', t: 'Plan of the day', body: () => h('div.timeline',
      line('07:30', 'Daily planning conference', 'All crew', true), line('08:15', 'Fluid physics experiment — run 14', 'MS-1 · FE-1'),
      line('10:30', 'Exercise block: resistive + treadmill', 'CDR · PLT'), line('12:30', 'Midday meal', 'All crew'),
      line('13:30', 'Water recovery system filter change', 'FE-1'), line('15:00', 'Robotic arm proficiency session', 'PLT · CDR'),
      line('17:00', 'Exercise block: resistive + cycle', 'MS-1 · FE-1'), line('19:30', 'Evening conference, pre-sleep', 'All crew')) },
    { k: 'SPACE WEATHER & RADIATION', t: 'Quiet conditions — no shelter action', body: () => h('div.stats',
      stat('Geomagnetic index', `Kp ${env.kp}`, 'quiet'), stat('Solar proton events', 'None', 'next 24 h forecast: low'),
      stat('Dose today', `${fmt(env.radDay, 2)} mSv`, 'crew dosimeters'), stat('Mission dose', `${fmt(env.doseCum, 0)} mSv`, `after ${m.day} days`),
      stat('Shelter', 'Not required'), stat('EVA constraint', 'None')) },
    { k: 'VEHICLE & CONSUMABLES', t: 'All systems within limits', body: () => h('div.cons-list',
      bar('Oxygen reserve', 97, '97%'), bar('Potable water', 81, '81%'), bar('CO₂ removal capacity', 88, `ppCO₂ ${fmt(env.co2, 1)} mmHg`),
      bar('Power margin', 92, '92%'), bar('Food — days remaining', 74, '148 days'),
      h('p.muted', `Cabin ${fmt(env.cabinT, 1)} °C · humidity ${env.humidity}%`)) },
    { k: 'COUNTERMEASURES', t: 'Protecting heart, bone and muscle today', body: () => h('div.timeline',
      line('ARED', 'Resistive exercise — squats, deadlift, heel raise', '45 min'), line('T2', 'Treadmill — interval protocol', '30 min'),
      line('H₂O', 'Fluid target 2.5 L — drink on schedule', 'all day'), line('LIGHT', 'Bright light until midday, dim after 20:00', 'cabin lighting'),
      line('SLEEP', `Lights out 22:00 — 8 h sleep opportunity`, crew.name.split(' ')[0])) },
    { k: 'WRAP-UP', t: 'Questions for mission control?', body: () => h('div.wrap',
      h('p', 'Thank you. Your health check has been running quietly during this briefing.'),
      h('p.muted', 'When the briefing ends you will see a short summary. The Medical Officer receives the detailed report automatically.')) },
  ];
}

export function briefingView({ id }, query = {}) {
  const crew = store.crew(id);
  const el = h('div.view.briefing');
  if (!crew) { el.append(h('p', 'Unknown crew member.')); return { el, role: 'astro' }; }
  if (engine.busy && engine.session?.crewId !== id) {
    el.append(h('section.panel', h('h2', 'A session is already running'), h('p', 'Another crew member is being monitored right now.'), h('button.btn', { onclick: () => go(`#/astro/${id}`) }, 'Back')));
    return { el, role: 'astro' };
  }

  const mirror = createMirror({ layer: query.layer || 'visible', auto: !query.layer && store.settings.autoCycle, autoSec: 5, idleText: 'WAITING FOR SENSORS', onLayer: () => paintLayers() });
  const deck = slides(crew);
  const bar = h('div.prog-f'), timeEl = h('span.mono'), slideEl = h('div.slide'), dots = h('div.dots');
  const chips = h('div.sig-chips'), status = h('div.passive'), notice = h('div.notice', { style: { display: 'none' } });
  const layerRow = h('div.layer-row'), overlay = h('div.cam-wait', { style: { display: 'none' } });
  let shown = -1, auto = !query.layer && store.settings.autoCycle, finished = false;

  function paintLayers() {
    clear(layerRow).append(
      h('button', { class: 'lay' + (auto ? ' on' : ''), title: 'Cycle through every sensor automatically', onclick: () => { auto = !auto; mirror.setAuto(auto); store.setSetting('autoCycle', auto); paintLayers(); } }, auto ? '⟳ Auto sweep' : '⟳ Auto'),
      ...LAYERS.map((l) => h('button', { class: 'lay' + (mirror.layer === l.id ? ' cur' : ''), title: l.desc, onclick: () => { auto = false; mirror.setAuto(false); mirror.setLayer(l.id); } }, l.name.split(' · ')[0])));
  }
  paintLayers();

  function showSlide(i) {
    if (i === shown) return;
    shown = i;
    const s = deck[i];
    clear(slideEl).append(h('div.slide-k', s.k), h('h2', s.t), s.body());
    slideEl.classList.remove('in'); void slideEl.offsetWidth; slideEl.classList.add('in');
    clear(dots).append(...deck.map((_, j) => h('span', { class: j === i ? 'on' : j < i ? 'past' : '' })));
  }
  showSlide(0);

  const SIGNALS = [
    ['Pulse', (L) => L.hrConf > 0.25], ['Breathing', (L) => !Number.isNaN(L.rr)], ['Eyes & blinks', (L) => L.face && L.t > 6],
    ['Expression & posture', (L) => !Number.isNaN(L.valence)], ['Temperature', (L) => L.face && L.t > 3], ['Oxygenation', (L) => L.face && L.t > 4],
    ['Skin', (L) => L.face && L.t > 5], ['3D shape', (L) => !Number.isNaN(L.edema)],
  ];
  let lastUi = 0;
  const onFrame = (p, L) => {
    const now = performance.now();
    if (now - lastUi < 250) return;
    lastUi = now;
    const s = engine.session;
    if (!s) return;
    overlay.style.display = 'none';
    bar.style.width = (s.progress * 100).toFixed(1) + '%';
    timeEl.textContent = `${mmss(s.elapsed)} / ${mmss(s.durationSec)}`;
    showSlide(Math.min(deck.length - 1, Math.floor(s.progress * deck.length)));
    const got = SIGNALS.map(([name, test]) => [name, !!test(L)]);
    clear(chips).append(...got.map(([name, ok]) => h('span.sig', { class: ok ? 'ok' : '' }, ok ? '✓ ' : '· ', name)));
    const n = got.filter((g) => g[1]).length;
    clear(status).append(
      h('span.pulse-dot'),
      h('div', h('b', L.face ? 'Passive monitoring active' : 'Looking for your face…'),
        h('div.muted', L.face ? `${n} of ${SIGNALS.length} signal groups acquired · nothing for you to do` : 'Sit facing the screen; monitoring resumes by itself')));
    if (engine.notice) { notice.style.display = ''; notice.textContent = engine.notice; }
  };
  const onState = (st) => {
    if (st === 'starting' && engine.session?.source === 'camera') {
      overlay.style.display = '';
      clear(overlay).append(h('b', 'Waiting for the camera'), h('p', 'Allow camera access in your browser. Video is analysed on this device and never stored or sent.'),
        h('button.btn', { onclick: () => engine.skipCamera() }, 'Use the simulated feed instead'));
    } else overlay.style.display = 'none';
  };
  const onComplete = (rec) => {
    if (finished || !rec) return;
    finished = true;
    bar.style.width = '100%';
    el.append(h('div.done-over', h('div.done-box', h('div.spinner'), h('h2', 'Briefing complete'), h('p', 'Preparing your summary and the Medical Officer’s report…'))));
    setTimeout(() => go(`#/astro/${id}/report/${rec.id}`), 1500);
  };
  const onCancel = (s, reason) => { if (finished) return; finished = true; toast(reason || 'Briefing cancelled — nothing was saved.', 'warn'); go(`#/astro/${id}`); };
  const offs = [engine.on('frame', onFrame), engine.on('state', onState), engine.on('complete', onComplete), engine.on('cancelled', onCancel)];

  el.append(
    h('div.brief-top',
      h('div', h('div.slide-k', `DAILY PLANNING CONFERENCE · MD ${store.day}`), h('h1', `Good to see you, ${crew.name.split(' ')[0]}`)),
      h('div.brief-ctl', timeEl,
        h('button.btn', { onclick: () => engine.stop({ save: true }) }, 'End briefing now'),
        h('button.btn.ghost', { onclick: () => { if (engine.busy && !engine.remote) engine.stop({ save: false }); else go(`#/astro/${id}`); } }, 'Cancel'))),
    h('div.prog', bar),
    h('div.brief-main',
      h('div.slide-area', slideEl, dots),
      h('aside.mirror-col',
        h('div.mirror-wrap', mirror.el, overlay),
        status, chips, notice,
        h('div.sub', 'What the sensor array sees'), layerRow,
        h('p.hint', 'Cyan values are measured live from the camera. Violet values come from sensors a laptop does not have and are simulated.'))));

  status.append(h('span.pulse-dot'), h('div', h('b', 'Starting sensors…')));
  if (engine.state === 'idle') engine.start({ crewId: id, source: query.src || store.settings.source });
  else onState(engine.state);

  return { el, role: 'astro', destroy() { offs.forEach((f) => f()); mirror.destroy(); } };
}
