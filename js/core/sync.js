// Live link between windows: the window that hosts the briefing (and owns the camera) streams
// frames and telemetry to every other open window, so a Medical Officer console on a second
// screen follows the session in real time. Uses BroadcastChannel — no server involved.
import { engine, FH, FW, SH, SW } from './engine.js';
import { store } from '../store.js';

export function initSync() {
  if (!('BroadcastChannel' in window)) return;
  const ch = new BroadcastChannel('mirror-med-live');
  const rc = document.createElement('canvas');
  rc.width = SW; rc.height = SH;
  const rctx = rc.getContext('2d');
  let lastPost = 0, timer = null;

  const endRemote = () => {
    clearTimeout(timer);
    if (!engine.remote) return;
    engine.remote = false;
    engine.packet = null; engine.live = null; engine.session = null;
    engine._setState('idle');
  };

  // ---- host side
  engine.on('frame', (p, live) => {
    if (engine.remote) return;
    const now = performance.now();
    if (now - lastPost < 90) return;
    lastPost = now;
    ch.postMessage({ type: 'frame', n: p.n, t: p.t, small: { w: SW, h: SH, data: p.small.data }, geo: p.geo, live, session: engine.session, notice: engine.notice });
  });
  engine.on('event', (e) => { if (!engine.remote) ch.postMessage({ type: 'event', e }); });
  engine.on('alert', (a) => { if (!engine.remote) ch.postMessage({ type: 'alert', a }); });
  engine.on('complete', (rec) => { if (!engine.remote) ch.postMessage({ type: 'complete', crewId: rec.crewId, sessionId: rec.id }); });
  engine.on('cancelled', () => { if (!engine.remote) ch.postMessage({ type: 'end' }); });

  // ---- viewer side
  ch.onmessage = ({ data: m }) => {
    if (m.type === 'frame') {
      if (engine.state !== 'idle' && !engine.remote) return; // this window is hosting its own session
      const first = !engine.remote;
      if (first) { engine.remote = true; engine.events = []; engine.alerts = []; }
      engine.session = m.session; engine.notice = m.notice;
      const img = new ImageData(m.small.data, m.small.w, m.small.h);
      rctx.putImageData(img, 0, 0);
      engine.packet = { n: m.n, t: m.t, canvas: rc, small: img, geo: m.geo, fw: FW, fh: FH };
      engine.live = m.live;
      if (first) engine._setState('running');
      engine.emit('frame', engine.packet, m.live);
      clearTimeout(timer);
      timer = setTimeout(endRemote, 2500);
    } else if (m.type === 'event' && engine.remote) {
      engine.events.push(m.e); engine.emit('event', m.e);
    } else if (m.type === 'alert' && engine.remote) {
      engine.alerts.push(m.a); engine.emit('alert', m.a);
    } else if (m.type === 'complete' || m.type === 'end') {
      store.reload();
      if (engine.remote) {
        if (m.type === 'complete') engine.emit('complete', store.session(m.crewId, m.sessionId));
        endRemote();
      }
    }
  };
}
