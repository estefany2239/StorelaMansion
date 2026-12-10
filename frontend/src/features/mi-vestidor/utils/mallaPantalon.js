import { CONFIG_PANTALON } from "./configPantalon.js";
import { anchoPernera, coordenadasPernera, xEnContorno } from "./anclajesPantalon.js";
import { capsulasBrazos, crearMedidorSiluetaPantalon, perfilEn } from "./siluetaPantalon.js";

// Malla deformable del PANTALÓN JOGGER de MI VESTIDOR (Sudadera Clasicas,
// producto 237).
//
// Lógica pura: sin React, Three.js ni navegador. Misma salida que las demás
// mallas (uvs, índices, posiciones en px del cuadro sin espejo y sombras por
// vértice), así el renderizador la dibuja igual. NO reutiliza ninguna otra
// malla: la geometría es propia.
//
// TOPOLOGÍA (sobre la foto, en px):
// - PELVIS: rejilla de la cintura a la entrepierna, 2·N columnas con una
//   frontera exactamente en la x de la entrepierna.
// - Dos PERNERAS: bajo la entrepierna, cada pernera tiene su propia rejilla
//   (N columnas de su lado) con vértices PROPIOS en la línea central. Así,
//   al separar las piernas no se estira ninguna celda entre ellas (el hueco
//   entre las perneras es transparente en la foto). La fila de la
//   entrepierna es común: la tela no se rompe en el vértice.
// - Se descartan las celdas enteramente fuera de la silueta.
//
// COLOCACIÓN (un punto X, Y de la foto → px del cuadro):
// - Marco de la PELVIS: centro de las caderas de MediaPipe (23, 24), eje
//   lateral = línea de caderas, «abajo» = su perpendicular.
// - La CINTURA manda: su borde superior va alturaCintura·L por encima del
//   centro de las caderas. El tiro (pretina → entrepierna) usa la escala
//   vertical kyP = escalaTiro·kH y la entrepierna cae donde la prenda la
//   pone, dentro de [entrepiernaMin, entrepiernaMax]·L bajo las caderas
//   (fuera de ese rango, kyP se ajusta dentro de [anisotropiaMin,
//   anisotropiaMax]·kH; solo si no basta, la cintura se mueve).
// - Mapa de la pelvis (reposo): escala horizontal kW en la pretina → kH en
//   la cadera; escala vertical kH en la pretina (conserva la proporción de
//   la goma) y kyP en el tiro. Lateralmente, una
//   ENVOLTURA CILÍNDRICA por fila (curvatura.pelvis): el centro conserva la
//   escala y los costados se comprimen, como la prenda sobre un cuerpo.
// - Cada pernera es un BARRIDO a lo largo de la pierna: su eje de la foto
//   (recta ajustada a los centros de la pernera) se lleva a una línea media
//   del cuerpo T0 → rodilla → bajo, con la rodilla redondeada (Bézier) para
//   que la tela no se pliegue al flexionar. Cada punto se coloca a su
//   distancia del eje (envoltura cilíndrica de la pernera) sobre la normal
//   de la línea media.
//     · T0: la parte alta de la pernera (eje en la entrepierna, colocado
//       con el mapa de la pelvis), girada alrededor de la articulación de
//       la cadera tanto como gira el muslo.
//     · Estiramiento UNIFORME: la rodilla de la foto (que la foto no marca)
//       se coloca donde muslo (T0 → rodilla) y pierna (rodilla → costura del
//       puño) tienen la MISMA escala, de modo que el bajo llegue al tobillo;
//       el PUÑO conserva la escala horizontal (no se estira). La escala se
//       limita a [estiramientoMin, estiramientoMax]·kH; si no alcanza, el
//       bajo queda por encima del tobillo.
// - Mezcla: en la zona de la entrepierna (zonaEntrepierna) cada vértice
//   pasa gradualmente del mapa de la pelvis al barrido de su pernera; por
//   encima de la entrepierna, en la línea central, se mezclan las dos
//   perneras (transicionCentral). Así la entrepierna conserva su forma.
// - Referencias del cuerpo (S, L, C): variación limitada por cuadro y
//   congeladas con un brazo elevado (MediaPipe mueve los hombros al levantar
//   los brazos; las caderas no). La posición sigue a las caderas siempre.
// - Cada pierna usa SU rodilla y SU bajo (seguimientoPantalon.js) con su
//   propio peso: sin datos fiables, se estiman con proporciones (× L) desde
//   su cadera. Las dos piernas son independientes.
// - SILUETA (opcional, siluetaPantalon.js): con la máscara de la persona,
//   el ancho visible de la cadera y de la cintura sale de la silueta medida
//   (no de 1,55 × C limitado por los hombros) y cada pernera ajusta su
//   ancho y su centro, a lo largo de la pierna, al muslo, la rodilla y la
//   pierna de ESA persona. Sin silueta, todo es exactamente como antes.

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
const rotar = (v, ang) => {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
};
const anguloEntre = (a, b) => Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
const mezclar = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const GRADOS = 180 / Math.PI;

// Lados de la IMAGEN (las perneras de la foto) y su índice en la malla.
export const LADOS_IMAGEN = Object.freeze(["izquierda", "derecha"]);

/**
 * Envoltura cilíndrica: u = distancia al centro / semiancho (en plano) →
 * distancia visible / semiancho. g(0) = 0, g'(0) = 1 (el centro conserva la
 * escala), g(1) = curvatura (el borde se comprime). Fuera de [−1, 1] sigue
 * recta con la pendiente del borde (monótona: nunca se pliega).
 */
export function crearEnvoltura(curvatura) {
  const c = limitar(curvatura, 2 / Math.PI + 1e-6, 1);
  if (c > 0.9999) return (u) => u;
  let lo = 1e-6;
  let hi = Math.PI / 2;
  for (let i = 0; i < 60; i += 1) {
    const m = (lo + hi) / 2;
    if (Math.sin(m) / m > c) lo = m;
    else hi = m;
  }
  const theta = (lo + hi) / 2;
  const borde = Math.sin(theta) / theta;
  const pendiente = Math.max(Math.cos(theta), 0.15);
  return (u) => {
    const a = Math.abs(u);
    const v = a <= 1 ? Math.sin(theta * a) / theta : borde + (a - 1) * pendiente;
    return u < 0 ? -v : v;
  };
}

/** Peso de la pernera (0 = mapa de la pelvis, 1 = barrido) según la altura Y de la foto. */
const pesoZona = (Y, Yc, largo, zona) => suave(Yc - zona.arriba * largo, Yc + zona.abajo * largo, Y);

/**
 * Topología del pantalón a partir de los anclajes normalizados.
 * @returns { numVertices, uvs, indices, foto (X,Y), lado (−1 pelvis | 0 izq | 1 der),
 *            pelvis (c − eje, semiancho, u), perneras (por lado: s, d − d0, semiancho, d0),
 *            pesoPierna, pesoIzquierda, sombraBase, celdas, ... }
 */
export function construirTopologiaPantalon(anclajes, config = CONFIG_PANTALON) {
  const { columnasPorLado: N, filasPelvis: Fp, filasPiernas: Fl, margenPx: m } = config.malla;
  const { ancho, alto } = anclajes.imagen;
  const { caja, contornos, entrepierna, piernas, eje } = anclajes;
  const x0 = Math.max(0, caja.x0 - m);
  const x1 = Math.min(ancho, caja.x1 + m);
  const y0 = Math.max(0, caja.y0 - m);
  const y1 = Math.min(alto, caja.y1 + m);
  const Xc = entrepierna.x;
  const Yc = entrepierna.y;
  const colX = (i) => (i <= N ? x0 + ((Xc - x0) * i) / N : Xc + ((x1 - Xc) * (i - N)) / N);
  const filaP = (f) => y0 + ((Yc - y0) * f) / Fp;
  const filaL = (g) => Yc + ((y1 - Yc) * g) / Fl;
  const ancoP = 2 * N + 1;
  const nP = (Fp + 1) * ancoP;
  const nL = Fl * (N + 1);
  const numVertices = nP + 2 * nL;
  const vPelvis = (f, i) => f * ancoP + i;
  const vPierna = (lado, g, j) => (g === 0 ? vPelvis(Fp, lado === 0 ? j : N + j) : nP + lado * nL + (g - 1) * (N + 1) + j);

  const uvs = new Float32Array(numVertices * 2);
  const foto = new Float32Array(numVertices * 2);
  const lado = new Int8Array(numVertices);
  const pelvis = new Float32Array(numVertices * 3);
  const perneras = new Float32Array(numVertices * 8);
  const pesoPierna = new Float32Array(numVertices);
  const pesoIzquierda = new Float32Array(numVertices);
  const sombraBase = new Float32Array(numVertices * 2);
  const largoPierna = (piernas.izquierda.sBajo + piernas.derecha.sBajo) / 2;
  const zona = config.piernas.zonaEntrepierna;
  const delta = Math.max(1, config.piernas.transicionCentral * anclajes.anchos.cadera);
  const sb = config.sombreado;

  const intervaloPelvis = (Y) => [xEnContorno(contornos.exteriorIzquierdo, Y), xEnContorno(contornos.exteriorDerecho, Y)];
  const intervaloPierna = (l, Y) =>
    l === 0
      ? [xEnContorno(contornos.exteriorIzquierdo, Y), xEnContorno(contornos.interiorIzquierdo, Y)]
      : [xEnContorno(contornos.interiorDerecho, Y), xEnContorno(contornos.exteriorDerecho, Y)];

  const fijar = (n, X, Y, l) => {
    foto[2 * n] = X;
    foto[2 * n + 1] = Y;
    uvs[2 * n] = X / ancho;
    uvs[2 * n + 1] = Y / alto;
    lado[n] = l;
    const [xl, xr] = intervaloPelvis(Y);
    const c = (xl + xr) / 2;
    const hw = Math.max(1, (xr - xl) / 2);
    pelvis[3 * n] = c - eje;
    pelvis[3 * n + 1] = hw;
    pelvis[3 * n + 2] = (X - c) / hw;
    LADOS_IMAGEN.forEach((nombre, k) => {
      const q = coordenadasPernera(piernas[nombre], X, Y);
      const w = anchoPernera(piernas[nombre].tabla, q.s);
      perneras[8 * n + 4 * k] = q.s;
      perneras[8 * n + 4 * k + 1] = q.d - w.d0;
      perneras[8 * n + 4 * k + 2] = w.hw;
      perneras[8 * n + 4 * k + 3] = w.d0;
    });
    pesoPierna[n] = pesoZona(Y, Yc, largoPierna, zona);
    pesoIzquierda[n] = l === -1 ? 1 - suave(Xc - delta, Xc + delta, X) : l === 0 ? 1 : 0;
    // Sombreado: costados de la pelvis → costados de cada pernera.
    const k = l === 1 || (l === -1 && X > Xc) ? 1 : 0;
    const rhoPierna = Math.abs(perneras[8 * n + 4 * k + 1]) / perneras[8 * n + 4 * k + 2];
    const rho = limitar((1 - pesoPierna[n]) * Math.abs(pelvis[3 * n + 2]) + pesoPierna[n] * rhoPierna, 0, 1);
    sombraBase[2 * n] = 1 - (sb?.activo ? sb.intensidad * rho ** sb.exponente : 0);
    sombraBase[2 * n + 1] = 0;
  };

  for (let f = 0; f <= Fp; f += 1) for (let i = 0; i <= 2 * N; i += 1) fijar(vPelvis(f, i), colX(i), filaP(f), -1);
  for (let l = 0; l < 2; l += 1) {
    for (let g = 1; g <= Fl; g += 1) for (let j = 0; j <= N; j += 1) fijar(vPierna(l, g, j), colX(l === 0 ? j : N + j), filaL(g), l);
  }

  // Celdas: se conservan las que tocan la silueta (± margen) en alguna de
  // sus dos filas.
  const indicesLista = [];
  let celdas = 0;
  const celda = (a, b, d, e) => {
    indicesLista.push(a, d, b, b, d, e);
    celdas += 1;
  };
  const toca = (intervalos, xa, xb) => intervalos.some(([l, r]) => xb >= l - m && xa <= r + m);
  for (let f = 0; f < Fp; f += 1) {
    const iv = [intervaloPelvis(filaP(f)), intervaloPelvis(filaP(f + 1))];
    for (let i = 0; i < 2 * N; i += 1) {
      if (toca(iv, colX(i), colX(i + 1))) celda(vPelvis(f, i), vPelvis(f, i + 1), vPelvis(f + 1, i), vPelvis(f + 1, i + 1));
    }
  }
  for (let l = 0; l < 2; l += 1) {
    for (let g = 0; g < Fl; g += 1) {
      const iv = [intervaloPierna(l, filaL(g)), intervaloPierna(l, filaL(g + 1))];
      for (let j = 0; j < N; j += 1) {
        const ci = l === 0 ? j : N + j;
        if (toca(iv, colX(ci), colX(ci + 1))) celda(vPierna(l, g, j), vPierna(l, g, j + 1), vPierna(l, g + 1, j), vPierna(l, g + 1, j + 1));
      }
    }
  }
  const Indices = numVertices < 65536 ? Uint16Array : Uint32Array;

  return Object.freeze({
    numVertices,
    uvs,
    indices: Indices.from(indicesLista),
    foto,
    lado,
    pelvis,
    perneras,
    pesoPierna,
    pesoIzquierda,
    sombraBase,
    celdas,
    columnasPorLado: N,
    filasPelvis: Fp,
    filasPiernas: Fl,
    largoPierna,
    caja: Object.freeze({ x0, x1, y0, y1 }),
    eje,
    entrepierna,
    niveles: anclajes.niveles,
    anchos: anclajes.anchos,
    contornos,
    piernas,
    vertice: Object.freeze({ pelvis: vPelvis, pierna: vPierna }),
  });
}

/**
 * Marco del cuerpo a partir de las medidas del torso (useMedidasTorso).
 * Devuelve null si faltan datos. Posiciones en px del cuadro sin espejo.
 * Además del marco común (hombros, caderas, eje del torso), el marco de la
 * PELVIS: `derecha` (unitario, de la cadera izquierda a la derecha de la
 * persona) y `abajoPelvis` (su perpendicular, hacia los pies).
 */
export function calcularMarcoPantalon(medidas) {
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
  const derecha = normalizar({ x: caderaDer.x - caderaIzq.x, y: caderaDer.y - caderaIzq.y });
  if (!abajo || !derecha || !(anchoHombros > 0) || !(anchoCaderas > 0) || !(largoTorso > 0)) return null;
  let abajoPelvis = { x: -derecha.y, y: derecha.x };
  if (abajoPelvis.x * abajo.x + abajoPelvis.y * abajo.y < 0) abajoPelvis = { x: -abajoPelvis.x, y: -abajoPelvis.y };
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
    derecha,
    abajoPelvis,
    anchoHombros,
    anchoCaderas,
    largoTorso,
  };
}

/**
 * Elevación de cada brazo (0 … 1): 0 con el brazo abajo, 1 desde
 * `congelarEscalas.pleno` grados. Usa el codo del seguidor de brazos
 * ({ izq: { codo, pesoCodo }, der: … }); sin codo, 0.
 */
export function elevacionBrazosPantalon(marco, brazos, config = CONFIG_PANTALON) {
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
 * Escalas del pantalón para unas referencias del cuerpo { S, L, C }.
 *   kH  horizontal en la cadera (y de las perneras), px cuadro / px foto
 *   kW  horizontal en la pretina (la goma se estira sobre la cintura)
 *   kyP vertical del tiro (pretina → entrepierna)
 *   bajadaEntrepierna  px de la entrepierna por debajo del centro de las caderas
 *   alturaCinturaPx    px del borde de la cintura por encima de ese centro
 * Además, para la calibración: visibleCaderaSinLimite (anchoCadera × C),
 * caderaLimitada ("min" | "max" | null: el límite con los hombros actuó),
 * entrepiernaLimitada ("min" | "max" | null: la entrepierna llegó a su
 * límite) y anisotropiaLimitada ("min" | "max" | null: ni ajustando el tiro
 * se cumple; con "min" la cintura sube).
 */
export function calcularEscalasPantalon(ref, topologia, config = CONFIG_PANTALON, silueta = null) {
  const cc = config.cuerpo;
  const cs = config.silueta;
  const { niveles, anchos } = topologia;
  const cP = config.curvatura.pelvis;
  const visibleCaderaSinLimite = cc.anchoCadera * ref.C;
  const visibleCaderaProporcion = limitar(visibleCaderaSinLimite, cc.caderaMinS * ref.S, cc.caderaMaxS * ref.S);
  const caderaLimitada = visibleCaderaSinLimite < cc.caderaMinS * ref.S ? "min" : visibleCaderaSinLimite > cc.caderaMaxS * ref.S ? "max" : null;
  // Con silueta: ancho MEDIDO del cuerpo (+ holgura), sin límite por los
  // hombros (no se impone una proporción hombros/cadera). Mezcla gradual
  // con la proporción según la fiabilidad (peso) de la medida.
  const pesoCadera = cs && esNumero(silueta?.cadera?.valor) ? limitar(silueta.cadera.peso ?? 0, 0, 1) : 0;
  const visibleCaderaMedida = pesoCadera > 0 ? silueta.cadera.valor * cs.holguraCadera : null;
  const visibleCadera = pesoCadera > 0 ? visibleCaderaProporcion + (visibleCaderaMedida - visibleCaderaProporcion) * pesoCadera : visibleCaderaProporcion;
  const kH = visibleCadera / (cP * anchos.cadera);
  const pesoCintura = cs && esNumero(silueta?.cintura?.valor) ? limitar(silueta.cintura.peso ?? 0, 0, 1) : 0;
  const visibleCinturaProporcion = cc.proporcionCintura * visibleCadera;
  const visibleCintura = pesoCintura > 0
    ? visibleCinturaProporcion + (silueta.cintura.valor * cs.holguraCintura - visibleCinturaProporcion) * pesoCintura
    : visibleCinturaProporcion;
  const anchoGoma = (anchos.cintura + anchos.pretina) / 2;
  const kW = limitar(visibleCintura / (cP * anchoGoma), kH * cc.cinturaMin, kH * cc.cinturaMax);
  const goma = niveles.pretina - niveles.superior;
  const cuerpo = niveles.entrepierna - niveles.pretina;
  const kyMin = kH * cc.anisotropiaMin;
  const kyMax = kH * cc.anisotropiaMax;
  const alto = (ky) => goma * kH + cuerpo * ky; // borde de la cintura → entrepierna
  const cintura = cc.alturaCintura * ref.L;
  const eMin = cc.entrepiernaMin * ref.L;
  const eMax = cc.entrepiernaMax * ref.L;
  // 1) Tiro con la proporción de la foto; la cintura en su sitio.
  let kyP = limitar(cc.escalaTiro * kH, kyMin, kyMax);
  let bajadaEntrepierna = alto(kyP) - cintura;
  let entrepiernaLimitada = null;
  let anisotropiaLimitada = null;
  if (bajadaEntrepierna > eMax) {
    // 2) Entrepierna demasiado baja: se comprime el tiro (hasta anisotropiaMin);
    //    si no basta, la entrepierna queda en su máximo y la cintura sube.
    entrepiernaLimitada = "max";
    const libre = (cintura + eMax - goma * kH) / cuerpo;
    if (libre < kyMin) anisotropiaLimitada = "min";
    kyP = limitar(libre, kyMin, kyMax);
    bajadaEntrepierna = eMax;
  } else if (bajadaEntrepierna < eMin) {
    // 3) Entrepierna demasiado alta: se estira el tiro (hasta anisotropiaMax)
    //    manteniendo la cintura; si no basta, la entrepierna queda más arriba.
    entrepiernaLimitada = "min";
    const libre = (cintura + eMin - goma * kH) / cuerpo;
    if (libre > kyMax) anisotropiaLimitada = "max";
    kyP = limitar(libre, kyMin, kyMax);
    bajadaEntrepierna = alto(kyP) - cintura;
  }
  const alturaCinturaPx = alto(kyP) - bajadaEntrepierna;
  return { kH, kW, kyP, bajadaEntrepierna, alturaCinturaPx, visibleCadera, visibleCintura, visibleCaderaSinLimite, caderaLimitada, entrepiernaLimitada, anisotropiaLimitada, pesoSiluetaCadera: pesoCadera, pesoSiluetaCintura: pesoCintura };
}

/**
 * Mapa de la PELVIS (reposo): (X, Y, c − eje, semiancho, u) de la foto → px
 * del cuadro. Definido en toda la prenda (por debajo de la entrepierna
 * sigue el contorno exterior de las dos perneras).
 */
export function crearMapeoPelvis(topologia, marco, escalas, ref, config = CONFIG_PANTALON) {
  const { niveles } = topologia;
  const { kH, kW, kyP } = escalas;
  const signo = config.invertirTexturaU ? 1 : -1;
  const lat = { x: signo * marco.derecha.x, y: signo * marco.derecha.y };
  const abajo = marco.abajoPelvis;
  const bajada = escalas.bajadaEntrepierna;
  const origen = { x: marco.centroCaderas.x + abajo.x * bajada, y: marco.centroCaderas.y + abajo.y * bajada };
  const env = crearEnvoltura(config.curvatura.pelvis);
  const Yc = niveles.entrepierna;
  const Yp = niveles.pretina;
  const v = (Y) => {
    if (Y >= Yc) return (Y - Yc) * kH;
    if (Y >= Yp) return -(Yc - Y) * kyP;
    return -(Yc - Yp) * kyP - (Yp - Y) * kH;
  };
  const kx = (Y) => (Y <= Yp ? kW : Y >= Yc ? kH : kW + (kH - kW) * suave(Yp, Yc, Y));
  const mapear = (X, Y, cRel, hw, u) => {
    const lateral = kx(Y) * (cRel + hw * env(u));
    const vv = v(Y);
    return { x: origen.x + abajo.x * vv + lat.x * lateral, y: origen.y + abajo.y * vv + lat.y * lateral };
  };
  return { mapear, lat, abajo, origen };
}

/**
 * Objetivos de una pierna (rodilla y bajo) mezclando lo seguido con lo
 * proporcional según sus pesos. `seguido`: { rodilla, pesoRodilla, bajo,
 * pesoBajo } del seguidor (o null). `afuera`: unitario hacia fuera de esa
 * pierna. Devuelve { cadera, rodilla, bajo } (px del cuadro).
 */
export function objetivosPierna(cadera, afuera, marco, ref, seguido, config = CONFIG_PANTALON) {
  const cp = config.piernas;
  const abajo = marco.abajoPelvis;
  const t = Math.tan(cp.anguloReposo / GRADOS);
  const reposo = normalizar({ x: abajo.x + afuera.x * t, y: abajo.y + afuera.y * t }) ?? abajo;
  const rodillaProp = { x: cadera.x + reposo.x * cp.proporcionMuslo * ref.L, y: cadera.y + reposo.y * cp.proporcionMuslo * ref.L };
  const pr = limitar(seguido?.pesoRodilla ?? 0, 0, 1);
  let rodilla = seguido?.rodilla && pr > 0 ? mezclar(rodillaProp, seguido.rodilla, pr) : rodillaProp;
  // Apertura máxima del muslo respecto al eje de la pelvis.
  const muslo = { x: rodilla.x - cadera.x, y: rodilla.y - cadera.y };
  const largoMuslo = Math.hypot(muslo.x, muslo.y);
  if (largoMuslo > 1e-6) {
    const ang = anguloEntre(abajo, muslo);
    const max = cp.anguloMaxApertura / GRADOS;
    if (Math.abs(ang) > max) {
      const d = rotar(abajo, Math.sign(ang) * max);
      rodilla = { x: cadera.x + d.x * largoMuslo, y: cadera.y + d.y * largoMuslo };
    }
  }
  const bajoProp = { x: rodilla.x + reposo.x * cp.proporcionPierna * ref.L, y: rodilla.y + reposo.y * cp.proporcionPierna * ref.L };
  const pb = limitar(seguido?.pesoBajo ?? 0, 0, 1);
  const bajo = seguido?.bajo && pb > 0 ? mezclar(bajoProp, seguido.bajo, pb) : bajoProp;
  return { cadera, rodilla, bajo };
}

/**
 * Cadena de una pernera para este cuadro: línea media T0 → rodilla → bajo y
 * sus escalas. `pierna` = anclajes.piernas[lado]; `mapaPelvis` de
 * crearMapeoPelvis; `objetivos` de objetivosPierna.
 */
export function calcularCadenaPierna(pierna, topologia, mapaPelvis, escalas, objetivos, config = CONFIG_PANTALON) {
  const cp = config.piernas;
  const { kH } = escalas;
  const kMin = kH * cp.estiramientoMin;
  const kMax = kH * cp.estiramientoMax;
  const abajo = mapaPelvis.abajo;
  const { sPuno, sBajo, eje, tabla } = pierna;
  // T0: el eje de la pernera a la altura de la entrepierna, con el mapa de la pelvis.
  const O = eje.origen;
  const [xl, xr] = [xEnContorno(topologia.contornos.exteriorIzquierdo, O.y), xEnContorno(topologia.contornos.exteriorDerecho, O.y)];
  const hwO = Math.max(1, (xr - xl) / 2);
  const T0reposo = mapaPelvis.mapear(O.x, O.y, (xl + xr) / 2 - topologia.eje, hwO, (O.x - (xl + xr) / 2) / hwO);
  const { cadera, rodilla, bajo } = objetivos;
  // El muslo gira alrededor de la articulación de la cadera: T0 gira igual.
  const dirMuslo = normalizar({ x: rodilla.x - cadera.x, y: rodilla.y - cadera.y }) ?? abajo;
  const giro = anguloEntre(abajo, dirMuslo);
  const g = rotar({ x: T0reposo.x - cadera.x, y: T0reposo.y - cadera.y }, giro);
  const T0 = { x: cadera.x + g.x, y: cadera.y + g.y };
  const dir1 = normalizar({ x: rodilla.x - T0.x, y: rodilla.y - T0.y }) ?? dirMuslo;
  // Estiramiento uniforme: la rodilla de la foto (sK) se coloca donde muslo
  // y pierna resultan con la misma escala para llegar del T0 al tobillo.
  const largoPuno = (sBajo - sPuno) * kH;
  const muslo = Math.hypot(rodilla.x - T0.x, rodilla.y - T0.y);
  const piernaBaja = Math.hypot(bajo.x - rodilla.x, bajo.y - rodilla.y);
  const disponible = Math.max(1e-6, muslo + piernaBaja - largoPuno);
  const fraccionRodilla = limitar(muslo / disponible, cp.rodillaMin, cp.rodillaMax);
  const sK = fraccionRodilla * sPuno;
  const st = limitar(muslo / sK, kMin, kMax);
  const K = { x: T0.x + dir1.x * sK * st, y: T0.y + dir1.y * sK * st };
  let dir2 = normalizar({ x: bajo.x - K.x, y: bajo.y - K.y }) ?? dir1;
  // Flexión visible máxima de la rodilla.
  const flexion = anguloEntre(dir1, dir2);
  const maxFlex = cp.anguloMaxRodilla / GRADOS;
  if (Math.abs(flexion) > maxFlex) dir2 = rotar(dir1, Math.sign(flexion) * maxFlex);
  const ss = limitar((Math.hypot(bajo.x - K.x, bajo.y - K.y) - largoPuno) / (sPuno - sK), kMin, kMax);
  // Rodilla redondeada: radio visible = radioRodilla × semiancho visible.
  const rVis = cp.radioRodilla * kH * anchoPernera(tabla, sK).hw * config.curvatura.piernas;
  const w1 = Math.min(rVis / st, 0.8 * sK);
  const w2 = Math.min(rVis / ss, 0.8 * (sPuno - sK));
  const A1 = { x: K.x - dir1.x * w1 * st, y: K.y - dir1.y * w1 * st };
  const B1 = { x: K.x + dir2.x * w2 * ss, y: K.y + dir2.y * w2 * ss };
  const fin = { x: K.x + dir2.x * ((sPuno - sK) * ss + largoPuno), y: K.y + dir2.y * ((sPuno - sK) * ss + largoPuno) };
  return { T0, K, A1, B1, fin, dir1, dir2, st, ss, sK, sPuno, sBajo, w1, w2, kL: kH, fraccionRodilla, flexion: Math.abs(anguloEntre(dir1, dir2)) * GRADOS };
}

/** Punto y tangente de la línea media de la pernera en s (px de la foto a lo largo del eje). */
export function lineaMedia(cadena, s) {
  const { T0, K, A1, B1, dir1, dir2, st, ss, sK, sPuno, w1, w2, kL } = cadena;
  if (s <= sK - w1) return { p: { x: T0.x + dir1.x * s * st, y: T0.y + dir1.y * s * st }, t: dir1 };
  if (s >= sK + w2) {
    const a = s - sK;
    const largo = a <= sPuno - sK ? a * ss : (sPuno - sK) * ss + (a - (sPuno - sK)) * kL;
    return { p: { x: K.x + dir2.x * largo, y: K.y + dir2.y * largo }, t: dir2 };
  }
  const tau = (s - (sK - w1)) / (w1 + w2);
  const u = 1 - tau;
  const p = {
    x: u * u * A1.x + 2 * u * tau * K.x + tau * tau * B1.x,
    y: u * u * A1.y + 2 * u * tau * K.y + tau * tau * B1.y,
  };
  const t = normalizar({ x: 2 * u * (K.x - A1.x) + 2 * tau * (B1.x - K.x), y: 2 * u * (K.y - A1.y) + 2 * tau * (B1.y - K.y) }) ?? dir1;
  return { p, t };
}

/**
 * Transformación completa de un punto de la foto para un cuadro: devuelve
 * (n) → {x, y} para el vértice n de la topología, y punto(X, Y) para
 * cualquier punto de la foto (pruebas y diagnóstico).
 */
export function crearMapeoPantalon(topologia, marco, escalas, ref, objetivos, config = CONFIG_PANTALON, medirPiernas = null) {
  const mapaPelvis = crearMapeoPelvis(topologia, marco, escalas, ref, config);
  const cadenas = LADOS_IMAGEN.map((nombre, k) => calcularCadenaPierna(topologia.piernas[nombre], topologia, mapaPelvis, escalas, objetivos[k], config));
  const envPierna = crearEnvoltura(config.curvatura.piernas);
  const bordeEnvoltura = envPierna(1);
  const { abajo, lat } = mapaPelvis;
  // Normal del barrido en s (la misma para medir la silueta y para colocar).
  const normalEn = (cadena, s) => {
    const { p, t } = lineaMedia(cadena, s);
    return { p, n: rotar(lat, anguloEntre(abajo, t)) };
  };
  // Perfiles medidos en la silueta (uno por pernera de la imagen) o null.
  const perfiles = medirPiernas ? medirPiernas(cadenas, normalEn) : null;
  const cs = config.silueta;

  // Ajuste de la pernera a la pierna medida en s: factor del ancho y
  // desplazamiento (px) del centro. Sin perfil: { f: 1, g: 0 }.
  const ajuste = (k, s, hw, d0) => {
    const perfil = perfiles?.[k];
    if (!perfil || !cs) return null;
    const m = perfilEn(perfil, s);
    if (!(m.peso > 0) || !(m.ancho > 0)) return null;
    const visible = 2 * cadenas[k].kL * hw * bordeEnvoltura;
    if (!(visible > 0)) return null;
    const enPuno = s >= cadenas[k].sPuno;
    const f = limitar((m.ancho * cs.holguraPierna) / visible, cs.factorMin, enPuno ? cs.factorMaxPuno : cs.factorMax);
    const g = limitar(m.centro - cadenas[k].kL * d0, -cs.desplazamientoMax * m.ancho, cs.desplazamientoMax * m.ancho);
    return { f: 1 + (f - 1) * m.peso, g: g * m.peso };
  };

  const barrido = (cadena, s, dRel, hw, d0, k) => {
    const { p, t } = lineaMedia(cadena, s);
    // La normal gira con la línea media: el lado de la imagen se conserva.
    const n = rotar(lat, anguloEntre(abajo, t));
    const a = ajuste(k, s, hw, d0);
    const lateral = a
      ? cadena.kL * (d0 + a.f * hw * envPierna(dRel / hw)) + a.g
      : cadena.kL * (d0 + hw * envPierna(dRel / hw));
    return { x: p.x + n.x * lateral, y: p.y + n.y * lateral };
  };

  const combinar = (X, Y, pel, wPierna, wIzq, porLado) => {
    const P = mapaPelvis.mapear(X, Y, pel[0], pel[1], pel[2]);
    if (!(wPierna > 0)) return P;
    let x = 0;
    let y = 0;
    for (let k = 0; k < 2; k += 1) {
      const w = k === 0 ? wIzq : 1 - wIzq;
      if (!(w > 0)) continue;
      const [s, dRel, hw, d0] = porLado[k];
      const q = barrido(cadenas[k], s, dRel, hw, d0, k);
      x += w * q.x;
      y += w * q.y;
    }
    return { x: P.x + (x - P.x) * wPierna, y: P.y + (y - P.y) * wPierna };
  };

  const { foto, pelvis, perneras, pesoPierna, pesoIzquierda } = topologia;
  const vertice = (n) =>
    combinar(foto[2 * n], foto[2 * n + 1], [pelvis[3 * n], pelvis[3 * n + 1], pelvis[3 * n + 2]], pesoPierna[n], pesoIzquierda[n], [0, 1].map((k) => {
      const b = 8 * n + 4 * k;
      return [perneras[b], perneras[b + 1], perneras[b + 2], perneras[b + 3]];
    }));

  /** Cualquier punto de la foto (px), con su lado: −1 pelvis, 0/1 pernera (por defecto, según la entrepierna). */
  const punto = (X, Y, ladoForzado = null) => {
    const { entrepierna, contornos, eje, piernas, largoPierna } = topologia;
    const l = ladoForzado ?? (Y <= entrepierna.y ? -1 : X < entrepierna.x ? 0 : 1);
    const xl = xEnContorno(contornos.exteriorIzquierdo, Y);
    const xr = xEnContorno(contornos.exteriorDerecho, Y);
    const c = (xl + xr) / 2;
    const hw = Math.max(1, (xr - xl) / 2);
    const wP = pesoZona(Y, entrepierna.y, largoPierna, config.piernas.zonaEntrepierna);
    const delta = Math.max(1, config.piernas.transicionCentral * topologia.anchos.cadera);
    const wI = l === -1 ? 1 - suave(entrepierna.x - delta, entrepierna.x + delta, X) : l === 0 ? 1 : 0;
    const porLado = LADOS_IMAGEN.map((nombre) => {
      const q = coordenadasPernera(piernas[nombre], X, Y);
      const w = anchoPernera(piernas[nombre].tabla, q.s);
      return [q.s, q.d - w.d0, w.hw, w.d0];
    });
    return combinar(X, Y, [c - eje, hw, (X - c) / hw], wP, wI, porLado);
  };

  return { vertice, punto, cadenas, mapaPelvis, perfiles };
}

/**
 * Deformador del pantalón. Misma interfaz que los de las demás prendas
 * (topologia, posiciones, sombras, marco, actualizar, reiniciar,
 * establecerAbdomen, abdomen), para que la capa lo use igual.
 *
 * actualizar(marco, estado, entrada): `entrada` (opcional) =
 * { silueta, puntos, marcaTiempo } del cuadro (siluetaCorporal.js y los 33
 * landmarks): con ella se miden cintura, cadera y perneras en el cuerpo.
 * `estado` es la salida del seguidor del
 * pantalón: { izq, der (brazos), piernas: { izq, der } } (lados de la
 * PERSONA). `diagnostico` guarda escalas, referencias, cadenas y puntos
 * clave del último cuadro (y anchoReferencia para la máscara de manos).
 */
export function crearDeformadorPantalon(anclajes, config = CONFIG_PANTALON) {
  const topologia = construirTopologiaPantalon(anclajes, config);
  const posiciones = new Float32Array(topologia.numVertices * 3);
  const sombras = config.sombreado?.activo === true ? Float32Array.from(topologia.sombraBase) : null;
  const diagnostico = {};
  let referencias = null;
  // Mapeo del último cuadro: solo para el diagnóstico bajo demanda
  // (contornos de las perneras en la superposición de calibración).
  let ultimoMapa = null;
  /**
   * Contornos de las dos perneras (px del cuadro) del último cuadro, por
   * lado de la IMAGEN: { exterior, interior: [{x, y}], anchoMuslo } (ancho
   * visible a un cuarto del tramo entrepierna → puño). Se calculan al
   * pedirlos: en la tienda no cuestan nada. null sin cuadro válido.
   */
  diagnostico.contornosPerneras = () => {
    if (!ultimoMapa) return null;
    const { contornos, entrepierna, niveles } = topologia;
    const yMuslo = entrepierna.y + 0.25 * (niveles.puno - entrepierna.y);
    const muestras = (k, lado) => {
      const tramo = k.filter((p) => p.y >= entrepierna.y);
      const paso = Math.max(1, Math.floor(tramo.length / 24));
      return tramo.filter((_, i) => i % paso === 0 || i === tramo.length - 1).map((p) => ultimoMapa.punto(p.x, p.y, lado));
    };
    const pernera = (exterior, interior, lado) => {
      const a = ultimoMapa.punto(xEnContorno(exterior, yMuslo), yMuslo, lado);
      const b = ultimoMapa.punto(xEnContorno(interior, yMuslo), yMuslo, lado);
      return { exterior: muestras(exterior, lado), interior: muestras(interior, lado), anchoMuslo: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    return {
      izquierda: pernera(contornos.exteriorIzquierdo, contornos.interiorIzquierdo, 0),
      derecha: pernera(contornos.exteriorDerecho, contornos.interiorDerecho, 1),
    };
  };
  let abdomen = 0;
  // Medidas de la silueta (estado temporal propio de este deformador).
  const medidor = config.silueta?.activa ? crearMedidorSiluetaPantalon(config) : null;

  return {
    topologia,
    posiciones,
    sombras,
    diagnostico,
    marco(medidas) {
      return calcularMarcoPantalon(medidas);
    },
    actualizar(marco, estado, entrada = null) {
      if (!marco) return false;
      // Referencias del cuerpo: variación limitada y congeladas con un brazo arriba.
      const medida = { S: marco.anchoHombros, L: marco.largoTorso, C: marco.anchoCaderas };
      const elevacion = elevacionBrazosPantalon(marco, estado, config);
      const congelar = Math.max(elevacion.izq, elevacion.der);
      let ref = medida;
      if (referencias) {
        const v = config.cuerpo.variacionEscalaMax;
        ref = {};
        for (const clave of ["S", "L", "C"]) {
          const objetivo = referencias[clave] + (1 - congelar) * (medida[clave] - referencias[clave]);
          ref[clave] = limitar(objetivo, referencias[clave] * (1 - v), referencias[clave] * (1 + v));
        }
      }
      // Silueta del cuadro (si la hay y coincide con el cuadro de cámara).
      const silueta = medidor && entrada?.silueta && entrada.silueta.anchoCuadro === marco.ancho && entrada.silueta.altoCuadro === marco.alto ? entrada.silueta : null;
      const capsulas = silueta ? capsulasBrazos(entrada.puntos, marco.ancho, marco.alto, ref.S, config.silueta) : [];
      const marca = entrada?.marcaTiempo;
      const pelvis = medidor ? medidor.pelvis(silueta, marco, ref, capsulas, marca) : null;
      const escalas = calcularEscalasPantalon(ref, topologia, config, pelvis);
      // Pernera izquierda de la IMAGEN → pierna izquierda de la persona
      // (con invertirTexturaU), y viceversa.
      const personaDe = (k) => ((k === 0) === Boolean(config.invertirTexturaU) ? "izq" : "der");
      const objetivos = LADOS_IMAGEN.map((_, k) => {
        const persona = personaDe(k);
        const cadera = persona === "izq" ? marco.caderaIzq : marco.caderaDer;
        const afuera = persona === "izq" ? { x: -marco.derecha.x, y: -marco.derecha.y } : marco.derecha;
        return objetivosPierna(cadera, afuera, marco, ref, estado?.piernas?.[persona] ?? null, config);
      });
      const medirPiernas = medidor
        ? (cadenas, normalEn) =>
            cadenas.map((cadena, k) =>
              medidor.pierna(k, silueta, cadena.sPuno, (si) => ({ ...normalEn(cadena, si), otro: normalEn(cadenas[1 - k], si).p }), ref.L, capsulas, marca),
            )
        : null;
      const mapa = crearMapeoPantalon(topologia, marco, escalas, ref, objetivos, config, medirPiernas);
      ultimoMapa = mapa;
      for (let n = 0; n < topologia.numVertices; n += 1) {
        const q = mapa.vertice(n);
        if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) return false;
        posiciones[3 * n] = q.x;
        posiciones[3 * n + 1] = q.y;
        posiciones[3 * n + 2] = 0;
      }
      referencias = ref;
      const { niveles, entrepierna, eje } = topologia;
      diagnostico.referencias = { ...ref };
      diagnostico.escalas = { ...escalas };
      diagnostico.elevacion = elevacion;
      diagnostico.anchoReferencia = ref.S;
      diagnostico.silueta = medidor
        ? { disponible: Boolean(silueta), cintura: pelvis?.cintura ?? null, cadera: pelvis?.cadera ?? null, piernas: mapa.perfiles ?? null }
        : null;
      diagnostico.cintura = mapa.punto(eje, niveles.superior, -1);
      diagnostico.entrepierna = mapa.punto(entrepierna.x, entrepierna.y, -1);
      // Bordes exteriores de la foto a la altura de la entrepierna (cadera
      // visible), en px del cuadro: para la superposición de calibración.
      diagnostico.cadera = {
        izquierda: mapa.punto(xEnContorno(topologia.contornos.exteriorIzquierdo, niveles.entrepierna), niveles.entrepierna, -1),
        derecha: mapa.punto(xEnContorno(topologia.contornos.exteriorDerecho, niveles.entrepierna), niveles.entrepierna, -1),
      };
      diagnostico.piernas = Object.fromEntries(
        LADOS_IMAGEN.map((nombre, k) => {
          const c = mapa.cadenas[k];
          return [nombre, {
            persona: personaDe(k),
            objetivos: objetivos[k],
            T0: c.T0,
            rodilla: c.K,
            bajo: c.fin,
            estiramientoMuslo: c.st / c.kL,
            estiramientoPierna: c.ss / c.kL,
            fraccionRodilla: c.fraccionRodilla,
            flexion: c.flexion,
          }];
        }),
      );
      return true;
    },
    reiniciar() {
      referencias = null;
      ultimoMapa = null;
      medidor?.reiniciar();
    },
    // El pantalón no tiene control de abdomen: se guarda el valor (interfaz
    // común) pero no cambia la forma.
    establecerAbdomen(valor) {
      abdomen = esNumero(valor) ? limitar(valor, 0, 1) : 0;
    },
    get abdomen() {
      return abdomen;
    },
  };
}
