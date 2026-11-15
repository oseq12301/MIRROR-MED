// Medical Officer live monitor: the multispectral sensor array plus real-time telemetry.
import { add, clamp, clear, fmt, h, mmss } from '../util.js';
import { store } from '../store.js';
import { engine, INJECTIONS } from '../core/engine.js';
import { METRICS, SOURCES } from '../data/metrics.js';
import { KIND_LABEL, LAYER_BY_ID, LAYERS } from '../data/knowledge.js';
import { bandStatus } from '../analysis/assess.js';
import { createMirror } from '../render/mirror.js';
import { scope, spectrumBars } from '../render/charts.js';
import { go, segmented, srcTag, toast } from './components.js';

const GROUPS = [
  ['Vital signs', ['hr', 'hrv', 'rr', 'spo2', 'coreTemp', 'sbp']],
  ['Eyes', ['blinkRate', 'perclos', 'blinkDur', 'pupil', 'gazeStab', 'plr']],
  ['Fatigue · stress · affect', ['fatigueIdx', 'stressIdx', 'valence', 'expressivity', 'smile', 'tension', 'noseDT', 'headMotion']],
  ['Tissue · skin · fluid', ['sto2', 'perfIdx', 'hydration', 'dermal', 'edema', 'asym']],
];

export function medicLive(_, query = {}) {
  const el = h('div.view.medic-live');
  let layer = query.layer || 'visible', grid = query.grid === '1', pick = query.crew || store.roster[0].id, mirrors = [];
  const stage = h('div.stage'), tabs = h('div.layer-tabs'), info = h('div.layer-info'), ctl = h('div.live-ctl');
  const tiles = {}, qbars = {}, log = h('div.log'), alertBox = h('div.live-alerts');
  const waveC = h('canvas.scope'), specC = h('canvas.scope.short'), earC = h('canvas.scope.short');
  const drawWave = scope(waveC, { color: '#3ddc97' }), drawSpec = spectrumBars(specC), drawEar = scope(earC, { color: '#5fd4ff', range: 1.1, fill: false });
  const head = h('div.live-sub');

  function buildStage() {
    mirrors.forEach((m) => m.destroy());
    mirrors = [];
    clear(stage);
    stage.classList.toggle('grid8', grid);
    if (grid) {
      for (const l of LAYERS) {
        const m = createMirror({ layer: l.id, compact: true });
        m.el.addEventListener('click', () => { layer = l.id; grid = false; buildStage(); });
        m.el.title = 'Click to enlarge';
        mirrors.push(m); stage.append(m.el);
      }
    } else {
      const m = createMirror({ layer, idleText: 'SENSOR ARRAY STANDBY — START A SESSION' });
      mirrors.push(m); stage.append(m.el);
    }
    clear(tabs).append(
      h('button', { class: 'tab grid-t' + (grid ? ' on' : ''), onclick: () => { grid = !grid; buildStage(); } }, '▦ All layers'),
      ...LAYERS.map((l) => h('button', { class: 'tab' + (!grid && layer === l.id ? ' on' : ''), onclick: () => { layer = l.id; grid = false; buildStage(); } },
        h('span', l.name), h('i.kind', { class: 'k-' + l.kind }, l.kind === 'real' ? 'LIVE' : l.kind === 'sim' ? 'SIM' : 'MIX'))));
    const L = LAYER_BY_ID[layer];
    clear(info).append(grid
      ? h('p', 'Eight imaging modalities of the same face, synchronised. Cyan values are measured live from the RGB camera; violet values come from sensors that are simulated in this prototype. Click a tile to enlarge it.')
      : h('div',
        h('div.row.between', h('b', `${L.sensor} · ${L.band}`), h('span.kind', { class: 'k-' + L.kind }, KIND_LABEL[L.kind])),
        h('p', L.desc),
        h('div.chips', ...L.metrics.map((id) => h('span.mchip', srcTag(METRICS[id].source), METRICS[id].name)))));
  }

  function buildControls() {
    clear(ctl);
    const s = engine.session, host = engine.running && !engine.remote;
    if (!s) {
      add(ctl,
        h('select', { onchange: (e) => { pick = e.target.value; } }, ...store.roster.map((c) => h('option', { value: c.id, selected: c.id === pick }, `${c.code} — ${c.name}`))),
        segmented([{ value: 'camera', label: 'Live camera' }, { value: 'sim', label: 'Simulated feed' }], store.settings.source, (v) => { store.setSetting('source', v); buildControls(); }),
        h('button.btn.primary', { onclick: () => engine.start({ crewId: pick }) }, '▶ Start observation session'));
    } else if (engine.state === 'starting') {
      add(ctl, h('span.muted', 'Starting sensors — allow camera access if asked.'), h('button.btn', { onclick: () => engine.skipCamera() }, 'Use simulated feed'), h('button.btn.ghost', { onclick: () => engine.stop({ save: false }) }, 'Cancel'));
    } else {
      add(ctl,
        engine.remote ? h('span.muted', 'Session is hosted in another window (astronaut briefing). View only.') : null,
        host && h('div.inject', h('span.muted', 'Demo anomaly:'), ...Object.entries(INJECTIONS).map(([k, v]) => h('button.btn.sm', { title: 'Inject into the running session for demonstration', onclick: () => engine.inject(k) }, v.label))),
        host && h('button.btn.primary', { onclick: () => engine.stop({ save: true }) }, '■ End & generate report'),
        host && h('button.btn.ghost', { onclick: () => engine.stop({ save: false }) }, 'Discard'));
    }
  }

  const tile = (id) => {
    const m = METRICS[id];
    const v = h('span.t-v', '—'), bar = h('i.t-q');
    const t = h('div.tile', { title: `${m.name} — ${m.desc}` }, h('div.t-h', h('span.t-k', id === 'sbp' ? 'BP mmHg' : m.abbr), srcTag(m.source)), h('div.t-b', v, h('span.t-u', id === 'sbp' ? '' : m.unit)), h('div.t-qw', bar));
    tiles[id] = { t, v, bar };
    return t;
  };
  const qrow = (k, label) => { const f = h('div.meter-f'); qbars[k] = f; return h('div.q-r', h('span', label), h('div.meter', f)); };
  const fpsEl = h('b.mono', '—');

  let lastUi = 0;
  const onFrame = (p, L) => {
    drawWave(L.wave);
    const now = performance.now();
    if (now - lastUi < 220) return;
    lastUi = now;
    const s = engine.session, c = s && store.crew(s.crewId);
    if (s) head.textContent = `${c?.code} · ${c?.name} — ${mmss(s.elapsed)} / ${mmss(s.durationSec)} · ${s.source === 'sim' ? 'SIMULATED CREW FEED' : 'LIVE CAMERA'}${engine.remote ? ' · REMOTE VIEW' : ''}`;
    for (const [id, o] of Object.entries(tiles)) {
      const m = METRICS[id], val = L[id];
      const ok = val != null && !Number.isNaN(val) && (id !== 'hr' || L.hrConf > 0.05) && (id !== 'rr' || L.rrConf > 0.12);
      o.v.textContent = !ok ? '—' : id === 'sbp' ? `${fmt(L.sbp)}/${fmt(L.dbp)}` : fmt(val, m.dec);
      o.t.dataset.s = ok && m.bands ? bandStatus(m, val) : 'nodata';
      const q = id === 'hr' || id === 'hrv' ? L.hrConf : id === 'rr' ? L.rrConf : m.source === 'cam' || m.source === 'der' ? L.q.lock : 0.92;
      o.bar.style.width = (clamp(q) * 100).toFixed(0) + '%';
    }
    for (const k of ['lock', 'light', 'motion', 'size', 'snr', 'overall']) qbars[k].style.width = (clamp(L.q[k]) * 100).toFixed(0) + '%';
    fpsEl.textContent = fmt(L.fps);
    drawSpec(L.bins, L.hrConf > 0.2 ? L.hr : null);
    if (L.earTrace && L.earRef) drawEar(Array.from(L.earTrace, (x) => (x / L.earRef) * 2 - 1.1));
  };
  const addLog = (e) => {
    if (e.type === 'blink' && log.childElementCount > 60) log.lastChild?.remove();
    log.prepend(h('div.log-r', { class: 'l-' + e.type }, h('span.mono', mmss(e.t)), h('span', e.text)));
    while (log.childElementCount > 80) log.lastChild.remove();
  };
  const onAlert = (a) => { alertBox.append(h('div.live-alert', h('b', '⚠ LIVE ALERT'), ` ${a.text}`)); toast(`Live alert: ${a.text}`, 'crit', 7000); };
  const onState = (st) => {
    buildControls();
    if (st === 'starting') { clear(log); clear(alertBox); }
    if (st === 'idle') head.textContent = 'No session running';
    if (st === 'running' && engine.notice && !engine.remote) toast(engine.notice, 'warn', 8000);
  };
  const onComplete = (rec) => {
    if (!rec) return;
    toast(`Session complete — report for ${store.crew(rec.crewId).name} is ready.`, 'ok', 6000);
    ctl.prepend(h('button.btn.primary', { onclick: () => go(`#/medic/crew/${rec.crewId}?s=${rec.id}`) }, `Open report: ${store.crew(rec.crewId).code} →`));
  };
  const offs = [engine.on('frame', onFrame), engine.on('event', addLog), engine.on('alert', onAlert), engine.on('state', onState), engine.on('complete', onComplete), engine.on('notice', (n) => toast(n, 'warn', 8000))];

  el.append(
    h('div.page-head',
      h('div', h('button.link.back', { onclick: () => go('#/medic') }, '← Crew board'), h('h1', 'Live sensor array'), head),
      ctl),
    alertBox,
    h('div.live-main',
      h('div.live-left', tabs, stage, info),
      h('div.live-right',
        ...GROUPS.map(([name, ids]) => h('section.panel.tight', h('div.panel-h', h('h3', name)), h('div.tiles', ...ids.map(tile)))),
        h('section.panel.tight', h('div.panel-h', h('h3', 'Pulse wave · rPPG'), srcTag('cam')), waveC, h('div.split', h('div', h('div.sub', 'Pulse spectrum (BPM)'), specC), h('div', h('div.sub', 'Eyelid opening'), earC))),
        h('div.split',
          h('section.panel.tight', h('div.panel-h', h('h3', 'Data quality'), h('span.muted', fpsEl, ' fps')),
            qrow('lock', 'Face lock'), qrow('light', 'Lighting'), qrow('motion', 'Stillness'), qrow('size', 'Face size'), qrow('snr', 'Pulse SNR'), qrow('overall', 'Overall')),
          h('section.panel.tight', h('div.panel-h', h('h3', 'Event log')), log)))),
    h('p.hint.legend-line', ...Object.entries(SOURCES).map(([k, v]) => h('span', srcTag(k), ' ', v.label))));

  head.textContent = 'No session running';
  for (const e of engine.events.slice(-30)) addLog(e);
  buildStage(); buildControls();
  if (query.auto && engine.state === 'idle') engine.start({ crewId: query.auto, source: query.src || store.settings.source, durationSec: +query.dur || store.settings.briefingSec });
  if (query.inject) setTimeout(() => engine.inject(query.inject), 4000);
  const offStore = store.subscribe(() => { if (!engine.session) buildControls(); });
  return { el, role: 'medic', destroy() { offs.forEach((f) => f()); offStore(); mirrors.forEach((m) => m.destroy()); } };
}

