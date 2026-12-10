import { ErrorAnclajes } from "./anclajesCamiseta.js";

// Validación y normalización de los anclajes del PANTALÓN JOGGER de MI
// VESTIDOR (Sudadera Clasicas, producto 237; medidos sobre la silueta de
// cada imagen preparada).
//
// Lógica pura (sin React, Three.js ni navegador). Del módulo de la camiseta
// solo se reutiliza la clase ErrorAnclajes (la capa la reconoce con
// instanceof para dar el mensaje correcto); el formato es propio:
//   cuerpo:    limiteSuperior, cintura (esquinas superiores de la pretina),
//              pretina (escalón bajo la goma), cadera (contorno exterior a
//              la altura de la entrepierna), entrepierna (vértice), limiteInferior.
//   piernas:   por pernera, la costura del puño (exterior/interior) y las
//              esquinas del bajo (exterior/interior).
//   contornos: exterior (de la cintura al bajo) e interior (de la
//              entrepierna al bajo) de cada pernera.
// «izquierda/derecha» son lados de la IMAGEN (igual que las demás prendas).
// La imagen es solo el frente (sin tela trasera visible): no hay bloque
// «frente».
//
// Devuelve medidas en PÍXELES de la foto: la malla (mallaPantalon.js)
// trabaja con distancias de la foto para conservar sus proporciones (cada
// color tiene su propia foto y sus propios anclajes).

export { ErrorAnclajes };
export const VERSION_ANCLAJES_PANTALON = 1;
export const TIPO_ANCLAJES_PANTALON = "pantalon-jogger";

// Tolerancia (UV) para comprobar que los contornos empiezan y terminan en
// sus puntos.
const TOLERANCIA_EXTREMO = 0.012;
// Paso (px de la foto) de la tabla de anchos de cada pernera.
const PASO_TABLA = 4;

const fallar = (mensaje) => {
  throw new ErrorAnclajes(mensaje);
};
const esUnitario = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
const esPunto = (p) => Boolean(p) && esUnitario(p.x) && esUnitario(p.y);
const cerca = (a, b) => Math.abs(a.x - b.x) <= TOLERANCIA_EXTREMO && Math.abs(a.y - b.y) <= TOLERANCIA_EXTREMO;

const leerPunto = (p, contexto) => {
  if (!esPunto(p)) fallar(`${contexto} debe tener x e y entre 0 y 1.`);
  return { x: p.x, y: p.y };
};

function leerPolilinea(lista, contexto, minimo = 3) {
  if (!Array.isArray(lista) || lista.length < minimo) fallar(`${contexto} debe tener al menos ${minimo} puntos.`);
  const puntos = lista.map((p, i) => leerPunto(p, `${contexto}[${i}]`));
  for (let i = 1; i < puntos.length; i += 1) {
    if (!(puntos[i].y >= puntos[i - 1].y)) fallar(`${contexto} debe ir de arriba a abajo.`);
  }
  return puntos;
}

/** x del contorno (polilínea de arriba a abajo, px) en la fila y; fuera del tramo, el extremo. */
export function xEnContorno(contorno, y) {
  if (y <= contorno[0].y) return contorno[0].x;
  for (let i = 1; i < contorno.length; i += 1) {
    const a = contorno[i - 1];
    const b = contorno[i];
    if (y <= b.y) {
      const t = b.y > a.y ? (y - a.y) / (b.y - a.y) : 0;
      return a.x + t * (b.x - a.x);
    }
  }
  return contorno[contorno.length - 1].x;
}

/**
 * Eje de una pernera en la foto: recta ajustada (mínimos cuadrados, x en
 * función de y) por los centros entre el contorno exterior y el interior,
 * del 10 % del muslo a la costura del puño. Coordenadas de la pernera:
 *   s = avance a lo largo del eje desde la entrepierna (px, hacia abajo)
 *   d = desplazamiento perpendicular (px, + hacia la derecha de la imagen)
 */
function ejePernera(exterior, interior, yEntrepierna, yPuno) {
  const desde = yEntrepierna + 0.1 * (yPuno - yEntrepierna);
  const hasta = yPuno - 10;
  let n = 0;
  let sy = 0;
  let sx = 0;
  let syy = 0;
  let sxy = 0;
  for (let y = desde; y <= hasta; y += PASO_TABLA) {
    const x = (xEnContorno(exterior, y) + xEnContorno(interior, y)) / 2;
    n += 1;
    sy += y;
    sx += x;
    syy += y * y;
    sxy += x * y;
  }
  const den = n * syy - sy * sy;
  if (!(n >= 3) || !(Math.abs(den) > 1e-9)) fallar("No se pudo calcular el eje de una pernera.");
  const b = (n * sxy - sx * sy) / den; // dx/dy
  const a = (sx - b * sy) / n;
  const norma = Math.hypot(b, 1);
  const dir = Object.freeze({ x: b / norma, y: 1 / norma });
  // Perpendicular hacia la derecha de la imagen.
  const normal = Object.freeze({ x: dir.y, y: -dir.x });
  const origen = Object.freeze({ x: a + b * yEntrepierna, y: yEntrepierna });
  return { origen, dir, normal };
}

const coordenadas = (eje, x, y) => {
  const dx = x - eje.origen.x;
  const dy = y - eje.origen.y;
  return { s: dx * eje.dir.x + dy * eje.dir.y, d: dx * eje.normal.x + dy * eje.normal.y };
};

/**
 * Tabla del ancho de una pernera a lo largo de su eje: por fila de la foto,
 * el centro (s, d0) y el semiancho PERPENDICULAR al eje (hw).
 */
function tablaPernera(eje, exterior, interior, yDesde, yHasta) {
  const filas = [];
  for (let y = yDesde; y <= yHasta + 1e-9; y += PASO_TABLA) {
    const xe = xEnContorno(exterior, y);
    const xi = xEnContorno(interior, y);
    const c = coordenadas(eje, (xe + xi) / 2, y);
    filas.push(Object.freeze({ s: c.s, d0: c.d, hw: Math.max(1, (Math.abs(xi - xe) / 2) * eje.dir.y) }));
  }
  filas.sort((p, q) => p.s - q.s);
  return Object.freeze(filas);
}

/** Interpola la tabla de una pernera en s: { d0, hw } (fuera del tramo, el extremo). */
export function anchoPernera(tabla, s) {
  if (s <= tabla[0].s) return tabla[0];
  const ultimo = tabla[tabla.length - 1];
  if (s >= ultimo.s) return ultimo;
  let lo = 0;
  let hi = tabla.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (tabla[m].s <= s) lo = m;
    else hi = m;
  }
  const a = tabla[lo];
  const b = tabla[hi];
  const t = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
  return { d0: a.d0 + t * (b.d0 - a.d0), hw: a.hw + t * (b.hw - a.hw) };
}

/** Coordenadas (s, d) de un punto de la foto (px) respecto al eje de una pernera. */
export const coordenadasPernera = (pierna, x, y) => coordenadas(pierna.eje, x, y);

/**
 * Valida y normaliza los anclajes del pantalón.
 *
 * @param json      JSON de public/mi-vestidor/prendas/anclajes-pantalon-*.json
 * @param opciones  { invertirTexturaU } (mismo significado que en la
 *                  camiseta: true = el lado izquierdo de la imagen va sobre
 *                  el lado izquierdo de la persona).
 * @returns objeto congelado:
 *   { version, imagen: {ancho, alto}, invertirTexturaU,
 *     eje,           x (px) del eje central (entrepierna y centro de la cintura)
 *     niveles: { superior, cintura, pretina, entrepierna, puno, bajo, inferior }  (y, px)
 *     anchos:  { cintura, pretina, cadera }                                     (px)
 *     entrepierna: { x, y } (px)
 *     contornos: { exteriorIzquierdo, interiorIzquierdo, exteriorDerecho, interiorDerecho } (px)
 *     piernas: { izquierda, derecha }: { eje: {origen, dir, normal}, sPuno, sBajo, tabla }
 *     caja: { x0, x1, y0, y1 }  rectángulo de la prenda (px)
 *     puntos: copia UV de los puntos }
 * Lanza ErrorAnclajes si algo falta o no es coherente.
 */
export function normalizarAnclajesPantalon(json, { invertirTexturaU = true } = {}) {
  if (!json || typeof json !== "object") fallar("Los anclajes del pantalón no son un objeto.");
  if (json.version !== VERSION_ANCLAJES_PANTALON) fallar(`Versión de anclajes no admitida (${json.version}).`);
  if (json.tipo !== TIPO_ANCLAJES_PANTALON) fallar(`Los anclajes no son de un pantalón (tipo «${json.tipo}»).`);
  const ancho = json.imagen?.ancho;
  const alto = json.imagen?.alto;
  if (!Number.isInteger(ancho) || !Number.isInteger(alto) || ancho <= 0 || alto <= 0) fallar("imagen.ancho e imagen.alto deben ser enteros positivos.");

  const c = json.cuerpo ?? fallar("Falta «cuerpo».");
  if (!esUnitario(c.limiteSuperior) || !esUnitario(c.limiteInferior)) fallar("cuerpo.limiteSuperior y cuerpo.limiteInferior deben estar entre 0 y 1.");
  const p = {};
  for (const nombre of ["cinturaIzquierda", "cinturaDerecha", "pretinaIzquierda", "pretinaDerecha", "caderaIzquierda", "caderaDerecha", "entrepierna"]) {
    p[nombre] = leerPunto(c[nombre], `cuerpo.${nombre}`);
  }
  const pz = json.piernas ?? fallar("Falta «piernas».");
  for (const [lado, sufijo] of [["izquierda", "Izquierda"], ["derecha", "Derecha"]]) {
    for (const nombre of ["punoExterior", "punoInterior", "bajoExterior", "bajoInterior"]) {
      p[`${nombre}${sufijo}`] = leerPunto(pz[lado]?.[nombre], `piernas.${lado}.${nombre}`);
    }
  }

  for (const [i, d] of [
    ["cinturaIzquierda", "cinturaDerecha"],
    ["pretinaIzquierda", "pretinaDerecha"],
    ["caderaIzquierda", "caderaDerecha"],
  ]) {
    if (!(p[i].x < p[d].x)) fallar(`${i} debe quedar a la izquierda de ${d}.`);
  }
  if (!(p.entrepierna.x > p.caderaIzquierda.x && p.entrepierna.x < p.caderaDerecha.x)) fallar("La entrepierna debe quedar entre las caderas.");
  // Cada pernera a su lado de la entrepierna; exterior por fuera del interior.
  for (const sufijo of ["Izquierda", "Derecha"]) {
    const signo = sufijo === "Izquierda" ? -1 : 1;
    for (const nombre of ["punoExterior", "punoInterior", "bajoExterior", "bajoInterior"]) {
      if (!(signo * (p[`${nombre}${sufijo}`].x - p.entrepierna.x) > 0)) fallar(`piernas.${sufijo.toLowerCase()}.${nombre} debe quedar del lado de su pernera.`);
    }
    for (const [ext, int] of [["punoExterior", "punoInterior"], ["bajoExterior", "bajoInterior"]]) {
      if (!(signo * (p[`${ext}${sufijo}`].x - p[`${int}${sufijo}`].x) > 0)) fallar(`piernas.${sufijo.toLowerCase()}: ${ext} debe quedar por fuera de ${int}.`);
    }
  }

  const media = (a, b) => (p[a].y + p[b].y) / 2;
  const media4 = (n) => (p[`${n}ExteriorIzquierda`].y + p[`${n}InteriorIzquierda`].y + p[`${n}ExteriorDerecha`].y + p[`${n}InteriorDerecha`].y) / 4;
  const v = {
    superior: c.limiteSuperior,
    cintura: media("cinturaIzquierda", "cinturaDerecha"),
    pretina: media("pretinaIzquierda", "pretinaDerecha"),
    entrepierna: p.entrepierna.y,
    puno: media4("puno"),
    bajo: media4("bajo"),
    inferior: c.limiteInferior,
  };
  // La cintura (esquinas de la pretina) puede estar a la altura del borde
  // superior; el resto, estrictamente de arriba a abajo.
  if (!(v.superior <= v.cintura)) fallar("Orden vertical incorrecto: superior debe quedar por encima de cintura.");
  const orden = ["cintura", "pretina", "entrepierna", "puno", "bajo"];
  for (let n = 1; n < orden.length; n += 1) {
    if (!(v[orden[n - 1]] < v[orden[n]])) fallar(`Orden vertical incorrecto: ${orden[n - 1]} debe quedar por encima de ${orden[n]}.`);
  }
  if (!(v.bajo <= v.inferior + TOLERANCIA_EXTREMO)) fallar("El bajo no puede quedar por debajo de limiteInferior.");
  if (!(Math.abs(p.caderaIzquierda.y - p.entrepierna.y) <= TOLERANCIA_EXTREMO && Math.abs(p.caderaDerecha.y - p.entrepierna.y) <= TOLERANCIA_EXTREMO)) {
    fallar("Las caderas se miden a la altura de la entrepierna.");
  }

  const k = json.contornos ?? fallar("Falta «contornos».");
  const extI = leerPolilinea(k.exteriorIzquierdo, "contornos.exteriorIzquierdo");
  const intI = leerPolilinea(k.interiorIzquierdo, "contornos.interiorIzquierdo");
  const extD = leerPolilinea(k.exteriorDerecho, "contornos.exteriorDerecho");
  const intD = leerPolilinea(k.interiorDerecho, "contornos.interiorDerecho");
  const extremos = [
    [extI[0], p.cinturaIzquierda, "contornos.exteriorIzquierdo debe empezar en la cintura izquierda."],
    [extD[0], p.cinturaDerecha, "contornos.exteriorDerecho debe empezar en la cintura derecha."],
    [extI[extI.length - 1], p.bajoExteriorIzquierda, "contornos.exteriorIzquierdo debe terminar en el bajo exterior izquierdo."],
    [extD[extD.length - 1], p.bajoExteriorDerecha, "contornos.exteriorDerecho debe terminar en el bajo exterior derecho."],
    [intI[0], p.entrepierna, "contornos.interiorIzquierdo debe empezar en la entrepierna."],
    [intD[0], p.entrepierna, "contornos.interiorDerecho debe empezar en la entrepierna."],
    [intI[intI.length - 1], p.bajoInteriorIzquierda, "contornos.interiorIzquierdo debe terminar en el bajo interior izquierdo."],
    [intD[intD.length - 1], p.bajoInteriorDerecha, "contornos.interiorDerecho debe terminar en el bajo interior derecho."],
  ];
  for (const [a, b, mensaje] of extremos) if (!cerca(a, b)) fallar(mensaje);

  const px = (q) => Object.freeze({ x: q.x * ancho, y: q.y * alto });
  const contornos = Object.freeze({
    exteriorIzquierdo: Object.freeze(extI.map(px)),
    interiorIzquierdo: Object.freeze(intI.map(px)),
    exteriorDerecho: Object.freeze(extD.map(px)),
    interiorDerecho: Object.freeze(intD.map(px)),
  });
  const niveles = Object.freeze(Object.fromEntries(Object.entries(v).map(([nombre, y]) => [nombre, y * alto])));
  const entrepierna = px(p.entrepierna);

  const pierna = (sufijo, exterior, interior) => {
    const P = (n) => px(p[`${n}${sufijo}`]);
    const yPuno = (P("punoExterior").y + P("punoInterior").y) / 2;
    const eje = ejePernera(exterior, interior, entrepierna.y, yPuno);
    const s = (q) => coordenadas(eje, q.x, q.y).s;
    const sPuno = (s(P("punoExterior")) + s(P("punoInterior"))) / 2;
    const sBajo = (s(P("bajoExterior")) + s(P("bajoInterior"))) / 2;
    if (!(sPuno > 0 && sBajo > sPuno)) fallar(`Pernera ${sufijo.toLowerCase()}: el puño debe quedar entre la entrepierna y el bajo.`);
    const yHasta = Math.min(exterior[exterior.length - 1].y, interior[interior.length - 1].y);
    return Object.freeze({
      eje: Object.freeze(eje),
      sPuno,
      sBajo,
      tabla: tablaPernera(eje, exterior, interior, entrepierna.y, yHasta),
    });
  };
  const piernas = Object.freeze({
    izquierda: pierna("Izquierda", contornos.exteriorIzquierdo, contornos.interiorIzquierdo),
    derecha: pierna("Derecha", contornos.exteriorDerecho, contornos.interiorDerecho),
  });

  const anchoPx = (a, b) => (p[b].x - p[a].x) * ancho;
  const eje = (entrepierna.x + ((p.cinturaIzquierda.x + p.cinturaDerecha.x) / 2) * ancho) / 2;
  const todos = [...contornos.exteriorIzquierdo, ...contornos.exteriorDerecho, ...contornos.interiorIzquierdo, ...contornos.interiorDerecho];
  const caja = Object.freeze({
    x0: Math.min(...todos.map((q) => q.x)),
    x1: Math.max(...todos.map((q) => q.x)),
    y0: niveles.superior,
    y1: niveles.inferior,
  });

  return Object.freeze({
    version: json.version,
    imagen: Object.freeze({ ancho, alto }),
    invertirTexturaU,
    eje,
    niveles,
    anchos: Object.freeze({
      cintura: anchoPx("cinturaIzquierda", "cinturaDerecha"),
      pretina: anchoPx("pretinaIzquierda", "pretinaDerecha"),
      cadera: anchoPx("caderaIzquierda", "caderaDerecha"),
    }),
    entrepierna,
    contornos,
    piernas,
    caja,
    puntos: Object.freeze(Object.fromEntries(Object.entries(p).map(([nombre, q]) => [nombre, Object.freeze(q)]))),
  });
}
