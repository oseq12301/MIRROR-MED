// Face landmark tracker: MediaPipe Face Landmarker, loaded from the local vendor folder so the
// station works with no network connection.
const BASE = new URL('../../vendor/mediapipe/', import.meta.url).href;

let ready = null;

/** @returns {Promise<{detect(source, tMs): {landmarks, blend}|null, edges: Uint16Array, delegate: string}>} */
export function loadTracker() {
  ready ||= (async () => {
    const vision = await import(BASE + 'vision_bundle.js');
    const { FaceLandmarker, FilesetResolver } = vision;
    const fileset = await FilesetResolver.forVisionTasks(BASE + 'wasm');
    const make = (delegate) => FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: BASE + 'face_landmarker.task', delegate },
      runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.5, minFacePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    let lm, delegate = 'GPU';
    try { lm = await make('GPU'); } catch (e) { console.warn('GPU delegate unavailable, using CPU', e); delegate = 'CPU'; lm = await make('CPU'); }
    const tess = FaceLandmarker.FACE_LANDMARKS_TESSELATION || [];
    const edges = new Uint16Array(tess.length * 2);
    tess.forEach((c, i) => { edges[i * 2] = c.start; edges[i * 2 + 1] = c.end; });
    let last = 0;
    return {
      edges, delegate,
      detect(source, tMs) {
        const ts = Math.max(last + 1, Math.round(tMs)); // timestamps must strictly increase
        last = ts;
        const res = lm.detectForVideo(source, ts);
        if (!res.faceLandmarks || !res.faceLandmarks.length) return null;
        return { landmarks: res.faceLandmarks[0], blend: res.faceBlendshapes?.[0]?.categories || null };
      },
    };
  })();
  ready.catch(() => { ready = null; });
  return ready;
}
