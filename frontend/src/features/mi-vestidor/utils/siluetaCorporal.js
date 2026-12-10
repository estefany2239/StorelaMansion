// SILUETA CORPORAL de MI VESTIDOR: la máscara de segmentación de la persona
// que entrega MediaPipe Pose Landmarker (outputSegmentationMasks), reducida a
// una rejilla compacta para MEDIR anchos del cuerpo y RECORTAR la prenda.
//
// Los landmarks son articulaciones: no dicen cuán anchas son las caderas, los
// muslos o las piernas. La silueta sí (incluye la ropa que la persona lleva
// puesta). Con ella la prenda se ajusta a SU cuerpo en lugar de a una
// proporción fija.
//
// Lógica pura (sin React, Three.js ni navegador). Coordenadas: px del cuadro
// de cámara SIN espejo, como los landmarks multiplicados por ancho/alto.
//
// Privacidad: la rejilla vive solo en memoria, se sobrescribe en cada cuadro
// y nunca se guarda ni se envía (el grabador de puntos no la copia).

export const UMBRAL_SILUETA = 0.5;
// Ancho objetivo de la rejilla (celdas): 640 px → 160 (4 px por celda).
export const COLUMNAS_OBJETIVO = 160;

const esNumero = (n) => typeof n === "number" && Number.isFinite(n);

/**
 * Reduce la máscara (Float32Array ancho×alto, 0…1, fila 0 arriba) a una
 * rejilla de bloques factor×factor con el PROMEDIO de cada bloque (0…255).
 *
 * @param destino  rejilla anterior para reutilizar su búfer (sin crear
 *                 memoria en cada cuadro) si las medidas coinciden.
 * @returns { cols, rows, factor, anchoCuadro, altoCuadro, datos: Uint8Array, version }
 */
export function extraerOcupacion(mascara, ancho, alto, { factor = null, destino = null } = {}) {
  if (!mascara || !(ancho > 0) || !(alto > 0) || mascara.length < ancho * alto) return null;
  const f = factor ?? Math.max(1, Math.round(ancho / COLUMNAS_OBJETIVO));
  const cols = Math.floor(ancho / f);
  const rows = Math.floor(alto / f);
  if (cols < 2 || rows < 2) return null;
  const reutilizar = destino && destino.cols === cols && destino.rows === rows && destino.factor === f && destino.datos?.length === cols * rows;
  const datos = reutilizar ? destino.datos : new Uint8Array(cols * rows);
  const area = f * f;
  for (let r = 0; r < rows; r += 1) {
    const y0 = r * f;
    for (let c = 0; c < cols; c += 1) {
      const x0 = c * f;
      let suma = 0;
      for (let dy = 0; dy < f; dy += 1) {
        const base = (y0 + dy) * ancho + x0;
        for (let dx = 0; dx < f; dx += 1) suma += mascara[base + dx];
      }
      const v = suma / area;
      datos[r * cols + c] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
    }
  }
  const salida = reutilizar ? destino : { cols, rows, factor: f, datos, version: 0 };
  salida.anchoCuadro = ancho;
  salida.altoCuadro = alto;
  salida.version = (salida.version ?? 0) + 1;
  return salida;
}

/** Valor de la silueta (0…1) en (x, y) px del cuadro, bilineal; fuera del cuadro, 0. */
export function muestrear(s, x, y) {
  const gx = x / s.factor - 0.5;
  const gy = y / s.factor - 0.5;
  if (!(gx >= -0.5) || !(gy >= -0.5) || gx > s.cols - 0.5 || gy > s.rows - 0.5) return 0;
  const c0 = Math.max(0, Math.min(s.cols - 1, Math.floor(gx)));
  const r0 = Math.max(0, Math.min(s.rows - 1, Math.floor(gy)));
  const c1 = Math.min(s.cols - 1, c0 + 1);
  const r1 = Math.min(s.rows - 1, r0 + 1);
  const tx = Math.max(0, Math.min(1, gx - c0));
  const ty = Math.max(0, Math.min(1, gy - r0));
  const d = s.datos;
  const a = d[r0 * s.cols + c0] + (d[r0 * s.cols + c1] - d[r0 * s.cols + c0]) * tx;
  const b = d[r1 * s.cols + c0] + (d[r1 * s.cols + c1] - d[r1 * s.cols + c0]) * tx;
  return (a + (b - a) * ty) / 255;
}

export const MOTIVO_RECORRIDO = Object.freeze({
  BORDE: "borde", // se salió de la silueta: borde real del cuerpo
  OBSTACULO: "obstaculo", // llegó a un brazo: borde del cuerpo contra el brazo
  ALCANCE: "alcance", // llegó al límite pedido (p. ej. la línea media entre piernas)
  CUADRO: "cuadro", // salió del cuadro de cámara: no fiable
  FUERA: "fuera", // el origen no está dentro de la silueta: no fiable
});

/**
 * Recorre la silueta desde `origen` en la dirección unitaria `dir` hasta su
 * borde. Tolera huecos de hasta `hueco` px (ruido de la máscara).
 *
 * @returns { distancia (px, desde el origen hasta el último punto dentro), motivo }
 */
export function recorrerHastaBorde(s, origen, dir, opciones = {}) {
  const { umbral = UMBRAL_SILUETA, paso = 1, hueco = 3, alcance = 200, detener = null } = opciones;
  if (!s || !origen || !dir || !esNumero(origen.x) || !esNumero(origen.y)) return { distancia: 0, motivo: MOTIVO_RECORRIDO.FUERA };
  if (muestrear(s, origen.x, origen.y) < umbral) return { distancia: 0, motivo: MOTIVO_RECORRIDO.FUERA };
  let dentro = 0;
  let previo = 1;
  for (let d = paso; d <= alcance; d += paso) {
    const x = origen.x + dir.x * d;
    const y = origen.y + dir.y * d;
    if (x < 0 || y < 0 || x > s.anchoCuadro - 1 || y > s.altoCuadro - 1) return { distancia: dentro, motivo: MOTIVO_RECORRIDO.CUADRO };
    if (detener && detener(x, y)) return { distancia: dentro, motivo: MOTIVO_RECORRIDO.OBSTACULO };
    const v = muestrear(s, x, y);
    if (v >= umbral) {
      dentro = d;
      previo = v;
    } else if (d - dentro > hueco) {
      // Borde con precisión menor que un paso: interpolación lineal del umbral.
      const siguiente = muestrear(s, origen.x + dir.x * (dentro + paso), origen.y + dir.y * (dentro + paso));
      const t = previo > siguiente ? Math.min(1, Math.max(0, (previo - umbral) / (previo - siguiente))) : 0;
      return { distancia: dentro + t * paso, motivo: MOTIVO_RECORRIDO.BORDE };
    }
  }
  return { distancia: alcance, motivo: MOTIVO_RECORRIDO.ALCANCE };
}

/**
 * Dilata la rejilla (máximo en un cuadrado de radio `radio` celdas,
 * separable). Escribe en `destino` (Uint8Array del mismo tamaño); `temporal`
 * es un búfer auxiliar del mismo tamaño. Devuelve `destino`.
 */
export function dilatar(s, radio, destino, temporal) {
  const { cols, rows, datos } = s;
  const r = Math.max(0, Math.round(radio));
  if (r === 0) {
    destino.set(datos);
    return destino;
  }
  for (let y = 0; y < rows; y += 1) {
    const base = y * cols;
    for (let x = 0; x < cols; x += 1) {
      let m = 0;
      const a = Math.max(0, x - r);
      const b = Math.min(cols - 1, x + r);
      for (let k = a; k <= b; k += 1) if (datos[base + k] > m) m = datos[base + k];
      temporal[base + x] = m;
    }
  }
  for (let y = 0; y < rows; y += 1) {
    const a = Math.max(0, y - r);
    const b = Math.min(rows - 1, y + r);
    for (let x = 0; x < cols; x += 1) {
      let m = 0;
      for (let k = a; k <= b; k += 1) if (temporal[k * cols + x] > m) m = temporal[k * cols + x];
      destino[y * cols + x] = m;
    }
  }
  return destino;
}

/** Distancia de (x, y) al segmento a–b. */
export function distanciaASegmento(x, y, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const l2 = vx * vx + vy * vy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / l2)) : 0;
  return Math.hypot(x - (a.x + vx * t), y - (a.y + vy * t));
}
