# Procedencia de los recursos de MediaPipe — MI VESTIDOR

Recursos alojados localmente para que el detector corporal funcione sin
depender de CDN externos. Registrados el 2026-12-02.

## wasm/

| Archivo | Origen | SHA-256 |
|---|---|---|
| `vision_wasm_internal.js` | Paquete npm `@mediapipe/tasks-vision@1.2.3`, carpeta `wasm/` (copiado sin cambios desde `frontend/node_modules`) | `2aa5fd3fdd3d8208cd7587df0bb19fb6925c4ea16a76dd025aedc1f64d6a6309` |
| `vision_wasm_internal.wasm` | Ídem | `225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf` |

Licencia: Apache-2.0, declarada en el `package.json` del paquete (el paquete
no incluye archivo LICENSE).

IMPORTANTE: estos archivos deben coincidir con la versión exacta de
`@mediapipe/tasks-vision` de `frontend/package.json`. Si se actualiza el
paquete, hay que volver a copiarlos desde `node_modules` y actualizar esta tabla.

## modelos/

| Archivo | Origen | SHA-256 |
|---|---|---|
| `pose_landmarker_lite.task` | `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task` (ruta versionada `float16/1`, no `latest`) | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |

- Tamaño: 5 777 746 bytes. Last-Modified del servidor: Thu, 27 Apr 2023 19:45:36 GMT.
- Integridad: el MD5 del archivo descargado (`04a75ddf7c811ac7a1a4523266dd7d88`)
  coincide con el hash `x-goog-hash` / ETag publicado por el servidor.
- Modelo: BlazePose GHUM 3D, variante Lite (float16).
- Ficha del modelo (model card): "Model Card BlazePose GHUM 3D"
  (`https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf`),
  enlazada desde la documentación oficial de Pose Landmarker a través de
  `https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite`.
- Licencia: Apache-2.0 según la página de la ficha enlazada por Google
  (Hugging Face, litert-community). El texto del PDF original no pudo
  extraerse automáticamente: **PENDIENTE DE VERIFICACIÓN** contra el PDF.
- Usos fuera de alcance indicados en la ficha: vigilancia o reconocimiento de
  identidad, decisiones críticas para la vida humana, varias personas en el
  mismo cuadro y personas a más de 4 m de la cámara.
