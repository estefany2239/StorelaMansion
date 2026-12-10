// Recorte RGBA de la prenda (etapa 3, tarea T3). Lógica pura: funciona en
// un Web Worker y en Node.
//
// La foto de producto tiene fondo liso (blanco): la textura de MI VESTIDOR
// necesita ese fondo TRANSPARENTE, como las texturas Clemont. A partir de la
// máscara de extraerSilueta (procesado/silueta.js):
//  1. Fuera de la máscara: alfa 0.
//  2. Borde de la máscara (píxel de tela con algún 4-vecino de fondo): alfa
//     intermedio y color tomado de la tela vecina, para que no quede un halo
//     del color del fondo alrededor de la prenda.
//  3. Interior: alfa 255 y el color original.
//  4. Se reduce (promedio por área con alfa premultiplicado) a un ancho
//     máximo, conservando la proporción: los anclajes están en UV, así que
//     siguen valiendo sin recalcularse.
// La foto ORIGINAL no se modifica.

export const ANCHO_TEXTURA_MAX = 1024;
export const ALFA_BORDE = 128;

/**
 * Dimensiones de la textura para una foto de ancho × alto.
 * @returns { ancho, alto, escala }
 */
export function dimensionesTextura(ancho, alto, anchoMax = ANCHO_TEXTURA_MAX) {
  const escala = Math.min(1, anchoMax / ancho);
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)), escala };
}

/**
 * RGBA a tamaño completo con el fondo transparente.
 * @param imagen  { width, height, data } RGBA.
 * @param mascara Uint8Array width × height (1 = tela).
 */
export function aplicarMascara(imagen, mascara) {
  const { width: w, height: h, data } = imagen;
  if (!mascara || mascara.length !== w * h) throw new TypeError("La máscara no corresponde a la imagen.");
  const salida = new Uint8ClampedArray(w * h * 4);
  const esBorde = (i, x, y) =>
    x === 0 || y === 0 || x === w - 1 || y === h - 1 || !mascara[i - 1] || !mascara[i + 1] || !mascara[i - w] || !mascara[i + w];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!mascara[i]) continue; // queda (0, 0, 0, 0)
      const k = 4 * i;
      if (!esBorde(i, x, y)) {
        salida[k] = data[k];
        salida[k + 1] = data[k + 1];
        salida[k + 2] = data[k + 2];
        salida[k + 3] = Math.min(255, data[k + 3]);
        continue;
      }
      // Borde: color medio de la tela interior vecina (8-vecinos).
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx, yy = y + dy;
          if ((!dx && !dy) || xx <= 0 || yy <= 0 || xx >= w - 1 || yy >= h - 1) continue;
          const j = yy * w + xx;
          if (!mascara[j] || esBorde(j, xx, yy)) continue;
          r += data[4 * j];
          g += data[4 * j + 1];
          b += data[4 * j + 2];
          n += 1;
        }
      }
      salida[k] = n ? r / n : data[k];
      salida[k + 1] = n ? g / n : data[k + 1];
      salida[k + 2] = n ? b / n : data[k + 2];
      salida[k + 3] = Math.min(ALFA_BORDE, data[k + 3]);
    }
  }
  return { width: w, height: h, data: salida };
}

/**
 * Reduce una imagen RGBA a ancho × alto por promedio de área, con alfa
 * premultiplicado (los píxeles transparentes no oscurecen el borde).
 */
export function reducirRGBA(imagen, ancho, alto) {
  const { width: w, height: h, data } = imagen;
  if (ancho === w && alto === h) return { width: w, height: h, data: new Uint8ClampedArray(data) };
  const salida = new Uint8ClampedArray(ancho * alto * 4);
  const sx = w / ancho, sy = h / alto;
  for (let y = 0; y < alto; y += 1) {
    const ya = y * sy, yb = (y + 1) * sy;
    for (let x = 0; x < ancho; x += 1) {
      const xa = x * sx, xb = (x + 1) * sx;
      let r = 0, g = 0, b = 0, a = 0, peso = 0;
      for (let yy = Math.floor(ya); yy < Math.min(h, Math.ceil(yb)); yy += 1) {
        const py = Math.min(yb, yy + 1) - Math.max(ya, yy);
        for (let xx = Math.floor(xa); xx < Math.min(w, Math.ceil(xb)); xx += 1) {
          const p = py * (Math.min(xb, xx + 1) - Math.max(xa, xx));
          const k = 4 * (yy * w + xx);
          const al = data[k + 3] * p;
          r += data[k] * al;
          g += data[k + 1] * al;
          b += data[k + 2] * al;
          a += al;
          peso += p;
        }
      }
      const k = 4 * (y * ancho + x);
      if (a > 0) {
        salida[k] = r / a;
        salida[k + 1] = g / a;
        salida[k + 2] = b / a;
      }
      salida[k + 3] = peso ? a / peso : 0;
    }
  }
  return { width: ancho, height: alto, data: salida };
}

/**
 * Textura RGBA de la prenda lista para MI VESTIDOR.
 * @returns { width, height, data } con ancho ≤ anchoMax.
 */
export function crearTexturaRGBA(imagen, mascara, { anchoMax = ANCHO_TEXTURA_MAX } = {}) {
  const recortada = aplicarMascara(imagen, mascara);
  const { ancho, alto } = dimensionesTextura(imagen.width, imagen.height, anchoMax);
  return reducirRGBA(recortada, ancho, alto);
}
