// SIMULATED advanced sensors. A laptop webcam cannot see in thermal, near-infrared, ultraviolet
// or hyperspectral bands, so this module produces physiologically plausible readings for those
// modalities. Values follow the crew member's scripted physiology and react to signals that ARE
// measured live (pulse, scene brightness, blinks, facial tension), so the layers feel alive.
// Everything produced here is labelled SIM in the interface and in stored reports.
import { clamp, gauss, rng } from '../util.js';

const NOISE = { coreTemp: [0.04, 20], noseDT: [0.12, 6], spo2: [0.35, 5], sto2: [1.2, 6], perfIdx: [0.15, 4], hydration: [0.8, 15], pupil: [0.12, 1.2], plr: [6, 5], sbp: [2.2, 8], dbp: [1.6, 8] };

export class AdvancedSensors {
  constructor(truth, mission, seed = 7) {
    this.rand = rng(seed);
    this.target = {};
    for (const k of Object.keys(NOISE)) this.target[k] = truth[k];
    this.target.dermal = truth.dermal;
    this.sleep = truth.sleep;
    this.n = Object.fromEntries(Object.keys(NOISE).map((k) => [k, 0]));
    this.cur = { ...this.target };
    this.lumRef = null;
    this.env = {
      co2: +(2.4 + this.rand() * 0.6).toFixed(2),           // mmHg ppCO2
      cabinT: +(22 + this.rand() * 1.2).toFixed(1),          // °C
      humidity: Math.round(38 + this.rand() * 10),           // %
      radDay: +(mission.radDay * (0.92 + this.rand() * 0.16)).toFixed(2), // mSv / day
      doseCum: +(mission.radDay * mission.day).toFixed(1),   // mSv mission total
      kp: Math.round(1 + this.rand() * 2),
    };
    this.v = this._values({ lum: 0.45, pulse: 0, tension: 25 });
  }

  /** Move a target (demo anomaly injection). */
  inject(patch) { Object.assign(this.target, patch); }

  update(dt, ctx) {
    dt = clamp(dt, 0, 0.2);
    for (const [k, [sd, tau]] of Object.entries(NOISE)) {
      this.n[k] += (-this.n[k] / tau) * dt + sd * Math.sqrt((2 * dt) / tau) * gauss(this.rand);
      this.cur[k] += (this.target[k] - this.cur[k]) * (1 - Math.exp(-dt / 2.5));
    }
    this.v = this._values(ctx);
    return this.v;
  }

  _values({ lum = 0.45, pulse = 0, tension = 25, closed = false }) {
    const c = this.cur, n = this.n;
    if (this.lumRef == null && lum > 0) this.lumRef = lum;
    const coreTemp = c.coreTemp + n.coreTemp;
    const noseDT = Math.max(0.3, c.noseDT + n.noseDT + 0.012 * (tension - 25));
    const foreheadT = coreTemp - 2.35;
    const light = this.lumRef ? lum - this.lumRef : 0;
    return {
      coreTemp, noseDT, foreheadT,
      canthusT: coreTemp - 0.85, cheekT: foreheadT - 0.7, noseT: foreheadT - noseDT, lipT: foreheadT + 0.5,
      spo2: clamp(c.spo2 + n.spo2, 70, 100),
      sto2: clamp(c.sto2 + n.sto2 + 0.8 * pulse, 20, 95),
      perfIdx: Math.max(0.1, c.perfIdx + n.perfIdx + 0.12 * pulse),
      hydration: clamp(c.hydration + n.hydration, 5, 95),
      // pupils constrict in brighter scenes and briefly after each blink
      pupil: clamp(c.pupil + n.pupil - 3.2 * light - (closed ? 0.25 : 0), 1.5, 8),
      plr: Math.max(150, c.plr + n.plr),
      sbp: c.sbp + n.sbp, dbp: c.dbp + n.dbp,
      dermal: Math.round(this.target.dermal),
      sleep: this.sleep,
    };
  }
}
