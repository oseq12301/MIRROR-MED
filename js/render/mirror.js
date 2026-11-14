// The "mirror": a live canvas that shows the current frame through one sensor layer.
// Several mirrors can run at once (layer grid); each one redraws only when a new frame arrives.
import { engine } from '../core/engine.js';
import { fitCanvas, h, mmss } from '../util.js';
import { KIND_LABEL, LAYER_BY_ID, LAYERS } from '../data/knowledge.js';
import { renderIdle, renderLayer } from './layers.js';

export function createMirror({ layer = 'visible', compact = false, auto = false, autoSec = 6, onLayer, idleText } = {}) {
  const canvas = h('canvas');
  const title = h('div.mirror-title'), band = h('div.mirror-band'), badge = h('span.kind'), rec = h('span.mirror-rec');
  const el = h('div.mirror', { class: compact ? 'compact' : '' }, canvas,
    h('div.mirror-hud.hud-l', title, band), h('div.mirror-hud.hud-r', badge, rec), h('div.mirror-corners'));
  let cur = layer, isAuto = auto, alive = true, lastSwitch = performance.now(), lastP = null, lastDraw = 0;

  const label = () => {
    const L = LAYER_BY_ID[cur];
    title.textContent = (compact ? L.name.split(' · ')[0] : L.name).toUpperCase();
    band.textContent = L.band;
    badge.textContent = compact ? { real: 'LIVE', sim: 'SIM', hybrid: 'LIVE+SIM' }[L.kind] : KIND_LABEL[L.kind];
    badge.className = 'kind k-' + L.kind;
    el.dataset.layer = cur;
  };
  const setLayer = (id, silent) => { if (!LAYER_BY_ID[id]) return; cur = id; lastSwitch = performance.now(); lastP = null; label(); if (!silent) onLayer?.(id); };
  label();

  const loop = (now) => {
    if (!alive) return;
    requestAnimationFrame(loop);
    if (!el.isConnected || !canvas.clientWidth) return;
    const p = engine.packet;
    if (isAuto && p && now - lastSwitch > autoSec * 1000) {
      setLayer(LAYERS[(LAYERS.findIndex((l) => l.id === cur) + 1) % LAYERS.length].id);
    }
    if (p && p === lastP && now - lastDraw < 70) return;
    if (!p && now - lastDraw < 33) return;
    lastP = p; lastDraw = now;
    const { ctx, w, h: H } = fitCanvas(canvas, compact ? 1.5 : 2);
    if (p) renderLayer(ctx, w, H, p, engine.live, cur, { compact, time: now / 1000 });
    else renderIdle(ctx, w, H, now / 1000, engine.state === 'starting' ? 'STARTING SENSORS…' : idleText);
    rec.textContent = engine.session && p ? '● ' + mmss(engine.session.elapsed) : '';
  };
  requestAnimationFrame(loop);

  return {
    el,
    get layer() { return cur; },
    setLayer,
    setAuto(v) { isAuto = v; lastSwitch = performance.now(); },
    destroy() { alive = false; },
  };
}
