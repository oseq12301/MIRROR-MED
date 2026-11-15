# MIRROR-MED — Autonomous Astronaut Health Monitoring Station

NASA Space Apps Challenge 2026 · *Create Health Monitoring Software for Astronauts on Space Missions*

**The idea:** astronauts should not spend crew time measuring themselves. MIRROR-MED watches the crew
during the daily briefing they attend anyway. A camera array reads dozens of health signals from the
face, compares them with each astronaut's own baseline, and produces two reports when the briefing
ends: a short plain-language summary for the astronaut and a full clinical record for the Medical Officer.

> Prototype, not a medical device. A laptop only has an RGB camera, so every other imaging modality
> (thermal, near-infrared, UV, hyperspectral, depth, IR pupillometry) is **simulated** and labelled as
> such everywhere in the interface.

## Run it

No build step and no dependencies. The app is static files; it only needs a local web server because
browsers block JavaScript modules and the camera on `file://` pages.

```
start.cmd          Windows   (uses jwebserver from a JDK 18+, or Python 3, or Node)
./start.sh         macOS / Linux / Git Bash
```

Then open **http://localhost:8137** in Chrome or Edge and allow camera access when asked.
Any other static server works too, e.g. `python -m http.server 8137` or `npx serve -l 8137 .`

The face-tracking model and its WebAssembly runtime are stored in `vendor/mediapipe/`, so the station
works with no internet connection.

## Demo

Press **Start guided demo** on the start screen. A bar at the bottom of every screen explains what you
are looking at, what to try, and takes you to the next of five parts (briefing → astronaut summary →
crew board → detailed report → live sensor array). The demo asks for your camera so you see your own
pulse and face mesh; if you decline or no camera is found it switches to the simulated crew feed by
itself. Any step can be opened directly.

The same walk-through by hand:

1. **Launch screen** → pick *Simulated crew feed* (or keep *Live camera* to use your own face).
2. **Astronaut → Marcus Okafor → Start daily briefing.** Nothing else to click. The briefing plays on
   the left; on the right the mirror sweeps through all eight sensor layers. After one minute the
   summary appears: fatigue detected, concrete actions, when to talk to someone.
3. **Switch role → Medical Officer.** The crew board is sorted by urgency. Open Marcus: findings with
   reasoning and evidence, every measurement with baseline / reference / quality / source, 30-day
   trends. Order a follow-up exam — it appears on the astronaut's task list.
4. **Live sensor array** → start an observation session → *All layers* shows eight modalities at once.
   Press a *Demo anomaly* button (e.g. *Hypoxia event*) and watch the live alert and the report change.
5. **Settings (⚙) → Mission profile → MARS.** The escalation advice changes: with a 28-minute round
   trip the system tells the crew to act autonomously first.

Two-screen demo: open the app in two windows. Run the briefing in one and open
*Medical Officer → Live sensor array* in the other — it follows the session in real time.

The five seeded crew members carry scripted stories: Vasquez is nominal, Okafor accumulates sleep debt,
Tanaka shows a slow headward fluid shift (SANS watch), Novak develops an acute infection, and Reyes's
mood slides slowly over more than two weeks.
*Guest Subject* starts empty and builds a baseline from your own sessions.

## What is real and what is simulated

| Tag | Meaning | Signals |
|---|---|---|
| `CAM` | **Measured live** from the RGB camera | heart rate and HRV (remote photoplethysmography, POS algorithm), respiration rate, blink rate and duration, PERCLOS, eye aspect ratio, gaze stability, head pose and sway, facial asymmetry, facial edema index, facial affect and tension, yawns |
| `SIM` | Advanced imaging sensor, **simulated** | core temperature and nasal gradient (LWIR), SpO₂ and perfusion index (NIR), tissue oxygenation (hyperspectral), skin hydration and lesions (UV), pupil diameter and light reflex (IR pupillometry), cuffless blood pressure |
| `SHIP` | Vehicle / wearable telemetry, **simulated** | sleep duration, cabin CO₂, temperature, radiation dose |
| `DER` | Derived index | fatigue index, stress index |

The simulated layers are driven by the tracked face geometry and react to the live signals (the
perfusion map pulses with the measured heartbeat, pupils react to scene brightness), so they show what
each camera would add — they are not measurements. The *Simulated crew feed* brings a portrait of each crew member to life (`media/crew/`, generated
images of fictional people): the face tracker locates the face once, then head sway, breathing, closing
eyelids and a skin-tone pulse follow a scripted physiology. If a portrait is missing, a drawn model is
used instead. Either way the picture is analysed
by exactly the same pipeline as a real camera, which also makes it the end-to-end test signal.

## How the assessment works

1. **Personal baseline first.** Each value is compared with the astronaut's own history (mean ± SD of
   up to 21 earlier sessions, leaving out the latest week so a slow drift cannot hide in its own
   baseline). Absolute reference ranges are the safety net and the fallback while a baseline is built.
2. **Patterns, not single numbers.** A finding needs corroborating signals (e.g. fatigue = eyelid
   closure + blink duration + sleep). One stray reading never raises the overall status — this keeps
   alarm fatigue down.
3. **Data quality is part of the result.** Low-confidence signals are reported as "no data", not judged.
4. **Autonomy.** Escalation advice depends on the communication delay of the mission profile.
5. **Patterns across days.** `js/analysis/wellbeing.js` counts, over the last 10–14 days, on how many
   days several markers were off the person's own earlier norm. That is how accumulating fatigue and
   sustained low-mood signs (flatter expression, fewer smiles, slower movement, shorter sleep) are
   found when no single day looks alarming. It is screening, not diagnosis: the output is a prompt for
   a private conversation and a validated questionnaire.
6. **Linked to NASA HRP.** Each finding names the Human Research Program risk it relates to and suggests
   follow-up exams with real hardware classes (OCT, ultrasound, ECG, cognition test …).

Reference ranges in `js/data/metrics.js` are indicative values for healthy adults, not flight rules.

## Project structure

```
index.html              entry page
css/styles.css          theme
js/main.js              router and app shell bootstrap
js/store.js             local persistent state (localStorage), cross-tab sync
js/data/                metric catalogue, missions, crew scenarios + seeded history, HRP knowledge base
js/core/engine.js       session engine: camera or synthetic feed → analysers → stored session
js/core/tracker.js      MediaPipe Face Landmarker wrapper (478 landmarks + blendshapes)
js/core/geometry.js     FaceGeo: one face description shared by analysers and renderers
js/core/photoface.js    simulated crew feed: animated portrait (default)
js/core/synthface.js    simulated crew feed: drawn model (fallback) and the shared scripted physiology
js/core/sensors.js      simulated advanced sensors
js/core/sync.js         live link between windows (BroadcastChannel)
js/signal/              DSP, rPPG, ocular, facial and respiration analysers
js/analysis/            derived indices, assessment and findings, report builders
js/render/              sensor-layer renderers, mirror component, charts, body map
js/ui/                  views: launch, astronaut home / briefing / summary, medic board / live / report
tests/                  in-browser test suite
tools/                  headless-Chrome driver (Java) used for automated checks
media/crew/            portraits of the fictional crew (generated images)
vendor/mediapipe/       offline face-tracking model and runtime (Apache-2.0)
docs/                   challenge text and resource summary
```

## Tests

Open **http://localhost:8137/tests/** — 26 tests run in the browser: signal processing, the complete
pixels-to-measurements pipeline on the synthetic feed, and the assessment logic for each scenario.

Headless run (needs a JDK and Chrome): `tools\check.cmd`

## Known limitations

- Camera-based HRV is limited by the 30 fps frame rate; it is treated as a low-confidence signal.
- Respiration from head motion works when the subject sits still; otherwise it is reported as no data.
- rPPG needs even lighting and a mostly still face; quality indicators show when it does not have them.
- Facial affect is a proxy for mood, not a diagnosis.
- Blood glucose and other blood chemistry cannot be read by a camera and are out of scope.
- State lives in the browser's localStorage on one device; there is no multi-device backend.
- Chrome / Edge recommended. Safari lacks one canvas feature used for soft mask edges (it still runs).

## Sources

Challenge text and the NASA / CSA resources are summarised in [docs/](docs/). MediaPipe Face Landmarker
is © Google, Apache-2.0.
