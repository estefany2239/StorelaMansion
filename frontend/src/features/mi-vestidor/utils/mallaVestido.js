import { CONFIG_VESTIDO } from "./configVestido.js";

// Malla deformable del VESTIDO de MI VESTIDOR (Vestido casual, producto 236).
//
// Lógica pura: sin React, Three.js ni navegador. Misma salida que las demás
// mallas (uvs, índices, posiciones en px del cuadro sin espejo y sombras por
// vértice), así el renderizador la dibuja igual. NO reutiliza la malla de la
// camiseta ni la del buzo: la geometría es propia.
//
// Topología: rejilla uniforme sobre el rectángulo de la prenda en la foto
// (anclajes normalizados por anclajesVestido.js). Se descartan las celdas
// enteramente fuera de la silueta. La forma visible (tirantes finos, escote,
// sisas) la da la textura FRONTAL, con el fondo y la tela trasera
// transparentes: no se recorta ni se rellena nada en la malla.
//
// Colocación de cada punto (X, Y) de la foto (px), con dx = X − eje:
// - Escalas (una por región, así se conserva la forma de CADA foto):
//     kx    = anchoPecho·S / ancho de axilas de la foto      (cuerpo)
//     kxCad = anchoCadera·caderas / ancho en la apertura máxima,
//             limitada a [caderaMin, caderaMax]·kx                (falda)
//   Entre la cintura y la cadera la escala horizontal pasa de kx a kxCad.
// - Escala VERTICAL por tramos (fase 1 de la corrección del ajuste):
//     · Tirantes (extremo → escote): el extremo va alturaTirante × S por
//       encima de la línea de los hombros y, con `alturaEscote`, el centro
//       del escote va EXACTAMENTE alturaEscote × S por debajo (objetivo
//       corporal; escala kyTir). Sin alturaEscote, kyTir = kySup.
//     · Corpiño (escote → axila): kySup = escalaVerticalCuerpo × kx, con una
//       unión suave (Hermite) desde kyTir en el escote.
//     · Horizontal: con `separacionTirantes`, los extremos de los tirantes
//       quedan a esa fracción de S (escala kxTir), que se desvanece hasta kx
//       en la axila. Así el largo de los tirantes y la altura del
//       escote no dependen del largo del torso de MediaPipe (antes, una sola
//       escala hasta la cadera los estiraba con torsos largos).
//     · De la axila a la cadera: escala de TRANSICIÓN, continua con kySup en
//       la axila y con ky en la cadera (sin quiebres en el acanalado), que
//       lleva el nivel «cadera» de la foto al centro de las caderas de
//       MediaPipe. ky = la escala media de ese tramo, limitada a
//       [transicionMin, transicionMax]·kx: si el cuerpo pide más, la cadera
//       del vestido no se fuerza (los tirantes y el escote mandan).
//     · Falda: kyFalda = escala media del cuerpo (alcance / (cadera −
//       tirantes)), limitada a [1/anisotropiaFaldaMax, anisotropiaFaldaMax]·kx
//       como antes de la fase 1: el largo de la falda sigue al torso y NO
//       hereda la escala de transición. La transición termina con la
//       pendiente kyFalda: sin quiebre en la cadera.
// - PARTE SUPERIOR INDEPENDIENTE (corrección del escote y los tirantes):
//   todo lo que va de la axila hacia abajo (sisa en la axila, cintura,
//   cadera, transición y falda) se calcula SIEMPRE con la referencia de la
//   fase 1 (REFERENCIA_INFERIOR: extremo de los tirantes a 0,10·S y corpiño
//   con las proporciones de la foto), sean cuales sean los valores de
//   calibración. `alturaTirante` (apoyo), `alturaEscote` (escote) y
//   `escalaVerticalCuerpo` (corpiño) solo redistribuyen el tramo de los
//   hombros a la axila: la axila queda fija y el apoyo no entra en la escala
//   de la falda.
// - Anclaje: `alcance` = distancia (eje del torso) del extremo de REFERENCIA
//   de los tirantes al nivel de la cadera del cuerpo. La prenda se coloca desde las
//   CADERAS hacia arriba con ese alcance, que se congela con los brazos
//   arriba como las escalas: las caderas no se mueven al levantar los
//   brazos (los hombros sí) y el vestido tampoco.
// - Cuerpo (hasta la cadera): eje del torso (hombros → caderas).
// - Tirantes: cada uno sigue a SU hombro solo en vertical, con límite, y el
//   efecto se desvanece hasta la axila. Ningún punto depende del codo ni de
//   la muñeca: los tirantes no son mangas.
// - Escalas congeladas mientras un brazo está elevado (MediaPipe sube y
//   junta los puntos de los hombros al levantar los brazos).
// - Falda (de la cadera al bajo): curva de Bézier que sale de la cadera en
//   la dirección del torso y termina en `falda.fin`. Sin datos de rodillas
//   (paso 3) el largo es PROPORCIONAL: (bajo − cadera de la foto) × ky, en
//   la dirección del torso. El ancho del bajo puede crecer con
//   `falda.factorAncho` (limitado), en proporción al cuadrado del avance.
// - Con rodillas fiables (seguimientoVestido.js), calcularFaldaVestido
//   obtiene ese fin y ese ancho de las rodillas (largo limitado, dirección
//   limitada, ancho para cubrir las piernas) y los mezcla con la falda
//   proporcional según el peso de la transición. Solo cambia la falda (por
//   debajo del nivel de la cadera): el cuerpo y los tirantes no dependen de
//   las rodillas.

const esNumero = (n) => typeof n === "number" && Number.isFinite(n);
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const suave = (a, b, x) => {
  const t = limitar((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const normalizar = (v) => {
  const n = Math.hypot(v.x, v.y);
  return n > 1e-9 ? { x: v.x / n, y: v.y / n } : null;
};
const GRADOS = 180 / Math.PI;

/** x del contorno (polilínea de arriba a abajo) en la fila y; fuera del tramo, el extremo. */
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
 * Topología del vestido a partir de los anclajes normalizados.
 * @returns { numVertices, uvs, indices, foto (X,Y px por vértice), columnas,
 *            filas, caja, eje, niveles, anchos, sombraBase, celdas }
 */
export function construirTopologiaVestido(anclajes, config = CONFIG_VESTIDO) {
  const { columnas, filas, margenPx: m } = config.malla;
  const { ancho, alto } = anclajes.imagen;
  const { caja, contornos } = anclajes;
  const x0 = Math.max(0, caja.x0 - m);
  const x1 = Math.min(ancho, caja.x1 + m);
  const y0 = Math.max(0, caja.y0 - m);
  const y1 = Math.min(alto, caja.y1 + m);
  const nC = columnas + 1;
  const nF = filas + 1;
  const numVertices = nC * nF;
  const uvs = new Float32Array(numVertices * 2);
  const foto = new Float32Array(numVertices * 2);
  const sombraBase = new Float32Array(numVertices * 2);
  const { tirantes: T, axila: A } = anclajes.niveles;
  const sb = config.sombreado;

  // Intervalo de la silueta en cada fila (para descartar celdas y sombrear).
  const intervalo = new Float32Array(nF * 2);
  for (let f = 0; f < nF; f += 1) {
    const Y = y0 + ((y1 - y0) * f) / filas;
    intervalo[2 * f] = xEnContorno(contornos.izquierda, Y);
    intervalo[2 * f + 1] = xEnContorno(contornos.derecha, Y);
  }

  for (let f = 0; f < nF; f += 1) {
    const Y = y0 + ((y1 - y0) * f) / filas;
    const xl = intervalo[2 * f];
    const xr = intervalo[2 * f + 1];
    const centro = (xl + xr) / 2;
    const semiancho = Math.max(1, (xr - xl) / 2);
    // Sin sombreado en los tirantes (por encima de la sisa).
    const pesoSombra = suave(A - 0.3 * (A - T), A, Y);
    for (let c = 0; c < nC; c += 1) {
      const n = f * nC + c;
      const X = x0 + ((x1 - x0) * c) / columnas;
      foto[2 * n] = X;
      foto[2 * n + 1] = Y;
      uvs[2 * n] = X / ancho;
      uvs[2 * n + 1] = Y / alto;
      const rho = limitar(Math.abs(X - centro) / semiancho, 0, 1);
      sombraBase[2 * n] = 1 - (sb?.activo ? sb.intensidad * pesoSombra * rho ** sb.exponente : 0);
      sombraBase[2 * n + 1] = 0;
    }
  }

  // Celdas: se conservan las que tocan la silueta (± margen) en alguna de
  // sus dos filas (prueba de solape: un tirante fino entre dos columnas no
  // se pierde).
  const indicesLista = [];
  let celdas = 0;
  for (let f = 0; f < filas; f += 1) {
    for (let c = 0; c < columnas; c += 1) {
      const xa = x0 + ((x1 - x0) * c) / columnas;
      const xb = x0 + ((x1 - x0) * (c + 1)) / columnas;
      const toca = [f, f + 1].some((g) => xb >= intervalo[2 * g] - m && xa <= intervalo[2 * g + 1] + m);
      if (!toca) continue;
      const a = f * nC + c;
      const b = a + 1;
      const d = a + nC;
      const e = d + 1;
      indicesLista.push(a, d, b, b, d, e);
      celdas += 1;
    }
  }
  const Indices = numVertices < 65536 ? Uint16Array : Uint32Array;

  return Object.freeze({
    numVertices,
    uvs,
    indices: Indices.from(indicesLista),
    foto,
    columnas,
    filas,
    celdas,
    caja: Object.freeze({ x0, x1, y0, y1 }),
    eje: anclajes.eje,
    niveles: anclajes.niveles,
    anchos: anclajes.anchos,
    contornos: anclajes.contornos,
    sombraBase,
  });
}

/**
 * Marco del cuerpo a partir de las medidas del torso (useMedidasTorso).
 * Devuelve null si faltan datos. Posiciones en px del cuadro sin espejo.
 */
export function calcularMarcoVestido(medidas) {
  const ancho = medidas?.cuadro?.ancho;
  const alto = medidas?.cuadro?.alto;
  const pos = medidas?.posicion;
  if (!esNumero(ancho) || !esNumero(alto) || ancho <= 0 || alto <= 0 || !pos) return null;
  const px = (p) => (p && esNumero(p.x) && esNumero(p.y) ? { x: p.x * ancho, y: p.y * alto } : null);
  const hombroIzq = px(pos.hombroIzq);
  const hombroDer = px(pos.hombroDer);
  const caderaIzq = px(pos.caderaIzq);
  const caderaDer = px(pos.caderaDer);
  if (!hombroIzq || !hombroDer || !caderaIzq || !caderaDer) return null;
  const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const centroHombros = medio(hombroIzq, hombroDer);
  const centroCaderas = medio(caderaIzq, caderaDer);
  const anchoHombros = Math.hypot(hombroIzq.x - hombroDer.x, hombroIzq.y - hombroDer.y);
  const anchoCaderas = Math.hypot(caderaIzq.x - caderaDer.x, caderaIzq.y - caderaDer.y);
  const largoTorso = Math.hypot(centroCaderas.x - centroHombros.x, centroCaderas.y - centroHombros.y);
  const abajo = normalizar({ x: centroCaderas.x - centroHombros.x, y: centroCaderas.y - centroHombros.y });
  if (!abajo || !(anchoHombros > 0) || !(anchoCaderas > 0) || !(largoTorso > 0)) return null;
  // Perpendicular al torso hacia el lado DERECHO de la persona.
  let afueraDer = { x: -abajo.y, y: abajo.x };
  if (afueraDer.x * (hombroDer.x - hombroIzq.x) + afueraDer.y * (hombroDer.y - hombroIzq.y) < 0) afueraDer = { x: -afueraDer.x, y: -afueraDer.y };
  return {
    ancho,
    alto,
    hombroIzq,
    hombroDer,
    caderaIzq,
    caderaDer,
    centroHombros,
    centroCaderas,
    abajo,
    afueraDer,
    anchoHombros,
    anchoCaderas,
    largoTorso,
  };
}

/** Escalas medidas en este cuadro (sin suavizar ni congelar). */
export function calcularEscalasVestido(marco, topologia, config = CONFIG_VESTIDO) {
  const cc = config.cuerpo;
  const { tirantes: T, cuello: C, axila: A, cadera: H } = topologia.niveles;
  const S = marco.anchoHombros;
  const kx = (cc.anchoPecho * S) / topologia.anchos.axila;
  const R = REFERENCIA_INFERIOR;
  // --- Parte superior (calibrable), medida desde el extremo de REFERENCIA
  // de los tirantes (R.alturaTirante·S sobre los hombros), hacia abajo:
  const kyRef = R.escalaVerticalCuerpo * kx;
  const vA = (A - T) * kyRef; // axila: fija (fase 1)
  const tope = (R.alturaTirante - cc.alturaTirante) * S; // extremo calibrado
  // Centro del escote: alturaEscote·S bajo los hombros; sin él, el tirante
  // conserva su largo de la foto (× escalaVerticalCuerpo) desde el extremo.
  let vC = esNumero(cc.alturaEscote) ? (R.alturaTirante + cc.alturaEscote) * S : tope + (C - T) * cc.escalaVerticalCuerpo * kx;
  // Límites de seguridad (no de ajuste): el escote por encima de la axila
  // con margen y un tirante de largo razonable. El escote manda: si el
  // tirante sale de su límite, se corrige su extremo.
  vC = Math.min(vC, vA - 0.3 * kx * (A - C));
  const kyTir = limitar((vC - tope) / (C - T), 0.3 * kx, 1.5 * kx);
  const corpinoPx = vA - vC; // > 0: distancia del escote a la axila
  const kxTir = esNumero(cc.separacionTirantes) ? limitar((cc.separacionTirantes * S) / topologia.anchos.tirantes, 0.6 * kx, 1.4 * kx) : kx;
  // --- Parte inferior: SOLO con la referencia (no depende del apoyo, del
  // escote ni del corpiño). Distancia (eje del torso) del extremo de
  // referencia al nivel de cadera del cuerpo: R.alturaTirante·S + L
  // (+ nivelCadera·L).
  const alcance = R.alturaTirante * S + (1 + cc.nivelCadera) * marco.largoTorso;
  const kyLibre = (alcance - vA) / (H - A);
  const ky = limitar(kyLibre, kx * cc.transicionMin, kx * cc.transicionMax);
  const kxCad = limitar((cc.anchoCadera * marco.anchoCaderas) / topologia.anchos.cadera, kx * cc.caderaMin, kx * cc.caderaMax);
  // Falda: escala media del cuerpo de los tirantes a la cadera.
  const kyFalda = limitar(alcance / (H - T), kx / cc.anisotropiaFaldaMax, kx * cc.anisotropiaFaldaMax);
  return { kx, ky, kxCad, alcance, kyFalda, kyTir, kxTir, corpinoPx };
}

/**
 * Elevación de cada brazo (0 … 1): 0 con el brazo abajo, 1 desde
 * `congelarEscalas.pleno` grados. Usa el codo del seguidor de brazos
 * ({ izq: { codo, pesoCodo }, der: … }); sin codo, 0.
 */
export function elevacionBrazos(marco, brazos, config = CONFIG_VESTIDO) {
  const { inicio, pleno } = config.congelarEscalas;
  const lado = (b, hombro) => {
    if (!b?.codo || !(b.pesoCodo > 0) || !esNumero(b.codo.x) || !esNumero(b.codo.y)) return 0;
    const v = normalizar({ x: b.codo.x - hombro.x, y: b.codo.y - hombro.y });
    if (!v) return 0;
    const angulo = Math.acos(limitar(v.x * marco.abajo.x + v.y * marco.abajo.y, -1, 1)) * GRADOS;
    return suave(inicio, pleno, angulo) * limitar(b.pesoCodo, 0, 1);
  };
  return { izq: lado(brazos?.izq, marco.hombroIzq), der: lado(brazos?.der, marco.hombroDer) };
}

/**
 * Referencia de la parte inferior: los valores con los que se validó la
 * fase 1. La axila, la cintura, la cadera, la transición y la falda se
 * calculan siempre con ellos; la calibración solo cambia lo que hay por
 * encima de la axila.
 */
export const REFERENCIA_INFERIOR = Object.freeze({ alturaTirante: 0.1, escalaVerticalCuerpo: 1 });
// Fracción del corpiño (escote → axila) en la que la escala vertical pasa de
// la del tirante a la del corpiño (y de esta a la de la axila).
const RAMPA_CORPINO = 0.2;

/** Punto del cuerpo al que va el nivel «cadera» de la foto. */
const puntoCadera = (marco, config) => ({
  x: marco.centroCaderas.x + marco.abajo.x * config.cuerpo.nivelCadera * marco.largoTorso,
  y: marco.centroCaderas.y + marco.abajo.y * config.cuerpo.nivelCadera * marco.largoTorso,
});

/**
 * Perfil vertical del cuerpo del vestido (de los tirantes a la cadera) para
 * unas escalas: distancia v(Y) (px del cuadro, eje del torso) desde el
 * extremo de REFERENCIA de los tirantes (REFERENCIA_INFERIOR) hasta el nivel
 * Y de la foto. kyRef = REFERENCIA_INFERIOR.escalaVerticalCuerpo·kx.
 *   vA = (A − T)·kyRef: la axila SIEMPRE en la posición de la fase 1.
 *   vC = vA − corpinoPx: centro del escote (calibrable).
 *   tope = vC − (C − T)·kyTir: extremo de los tirantes (calibrable; < 0 si
 *          queda por encima del de referencia).
 *   T ≤ Y ≤ C: v = tope + (Y − T)·kyTir                (tirantes)
 *   C < Y ≤ A: de vC a vA con escala local kyTir en el escote, kyRef en la
 *              axila y casi uniforme en medio (rampas lineales de la
 *              escala en el primer y el último 20 %: continua, sin quiebres,
 *              y el estiramiento repartido)               (corpiño)
 *   A < Y ≤ H: Hermite cúbica, t = (Y − A)/(H − A): recorre (H − A)·ky
 *              (escala media ky), con escala local kyRef en la axila y
 *              kyFalda en la cadera (igual que en la fase 1).
 * Devuelve { kySup, kyTir, tope, vC, vA, vH, v(Y) } (kySup = kyRef).
 * `config` no interviene: la parte inferior no depende de la calibración.
 */
// eslint-disable-next-line no-unused-vars
export function perfilVerticalVestido(topologia, escalas, config = CONFIG_VESTIDO) {
  const { tirantes: T, cuello: C, axila: A, cadera: H } = topologia.niveles;
  const kyRef = REFERENCIA_INFERIOR.escalaVerticalCuerpo * escalas.kx;
  const kyTir = escalas.kyTir ?? kyRef;
  const { ky } = escalas;
  const kyF = escalas.kyFalda ?? ky;
  const vA = (A - T) * kyRef;
  const vC = esNumero(escalas.corpinoPx) ? vA - escalas.corpinoPx : (C - T) * kyTir;
  const tope = vC - (C - T) * kyTir;
  const corpino = A - C;
  // Corpiño: escala local en trapecio (m0 → p, p, p → m1), con p tal que
  // recorre exactamente vA − vC. Sin calibrar, m0 = m1 = p (fase 1, lineal).
  // Con los límites de seguridad de calcularEscalasVestido, p > 0 (monótono).
  const w = RAMPA_CORPINO;
  const m0 = kyTir;
  const m1 = kyRef;
  const secante = (vA - vC) / corpino;
  const p = (secante - (w * (m0 + m1)) / 2) / (1 - w);
  const Vw = (w * (m0 + p)) / 2;
  const V1w = Vw + p * (1 - 2 * w);
  const recorrido = (t) => {
    if (t <= w) return m0 * t + ((p - m0) * t * t) / (2 * w);
    if (t <= 1 - w) return Vw + p * (t - w);
    const u = t - (1 - w);
    return V1w + p * u + ((m1 - p) * u * u) / (2 * w);
  };
  const tramo = H - A;
  const v = (Y) => {
    if (Y <= C) return tope + (Y - T) * kyTir;
    if (Y <= A) {
      return vC + corpino * recorrido((Y - C) / corpino);
    }
    const t = (Y - A) / tramo;
    const t2 = t * t;
    const t3 = t2 * t;
    return vA + tramo * ((t3 - 2 * t2 + t) * kyRef + (3 * t2 - 2 * t3) * ky + (t3 - t2) * kyF);
  };
  return { kySup: kyRef, kyTir, tope, vC, vA, vH: vA + tramo * ky, escalaMaxCorpino: Math.max(m0, p, m1), v };
}

/**
 * Punto del cuadro donde queda el nivel «cadera» de la foto: desde el punto
 * de cadera del cuerpo se sube el `alcance` (hasta el extremo de los
 * tirantes) y se baja el perfil del vestido. Coincide con el punto de
 * cadera del cuerpo salvo si la escala de transición está limitada.
 */
const caderaDelVestido = (marco, escalas, perfil, config) => {
  const base = puntoCadera(marco, config);
  const d = perfil.vH - escalas.alcance;
  return { x: base.x + marco.abajo.x * d, y: base.y + marco.abajo.y * d };
};

/**
 * Falda a partir de las rodillas (salida del seguidor del vestido):
 * { fin: {x,y}, factorAncho, factorLargo, peso } o null si no hay rodillas
 * con peso. Con peso < 1 se mezcla con la falda proporcional.
 *
 * - Referencias coherentes con las escalas (no con el cuadro: con los
 *   brazos arriba los hombros cambian, las escalas no):
 *     Sref = kx·ancho de axilas / anchoPecho
 *     Lref = (alcance − REFERENCIA_INFERIOR.alturaTirante·Sref) / (1 + nivelCadera)
 *     (con la referencia: el apoyo calibrado no cambia la falda)
 * - La falda sale del nivel «cadera» del vestido (caderaDelVestido).
 * - Largo = proporcional × (muslo / (proporcionMuslo·Lref)), limitado.
 * - Dirección: hacia el centro de las rodillas, como mucho anguloMax.
 * - Ancho: separación de las rodillas proyectada al bajo + anchoPierna·Sref.
 */
export function calcularFaldaVestido(marco, escalas, topologia, rodillas, config = CONFIG_VESTIDO) {
  const peso = rodillas?.peso;
  if (!(peso > 0) || !rodillas.izq || !rodillas.der) return null;
  const cc = config.cuerpo;
  const cf = config.falda;
  const { cadera: H } = topologia.niveles;
  const Sref = (escalas.kx * topologia.anchos.axila) / cc.anchoPecho;
  const Lref = (escalas.alcance - REFERENCIA_INFERIOR.alturaTirante * Sref) / (1 + cc.nivelCadera);
  const cadera = caderaDelVestido(marco, escalas, perfilVerticalVestido(topologia, escalas, config), config);
  const centro = { x: (rodillas.izq.x + rodillas.der.x) / 2, y: (rodillas.izq.y + rodillas.der.y) / 2 };
  const v = { x: centro.x - cadera.x, y: centro.y - cadera.y };
  const muslo = Math.hypot(v.x, v.y);
  if (!(muslo > 0) || !(Lref > 0)) return null;
  const { abajo } = marco;
  const angulo = limitar(Math.atan2(abajo.x * v.y - abajo.y * v.x, abajo.x * v.x + abajo.y * v.y), -cf.anguloMax / GRADOS, cf.anguloMax / GRADOS);
  const dir = {
    x: abajo.x * Math.cos(angulo) - abajo.y * Math.sin(angulo),
    y: abajo.x * Math.sin(angulo) + abajo.y * Math.cos(angulo),
  };
  const largoProporcional = (topologia.caja.y1 - H) * escalas.kyFalda;
  const factorLargo = limitar(muslo / (cf.proporcionMuslo * Lref), cf.largoMin, cf.largoMax);
  const largo = largoProporcional * factorLargo;
  const finRodillas = { x: cadera.x + dir.x * largo, y: cadera.y + dir.y * largo };
  const finProporcional = { x: cadera.x + abajo.x * largoProporcional, y: cadera.y + abajo.y * largoProporcional };
  const p = limitar(peso, 0, 1);
  const separacion = Math.hypot(rodillas.izq.x - rodillas.der.x, rodillas.izq.y - rodillas.der.y);
  const necesario = separacion * (largo / muslo) + cf.anchoPierna * Sref;
  const base = escalas.kxCad * topologia.anchos.bajo;
  const factorAncho = limitar(necesario / base, 1, cf.factorAnchoMax);
  return {
    fin: { x: finProporcional.x + (finRodillas.x - finProporcional.x) * p, y: finProporcional.y + (finRodillas.y - finProporcional.y) * p },
    factorAncho: 1 + (factorAncho - 1) * p,
    factorLargo,
    peso: p,
  };
}

/**
 * Posiciones de todos los vértices (px del cuadro sin espejo) en `salida`
 * (Float32Array numVertices × 3). Devuelve false si algún valor no es finito.
 *
 * @param estado  { elevacion: {izq, der}, falda: { fin: {x,y}, factorAncho } | null }
 */
export function calcularPosicionesVestido(topologia, marco, escalas, estado, config, salida) {
  const { foto, numVertices } = topologia;
  const mapear = crearMapeoVestido(topologia, marco, escalas, estado, config);
  for (let n = 0; n < numVertices; n += 1) {
    const q = mapear(foto[2 * n], foto[2 * n + 1]);
    if (!q) return false;
    salida[3 * n] = q.x;
    salida[3 * n + 1] = q.y;
    salida[3 * n + 2] = 0;
  }
  return true;
}

/**
 * Transformación de un punto de la FOTO (X, Y px) a px del cuadro para un
 * cuadro dado (la misma que aplica calcularPosicionesVestido a cada
 * vértice). Devuelve una función (X, Y) → {x, y} | null.
 */
export function crearMapeoVestido(topologia, marco, escalas, estado, config = CONFIG_VESTIDO) {
  const { eje } = topologia;
  const { tirantes: T, axila: A, cintura: W, cadera: H } = topologia.niveles;
  const yBajo = topologia.caja.y1;
  const { kx, kxCad, kyFalda } = escalas;
  const kxTir = escalas.kxTir ?? kx;
  const { abajo, largoTorso: L } = marco;
  // dx > 0 (derecha de la IMAGEN): con invertirTexturaU va al lado derecho
  // de la persona (afueraDer); sin él, al izquierdo.
  const signo = config.invertirTexturaU ? 1 : -1;
  const lat = { x: signo * marco.afueraDer.x, y: signo * marco.afueraDer.y };
  // Perfil vertical por tramos y nivel «cadera» del vestido en el cuadro.
  const perfil = perfilVerticalVestido(topologia, escalas, config);
  const cadera = caderaDelVestido(marco, escalas, perfil, config);

  // Tirantes: desplazamiento vertical de cada hombro respecto al centro,
  // limitado, y nulo en el lado cuyo brazo está elevado.
  const max = config.tirantes.desplazamientoMax * L;
  const elev = estado?.elevacion ?? { izq: 0, der: 0 };
  const despl = (hombro, e) =>
    limitar((hombro.x - marco.centroHombros.x) * abajo.x + (hombro.y - marco.centroHombros.y) * abajo.y, -max, max) * (1 - limitar(e, 0, 1));
  const dIzq = despl(marco.hombroIzq, elev.izq);
  const dDer = despl(marco.hombroDer, elev.der);
  // Peso del lado derecho de la persona según dx (0 = izquierdo, 1 = derecho).
  const anchoTirantes = topologia.anchos.tirantes;

  // Falda: curva cuadrática cadera → fin, saliendo en la dirección del torso.
  const largoProporcional = (yBajo - H) * kyFalda;
  const falda = estado?.falda ?? null;
  const fin =
    falda?.fin && esNumero(falda.fin.x) && esNumero(falda.fin.y)
      ? falda.fin
      : { x: cadera.x + abajo.x * largoProporcional, y: cadera.y + abajo.y * largoProporcional };
  const largoFin = Math.hypot(fin.x - cadera.x, fin.y - cadera.y);
  const control = { x: cadera.x + (abajo.x * largoFin) / 2, y: cadera.y + (abajo.y * largoFin) / 2 };
  const factorAncho = limitar(esNumero(falda?.factorAncho) ? falda.factorAncho : 1, 1, config.falda.factorAnchoMax);

  return (X, Y) => {
    const dx = X - eje;
    let bx;
    let by;
    let lx = lat.x;
    let ly = lat.y;
    let k;
    if (Y <= H) {
      k = Y <= W ? kx : kx + (kxCad - kx) * suave(W, H, Y);
      // Separación de los tirantes: kxTir en su extremo → kx en la axila.
      if (Y < A) k = kxTir + (kx - kxTir) * suave(T, A, Y);
      const v = perfil.v(Y) - perfil.vH; // ≤ 0: por encima de la cadera
      bx = cadera.x + abajo.x * v;
      by = cadera.y + abajo.y * v;
      if (Y < A) {
        const pesoFila = 1 - suave(T, A, Y);
        const derecha = limitar(0.5 + (signo * dx) / anchoTirantes, 0, 1);
        const d = (dIzq + (dDer - dIzq) * derecha) * pesoFila;
        bx += abajo.x * d;
        by += abajo.y * d;
      }
    } else {
      const t = (Y - H) / (yBajo - H);
      const u = 1 - t;
      bx = u * u * cadera.x + 2 * u * t * control.x + t * t * fin.x;
      by = u * u * cadera.y + 2 * u * t * control.y + t * t * fin.y;
      // Tangente → eje lateral perpendicular, orientado como `lat`.
      const tg = normalizar({
        x: 2 * u * (control.x - cadera.x) + 2 * t * (fin.x - control.x),
        y: 2 * u * (control.y - cadera.y) + 2 * t * (fin.y - control.y),
      });
      if (tg) {
        lx = -tg.y;
        ly = tg.x;
        if (lx * lat.x + ly * lat.y < 0) {
          lx = -lx;
          ly = -ly;
        }
      }
      k = kxCad * (1 + (factorAncho - 1) * t * t);
    }
    const px = bx + lx * dx * k;
    const py = by + ly * dx * k;
    return Number.isFinite(px) && Number.isFinite(py) ? { x: px, y: py } : null;
  };
}

/**
 * Zonas de los TIRANTES en el cuadro (px sin espejo), para que la máscara de
 * brazos no los borre: por lado, un segmento {a, b} a lo largo del tirante
 * (del extremo superior al nivel del escote, pegado por dentro al contorno
 * de la sisa) y su radio. `izq`/`der` = lado de la PERSONA.
 */
export function zonasTirantesVestido(topologia, mapear, escalas, config = CONFIG_VESTIDO) {
  const { tirantes: T, cuello: C } = topologia.niveles;
  const { eje } = topologia;
  const anchoTirante = config.mascara.tirantes.anchoRelativo * topologia.anchos.axila;
  const zona = (contorno) => {
    const hacia = (y) => {
      const x = xEnContorno(contorno, y);
      return x + Math.sign(eje - x) * (anchoTirante / 2);
    };
    const a = mapear(hacia(T), T);
    const b = mapear(hacia(C), C);
    return a && b ? { a, b, radio: (anchoTirante / 2) * escalas.kx * config.mascara.tirantes.margen } : null;
  };
  // Contorno «izquierda» de la imagen: con invertirTexturaU va sobre la
  // izquierda de la persona.
  const deImagen = { izquierda: zona(topologia.contornos.izquierda), derecha: zona(topologia.contornos.derecha) };
  return config.invertirTexturaU ? { izq: deImagen.izquierda, der: deImagen.derecha } : { izq: deImagen.derecha, der: deImagen.izquierda };
}

/**
 * Deformador del vestido. Misma interfaz que los de las demás prendas
 * (topologia, posiciones, sombras, marco, actualizar, reiniciar,
 * establecerAbdomen, abdomen), para que la capa lo use igual.
 *
 * actualizar(marco, estado): `estado` es la salida del seguidor del vestido
 * (o la del seguidor de brazos): { izq: { codo, pesoCodo }, der: …,
 * rodillas } (o `falda` ya calculada, en las pruebas).
 * `diagnostico` guarda las escalas y la elevación del último cuadro.
 */
export function crearDeformadorVestido(anclajes, config = CONFIG_VESTIDO) {
  const topologia = construirTopologiaVestido(anclajes, config);
  const posiciones = new Float32Array(topologia.numVertices * 3);
  const sombras = config.sombreado?.activo === true ? Float32Array.from(topologia.sombraBase) : null;
  const diagnostico = {};
  let previas = null;
  let abdomen = 0;

  return {
    topologia,
    posiciones,
    sombras,
    diagnostico,
    marco(medidas) {
      return calcularMarcoVestido(medidas);
    },
    actualizar(marco, estado) {
      if (!marco) return false;
      const medida = calcularEscalasVestido(marco, topologia, config);
      const elevacion = elevacionBrazos(marco, estado, config);
      const congelar = Math.max(elevacion.izq, elevacion.der);
      let escalas = medida;
      if (previas) {
        const v = config.cuerpo.variacionEscalaMax;
        escalas = {};
        for (const clave of ["kx", "ky", "kxCad", "alcance", "kyFalda", "kyTir", "kxTir", "corpinoPx"]) {
          const objetivo = previas[clave] + (1 - congelar) * (medida[clave] - previas[clave]);
          escalas[clave] = limitar(objetivo, previas[clave] * (1 - v), previas[clave] * (1 + v));
        }
      }
      // Falda: explícita (pruebas) o calculada de las rodillas del seguidor.
      const falda = estado?.falda ?? calcularFaldaVestido(marco, escalas, topologia, estado?.rodillas, config);
      const valido = calcularPosicionesVestido(topologia, marco, escalas, { elevacion, falda }, config, posiciones);
      if (!valido) return false;
      // Tirantes del cuadro, para proteger su zona en la máscara de brazos.
      // Ancho de hombros de referencia (coherente con las escalas, estable con
      // los brazos arriba), para dimensionar la máscara de brazos.
      diagnostico.anchoReferencia = (escalas.kx * topologia.anchos.axila) / config.cuerpo.anchoPecho;
      diagnostico.tirantes = zonasTirantesVestido(topologia, crearMapeoVestido(topologia, marco, escalas, { elevacion, falda }, config), escalas, config);
      previas = escalas;
      diagnostico.escalas = { ...escalas };
      diagnostico.elevacion = elevacion;
      diagnostico.falda = falda;
      return true;
    },
    reiniciar() {
      previas = null;
    },
    // El vestido no tiene control de abdomen: se guarda el valor (interfaz
    // común) pero no cambia la forma.
    establecerAbdomen(valor) {
      abdomen = esNumero(valor) ? limitar(valor, 0, 1) : 0;
    },
    get abdomen() {
      return abdomen;
    },
  };
}
