// Configuración de la cámara y del detector corporal de MI VESTIDOR.
//
// Los recursos de MediaPipe se sirven desde frontend/public/mediapipe/
// (ver PROCEDENCIA.md en esa carpeta): no se usa ningún CDN.

// Base del sitio según Vite ('/' por defecto). En Node (pruebas) no existe
// import.meta.env, por eso el respaldo.
const BASE = import.meta.env?.BASE_URL ?? "/";

// Debe coincidir con la versión exacta de frontend/package.json.
export const VERSION_MEDIAPIPE = "1.2.3";

export const RUTA_WASM = `${BASE}mediapipe/wasm`;
export const RUTA_MODELO = `${BASE}mediapipe/modelos/pose_landmarker_lite.task`;

// Opciones del Pose Landmarker:
// - VIDEO: usa seguimiento entre cuadros (más rápido y estable que analizar
//   cada cuadro como una imagen aislada).
// - numPoses 1: el probador es para una sola persona.
// - Sin máscaras de segmentación: no se necesitan y cuestan rendimiento.
export const OPCIONES_DETECTOR = {
  runningMode: "VIDEO",
  numPoses: 1,
  minPoseDetectionConfidence: 0.5,
  minPosePresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
  outputSegmentationMasks: false,
};

// Cámara frontal a 640×480 ideal: suficiente para detectar el cuerpo y
// mucho más liviana que HD. "ideal" (no "exact") para no fallar en cámaras
// que no ofrecen esa resolución. Sin audio.
export const RESTRICCIONES_CAMARA = {
  audio: false,
  video: {
    facingMode: "user",
    width: { ideal: 640 },
    height: { ideal: 480 },
  },
};

// MediaPipe exige marcas de tiempo estrictamente crecientes en modo VIDEO:
// si dos cuadros llegan con el mismo milisegundo, se suma 1.
export const siguienteMarcaTiempo = (ahora, ultima) =>
  Math.max(Math.round(ahora), Math.round(ultima) + 1);
