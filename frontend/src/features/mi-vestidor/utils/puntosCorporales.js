// Los 33 puntos corporales (landmarks) de MediaPipe Pose Landmarker.
// El índice de cada nombre es el índice que devuelve MediaPipe.
// Fuente: documentación oficial de Pose Landmarker (modelo BlazePose GHUM).
export const NOMBRES_PUNTOS = [
  "nariz",                      // 0
  "ojo izquierdo (interior)",   // 1
  "ojo izquierdo",              // 2
  "ojo izquierdo (exterior)",   // 3
  "ojo derecho (interior)",     // 4
  "ojo derecho",                // 5
  "ojo derecho (exterior)",     // 6
  "oreja izquierda",            // 7
  "oreja derecha",              // 8
  "boca (izquierda)",           // 9
  "boca (derecha)",             // 10
  "hombro izquierdo",           // 11
  "hombro derecho",             // 12
  "codo izquierdo",             // 13
  "codo derecho",               // 14
  "muñeca izquierda",           // 15
  "muñeca derecha",             // 16
  "meñique izquierdo",          // 17
  "meñique derecho",            // 18
  "índice izquierdo",           // 19
  "índice derecho",             // 20
  "pulgar izquierdo",           // 21
  "pulgar derecho",             // 22
  "cadera izquierda",           // 23
  "cadera derecha",             // 24
  "rodilla izquierda",          // 25
  "rodilla derecha",            // 26
  "tobillo izquierdo",          // 27
  "tobillo derecho",            // 28
  "talón izquierdo",            // 29
  "talón derecho",              // 30
  "punta del pie izquierdo",    // 31
  "punta del pie derecho",      // 32
];

// Índices útiles para la futura camiseta (contrato con la 2.ª desarrolladora).
export const PUNTO = {
  HOMBRO_IZQ: 11,
  HOMBRO_DER: 12,
  CODO_IZQ: 13,
  CODO_DER: 14,
  CADERA_IZQ: 23,
  CADERA_DER: 24,
};

// Por debajo de esta visibilidad (0 a 1) un punto se considera no fiable.
export const UMBRAL_VISIBILIDAD = 0.5;

export const esVisible = (punto, umbral = UMBRAL_VISIBILIDAD) =>
  Boolean(punto) && (punto.visibility ?? 1) >= umbral;

// Hay una persona "útil" para el probador si se ven ambos hombros.
export const hayPersona = (puntos, umbral = UMBRAL_VISIBILIDAD) =>
  Array.isArray(puntos) &&
  puntos.length === NOMBRES_PUNTOS.length &&
  esVisible(puntos[PUNTO.HOMBRO_IZQ], umbral) &&
  esVisible(puntos[PUNTO.HOMBRO_DER], umbral);
