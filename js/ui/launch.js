// Entry screen: choose a role. Astronaut and Medical Officer get completely different interfaces.
import { clear, h } from '../util.js';
import { store } from '../store.js';
import { MISSIONS, STATUS } from '../data/metrics.js';
import { KIND_LABEL, LAYERS } from '../data/knowledge.js';
import { assessLatest } from '../analysis/assess.js';
import { avatar, go, segmented } from './components.js';
import { logo } from './shell.js';

export function launchView() {
  const el = h('div.view.launch');
  const render = () => {
    clear(el);
    const m = store.mission;
    el.append(
      h('div.hero',
        h('div.hero-logo', logo(64)),
        h('h1', 'MIRROR-MED'),
        h('p.hero-sub', 'Autonomous Astronaut Health Monitoring Station'),
        h('p.hero-tag', 'The health check that happens by itself. While the crew attends the daily briefing, an array of cameras reads dozens of health signals from the face — no cuffs, no clicks, no lost crew time.')),
      h('div.roles',
        h('section.role-card.astro',
          h('div.role-k', 'ASTRONAUT'),
          h('h2', 'Join the daily briefing'),
          h('p', 'Pick your profile and start the briefing. Monitoring runs in the background; you get a short, plain-language summary at the end.'),
          h('div.crew-pick', ...store.roster.map((c) => {
            const a = c.noHistory && !store.latest(c.id) ? null : assessLatest(c.id);
            return h('button.crew-btn', { onclick: () => go(`#/astro/${c.id}`) },
              avatar(c, 40),
              h('div', h('div.crew-n', c.name), h('div.crew-r', c.noHistory ? 'Live demo profile' : `${c.code} · ${c.role}`)),
              a && h('span.dot', { class: 's-' + a.overall, title: STATUS[a.overall].label }));
          }))),
        h('section.role-card.medic',
          h('div.role-k', 'MEDICAL OFFICER'),
          h('h2', 'Open the medical console'),
          h('p', 'Live multispectral sensor feed, every measurement with its baseline and data quality, 30-day trends, findings with reasoning, follow-up orders and flight-surgeon escalation.'),
          h('ul.feat',
            h('li', 'Crew triage board'), h('li', 'Live sensor array — 8 imaging layers'), h('li', 'Detailed reports, trends and notes')),
          h('button.btn.primary.big', { onclick: () => go('#/medic') }, 'Open medical console →'))),
      h('div.launch-opts',
        h('div.opt',
          h('div.opt-k', 'MISSION PROFILE'),
          segmented(Object.values(MISSIONS).map((x) => ({ value: x.id, label: x.name })), m.id, (v) => store.setMission(v)),
          h('p.hint', `${m.vehicle} · ${m.where}. ${m.ground}`)),
        h('div.opt',
          h('div.opt-k', 'VIDEO FEED'),
          segmented([{ value: 'camera', label: 'Live camera' }, { value: 'sim', label: 'Simulated crew feed' }], store.settings.source, (v) => store.setSetting('source', v)),
          h('p.hint', store.settings.source === 'camera' ? 'Uses this device’s webcam. Processing is local; no video leaves the device.' : 'A synthetic astronaut driven by each crew member’s scripted condition — useful without a camera.'))),
      h('div.layer-strip',
        h('div.opt-k', 'SENSOR ARRAY · 8 IMAGING MODALITIES FUSED INTO ONE ASSESSMENT'),
        h('div.layer-chips', ...LAYERS.map((l) => h('div.layer-chip', { title: l.desc },
          h('b', l.name), h('span', l.band), h('span.kind', { class: 'k-' + l.kind }, KIND_LABEL[l.kind]))))));
  };
  render();
  const off = store.subscribe(render);
  return { el, role: null, destroy: off };
}
