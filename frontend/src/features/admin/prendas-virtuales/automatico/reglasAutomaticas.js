// Reglas de la preparación AUTOMÁTICA de prendas de MI VESTIDOR (etapa 3,
// tarea T1). Lógica pura: sin React, sin red, sin navegador.
//
// Trasladadas del prototipo A1–A1.2 (codigo/preparar.py), con sus umbrales
// fijados ANTES de evaluar (no se ajustan aquí), y adaptadas a la decisión
// D2: todo lo que el prototipo dejaba «en revisión» aquí se RECHAZA con su
// motivo. Ninguna regla puede aprobar: solo añaden motivos de rechazo o
// avisos.
//
// Coordenadas: los puntos llegan en UV 0..1 sobre la imagen (lados de la
// IMAGEN), como los entrega E2 (tipos/camiseta/proponerPuntos.js). Las
// máscaras son las de extraerSilueta (procesado/silueta.js): Uint8Array
// ancho × alto con 1 = tela.

import { TIPO_CAMISETA } from "../../../mi-vestidor/tipos/camiseta/definicion.js";

export const UMBRALES_AUTOMATICOS = Object.freeze({
  // A1.1 · prenda cortada: % de contacto de un lado de la foto.
  // (0, 1,5] → aviso (tangencial); > 1,5 → rechazo (D2; en A1 era revisión
  // entre 1,5 y 3 y rechazo desde 3).
  contactoTangencial: 1.5,
  contactoCorte: 3.0,
  // A1.2 · tipo de prenda por geometría: largo de manga relativo.
  largoMangaMaxCorta: 0.75,
  // A1.1 · collage.
  simetriaMin: 0.9,
  fueraSiluetaMax: 0.03,
  toleranciaSilueta: 0.02,
  colorDeltaE: 25,
  colorZonaMin: 0.02,
  colorContornoMin: 0.1,
  colorSimetriaMax: 0.5,
  // Etapa 3 (nuevo, fijado antes de evaluar fotos reales): distancia máxima
  // de un punto lateral al contorno de la silueta, como fracción de la
  // diagonal de la prenda. E2 mide los puntos SOBRE el contorno: si uno se
  // aleja, los anclajes no describen la prenda de la foto.
  distanciaContornoMax: 0.02,
  // Lado mayor de la máscara reducida para las señales de collage (A1).
  ladoReducido: 400,
});

// Puntos que el render necesita (normalizarAnclajes los exige). El centro
// del cuello es informativo (A1.1): la malla, la capa y el renderizador no
// lo usan.
export const PUNTOS_INFORMATIVOS = Object.freeze(["cuelloCentro"]);

/** Tipo camiseta con solo los 12 puntos obligatorios (no modifica definicion.js). */
export const TIPO_CAMISETA_OBLIGATORIOS = Object.freeze({
  ...TIPO_CAMISETA,
  puntos: Object.freeze(TIPO_CAMISETA.puntos.filter((p) => !PUNTOS_INFORMATIVOS.includes(p.id))),
});

const motivo = (codigo, mensaje) => Object.freeze({ codigo, mensaje });
const pct = (v, d = 1) => `${(v * 100).toFixed(d).replace(".", ",")} %`;
const num = (v, d = 2) => v.toFixed(d).replace(".", ",");

// ------------------------------------------------------------------ caja

/** Caja de la máscara { x0, y0, x1, y1 } o null si está vacía. */
export function cajaMascara(mascara, ancho, alto) {
  let x0 = ancho, y0 = alto, x1 = -1, y1 = -1;
  for (let y = 0; y < alto; y += 1) {
    const fila = y * ancho;
    for (let x = 0; x < ancho; x += 1) {
      if (!mascara[fila + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

// ------------------------------------------------------------------ prenda cortada

/**
 * Contacto de la prenda con cada lado de la foto (A1.1, contacto_bordes):
 * píxeles de tela en la fila o columna más exterior ÷ extensión de la
 * prenda en esa dirección × 100. centro: posición media del contacto
 * dentro de la caja (0 = arriba/izquierda … 1 = abajo/derecha).
 */
export function contactoBordes(mascara, ancho, alto) {
  const caja = cajaMascara(mascara, ancho, alto);
  if (!caja) return {};
  const altoCaja = caja.y1 - caja.y0 + 1;
  const anchoCaja = caja.x1 - caja.x0 + 1;
  const lado = (indices, extension, inicio) => {
    let n = 0, suma = 0;
    for (const [pos, i] of indices) {
      if (mascara[i]) {
        n += 1;
        suma += pos;
      }
    }
    return { pixeles: n, porcentaje: (100 * n) / extension, centro: n ? (suma / n - inicio) / extension : null };
  };
  const columna = (x) => Array.from({ length: alto }, (_, y) => [y, y * ancho + x]);
  const fila = (y) => Array.from({ length: ancho }, (_, x) => [x, y * ancho + x]);
  return {
    izquierdo: lado(columna(0), altoCaja, caja.y0),
    derecho: lado(columna(ancho - 1), altoCaja, caja.y0),
    superior: lado(fila(0), anchoCaja, caja.x0),
    inferior: lado(fila(alto - 1), anchoCaja, caja.x0),
  };
}

// Extensión horizontal del CUERPO (A1.2): mediana del primer y último píxel
// de cada fila entre el 60 % y el 90 % del alto de la prenda.
function extensionCuerpo(mascara, ancho, alto) {
  const caja = cajaMascara(mascara, ancho, alto);
  if (!caja) return null;
  const altoCaja = caja.y1 - caja.y0 + 1;
  const izq = [], der = [];
  for (let y = caja.y0 + Math.floor(0.6 * altoCaja); y <= Math.min(alto - 1, caja.y0 + Math.floor(0.9 * altoCaja)); y += 1) {
    let primero = -1, ultimo = -1;
    for (let x = 0; x < ancho; x += 1) {
      if (mascara[y * ancho + x]) {
        if (primero < 0) primero = x;
        ultimo = x;
      }
    }
    if (primero >= 0) {
      izq.push(primero);
      der.push(ultimo);
    }
  }
  if (!izq.length) return null;
  const mediana = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  return { xIzq: mediana(izq), xDer: mediana(der), y0: caja.y0, alto: altoCaja };
}

/** Parte de la prenda que toca un lado de la foto (A1.2, parte_afectada). */
export function parteAfectada(lado, contacto, mascara, ancho, alto) {
  const { centro } = contacto;
  if (lado === "superior") {
    if (centro === null || (centro >= 0.35 && centro <= 0.65)) return "el cuello";
    return `el hombro o la manga del lado ${centro < 0.35 ? "izquierdo" : "derecho"} de la foto`;
  }
  if (lado === "inferior") return "el bajo de la prenda";
  const cuerpo = extensionCuerpo(mascara, ancho, alto);
  if (!cuerpo) return `el lado ${lado} de la prenda`;
  const bordeX = lado === "izquierdo" ? 0 : ancho - 1;
  const dentro = lado === "izquierdo" ? cuerpo.xIzq <= bordeX : cuerpo.xDer >= bordeX;
  if (!dentro) return `la manga del lado ${lado} de la foto`;
  let primeraFila = -1;
  for (let y = 0; y < alto && primeraFila < 0; y += 1) if (mascara[y * ancho + bordeX]) primeraFila = y;
  if (primeraFila >= 0 && (primeraFila - cuerpo.y0) / cuerpo.alto < 0.5) return `la manga y el costado del lado ${lado} de la foto`;
  return `el costado del lado ${lado} de la foto`;
}

/**
 * Evalúa el contacto con los bordes (A1.1 + D2).
 * @returns { cortada: boolean (≥ 3 %: no tiene sentido seguir), motivos, avisos }
 */
export function evaluarContacto(contacto, mascara, ancho, alto, u = UMBRALES_AUTOMATICOS) {
  const motivos = [];
  const avisos = [];
  let cortada = false;
  for (const [lado, c] of Object.entries(contacto)) {
    const p = c.porcentaje;
    if (!(p > 0)) continue;
    const parte = parteAfectada(lado, c, mascara, ancho, alto);
    if (p >= u.contactoCorte) {
      cortada = true;
      motivos.push(motivo("prenda-cortada", `Prenda cortada: ${parte} queda fuera de la foto (borde ${lado}). Sube una foto con la prenda completa y un margen alrededor.`));
    } else if (p > u.contactoTangencial) {
      motivos.push(motivo("prenda-tocando-borde", `${parte[0].toUpperCase()}${parte.slice(1)} toca el borde ${lado} de la foto (${num(p)} %): puede estar cortada. Deja un margen alrededor de la prenda.`));
    } else {
      avisos.push(motivo("margen-ajustado", `La prenda roza el borde ${lado} de la foto (${num(p)} %). Se recomienda dejar margen alrededor.`));
    }
  }
  return { cortada, motivos, avisos };
}

// ------------------------------------------------------------------ tipo por geometría

/**
 * Largo de manga relativo (A1, largo_mangas): distancia hombro → centro del
 * puño ÷ (alto del dobladillo − alto del hombro), media de ambos lados, en
 * UV. null si falta algún punto.
 */
export function largoMangaRelativo(puntos) {
  const valores = [];
  for (const lado of ["Izquierdo", "Derecho"]) {
    const h = puntos?.[`hombro${lado}`];
    const ps = puntos?.[`puno${lado}Superior`];
    const pi = puntos?.[`puno${lado}Inferior`];
    const d = puntos?.[`dobladillo${lado}`];
    if (!h || !ps || !pi || !d) return null;
    const cx = (ps.x + pi.x) / 2, cy = (ps.y + pi.y) / 2;
    valores.push(Math.hypot(cx - h.x, cy - h.y) / Math.max(1e-6, d.y - h.y));
  }
  return (valores[0] + valores[1]) / 2;
}

/** Motivos de tipo: manga larga en una categoría de manga corta. */
export function evaluarTipoGeometrico(puntos, u = UMBRALES_AUTOMATICOS) {
  const largo = largoMangaRelativo(puntos);
  const motivos = [];
  if (largo !== null && largo > u.largoMangaMaxCorta) {
    motivos.push(motivo("manga-larga", `La prenda parece de manga larga (largo de manga relativo ${num(largo)} > ${num(u.largoMangaMaxCorta)}). MI VESTIDOR solo admite camisetas de manga corta.`));
  }
  return { largoManga: largo, motivos };
}

// ------------------------------------------------------------------ puntos

/**
 * Política automática de puntos (A1.2 + D2): cada punto OBLIGATORIO debe
 * estar detectado, con confianza media o alta y medido en la foto (no
 * copiado en espejo del otro lado). El centro del cuello es informativo.
 */
export function evaluarPuntos(propuesta, tipo = TIPO_CAMISETA) {
  const motivos = [];
  const avisos = [];
  const nombre = (id) => tipo.puntos.find((p) => p.id === id)?.nombre.toLowerCase() ?? id;
  const obligatorios = tipo.puntos.map((p) => p.id).filter((id) => !PUNTOS_INFORMATIVOS.includes(id));
  const faltan = obligatorios.filter((id) => !propuesta.puntos?.[id]);
  const espejo = obligatorios.filter((id) => propuesta.puntos?.[id]?.origen === "simetria");
  const bajos = obligatorios.filter((id) => propuesta.puntos?.[id] && propuesta.puntos[id].origen !== "simetria" && propuesta.puntos[id].confianza === "baja");
  if (faltan.length) motivos.push(motivo("puntos-no-detectados", `No se pudieron detectar: ${faltan.map(nombre).join(", ")}.`));
  if (espejo.length) motivos.push(motivo("puntos-copiados", `No se encontraron en la foto y solo se podrían copiar del otro lado: ${espejo.map(nombre).join(", ")}.`));
  if (bajos.length) motivos.push(motivo("puntos-dudosos", `Puntos detectados con poca seguridad: ${bajos.map(nombre).join(", ")}.`));
  for (const id of PUNTOS_INFORMATIVOS) {
    const p = propuesta.puntos?.[id];
    if (!p) avisos.push(motivo("cuello-no-detectado", "El centro del cuello no se detectó (es informativo: no afecta a la prenda virtual)."));
    else if (p.confianza === "baja" || p.origen === "simetria") avisos.push(motivo("cuello-dudoso", "El centro del cuello es dudoso (es informativo: no afecta a la prenda virtual)."));
  }
  return { motivos, avisos, faltan };
}

// ------------------------------------------------------------------ máscara reducida

/** Máscara reducida por muestreo (lado mayor ≤ ladoReducido), como A1. */
export function reducirMascara(mascara, ancho, alto, ladoReducido = UMBRALES_AUTOMATICOS.ladoReducido) {
  const f = Math.max(1, Math.ceil(Math.max(ancho, alto) / ladoReducido));
  const w = Math.ceil(ancho / f);
  const h = Math.ceil(alto / f);
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) m[y * w + x] = mascara[y * f * ancho + x * f] ? 1 : 0;
  return { m, w, h, f };
}

/** Reflejo de una máscara respecto a la columna `eje` (coordenadas de la máscara). */
export function espejoMascara(m, w, h, eje) {
  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x += 1) {
    const src = Math.round(2 * eje - x);
    if (src < 0 || src >= w) continue;
    for (let y = 0; y < h; y += 1) out[y * w + x] = m[y * w + src];
  }
  return out;
}

const iou = (a, b) => {
  let inter = 0, union = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] && b[i]) inter += 1;
    if (a[i] || b[i]) union += 1;
  }
  return union ? inter / union : 0;
};

// Componentes 4-conexas: { etiquetas: Int32Array, areas: number[] (índice = etiqueta) }.
function componentes(b, w, h) {
  const etiquetas = new Int32Array(w * h);
  const areas = [0];
  const pila = [];
  for (let i = 0; i < b.length; i += 1) {
    if (!b[i] || etiquetas[i]) continue;
    const id = areas.length;
    let area = 0;
    etiquetas[i] = id;
    pila.push(i);
    while (pila.length) {
      const j = pila.pop();
      area += 1;
      const x = j % w, y = (j - x) / w;
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1]) {
        if (k >= 0 && b[k] && !etiquetas[k]) {
          etiquetas[k] = id;
          pila.push(k);
        }
      }
    }
    areas.push(area);
  }
  return { etiquetas, areas };
}

// ------------------------------------------------------------------ silueta esperada

// Polígono de los 12 puntos obligatorios en px de la máscara reducida, y eje.
function poligonoSilueta(puntos, ancho, alto, f) {
  const req = ["hombroIzquierdo", "hombroDerecho", "axilaIzquierda", "axilaDerecha", "dobladilloIzquierdo", "dobladilloDerecho",
    "punoIzquierdoSuperior", "punoIzquierdoInferior", "punoDerechoSuperior", "punoDerechoInferior", "limiteSuperior", "limiteInferior"];
  if (!req.every((k) => puntos?.[k])) return null;
  const P = (k) => [(puntos[k].x * ancho) / f, (puntos[k].y * alto) / f];
  const eje = (((puntos.hombroIzquierdo.x + puntos.hombroDerecho.x) / 2 + (puntos.axilaIzquierda.x + puntos.axilaDerecha.x) / 2 + (puntos.dobladilloIzquierdo.x + puntos.dobladilloDerecho.x) / 2) / 3) * ancho / f;
  const vertices = [
    [eje, (puntos.limiteSuperior.y * alto) / f], P("hombroDerecho"), P("punoDerechoSuperior"), P("punoDerechoInferior"), P("axilaDerecha"), P("dobladilloDerecho"),
    [eje, (puntos.limiteInferior.y * alto) / f], P("dobladilloIzquierdo"), P("axilaIzquierda"), P("punoIzquierdoInferior"), P("punoIzquierdoSuperior"), P("hombroIzquierdo"),
  ];
  return { vertices, eje };
}

const dentroPoligono = (x, y, v) => {
  let si = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const [xi, yi] = v[i], [xj, yj] = v[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si;
  }
  return si;
};

const distanciaSegmento = (px, py, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

const distanciaPoligono = (x, y, v) => {
  let d = Infinity;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) d = Math.min(d, distanciaSegmento(x, y, v[j], v[i]));
  return d;
};

// ------------------------------------------------------------------ collage

// sRGB (0..255) → CIE Lab (D65), como a_lab de A1.
function aLab(r, g, b) {
  const lin = (c) => {
    const v = c / 255;
    return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * Señales de que la máscara puede contener más de una prenda (A1.1/A1.2,
 * senales_collage): simetría, masa fuera de la silueta de los 12 puntos y
 * zonas de otro color en el borde sin pareja al otro lado.
 * @param imagen  RGBA { width, height, data } (misma escala que la máscara).
 * @param mascara máscara de extraerSilueta.
 * @param puntos  puntos E2 en UV (pueden faltar: entonces el eje es el centroide).
 * @param opciones { inclinada }: con la foto inclinada, la simetría baja es aviso.
 */
export function senalesCollage(imagen, mascara, puntos, { inclinada = false } = {}, u = UMBRALES_AUTOMATICOS) {
  const { width: ancho, height: alto, data } = imagen;
  const { m, w, h, f } = reducirMascara(mascara, ancho, alto, u.ladoReducido);
  const detalle = { inclinada };
  const motivos = [];
  const avisos = [];
  let area = 0, sumaX = 0;
  for (let i = 0; i < m.length; i += 1) if (m[i]) { area += 1; sumaX += i % w; }
  if (!area) return { detalle, motivos, avisos };

  const pol = poligonoSilueta(puntos, ancho, alto, f);
  const eje = pol ? pol.eje : sumaX / area;
  detalle.eje = pol ? "puntos" : "centroide";
  const prefijo = "Puede haber más de una prenda en la foto";

  // 1. Simetría.
  const simetria = iou(m, espejoMascara(m, w, h, eje));
  detalle.simetria = Math.round(simetria * 10000) / 10000;
  if (simetria < u.simetriaMin) {
    if (inclinada) avisos.push(motivo("simetria-inclinada", `La silueta no es simétrica (${num(simetria, 3)}), probablemente por la inclinación de la foto.`));
    else motivos.push(motivo("collage-asimetrico", `${prefijo}: la silueta no es simétrica (${num(simetria, 3)} < ${num(u.simetriaMin)}).`));
  }

  // 2. Masa fuera de la silueta que forman los puntos.
  if (!pol) {
    detalle.fueraSilueta = null;
  } else {
    let x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (let i = 0; i < m.length; i += 1) {
      if (!m[i]) continue;
      const x = i % w, y = (i - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const tol = Math.max(1, Math.ceil(u.toleranciaSilueta * Math.hypot(x1 - x0, y1 - y0)));
    const px = (k) => (puntos[k].x * ancho) / f;
    const py = (k) => (puntos[k].y * alto) / f;
    const yHombros = Math.max(py("hombroIzquierdo"), py("hombroDerecho"));
    const yBajo = Math.min(py("dobladilloIzquierdo"), py("dobladilloDerecho"));
    let fuera = 0;
    for (let i = 0; i < m.length; i += 1) {
      if (!m[i]) continue;
      const x = i % w, y = (i - x) / w;
      const cx = x + 0.5, cy = y + 0.5;
      const zonaCuello = cy < yHombros && cx >= px("hombroIzquierdo") && cx <= px("hombroDerecho");
      const zonaBajo = cy > yBajo && cx >= px("dobladilloIzquierdo") && cx <= px("dobladilloDerecho");
      if (zonaCuello || zonaBajo) continue;
      if (dentroPoligono(cx, cy, pol.vertices)) continue;
      if (distanciaPoligono(cx, cy, pol.vertices) <= tol) continue;
      fuera += 1;
    }
    detalle.fueraSilueta = Math.round((fuera / area) * 10000) / 10000;
    if (fuera / area > u.fueraSiluetaMax) {
      motivos.push(motivo("collage-fuera-silueta", `${prefijo}: el ${pct(fuera / area)} de la tela queda fuera de la forma de camiseta que marcan los puntos.`));
    }
  }

  // 3. Zonas de otro color en el borde, sin zona simétrica.
  const lab = new Float32Array(w * h * 3);
  const conteo = new Map();
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!m[i]) continue;
      const k = (y * f * ancho + x * f) * 4;
      const [L, A, B] = aLab(data[k], data[k + 1], data[k + 2]);
      lab[3 * i] = L; lab[3 * i + 1] = A; lab[3 * i + 2] = B;
      const clave = `${Math.floor(L / 10)},${Math.floor(A / 10)},${Math.floor(B / 10)}`;
      conteo.set(clave, (conteo.get(clave) ?? 0) + 1);
    }
  }
  let dominanteClave = null, maximo = -1;
  for (const [c, n] of conteo) if (n > maximo) { maximo = n; dominanteClave = c; }
  const dom = [0, 0, 0];
  let nDom = 0;
  for (let i = 0; i < m.length; i += 1) {
    if (!m[i]) continue;
    const L = lab[3 * i], A = lab[3 * i + 1], B = lab[3 * i + 2];
    if (`${Math.floor(L / 10)},${Math.floor(A / 10)},${Math.floor(B / 10)}` !== dominanteClave) continue;
    dom[0] += L; dom[1] += A; dom[2] += B; nDom += 1;
  }
  for (let c = 0; c < 3; c += 1) dom[c] /= Math.max(1, nDom);
  const otro = new Uint8Array(w * h);
  let nOtro = 0;
  for (let i = 0; i < m.length; i += 1) {
    if (!m[i]) continue;
    if (Math.hypot(lab[3 * i] - dom[0], lab[3 * i + 1] - dom[1], lab[3 * i + 2] - dom[2]) > u.colorDeltaE) {
      otro[i] = 1;
      nOtro += 1;
    }
  }
  detalle.otroColor = Math.round((nOtro / area) * 10000) / 10000;
  detalle.zonasColor = [];
  if (nOtro) {
    const { etiquetas, areas } = componentes(otro, w, h);
    const reflejoOtro = espejoMascara(otro, w, h, eje);
    for (let id = 1; id < areas.length; id += 1) {
      if (areas[id] < u.colorZonaMin * area) continue;
      let borde = 0, exterior = 0, reflejo = 0;
      for (let i = 0; i < etiquetas.length; i += 1) {
        if (etiquetas[i] !== id) continue;
        if (reflejoOtro[i]) reflejo += 1;
        const x = i % w, y = (i - x) / w;
        const vecinos = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
        if (vecinos.some((k) => k < 0 || etiquetas[k] !== id)) borde += 1;
        if (vecinos.some((k) => k < 0 || !m[k])) exterior += 1;
      }
      const zona = { area: areas[id] / area, contorno: exterior / Math.max(1, borde), reflejo: reflejo / areas[id] };
      detalle.zonasColor.push(Object.fromEntries(Object.entries(zona).map(([k, v]) => [k, Math.round(v * 1000) / 1000])));
      if (zona.contorno >= u.colorContornoMin && zona.reflejo < u.colorSimetriaMax) {
        motivos.push(motivo("collage-otro-color", `${prefijo}: hay una zona de otro color en el borde (${pct(zona.area)} de la prenda) sin otra igual al lado contrario.`));
      }
    }
  }
  return { detalle, motivos, avisos };
}

// ------------------------------------------------------------------ puntos sobre el contorno

/**
 * Comprueba que cada punto lateral obligatorio esté sobre el contorno de la
 * silueta (E2 los mide ahí) y que los límites superior e inferior coincidan
 * con la primera y la última fila de tela. Tolerancia: fracción de la
 * diagonal de la prenda.
 */
export function evaluarPuntosEnContorno(mascara, ancho, alto, puntos, u = UMBRALES_AUTOMATICOS) {
  const { m, w, h, f } = reducirMascara(mascara, ancho, alto, u.ladoReducido);
  const contorno = [];
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!m[i]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]) contorno.push(x + 0.5, y + 0.5);
    }
  }
  const motivos = [];
  const distancias = {};
  if (!contorno.length) return { motivos: [motivo("sin-silueta", "No se encontró la silueta de la prenda.")], distancias };
  const diagonal = Math.hypot(x1 - x0 + 1, y1 - y0 + 1);
  const tol = u.distanciaContornoMax * diagonal;
  const lejos = [];
  for (const def of TIPO_CAMISETA_OBLIGATORIOS.puntos) {
    const p = puntos?.[def.id];
    if (!p) continue;
    let d;
    if (def.formato === "altura") {
      const yPunto = (p.y * alto) / f;
      d = def.id === "limiteSuperior" ? Math.abs(yPunto - y0) : Math.abs(yPunto - (y1 + 1));
    } else {
      const px = (p.x * ancho) / f, py = (p.y * alto) / f;
      d = Infinity;
      for (let k = 0; k < contorno.length; k += 2) {
        const dd = (contorno[k] - px) ** 2 + (contorno[k + 1] - py) ** 2;
        if (dd < d) d = dd;
      }
      d = Math.sqrt(d);
    }
    distancias[def.id] = Math.round((d / diagonal) * 10000) / 10000;
    if (d > tol) lejos.push(def.nombre.toLowerCase());
  }
  if (lejos.length) {
    motivos.push(motivo("puntos-fuera-contorno", `Estos puntos no quedan sobre el borde de la prenda: ${lejos.join(", ")}.`));
  }
  return { motivos, distancias };
}

// ------------------------------------------------------------------ coherencia (editor E3)

/**
 * Convierte el resultado de validarEditor (E3) en motivos automáticos. En
 * modo automático los AVISOS del editor (simetría, puño hacia dentro…)
 * también rechazan (D2): no hay una persona que los revise. Los avisos de
 * simetría se agrupan en un solo motivo.
 */
export function motivosCoherencia(validacion, tipo = TIPO_CAMISETA) {
  const motivos = [];
  for (const e of validacion.errores ?? []) motivos.push(motivo("puntos-incoherentes", e.mensaje));
  const asimetricos = [];
  for (const a of validacion.avisos ?? []) {
    if (/no son simétricos/.test(a.mensaje)) {
      const id = a.puntos?.[0];
      asimetricos.push(tipo.puntos.find((p) => p.id === id)?.nombre.toLowerCase().replace(/ (izquierd[oa]|derech[oa])/, "") ?? id);
    } else {
      motivos.push(motivo("puntos-dudosos", a.mensaje));
    }
  }
  if (asimetricos.length) {
    motivos.push(motivo("puntos-asimetricos", `Los dos lados de la prenda no coinciden (${[...new Set(asimetricos)].join(", ")}): la foto o la prenda parecen torcidas. Sube una foto con la prenda recta y extendida.`));
  }
  return motivos;
}

// ------------------------------------------------------------------ fondo

/**
 * Explica por qué no se pudo separar la prenda del fondo (E2 solo dice
 * «fondo no uniforme»). Mira el borde de la foto: color dominante (mediana)
 * y, en cada lado, qué parte no se parece a ese color.
 * @returns { mensaje, fraccionFondo, lados: { izquierdo, derecho, superior, inferior } }
 */
export function diagnosticarFondo(imagen, distancia = 40) {
  const { width: w, height: h, data } = imagen;
  const indicesLado = {
    superior: Array.from({ length: w }, (_, x) => x),
    inferior: Array.from({ length: w }, (_, x) => (h - 1) * w + x),
    izquierdo: Array.from({ length: h }, (_, y) => y * w),
    derecho: Array.from({ length: h }, (_, y) => y * w + w - 1),
  };
  const todos = Object.values(indicesLado).flat();
  const mediana = (c) => {
    const v = todos.map((i) => data[4 * i + c]).sort((a, b) => a - b);
    return v[v.length >> 1];
  };
  const fondo = [mediana(0), mediana(1), mediana(2)];
  const esFondo = (i) => data[4 * i + 3] < 32 || Math.hypot(data[4 * i] - fondo[0], data[4 * i + 1] - fondo[1], data[4 * i + 2] - fondo[2]) <= distancia;
  const lados = {};
  let total = 0;
  for (const [lado, indices] of Object.entries(indicesLado)) {
    const n = indices.filter(esFondo).length;
    lados[lado] = Math.round((1 - n / indices.length) * 1000) / 1000;
    total += n;
  }
  const fraccionFondo = total / todos.length;
  const problematicos = Object.entries(lados).filter(([, f]) => f > 0.1).map(([l]) => l);
  const donde = problematicos.length ? ` (borde ${problematicos.join(", ")})` : "";
  const mensaje =
    fraccionFondo >= 0.5
      ? `No se pudo separar la prenda del fondo: en los bordes de la foto${donde} hay algo distinto del fondo, como la prenda cortada, una percha, sombras u objetos. Sube una foto con la prenda completa, sin percha, sobre fondo blanco liso y con margen alrededor.`
      : "El fondo de la foto no es liso (pared, objetos, sombras o degradado). Sube una foto de la prenda sobre fondo blanco liso.";
  return { mensaje, fraccionFondo: Math.round(fraccionFondo * 1000) / 1000, lados };
}
