import { esVisible, UMBRAL_VISIBILIDAD } from "./puntosCorporales.js";

// Dibuja el esqueleto (solo las conexiones, sin círculos) sobre un canvas 2D.
//
// - `puntos`: los 33 landmarks normalizados de MediaPipe (x, y entre 0 y 1
//   sobre el cuadro SIN espejo). Se multiplican por el ancho y alto del
//   canvas, que tiene el mismo tamaño que el video.
// - `conexiones`: pares { start, end } (PoseLandmarker.POSE_CONNECTIONS).
// - El efecto espejo NO se aplica aquí: lo aplica el CSS al contenedor del
//   video y del canvas a la vez, así ambos quedan alineados.
//
// Devuelve cuántas líneas dibujó (`puntos` es siempre 0: ya no se dibujan
// círculos). Útil para las pruebas.
export function dibujarEsqueleto(ctx, puntos, conexiones, opciones = {}) {
  const { ancho, alto, umbral = UMBRAL_VISIBILIDAD } = opciones;
  ctx.clearRect(0, 0, ancho, alto);
  if (!Array.isArray(puntos) || puntos.length === 0) return { lineas: 0, puntos: 0 };

  // Grosor proporcional a la resolución (referencia: 640 px de ancho).
  const escala = Math.max(ancho, 1) / 640;
  let lineas = 0;

  ctx.lineWidth = 3 * escala;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(212, 175, 55, 0.9)"; // dorado de la marca
  for (const { start, end } of conexiones || []) {
    const a = puntos[start];
    const b = puntos[end];
    if (!esVisible(a, umbral) || !esVisible(b, umbral)) continue;
    ctx.beginPath();
    ctx.moveTo(a.x * ancho, a.y * alto);
    ctx.lineTo(b.x * ancho, b.y * alto);
    ctx.stroke();
    lineas += 1;
  }

  // Los círculos sobre las articulaciones ya no se dibujan: solo las líneas.
  // Los 33 landmarks siguen llegando completos en `puntos` (no se modifican),
  // listos para posicionar la camiseta virtual más adelante.
  return { lineas, puntos: 0 };
}
