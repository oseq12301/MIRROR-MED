// Entry screen. The first viewport is a calling card: the product name, a live picture of what
// it does (one face seen through cycling sensor layers) and a single button. Everything for
// free exploration — steps, roles, settings — sits below the fold.
import { clear, fitCanvas, h, Ring } from '../util.js';
import { store } from '../store.js';
import { MISSIONS, STATUS } from '../data/metrics.js';
import { KIND_LABEL, LAYER_BY_ID, LAYERS } from '../data/knowledge.js';
import { CREW_BY_ID, synthParams, truthFor } from '../data/crew.js';
import { assessLatest } from '../analysis/assess.js';
import { SynthFace } from '../core/synthface.js';
import { PhotoFace } from '../core/photoface.js';
import { renderIdle, renderLayer } from '../render/layers.js';
import { createSpaceBackdrop } from '../render/space.js';
import { avatar, go, segmented } from './components.js';
import { logo } from './shell.js';
import { STEPS, tour } from './tour.js';

const STEP_BLURB = {
  briefing: 'You attend the briefing. Your health is measured in the background — zero clicks.',
  summary: 'The astronaut gets a plain-language result and concrete actions.',
  board: 'The Medical Officer sees the whole crew, sorted by urgency.',
  report: 'Findings with reasoning, every measurement, 30-day trends, follow-up orders.',
  live: 'All eight imaging layers on one face in real time, plus a simulated emergency.',
};
const STORY = { nominal: 'healthy', fatigue: 'sleep debt story', fluid: 'fluid shift story', infection: 'early infection story', lowmood: 'low mood over weeks' };
// what each of the three hero screens cycles through (never the same layer twice at one moment)
const SETS = [['thermal', 'uv', 'nir'], ['rppg', 'visible', 'ocular'], ['hyper', 'depth', 'visible']];

/** Self-running showcase: a synthetic astronaut rendered through the real layer renderers. */
function attract() {
  const crew = CREW_BY_ID.vasquez;
  const params = synthParams(truthFor(crew, store.day), crew);
  // Nothing is drawn until the portrait feed is ready: the tiles show a standby scan meanwhile.
  // The drawn model is only a fallback for a portrait that fails to load.
  let face = null, t0 = performance.now();
  const reveal = (f) => {
    if (face || !alive) return;
    face = f; t0 = performance.now();
    for (const tile of tiles) { tile.el.classList.remove('flash'); void tile.el.offsetWidth; tile.el.classList.add('flash'); }
  };
  const fallback = setTimeout(() => reveal(new SynthFace(params, 42)), 10000);
  PhotoFace.create(crew.photo, params, 42).then(reveal, () => reveal(new SynthFace(params, 42))).finally(() => clearTimeout(fallback));
  const mk = (w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return [c, c.getContext('2d', { willReadFrequently: true })]; };
  const [frame, fctx] = mk(640, 480), [small, sctx] = mk(240, 180);
  const wave = new Ring(300), ear = new Ring(240);
  const tiles = SETS.map(() => {
    const canvas = h('canvas'), title = h('div.mirror-title'), band = h('div.mirror-band'), badge = h('span.kind');
    return { canvas, title, band, badge, id: null, el: h('div.mirror', canvas, h('div.mirror-hud.hud-l', title, band), h('div.mirror-hud.hud-r', badge), h('div.mirror-corners')) };
  });
  const el = h('div.trip', ...tiles.map((t) => t.el));
  let alive = true, n = 0;
  const label = (tile, id) => {
    if (id === tile.id) return false;
    tile.id = id;
    const L = LAYER_BY_ID[id];
    tile.title.textContent = L.name.toUpperCase(); tile.band.textContent = L.band;
    tile.badge.textContent = L.kind === 'real' ? 'MEASURED' : L.kind === 'sim' ? 'SIMULATED SENSOR' : 'MEASURED + SIMULATED';
    tile.badge.className = 'kind k-' + L.kind;
    return true;
  };
  const loop = (now) => {
    if (!alive) return;
    requestAnimationFrame(loop);
    if (!el.isConnected || document.hidden) return;
    if (!face) {
      tiles.forEach((tile, i) => {
        label(tile, SETS[i][0]);
        const { ctx, w, h: hh } = fitCanvas(tile.canvas, 1.5);
        renderIdle(ctx, w, hh, now / 1000 + i * 0.7, 'ACQUIRING SUBJECT…');
      });
      return;
    }
    const t = Math.max(0, (now - t0) / 1000), geo = face.step(t); // the first frame stamp can precede t0
    face.draw(fctx);
    sctx.drawImage(frame, 0, 0, 240, 180);
    const pulse = face.pulse / 1.3;
    wave.push(pulse); ear.push((geo.earL + geo.earR) / 2);
    const live = {
      pulse, wave: wave.last(300), hr: 58 + Math.sin(t / 7), hrConf: 0.96, hrv: 52, sbp: 112, dbp: 70, rr: 13.6,
      coreTemp: 36.8, foreheadT: 34.45, canthusT: 35.95, cheekT: 33.75, noseT: 32.4 + 0.2 * Math.sin(t / 5), noseDT: 2.05, lipT: 34.95,
      spo2: 98, perfIdx: 2.4 + 0.1 * pulse, sto2: 68, hydration: 56, dermal: 0, edema: 221, pupil: 3.8 + 0.15 * Math.sin(t / 3),
      earTrace: ear.last(240), earRef: 0.32, closed: face.closure > 0.5, blinks: Math.floor(t / 4), blinkRate: 16, perclos: 4.6, gazeStab: 88, gx: 0, gy: 0,
      asym: 1.8, valence: 62, tension: 22, headMotion: 2.0,
    };
    const packet = { n: ++n, t, canvas: frame, small: sctx.getImageData(0, 0, 240, 180), geo, fw: 640, fh: 480 };
    const k = Math.floor(t / 4.5);
    tiles.forEach((tile, i) => {
      const id = SETS[i][k % SETS[i].length];
      if (label(tile, id)) { tile.el.classList.remove('flash'); void tile.el.offsetWidth; tile.el.classList.add('flash'); }
      const { ctx, w, h: hh } = fitCanvas(tile.canvas, 1.5);
      renderLayer(ctx, w, hh, packet, live, id, { time: t });
    });
  };
  requestAnimationFrame(loop);
  return { el, destroy() { alive = false; } };
}

export function launchView(query = {}) {
  const show = attract(), space = createSpaceBackdrop();
  const rest = h('div#explore.explore');
  const el = h('div.view.launch',
    h('section.hero-full',
      space.el,
      h('div.hero-brand', logo(46), h('h1', 'MIRROR-MED')),
      h('p.hero-sub', 'Autonomous Astronaut Health Monitoring Station'),
      h('p.hero-line', 'The health check that happens by itself.'),
      show.el,
      h('p.hero-facts', h('b', 'One face'), ' · ', h('b', '8 cameras'), ' · ', h('b', '26 health signals'), ' · ', h('b', 'zero clicks'), ' — read during the daily briefing the crew attends anyway.'),
      h('button.btn.primary.huge', { onclick: () => tour.start() }, '▶  Start guided demo'),
      h('p.hero-note', 'About 3 minutes · asks for your camera — if you decline or have none, a simulated astronaut takes over'),
      h('button.scroll-cue', { onclick: () => rest.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, 'Explore on your own', h('span', '↓'))),
    rest);

  let open = false;
  const render = () => {
    clear(rest);
    const m = store.mission;
    rest.append(
      h('div.or', h('span', 'WHAT THE GUIDED DEMO SHOWS — OR JUMP TO ANY PART')),
      h('ol.start-steps', ...STEPS.map((s, i) => h('li',
        h('button.step', { onclick: () => tour.start(i) }, h('span.step-n', String(i + 1)), h('span.step-b', h('b', s.short), h('span', STEP_BLURB[s.id])))))),

      h('div#roles.or', h('span', 'EXPLORE ON YOUR OWN — PICK A ROLE')),
      h('div.roles',
        h('section.role-card.astro',
          h('div.role-k', 'I AM AN ASTRONAUT'),
          h('h2', 'Pick a crew member'),
          h('p', 'You will see their home screen. Press “Start daily briefing” there; the health check runs by itself and ends with a short summary.'),
          h('div.crew-pick', ...store.roster.map((c) => {
            const a = c.noHistory && !store.latest(c.id) ? null : assessLatest(c.id);
            return h('button.crew-btn', { onclick: () => go(`#/astro/${c.id}`) },
              avatar(c, 40),
              h('div', h('div.crew-n', c.name), h('div.crew-r', c.noHistory ? 'Your own profile · builds your baseline' : `${c.code} · ${STORY[c.scenario]}`)),
              a && h('span.dot', { class: 's-' + a.overall, title: STATUS[a.overall].label }));
          }))),
        h('section.role-card.medic',
          h('div.role-k', 'I AM THE MEDICAL OFFICER'),
          h('h2', 'Open the medical console'),
          h('p', 'Three screens: the crew board, the detailed report for each person, and the live sensor array.'),
          h('div.medic-links',
            h('button.crew-btn', { onclick: () => go('#/medic') }, h('span.step-n', '▦'), h('div', h('div.crew-n', 'Crew health board'), h('div.crew-r', 'Who needs attention today'))),
            h('button.crew-btn', { onclick: () => go('#/medic/crew/novak') }, h('span.step-n', '≡'), h('div', h('div.crew-n', 'Detailed report'), h('div.crew-r', 'Findings, measurements, trends'))),
            h('button.crew-btn', { onclick: () => go('#/medic/live?auto=novak&grid=1') }, h('span.step-n', '◉'), h('div', h('div.crew-n', 'Live sensor array'), h('div.crew-r', 'Eight imaging layers in real time')))))),

      h('details.adv',
        h('summary', 'Demo settings — mission profile, video feed, sensor list'),
        h('div.launch-opts',
          h('div.opt',
            h('div.opt-k', 'MISSION PROFILE'),
            segmented(Object.values(MISSIONS).map((x) => ({ value: x.id, label: x.name })), m.id, (v) => store.setMission(v)),
            h('p.hint', `${m.vehicle} · ${m.where}. ${m.ground}`)),
          h('div.opt',
            h('div.opt-k', 'VIDEO FEED WHEN EXPLORING ON YOUR OWN'),
            segmented([{ value: 'camera', label: 'Live camera' }, { value: 'sim', label: 'Simulated crew feed' }], store.settings.source, (v) => store.setSetting('source', v)),
            h('p.hint', store.settings.source === 'camera' ? 'Uses this device’s webcam and falls back to the simulated feed if it is unavailable. Processing is local; no video leaves the device.' : 'A synthetic astronaut driven by each crew member’s scripted condition — shows each story exactly as written.'))),
        h('div.layer-strip',
          h('div.opt-k', 'SENSOR ARRAY · 8 IMAGING MODALITIES FUSED INTO ONE ASSESSMENT'),
          h('div.layer-chips', ...LAYERS.map((l) => h('div.layer-chip', { title: l.desc },
            h('b', l.name), h('span', l.band), h('span.kind', { class: 'k-' + l.kind }, KIND_LABEL[l.kind])))))));
    const adv = rest.querySelector('details.adv');
    adv.open = open;
    adv.addEventListener('toggle', () => { open = adv.open; });
  };
  render();
  const off = store.subscribe(render);
  // arriving through "Switch role": the router scrolls to the top after mounting, so scroll afterwards
  if (query.roles) setTimeout(() => document.getElementById('roles')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  return { el, role: null, destroy() { off(); show.destroy(); space.destroy(); } };
}
