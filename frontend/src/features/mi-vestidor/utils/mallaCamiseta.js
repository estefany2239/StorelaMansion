import { CONFIG_CAMISETA } from "./configCamiseta.js";
import { anguloEnMarco } from "./brazosCamiseta.js";

// Malla deformable de la camiseta virtual (etapa 4 de MI VESTIDOR, con el
// volumen 2,5D de la etapa C1).
//
// Lógica pura: sin React, Three.js ni navegador. Produce arreglos que el
// renderizador solo tiene que subir a la GPU:
// - uvs (fijas) e indices (fijos), calculados una vez por prenda;
// - posiciones (x, y, 0) en PÍXELES del cuadro de cámara SIN espejo,
//   recalculadas en cada cuadro;
// - sombras (factor multiplicativo, brillo aditivo) por vértice, en el
//   espacio de color sRGB, calculadas a partir de las normales de la
//   superficie del torso.
//
// Una sola geometría con tres regiones independientes (densidad en
// CONFIG_CAMISETA; por defecto cuerpo 16 × 17 celdas y mangas 4 × 4).
//
// Idea de la deformación: cada fila de la textura se coloca sobre el cuerpo.
// La altura de la fila se lleva al eje del torso (hombros → caderas) y su
// ancho a la escala de los hombros (y en la parte baja, en parte a la de las
// caderas). Etapa C1: a lo ancho, la fila se apoya en una sección del torso
// con el frente casi plano y los costados curvos; la tela se comprime hacia
// las costuras laterales (escorzo) y el contorno no se mueve. La profundidad
// de esa superficie solo se usa para las normales y el sombreado: la cámara
// es ortográfica y la imagen sigue siendo 2D. Las mangas parten de esa misma
// colocación y se giran alrededor de su raíz hasta el ángulo del brazo.

const GRADOS = 180 / Math.PI;
const MUESTRAS_PERFIL = 256;
// Inclinación hacia arriba a la que el brillo aditivo llega a su máximo.
const SENO_BRILLO_MAXIMO = Math.sin(15 / GRADOS);

const esNumero = (v) => typeof v === "number" && Number.isFinite(v);
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
const mezclar = (a, b, t) => a + (b - a) * t;
const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const normalizar = (v) => {
  const largo = Math.hypot(v.x, v.y);
  return largo > 0 ? { x: v.x / largo, y: v.y / largo } : null;
};
const suave = (t) => t * t * (3 - 2 * t); // smoothstep en [0, 1]

/**
 * Perfil de la sección del torso (etapa C1), normalizado a un semiancho 1.
 *
 * La pendiente de la superficie crece de 0 (centro) a anguloBorde (costura
 * lateral) como ξ^planitudFrente, con ξ = posición proyectada (0 centro,
 * 1 costura). Integrando se obtienen, para cada ξ:
 *   f(ξ)  fracción de la tela (longitud de arco / longitud total), y
 *   z(ξ)  profundidad respecto a la costura (máxima en el centro).
 * La tela en f se dibuja en ξ: así la costura (f = 1) cae en ξ = 1 (el
 * contorno no cambia) y la tela se comprime donde la superficie se curva.
 *
 * Devuelve null si el volumen está desactivado.
 */
export function construirPerfil(volumen) {
  if (!volumen?.activo || !(volumen.anguloBorde > 0)) return null;
  const anguloMax = Math.min(volumen.anguloBorde, 80) / GRADOS;
  const exponente = volumen.planitudFrente > 0 ? volumen.planitudFrente : 1;
  const n = MUESTRAS_PERFIL;
  const xi = new Float64Array(n + 1);
  const arco = new Float64Array(n + 1);
  const caida = new Float64Array(n + 1);
  for (let i = 1; i <= n; i += 1) {
    const medioPaso = (i - 0.5) / n;
    const angulo = anguloMax * medioPaso ** exponente;
    xi[i] = i / n;
    arco[i] = arco[i - 1] + 1 / Math.cos(angulo) / n;
    caida[i] = caida[i - 1] + Math.tan(angulo) / n;
  }
  const total = arco[n];
  const f = arco.map((a) => a / total);
  const profundidad = caida.map((c) => caida[n] - c);
  return {
    f,
    xi,
    profundidad,
    anguloMax,
    // Escala horizontal en el centro respecto a la malla plana (≥ 1) y en
    // la costura (≤ 1): permiten comprobar que el diseño no se deforma.
    ampliacionCentro: total,
    compresionBorde: total * Math.cos(anguloMax),
  };
}

// Proyección de la fracción de tela |f| ≤ 1 sobre el perfil. Más allá de la
// costura (|f| > 1: mangas) la tela no se envuelve. Escribe en `salida`.
const envolver = (perfil, f, salida) => {
  const a = Math.abs(f);
  if (a >= 1) {
    salida.xi = f;
    salida.z = 0;
    return salida;
  }
  // búsqueda binaria en f (creciente)
  let bajo = 0;
  let alto = perfil.f.length - 1;
  while (alto - bajo > 1) {
    const m = (bajo + alto) >> 1;
    if (perfil.f[m] <= a) bajo = m;
    else alto = m;
  }
  const t = (a - perfil.f[bajo]) / (perfil.f[alto] - perfil.f[bajo] || 1);
  salida.xi = Math.sign(f) * mezclar(perfil.xi[bajo], perfil.xi[alto], t);
  salida.z = mezclar(perfil.profundidad[bajo], perfil.profundidad[alto], t);
  return salida;
};
const TEMPORAL_ENVOLTURA = { xi: 0, z: 0 };

// u del borde de un lado a una altura v: sigue la costura
// hombro → axila → dobladillo (por encima del hombro, recto).
const uBorde = (lado, v) => {
  if (v <= lado.hombro.y) return lado.hombro.x;
  if (v <= lado.axila.y) return mezclar(lado.hombro.x, lado.axila.x, (v - lado.hombro.y) / (lado.axila.y - lado.hombro.y));
  if (v <= lado.dobladillo.y) {
    return mezclar(lado.axila.x, lado.dobladillo.x, (v - lado.axila.y) / (lado.dobladillo.y - lado.axila.y));
  }
  return lado.dobladillo.x;
};

/**
 * Envoltura de un punto (u, v) de la textura sobre la sección del torso.
 * Escribe en `salida`:
 *   u      u equivalente en la malla plana (la que se coloca sobre el cuerpo);
 *   z      profundidad hacia la cámara, en fracción del semiancho del lado;
 *   xi     posición lateral proyectada (−1 … 1 entre costuras; fuera = manga).
 * La envoltura crece de 0 en el borde superior del cuello a 1 a la altura
 * tex.vEnvolturaCompleta (entre hombros y axilas, volumen.transicion): el
 * cuello alto conserva su forma y la profundidad crece de forma gradual.
 * Sin perfil (volumen desactivado) devuelve la u original y z = 0.
 */
export function envolverPunto(u, v, topologia, salida) {
  const tex = topologia.textura;
  const perfil = topologia.perfil;
  salida.u = u;
  salida.z = 0;
  salida.xi = 0;
  const d = u - tex.uCentro;
  const lado = d * tex.signoLadoIzq >= 0 ? tex.bordes.izq : tex.bordes.der;
  const semiancho = Math.abs(uBorde(lado, v) - tex.uCentro);
  if (!(semiancho > 0)) return salida;
  const f = d / semiancho;
  salida.xi = f;
  if (!perfil) return salida;
  const peso = pesoEnvoltura(v, tex);
  if (peso === 0) return salida;
  envolver(perfil, f, TEMPORAL_ENVOLTURA);
  const xi = mezclar(f, TEMPORAL_ENVOLTURA.xi, peso);
  salida.u = tex.uCentro + xi * semiancho;
  salida.z = TEMPORAL_ENVOLTURA.z * peso;
  salida.xi = xi;
  return salida;
}
const TEMPORAL_PUNTO = { u: 0, z: 0, xi: 0 };
const pesoEnvoltura = (v, tex) => suave(limitar((v - tex.vSuperior) / (tex.vEnvolturaCompleta - tex.vSuperior), 0, 1));

/**
 * Topología de la prenda: vértices, UV, índices y datos de la textura que
 * la deformación necesita. Se calcula UNA vez por prenda.
 *
 * @param anclajes  resultado de normalizarAnclajes (lados de la persona).
 */
export function construirTopologia(anclajes, config = CONFIG_CAMISETA) {
  const { cuerpo: cc, manga: cm } = config;
  const { izq, der, imagen, vSuperior } = anclajes;
  // Con superficie frontal (etapa A), la malla termina en el punto más bajo
  // del bajo DELANTERO: por debajo solo había bajo trasero, que la imagen
  // frontal ya no tiene. Así todas las filas caen sobre tela delantera.
  const vInferior = anclajes.frente ? anclajes.frente.vInferior : anclajes.vInferior;

  const columnas = cc.columnas;
  const filas = cc.filasCuello + cc.filasHombroAxila + cc.filasAxilaFondo;
  const verticesCuerpo = (columnas + 1) * (filas + 1);
  const verticesManga = (cm.columnas + 1) * (cm.filas + 1);
  const numVertices = verticesCuerpo + 2 * verticesManga;

  const vHombro = (izq.hombro.y + der.hombro.y) / 2;
  const vAxila = (izq.axila.y + der.axila.y) / 2;
  const vDobladillo = (izq.dobladillo.y + der.dobladillo.y) / 2;

  // v de cada fila del cuerpo, por tramos: así una fila cae exactamente en
  // la línea de hombros y otra en la de axilas.
  const vFilas = [];
  const tramo = (desde, hasta, n, incluirUltimo) => {
    for (let k = 0; k < n + (incluirUltimo ? 1 : 0); k += 1) vFilas.push(mezclar(desde, hasta, k / n));
  };
  tramo(vSuperior, vHombro, cc.filasCuello, false);
  tramo(vHombro, vAxila, cc.filasHombroAxila, false);
  tramo(vAxila, vInferior, cc.filasAxilaFondo, true);

  const uvs = new Float32Array(numVertices * 2);
  // Parámetro a lo largo de la manga (solo vértices de manga; NaN en el cuerpo).
  const largoManga = new Float32Array(numVertices).fill(Number.NaN);
  const indices = [];

  // Cuerpo. Columna 0 = lado DERECHO de la persona.
  for (let j = 0; j <= filas; j += 1) {
    const v = vFilas[j];
    const uDer = uBorde(der, v);
    const uIzq = uBorde(izq, v);
    for (let i = 0; i <= columnas; i += 1) {
      const n = j * (columnas + 1) + i;
      uvs[2 * n] = mezclar(uDer, uIzq, i / columnas);
      uvs[2 * n + 1] = v;
    }
  }
  const celdas = (inicio, nCol, nFil) => {
    for (let j = 0; j < nFil; j += 1) {
      for (let i = 0; i < nCol; i += 1) {
        const a = inicio + j * (nCol + 1) + i;
        const b = a + 1;
        const c = a + nCol + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  };
  celdas(0, columnas, filas);

  // Mangas: columnas a lo ancho (raíz superior → inferior), filas a lo
  // largo (raíz → punta). La raíz se extiende `solape` hacia el cuerpo.
  const construirManga = (lado, inicio) => {
    const { raizSuperior: rs, raizInferior: ri, puntaSuperior: ps, puntaInferior: pi } = lado.manga;
    for (let k = 0; k <= cm.filas; k += 1) {
      const t = -cm.solape + (1 + cm.solape) * (k / cm.filas);
      for (let m = 0; m <= cm.columnas; m += 1) {
        const a = m / cm.columnas;
        const raiz = { x: mezclar(rs.x, ri.x, a), y: mezclar(rs.y, ri.y, a) };
        const punta = { x: mezclar(ps.x, pi.x, a), y: mezclar(ps.y, pi.y, a) };
        const n = inicio + k * (cm.columnas + 1) + m;
        uvs[2 * n] = mezclar(raiz.x, punta.x, t);
        uvs[2 * n + 1] = mezclar(raiz.y, punta.y, t);
        largoManga[n] = t;
      }
    }
    celdas(inicio, cm.columnas, cm.filas);
    return {
      inicio,
      cantidad: verticesManga,
      pivoteUV: medio(rs, ri),
      puntaSuperiorUV: { ...ps },
      puntaInferiorUV: { ...pi },
    };
  };
  const mangaIzq = construirManga(izq, verticesCuerpo);
  const mangaDer = construirManga(der, verticesCuerpo + verticesManga);

  return {
    numVertices,
    numTriangulos: indices.length / 3,
    uvs,
    indices: new Uint16Array(indices),
    largoManga,
    regiones: {
      cuerpo: { inicio: 0, cantidad: verticesCuerpo, columnas, filas },
      mangaIzq,
      mangaDer,
    },
    vFilas,
    // Sección del torso (etapa C1); null = malla plana.
    perfil: construirPerfil(config.volumen),
    // Datos de la textura para la deformación.
    textura: {
      ancho: imagen.ancho,
      alto: imagen.alto,
      vSuperior,
      vHombro,
      // Altura (v) a la que la envoltura es completa (etapa C1).
      vEnvolturaCompleta: mezclar(vHombro, vAxila, limitar(config.volumen?.transicion ?? 0, 0, 1)),
      vAxila,
      vDobladillo,
      uCentro: (izq.hombro.x + der.hombro.x) / 2,
      // −1 si el lado izquierdo de la persona tiene u menor (textura volteada).
      signoU: izq.hombro.x < der.hombro.x ? -1 : 1,
      // Signo de (u − uCentro) en el lado izquierdo de la persona.
      signoLadoIzq: izq.hombro.x < der.hombro.x ? -1 : 1,
      // Costuras de cada lado (para la envoltura).
      bordes: {
        izq: { hombro: { ...izq.hombro }, axila: { ...izq.axila }, dobladillo: { ...izq.dobladillo } },
        der: { hombro: { ...der.hombro }, axila: { ...der.axila }, dobladillo: { ...der.dobladillo } },
      },
      anchoHombros: Math.abs(izq.hombro.x - der.hombro.x) * imagen.ancho,
      anchoDobladillo: Math.abs(izq.dobladillo.x - der.dobladillo.x) * imagen.ancho,
      largoHombroDobladillo: (vDobladillo - vHombro) * imagen.alto,
    },
  };
}

/**
 * Marco del cuerpo a partir de las medidas de la etapa 3 (useMedidasTorso,
 * salida.medidas): puntos en píxeles, ejes y escalas iniciales.
 * Devuelve null si las medidas no permiten colocar la prenda.
 */
export function calcularMarcoCuerpo(medidas, topologia, config = CONFIG_CAMISETA) {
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

  const centroHombros = medio(hombroIzq, hombroDer);
  const centroCaderas = medio(caderaIzq, caderaDer);
  const anchoHombros = Math.hypot(hombroIzq.x - hombroDer.x, hombroIzq.y - hombroDer.y);
  const anchoCaderas = Math.hypot(caderaIzq.x - caderaDer.x, caderaIzq.y - caderaDer.y);
  const largoTorso = Math.hypot(centroCaderas.x - centroHombros.x, centroCaderas.y - centroHombros.y);

  // s y c: de derecha a izquierda de la persona (en la imagen sin espejo,
  // hacia x creciente cuando está de frente).
  const s = normalizar({ x: hombroIzq.x - hombroDer.x, y: hombroIzq.y - hombroDer.y });
  const c = normalizar({ x: caderaIzq.x - caderaDer.x, y: caderaIzq.y - caderaDer.y });
  const abajo = normalizar({ x: centroCaderas.x - centroHombros.x, y: centroCaderas.y - centroHombros.y });
  if (!s || !c || !abajo || anchoCaderas <= 0) return null;

  // Perpendicular al eje del torso que apunta hacia el lado izquierdo.
  let afueraIzq = { x: -abajo.y, y: abajo.x };
  if (afueraIzq.x * s.x + afueraIzq.y * s.y < 0) afueraIzq = { x: -afueraIzq.x, y: -afueraIzq.y };
  const afueraDer = { x: -afueraIzq.x, y: -afueraIzq.y };

  const { cuerpo: cc } = config;
  const tex = topologia.textura;
  const kH = (anchoHombros * (1 + 2 * cc.ensancheHombro)) / tex.anchoHombros;
  const kCadLibre = (anchoCaderas * cc.anchoCadera) / tex.anchoDobladillo;
  // kCad: escala de caderas con el límite base (±limiteCaderas); la usa
  // todo el cuerpo, igual que antes.
  const kCad = limitar(kCadLibre, kH * (1 - cc.limiteCaderas), kH * (1 + cc.limiteCaderas));
  // Etapa 2, paso 2 (caderas anchas): misma escala con el límite superior
  // ampliado de forma progresiva. Solo la diferencia kCadAmplio − kCad se
  // aplica, y solo bajo las axilas (pesoAmpliacionCaderas).
  const kCadAmplio = limitar(kCadLibre, kH * (1 - cc.limiteCaderas), kH * (1 + limiteSuperiorCaderas(kCadLibre / kH, cc)));
  // El largo sigue al torso. Límites asimétricos: anisotropiaMax impide
  // estirar la imagen en vertical; anisotropiaMin (más amplio) solo frena la
  // compresión en casos extremos, para que el ancho de hombros no alargue la
  // prenda. Sin anisotropiaMin se usa anisotropiaMax (comportamiento anterior).
  const kV = limitar(
    (cc.largoPrenda * largoTorso) / tex.largoHombroDobladillo,
    kH / (cc.anisotropiaMin ?? cc.anisotropiaMax),
    kH * cc.anisotropiaMax,
  );

  return {
    ancho,
    alto,
    hombroIzq,
    hombroDer,
    centroHombros,
    s,
    c,
    abajo,
    afueraIzq,
    afueraDer,
    anchoHombros,
    anchoCaderas,
    largoTorso,
    escalas: { kH, kCad, kCadAmplio, kV },
  };
}

/**
 * Límite superior de la escala de caderas (fracción sobre kH) según la
 * relación r = escala de caderas sin límite / escala de hombros.
 * Hasta umbralCaderasAmplias: limiteCaderas (15 %). Desde ahí crece en línea
 * recta hasta limiteCaderasAmplias (40 %), que alcanza en
 * relacionCaderasPlena. Sin esos valores en la configuración: limiteCaderas.
 */
export function limiteSuperiorCaderas(r, cc) {
  const base = cc.limiteCaderas;
  const amplio = cc.limiteCaderasAmplias;
  const umbral = cc.umbralCaderasAmplias;
  const plena = cc.relacionCaderasPlena;
  if (!esNumero(r) || !esNumero(amplio) || !esNumero(umbral) || !esNumero(plena) || !(amplio > base) || !(plena > umbral)) {
    return base;
  }
  return mezclar(base, amplio, limitar((r - umbral) / (plena - umbral), 0, 1));
}

// Peso (0 → 1) de la amplitud extra de caderas anchas en la fila t
// (0 = hombros, 1 = dobladillo): nulo hasta las axilas y un tramo más
// (inicioAmpliacionCaderas del recorrido axilas → dobladillo), luego crece
// suave hasta 1 en el dobladillo. Así el escote, los hombros, las mangas
// (su raíz está en la costura hombro–axila) y el pecho no cambian.
const pesoAmpliacionCaderas = (t, tex, config) => {
  const tAxila = (tex.vAxila - tex.vHombro) / (tex.vDobladillo - tex.vHombro);
  const tInicio = mezclar(tAxila, 1, limitar(config.cuerpo.inicioAmpliacionCaderas ?? 0, 0, 1));
  if (!(tInicio < 1)) return 0;
  return suave(limitar((t - tInicio) / (1 - tInicio), 0, 1));
};

// Posición s (0 → 1) de la fila t en el tramo axilas → dobladillo
// (0 en las axilas y por encima; 1 en el dobladillo y por debajo).
const tramoAxilaBajo = (t, tex) => {
  const tAxila = (tex.vAxila - tex.vHombro) / (tex.vDobladillo - tex.vHombro);
  return tAxila < 1 ? limitar((t - tAxila) / (1 - tAxila), 0, 1) : 0;
};

/**
 * Perfil vertical (0 → 1) del ensanche por forma del abdomen (etapa 2,
 * paso 3) en la posición s del tramo axilas → dobladillo: nulo hasta
 * `inicio`, sube suave hasta 1 en `pico` y baja suave hasta `restoBajo` en
 * el dobladillo. La silueta queda redondeada (más ancha en el abdomen que
 * en el bajo): no se abre como una falda.
 */
export function perfilAbdomen(s, ca) {
  if (!ca || !(ca.pico > ca.inicio) || !(ca.pico < 1)) return 0;
  if (s <= ca.inicio) return 0;
  if (s <= ca.pico) return suave((s - ca.inicio) / (ca.pico - ca.inicio));
  return mezclar(1, limitar(ca.restoBajo ?? 1, 0, 1), suave(limitar((s - ca.pico) / (1 - ca.pico), 0, 1)));
}

/**
 * Coloca un punto (u, v) de la textura sobre el cuerpo, sin girar mangas.
 * Escribe en `salida` ({x, y}) para no crear objetos en cada vértice, y
 * también `z`: la profundidad de la superficie hacia la cámara en píxeles
 * (solo para las normales; la imagen sigue siendo 2D).
 */
export function mapearPunto(u, v, marco, escalas, topologia, config, salida) {
  const tex = topologia.textura;
  const { largoPrenda, influenciaCaderas } = config.cuerpo;
  const t = (v - tex.vHombro) / (tex.vDobladillo - tex.vHombro);
  const tc = limitar(t, 0, 1);

  // Dirección de la fila: de la línea de hombros a la de caderas.
  const mezclaEje = tc * largoPrenda;
  let dx = mezclar(marco.s.x, marco.c.x, mezclaEje);
  let dy = mezclar(marco.s.y, marco.c.y, mezclaEje);
  const largo = Math.hypot(dx, dy) || 1;
  dx /= largo;
  dy /= largo;

  let k = mezclar(escalas.kH, escalas.kCad, tc * influenciaCaderas);
  // Caderas anchas: amplitud extra solo en la parte baja (nunca negativa).
  if (esNumero(escalas.kCadAmplio) && escalas.kCadAmplio > escalas.kCad) {
    k += (escalas.kCadAmplio - escalas.kCad) * tc * influenciaCaderas * pesoAmpliacionCaderas(tc, tex, config);
  }
  // Forma del abdomen (escalas.abdomen, 0 = recta … 1 = curva): ensancha
  // solo bajo las axilas y sube un poco el centro del bajo. Con 0 no se
  // calcula nada (comportamiento anterior exacto).
  const ca = config.abdomen;
  const abdomen = esNumero(escalas.abdomen) && ca ? limitar(escalas.abdomen, 0, 1) : 0;
  const s = abdomen > 0 ? tramoAxilaBajo(tc, tex) : 0;
  if (s > 0) {
    const extra = abdomen * ca.ensancheMax * escalas.kH * perfilAbdomen(s, ca);
    if (extra > 0) {
      // Tope del ensanche total (caderas + abdomen) respecto a los hombros.
      // Nunca reduce lo que ya daban las caderas.
      const tope = esNumero(ca.ensancheTotalMax) ? escalas.kH * (1 + ca.ensancheTotalMax) : Infinity;
      k = Math.max(k, Math.min(k + extra, tope));
    }
  }
  // desplazamientoVertical: calibración de la altura de toda la prenda (cuello)
  // como fracción del largo del torso; positivo = hacia abajo.
  const avance = t * escalas.kV * tex.largoHombroDobladillo + (config.cuerpo.desplazamientoVertical ?? 0) * marco.largoTorso;
  // Etapa C1: la tela se envuelve sobre la sección del torso (la u se
  // comprime hacia las costuras; las costuras no se mueven).
  const e = envolverPunto(u, v, topologia, TEMPORAL_PUNTO);
  const desplazamiento = tex.signoU * (e.u - tex.uCentro) * tex.ancho * k;

  // Elevación de la esquina del hombro (ver pesoElevacionHombro): hacia
  // arriba por el eje del torso, proporcional al ancho de hombros que usa la
  // malla (escala ya limitada entre cuadros, así no tiembla).
  let elevacion = pesoElevacionHombro(u, v, tex, config) * alturaElevacionHombro(escalas, tex, config);
  // Abdomen: la tela delantera sube un poco en el centro del bajo (se
  // desvanece hacia las costuras y por encima de inicioElevacion).
  if (s > 0 && ca.elevacionBajo > 0) {
    const vertical = suave(limitar((s - (ca.inicioElevacion ?? 0)) / (1 - (ca.inicioElevacion ?? 0)), 0, 1));
    const lateral = Math.abs(e.xi) < 1 ? (1 - e.xi * e.xi) ** 2 : 0;
    elevacion += abdomen * ca.elevacionBajo * escalas.kV * tex.largoHombroDobladillo * vertical * lateral;
  }

  salida.x = marco.centroHombros.x + marco.abajo.x * (avance - elevacion) + dx * desplazamiento;
  salida.y = marco.centroHombros.y + marco.abajo.y * (avance - elevacion) + dy * desplazamiento;
  salida.z = profundidadSuperficie(u, v, e, t, k, escalas, topologia, config);
  return salida;
}

// Profundidad (px, hacia la cámara) de la superficie en (u, v): sección del
// torso + relieve torácico neutro. `e` = resultado de envolverPunto.
const profundidadSuperficie = (u, v, e, t, k, escalas, topologia, config) => {
  const tex = topologia.textura;
  if (!topologia.perfil) return 0;
  let z = e.z * semianchoEn(u, v, tex) * tex.ancho * k;
  const relieve = config.volumen?.relieve;
  if (relieve && relieve.profundidad > 0 && relieve.ancho > 0 && Math.abs(e.xi) < 1) {
    const peso = pesoEnvoltura(v, tex);
    const vertical = Math.exp(-0.5 * ((t - relieve.centro) / relieve.ancho) ** 2);
    const lateral = (1 - e.xi * e.xi) ** 2;
    z += relieve.profundidad * ((tex.anchoHombros / 2) * escalas.kH) * vertical * lateral * peso;
  }
  return z;
};
const semianchoEn = (u, v, tex) => {
  const lado = (u - tex.uCentro) * tex.signoLadoIzq >= 0 ? tex.bordes.izq : tex.bordes.der;
  return Math.abs(uBorde(lado, v) - tex.uCentro);
};

/**
 * Peso (0..1) de la elevación de la esquina del hombro para un punto (u, v)
 * de la textura.
 *
 * Los puntos de hombro de MediaPipe son el CENTRO de la articulación: la
 * parte alta real del hombro queda por encima. La esquina de la costura se
 * sube para cubrirla, sin mover el cuello, el largo ni el ancho:
 * - En horizontal: 0 desde el centro hasta el borde del cuello
 *   (elevacionDesdeCentro, fracción de la distancia centro→costura) y sube
 *   suavemente hasta 1 en la costura del hombro (y más allá: las mangas).
 * - En vertical: 1 por encima de la línea de hombros y baja suavemente hasta
 *   0 en la línea de axilas (el bajo, el logo y la axila no se mueven).
 * Cuerpo y mangas usan la misma función con sus propias UV: los vértices de
 * la costura compartida suben lo mismo y la costura no se abre.
 */
export function pesoElevacionHombro(u, v, tex, config) {
  const { elevacionHombro = 0, elevacionDesdeCentro = 0.35 } = config.cuerpo;
  if (!elevacionHombro) return 0;
  const mitad = tex.anchoHombros / tex.ancho / 2; // centro → costura, en u
  const distancia = Math.abs(u - tex.uCentro) / mitad; // 0 centro, 1 costura
  const horizontal = suave(limitar((distancia - elevacionDesdeCentro) / (1 - elevacionDesdeCentro), 0, 1));
  const vertical = 1 - suave(limitar((v - tex.vHombro) / (tex.vAxila - tex.vHombro), 0, 1));
  return horizontal * vertical;
}

// Altura máxima de la elevación en píxeles: elevacionHombro × ancho de
// hombros (entre articulaciones) deducido de la escala horizontal.
const alturaElevacionHombro = (escalas, tex, config) =>
  ((config.cuerpo.elevacionHombro ?? 0) * escalas.kH * tex.anchoHombros) / (1 + 2 * config.cuerpo.ensancheHombro);

/**
 * Calcula las posiciones de todos los vértices.
 *
 * @param brazos  { izq: { angulo, escorzo }, der: {...} } de brazosCamiseta,
 *                o null (mangas en pose de reposo).
 * @param salida  Float32Array(numVertices * 3).
 * @param profundidad  Float32Array(numVertices) opcional: profundidad de la
 *                superficie (px, hacia la cámara) de cada vértice del cuerpo
 *                (0 en las mangas, que se sombrean como cilindros).
 * @returns true si todas las posiciones son números finitos.
 */
export function calcularPosiciones(topologia, marco, escalas, brazos, config, salida, profundidad = null) {
  const p = { x: 0, y: 0, z: 0 };
  const { uvs, largoManga, regiones } = topologia;
  const total = topologia.numVertices;
  // Las mangas (vértices y puntos de referencia del giro) usan las escalas
  // SIN la amplitud de caderas anchas ni la forma del abdomen: así esos
  // ajustes no las mueven.
  const escalasMangas =
    esNumero(escalas.kCadAmplio) || esNumero(escalas.abdomen) ? { kH: escalas.kH, kCad: escalas.kCad, kV: escalas.kV } : escalas;

  for (let n = 0; n < total; n += 1) {
    mapearPunto(uvs[2 * n], uvs[2 * n + 1], marco, n < regiones.cuerpo.cantidad ? escalas : escalasMangas, topologia, config, p);
    salida[3 * n] = p.x;
    salida[3 * n + 1] = p.y;
    salida[3 * n + 2] = 0;
    if (profundidad) profundidad[n] = n < regiones.cuerpo.cantidad ? p.z : 0;
  }

  // Mangas: giro alrededor de la raíz (punto medio de la costura
  // hombro–axila) hasta que el centro del puño quede SOBRE el brazo.
  //
  // El brazo es la recta que sale del hombro (articulación) con el ángulo
  // de brazosCamiseta. La costura está más afuera y más abajo que la
  // articulación: si la manga solo copiara el ángulo quedaría paralela al
  // brazo, desplazada; apuntando a un punto del brazo, el brazo queda
  // dentro de la manga en cualquier pose.
  const girarManga = (region, afuera, brazo, hombro) => {
    const pivote = mapearPunto(region.pivoteUV.x, region.pivoteUV.y, marco, escalasMangas, topologia, config, { x: 0, y: 0 });
    // Punta = punto medio del puño YA colocado (las dos esquinas reales).
    const ps = mapearPunto(region.puntaSuperiorUV.x, region.puntaSuperiorUV.y, marco, escalasMangas, topologia, config, { x: 0, y: 0 });
    const pi = mapearPunto(region.puntaInferiorUV.x, region.puntaInferiorUV.y, marco, escalasMangas, topologia, config, { x: 0, y: 0 });
    const punta = medio(ps, pi);
    const anguloTextura = anguloEnMarco({ x: punta.x - pivote.x, y: punta.y - pivote.y }, marco.abajo, afuera);
    const anguloBrazo = brazo && esNumero(brazo.angulo) ? brazo.angulo : config.brazos.anguloReposo;
    const escorzo = brazo && esNumero(brazo.escorzo) ? brazo.escorzo : 1;

    // Punto Q del brazo a la distancia del puño (ya acortado) desde la raíz:
    // Q = hombro + s·dir, con |Q − pivote| = largo.
    const radianes = anguloBrazo / GRADOS;
    const dir = {
      x: marco.abajo.x * Math.cos(radianes) + afuera.x * Math.sin(radianes),
      y: marco.abajo.y * Math.cos(radianes) + afuera.y * Math.sin(radianes),
    };
    const largo = Math.hypot(punta.x - pivote.x, punta.y - pivote.y) * escorzo;
    const wx = hombro.x - pivote.x;
    const wy = hombro.y - pivote.y;
    const b = wx * dir.x + wy * dir.y;
    const discriminante = b * b - (wx * wx + wy * wy) + largo * largo;
    let anguloObjetivo = anguloBrazo; // sin solución: paralela al brazo
    if (discriminante >= 0) {
      const s = -b + Math.sqrt(discriminante);
      if (s > 0) {
        anguloObjetivo = anguloEnMarco({ x: wx + s * dir.x, y: wy + s * dir.y }, marco.abajo, afuera);
      }
    }
    const delta = (anguloObjetivo - anguloTextura) / GRADOS;
    const { zonaFlexion } = config.manga;

    for (let n = region.inicio; n < region.inicio + region.cantidad; n += 1) {
      const peso = suave(limitar(largoManga[n] / zonaFlexion, 0, 1));
      if (peso === 0) continue; // la raíz queda pegada al cuerpo
      const rx = salida[3 * n] - pivote.x;
      const ry = salida[3 * n + 1] - pivote.y;
      const alLargo = rx * marco.abajo.x + ry * marco.abajo.y;
      const haciaFuera = rx * afuera.x + ry * afuera.y;
      const radio = Math.hypot(alLargo, haciaFuera) * (1 + (escorzo - 1) * peso);
      const fi = Math.atan2(haciaFuera, alLargo) + delta * peso;
      const nuevoLargo = radio * Math.cos(fi);
      const nuevoFuera = radio * Math.sin(fi);
      salida[3 * n] = pivote.x + marco.abajo.x * nuevoLargo + afuera.x * nuevoFuera;
      salida[3 * n + 1] = pivote.y + marco.abajo.y * nuevoLargo + afuera.y * nuevoFuera;
    }
  };
  girarManga(regiones.mangaIzq, marco.afueraIzq, brazos?.izq, marco.hombroIzq);
  girarManga(regiones.mangaDer, marco.afueraDer, brazos?.der, marco.hombroDer);

  for (let n = 0; n < total * 3; n += 1) {
    if (!Number.isFinite(salida[n])) return false;
  }
  return true;
}

/**
 * Normales de la superficie y sombreado por vértice (etapa C1).
 *
 * Cuerpo: normal = producto vectorial de las diferencias centrales de la
 * rejilla en 3D (x, y de la imagen + profundidad), orientada hacia la cámara.
 * Mangas: sección cilíndrica (la parte alta mira hacia arriba y afuera) que
 * cerca de la raíz se mezcla con la normal de la costura del cuerpo.
 *
 * Coordenadas: x e y de la imagen (y hacia abajo) y z hacia la cámara.
 * Escribe normales (n·3) y sombras (n·2: factor multiplicativo y brillo
 * aditivo, ambos sobre el color sRGB). Lógica pura y sin crear memoria.
 */
export function calcularSombreado(topologia, posiciones, profundidad, marco, config, normales, sombras) {
  const { regiones, largoManga } = topologia;
  const { columnas, filas } = regiones.cuerpo;
  const cfg = config.sombreado ?? {};
  const anchoFila = columnas + 1;

  const guardarNormal = (n, nx, ny, nz) => {
    let largo = Math.hypot(nx, ny, nz);
    if (!(largo > 1e-12)) {
      nx = 0;
      ny = 0;
      nz = 1;
      largo = 1;
    }
    if (nz < 0) largo = -largo; // siempre hacia la cámara
    normales[3 * n] = nx / largo;
    normales[3 * n + 1] = ny / largo;
    normales[3 * n + 2] = nz / largo;
  };

  // Cuerpo: diferencias centrales (en los bordes, laterales).
  for (let j = 0; j <= filas; j += 1) {
    const jA = j > 0 ? j - 1 : j;
    const jB = j < filas ? j + 1 : j;
    for (let i = 0; i <= columnas; i += 1) {
      const iA = i > 0 ? i - 1 : i;
      const iB = i < columnas ? i + 1 : i;
      const a = j * anchoFila + iA;
      const b = j * anchoFila + iB;
      const c = jA * anchoFila + i;
      const d = jB * anchoFila + i;
      const ux = posiciones[3 * b] - posiciones[3 * a];
      const uy = posiciones[3 * b + 1] - posiciones[3 * a + 1];
      const uz = profundidad[b] - profundidad[a];
      const vx = posiciones[3 * d] - posiciones[3 * c];
      const vy = posiciones[3 * d + 1] - posiciones[3 * c + 1];
      const vz = profundidad[d] - profundidad[c];
      guardarNormal(j * anchoFila + i, uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    }
  }

  // Mangas: cilindro a lo ancho, mezclado con la costura del cuerpo en la raíz.
  const perfil = topologia.perfil;
  const anguloCostura = perfil ? perfil.anguloMax : 0;
  const anguloManga = (cfg.anguloManga ?? 0) / GRADOS;
  const cm = config.manga;
  const mangas = [
    [regiones.mangaIzq, marco.afueraIzq],
    [regiones.mangaDer, marco.afueraDer],
  ];
  for (const [region, afuera] of mangas) {
    const nx0 = Math.sin(anguloCostura) * afuera.x;
    const ny0 = Math.sin(anguloCostura) * afuera.y;
    const nz0 = Math.cos(anguloCostura);
    for (let k = 0; k <= cm.filas; k += 1) {
      for (let m = 0; m <= cm.columnas; m += 1) {
        const n = region.inicio + k * (cm.columnas + 1) + m;
        // Dirección a lo ancho en la imagen (raíz superior → inferior).
        const a = region.inicio + k * (cm.columnas + 1) + (m > 0 ? m - 1 : m);
        const b = region.inicio + k * (cm.columnas + 1) + (m < cm.columnas ? m + 1 : m);
        let ax = posiciones[3 * b] - posiciones[3 * a];
        let ay = posiciones[3 * b + 1] - posiciones[3 * a + 1];
        const la = Math.hypot(ax, ay) || 1;
        ax /= la;
        ay /= la;
        const theta = (m / cm.columnas - 0.5) * 2 * anguloManga;
        const peso = suave(limitar(largoManga[n] / 0.3, 0, 1));
        guardarNormal(
          n,
          mezclar(nx0, Math.sin(theta) * ax, peso),
          mezclar(ny0, Math.sin(theta) * ay, peso),
          mezclar(nz0, Math.cos(theta), peso),
        );
      }
    }
  }

  // Luz frontal, ligeramente desde arriba (−y). El factor se normaliza para
  // que una superficie plana de frente quede exactamente con su color.
  const activo = cfg.activo !== false;
  const intensidad = activo ? limitar(cfg.intensidad ?? 0, 0, 1) : 0;
  const ambiente = limitar(cfg.ambiente ?? 1, 0, 1);
  const elevacion = (cfg.elevacionLuz ?? 0) / GRADOS;
  const ly = -Math.sin(elevacion);
  const lz = Math.cos(elevacion);
  const plano = ambiente + (1 - ambiente) * lz;
  const minimo = cfg.minimo ?? 0;
  const maximo = cfg.maximo ?? 2;
  const brillo = (cfg.brillo ?? 0) * intensidad;
  for (let n = 0; n < topologia.numVertices; n += 1) {
    const ny = normales[3 * n + 1];
    const nz = normales[3 * n + 2];
    const difusa = Math.max(0, ny * ly + nz * lz);
    const factor = limitar(1 + intensidad * ((ambiente + (1 - ambiente) * difusa) / plano - 1), minimo, maximo);
    sombras[2 * n] = factor;
    sombras[2 * n + 1] = brillo * limitar(-ny / SENO_BRILLO_MAXIMO, 0, 1);
  }
}

/**
 * Deformador con estado: reutiliza el arreglo de posiciones (sin crear
 * memoria en cada cuadro) y limita el cambio de escala entre cuadros.
 *
 * marco(medidas) → marco del cuerpo (o null), para los brazos y la malla.
 * actualizar(marco, brazos) → true si hay posiciones válidas para dibujar.
 * reiniciar() → al ocultarse la prenda (la siguiente aparición no se limita
 * respecto a una escala antigua).
 * establecerAbdomen(valor) → forma del abdomen elegida por la persona
 * (0 = recta … 1 = curva). Solo se guarda en memoria; el cambio se aplica
 * de forma gradual (abdomen.pasoTransicion por cuadro).
 */
export function crearDeformadorCamiseta(anclajes, config = CONFIG_CAMISETA) {
  const topologia = construirTopologia(anclajes, config);
  const posiciones = new Float32Array(topologia.numVertices * 3);
  // Sombreado (etapa C1): null si está desactivado (el renderizador dibuja
  // entonces los colores exactos de la textura).
  const sombreado = config.sombreado?.activo === true;
  const profundidad = new Float32Array(topologia.numVertices);
  const normales = new Float32Array(topologia.numVertices * 3);
  // Las normales se calculan siempre; las sombras solo se entregan al
  // renderizador si el sombreado está activo.
  const sombras = new Float32Array(topologia.numVertices * 2);
  for (let n = 0; n < topologia.numVertices; n += 1) sombras[2 * n] = 1;
  let escalasPrevias = null;
  // Forma del abdomen: objetivo elegido y valor aplicado (transición suave).
  let abdomenObjetivo = 0;
  let abdomenActual = 0;
  const pasoAbdomen = config.abdomen?.pasoTransicion > 0 ? config.abdomen.pasoTransicion : 1;

  const limitarCambio = (actual, previo) => {
    if (previo === null) return actual;
    const v = config.cuerpo.variacionEscalaMax;
    return limitar(actual, previo * (1 - v), previo * (1 + v));
  };

  return {
    topologia,
    posiciones,
    profundidad,
    normales,
    sombras: sombreado ? sombras : null,
    marco(medidas) {
      return calcularMarcoCuerpo(medidas, topologia, config);
    },
    actualizar(marco, brazos) {
      if (!marco) return false;
      const e = marco.escalas;
      const escalas = {
        kH: limitarCambio(e.kH, escalasPrevias?.kH ?? null),
        kCad: limitarCambio(e.kCad, escalasPrevias?.kCad ?? null),
        kCadAmplio: limitarCambio(e.kCadAmplio, escalasPrevias?.kCadAmplio ?? null),
        kV: limitarCambio(e.kV, escalasPrevias?.kV ?? null),
        // Primera aparición: directamente el valor elegido; luego, gradual.
        abdomen: escalasPrevias === null ? abdomenObjetivo : limitar(abdomenObjetivo, abdomenActual - pasoAbdomen, abdomenActual + pasoAbdomen),
      };
      const valido = calcularPosiciones(topologia, marco, escalas, brazos, config, posiciones, profundidad);
      if (!valido) return false;
      escalasPrevias = escalas;
      abdomenActual = escalas.abdomen;
      calcularSombreado(topologia, posiciones, profundidad, marco, config, normales, sombras);
      return true;
    },
    reiniciar() {
      escalasPrevias = null;
      abdomenActual = abdomenObjetivo;
    },
    establecerAbdomen(valor) {
      abdomenObjetivo = esNumero(valor) ? limitar(valor, 0, 1) : 0;
    },
    get abdomen() {
      return abdomenActual;
    },
  };
}
