// Domain knowledge: NASA HRP risks, follow-up exams, astronaut actions and the sensor layer catalogue.

/** NASA Human Research Program risks referenced by findings. */
export const RISKS = {
  sleep:    { name: 'Risk of Inadequate Sleep and Irregular Schedules', url: 'https://www.nasa.gov/reference/risk-from-inadequate-sleep-and-irregular-schedules/' },
  behavior: { name: 'Risk of Behavioral Conditions and Psychiatric Disorders', url: 'https://www.nasa.gov/reference/risk-of-behavioral-conditions-and-psychiatric-disorders/' },
  immune:   { name: 'Risk of Altered Immune System Responses', url: 'https://www.nasa.gov/reference/risk-of-altered-immune-system-responses/' },
  sans:     { name: 'Risk of Spaceflight Associated Neuro-ocular Syndrome (SANS)', url: 'https://www.nasa.gov/reference/risk-of-spaceflight-associated-neuro-ocular-syndrome-sans/' },
  cardio:   { name: 'Risk of Cardiovascular Adaptations', url: 'https://www.nasa.gov/reference/risk-of-cardiovascular-adaptations/' },
  hypoxia:  { name: 'Risk of Hypoxia', url: 'https://www.nasa.gov/reference/risk-of-hypoxia/' },
  sensor:   { name: 'Risk of Altered Sensorimotor and Vestibular Function', url: 'https://www.nasa.gov/reference/risk-of-altered-sensorimotor-and-vestibular-function/' },
  microbe:  { name: 'Risk of Host-Microorganism Interactions', url: 'https://www.nasa.gov/reference/risk-of-host-microorganism-interactions/' },
  nutrition:{ name: 'Risk of Inadequate Food and Nutrition', url: 'https://www.nasa.gov/reference/risk-of-inadequate-food-and-nutrition/' },
  bone:     { name: 'Risk of Spaceflight-Induced Bone Changes', url: 'https://www.nasa.gov/reference/risk-of-spaceflight-induced-bone-changes/' },
  fitness:  { name: 'Risk of Reduced Cardiorespiratory and Musculoskeletal Fitness', url: 'https://www.nasa.gov/reference/risk-of-reduced-cardiorespiratory-and-musculoskeletal-fitness/' },
};

/** Follow-up examinations the Medical Officer can order. Devices mirror real ISS medical hardware classes. */
export const EXAMS = {
  oct:        { name: 'OCT + fundoscopy', device: 'Optical coherence tomography & fundoscope', mins: 25, why: 'Images the optic nerve head and retina to confirm or rule out SANS.' },
  acuity:     { name: 'Visual acuity & Amsler grid', device: 'Laptop vision test', mins: 10, why: 'Detects functional vision change.' },
  tonometry:  { name: 'Tonometry', device: 'Handheld tonometer', mins: 10, why: 'Measures intra-ocular pressure.' },
  ecg:        { name: '12-lead ECG', device: 'Telemedicine vital-signs unit', mins: 15, why: 'Confirms rhythm and rate; the camera pulse is a screening signal.' },
  bp:         { name: 'Cuff blood pressure ×3', device: 'Automated cuff', mins: 8, why: 'Confirms the cuffless estimate.' },
  ultrasound: { name: 'Jugular & cardiac ultrasound', device: 'Ultrasound 2', mins: 30, why: 'Checks venous flow and clot risk in the neck veins.' },
  oximeter:   { name: 'Fingertip pulse oximetry', device: 'Pulse oximeter', mins: 3, why: 'Confirms SpO₂ with a contact sensor.' },
  temp:       { name: 'Oral temperature', device: 'Clinical thermometer', mins: 3, why: 'Confirms the thermal-camera estimate.' },
  saliva:     { name: 'Dry saliva sample', device: 'Saliva collection booklet', mins: 5, why: 'Stress hormones and latent-virus reactivation markers.' },
  cognition:  { name: 'Cognition battery (PVT)', device: 'Laptop reaction-time test', mins: 12, why: 'Objective alertness before safety-critical tasks.' },
  actigraphy: { name: 'Actigraphy review (7 days)', device: 'Wrist actigraph download', mins: 10, why: 'Shows the sleep and light-exposure pattern behind the fatigue signs.' },
  neuro:      { name: 'Focused neurological exam', device: 'Medical Officer hands-on exam', mins: 15, why: 'Face, arm, speech and pupil checks for an acute neurological event.' },
  skin:       { name: 'Skin inspection + dermatoscope photos', device: 'Dermatoscope camera', mins: 10, why: 'Documents rash or lesions for the flight surgeon.' },
  balance:    { name: 'Sensorimotor / balance test', device: 'Tandem stance & head-movement test', mins: 12, why: 'Quantifies vestibular adaptation.' },
  pmc:        { name: 'Private psychological conference', device: 'Private video link', mins: 30, why: 'Confidential support from the behavioural health team.' },
  phq:        { name: 'Mood questionnaire (PHQ-9)', device: 'Private tablet questionnaire', mins: 5, why: 'A validated nine-question screen; the camera pattern is only a prompt to ask.' },
  urine:      { name: 'Urine specific gravity', device: 'Refractometer strip', mins: 5, why: 'Confirms hydration status.' },
  cabin:      { name: 'Cabin atmosphere check', device: 'Portable O₂/CO₂ monitor', mins: 5, why: 'Rules out a local CO₂ pocket or low oxygen.' },
};

/** Things the astronaut can do. pts feed the wellness points system. */
export const ACTIONS = {
  sleep:     { text: 'Protect an 8-hour sleep window tonight', detail: 'Dim the lights and put screens away one hour before sleep.', pts: 30, icon: '☾' },
  nap:       { text: 'Take a 20–30 minute nap before complex tasks', detail: 'A short nap restores alertness without sleep inertia.', pts: 15, icon: '◐' },
  defer:     { text: 'Hold safety-critical tasks until re-checked', detail: 'Robotics, EVA prep and piloting need full alertness. The Medical Officer will clear you.', pts: 10, icon: '⏸' },
  light:     { text: 'Get bright light in the first two hours of your day', detail: 'Bright, blue-enriched light anchors your body clock.', pts: 10, icon: '☀' },
  caffeine:  { text: 'No caffeine in the second half of your day', detail: 'Caffeine lingers for 6+ hours and fragments sleep.', pts: 10, icon: '⊘' },
  breathing: { text: 'Do 5 minutes of paced breathing', detail: 'Inhale for 4 seconds, exhale for 6. Slows the heart and lowers stress hormones.', pts: 15, icon: '≋' },
  family:    { text: 'Book a private call with family or the support team', detail: 'Connection with home is one of the strongest protections for mood.', pts: 20, icon: '♥' },
  talk:      { text: 'Have a private chat with the Medical Officer or the support team', detail: 'Confidential, no agenda. Saying how the last weeks have felt is enough.', pts: 20, icon: '✉' },
  workload:  { text: 'Ask to rebalance today’s workload', detail: 'Tell the commander which task you would like to move.', pts: 10, icon: '⇄' },
  hydrate:   { text: 'Drink 500 mL of water now, 2.5 L today', detail: 'Thirst is blunted in space — drink on schedule, not on feeling.', pts: 15, icon: '◍' },
  exercise:  { text: 'Complete today’s resistive + aerobic exercise', detail: 'The single best countermeasure for heart, bone and muscle.', pts: 30, icon: '⚡' },
  vision:    { text: 'Tell the Medical Officer about any blurred vision or headache', detail: 'Do the 2-minute near-vision card check.', pts: 10, icon: '◉' },
  temp:      { text: 'Confirm your temperature with the oral thermometer', detail: 'The thermal camera is a screening tool; the thermometer confirms it.', pts: 10, icon: '✚' },
  rest:      { text: 'Light-duty day: rest when you can', detail: 'Your body recovers faster when you slow down early.', pts: 20, icon: '▭' },
  hygiene:   { text: 'Extra hand hygiene; keep your own utensils', detail: 'In a closed cabin, germs travel easily between crew.', pts: 10, icon: '✧' },
  skincheck: { text: 'Check your skin for rash and photograph it', detail: 'Photos help the flight surgeon track changes.', pts: 10, icon: '▣' },
  oxygen:    { text: 'Move to a well-ventilated area and breathe slowly', detail: 'Stay near a fan outlet until the Medical Officer has checked you.', pts: 10, icon: 'O₂' },
  seeMedic:  { text: 'See the Medical Officer now', detail: 'Stop what you are doing. They already have your full report.', pts: 0, icon: '!' },
  recheck:   { text: 'Nothing extra today — next automatic check is tomorrow’s briefing', detail: 'Keep up your routine.', pts: 5, icon: '✓' },
};

/** Imaging modalities of the sensor array. kind: real | hybrid | sim. */
export const LAYERS = [
  { id: 'visible', name: 'Visible · Face Mesh', band: 'RGB 400–700 nm · 30 fps', kind: 'real', sensor: 'Standard RGB camera',
    desc: '478-point face mesh tracked in real time: head pose, expression, symmetry and breathing motion.',
    metrics: ['rr', 'headMotion', 'asym', 'valence', 'tension'] },
  { id: 'rppg', name: 'Pulse · rPPG', band: 'RGB · green channel', kind: 'real', sensor: 'Standard RGB camera',
    desc: 'Remote photoplethysmography: each heartbeat slightly changes skin colour. The forehead and cheek regions are averaged and filtered to recover the pulse wave.',
    metrics: ['hr', 'hrv', 'sbp', 'dbp'] },
  { id: 'thermal', name: 'Thermal · LWIR', band: 'Long-wave IR 8–14 µm', kind: 'sim', sensor: 'Microbolometer thermal camera',
    desc: 'Skin temperature map. The inner eye corner tracks core temperature; a cooling nose tip signals acute stress.',
    metrics: ['coreTemp', 'noseDT'] },
  { id: 'nir', name: 'Vascular · NIR', band: 'Near-IR 760 / 940 nm', kind: 'sim', sensor: 'Dual-wavelength NIR camera',
    desc: 'Near-infrared light penetrates skin and is absorbed by blood: superficial veins become visible and the red/NIR ratio gives oxygen saturation.',
    metrics: ['spo2', 'perfIdx'] },
  { id: 'hyper', name: 'Oxygenation · HSI', band: 'Hyperspectral 510–940 nm · 32 bands', kind: 'sim', sensor: 'Snapshot hyperspectral imager',
    desc: 'Separates oxy- and deoxy-haemoglobin spectra pixel by pixel to map tissue oxygenation (StO₂).',
    metrics: ['sto2'] },
  { id: 'uv', name: 'Dermal · UV', band: 'UV-A fluorescence 365 nm', kind: 'sim', sensor: 'UV fluorescence camera',
    desc: 'UV-excited fluorescence reveals dry patches, early rash and lesions before they are visible to the eye.',
    metrics: ['hydration', 'dermal'] },
  { id: 'depth', name: 'Depth · 3D', band: 'Structured light · 0.1 mm', kind: 'hybrid', sensor: 'Structured-light depth camera',
    desc: 'Three-dimensional surface of the face. Day-to-day volume change measures the headward fluid shift (facial edema).',
    metrics: ['edema'] },
  { id: 'ocular', name: 'Ocular · Pupillometry', band: 'High-speed IR 850 nm · 240 fps', kind: 'hybrid', sensor: 'High-speed IR eye camera',
    desc: 'Eyelid closure, blink dynamics and gaze are measured live; pupil diameter and light reflex need the IR eye camera.',
    metrics: ['blinkRate', 'blinkDur', 'perclos', 'gazeStab', 'pupil', 'plr'] },
];
export const LAYER_BY_ID = Object.fromEntries(LAYERS.map((l) => [l.id, l]));
export const KIND_LABEL = { real: 'LIVE MEASUREMENT', hybrid: 'LIVE + SIMULATED', sim: 'SIMULATED SENSOR' };
