// MIRROR-MED entry point: shell, hash router, live link between windows.
import { clear, h } from './util.js';
import { store } from './store.js';
import { engine } from './core/engine.js';
import { initSync } from './core/sync.js';
import { mountShell } from './ui/shell.js';
import { launchView } from './ui/launch.js';
import { astroHome } from './ui/astroHome.js';
import { briefingView } from './ui/briefing.js';
import { astroReport } from './ui/astroReport.js';
import { medicOverview } from './ui/medicOverview.js';
import { medicLive } from './ui/medicLive.js';
import { medicCrew } from './ui/medicCrew.js';
import { tour } from './ui/tour.js';
import { loadTracker } from './core/tracker.js';
import { CREW } from './data/crew.js';

const ROUTES = [
  [/^\/?$/, (m, q) => launchView(q)],
  [/^\/astro\/([^/]+)\/?$/, (m, q) => astroHome({ id: m[1] }, q)],
  [/^\/astro\/([^/]+)\/briefing$/, (m, q) => briefingView({ id: m[1] }, q)],
  [/^\/astro\/([^/]+)\/report\/([^/]+)$/, (m, q) => astroReport({ id: m[1], sid: m[2] }, q)],
  [/^\/medic\/?$/, () => medicOverview()],
  [/^\/medic\/live$/, (m, q) => medicLive({}, q)],
  [/^\/medic\/crew\/([^/]+)$/, (m, q) => medicCrew({ id: m[1] }, q)],
];

const shell = mountShell(document.getElementById('app'));
let current = null;

function route() {
  const [path, qs = ''] = (location.hash.slice(1) || '/').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));
  current?.destroy?.();
  current = null;
  clear(shell.main);
  for (const [re, make] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    try { current = make(m, query); } catch (e) {
      console.error(e);
      current = { el: h('div.view', h('section.panel', h('h2', 'Something went wrong'), h('pre', String(e?.stack || e)))), role: null };
    }
    break;
  }
  current ||= { el: h('div.view', h('section.panel', h('h2', 'Page not found'), h('a', { href: '#/' }, 'Back to start'))), role: null };
  shell.setRole(current.role);
  shell.main.append(current.el);
  window.scrollTo(0, 0);
  tour.sync(location.hash);
}

window.addEventListener('hashchange', route);
initSync();
tour.mount();
route();

// Warm up the face tracker and the crew portraits in the background so simulated feeds start fast.
loadTracker().catch(() => {});
for (const c of CREW) if (c.photo) new Image().src = c.photo;

// handle for the automated checks and for poking around in the console
window.mirrorMed = { store, engine };
