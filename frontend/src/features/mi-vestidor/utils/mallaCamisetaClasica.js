import { CONFIG_CAMISETA_CLASICA } from "./configCamisetaClasica.js";
import { calcularMarcoCuerpo, calcularSombreado, construirTopologia, mapearPunto } from "./mallaCamiseta.js";
import { anguloEnMarco } from "./brazosCamiseta.js";

// Malla deformable de la CAMISETA CLÁSICA (Camiseta Karl Lagerfeld Classic).
//
// Lógica pura: sin React, Three.js ni navegador. Misma salida que las mallas
// de la camiseta y del buzo (uvs, índices, posiciones en px del cuadro sin
// espejo y sombras por vértice), así el mismo renderizador la dibuja.
//
// Qué se REUTILIZA de mallaCamiseta.js (sin modificarlo; solo se llaman sus
// funciones exportadas con CONFIG_CAMISETA_CLASICA):
// - el CUERPO completo: rejilla, envoltura 2,5D, hombros, caderas, abdomen,
//   marco del cuerpo y sombreado;
// - la colocación de cada punto de la textura (mapearPunto).
//
// Qué es PROPIO de esta camiseta: la MANGA.
// - Forma: en la foto la manga es casi un triángulo. La costura de la sisa
//   (hombro → axila) es su raíz; el borde superior (contornoExterior) y el
//   bajo (contornoBajo) son los otros dos lados, y el bajo termina junto a
//   la axila. La rejilla sigue esos contornos: cada COLUMNA va de un punto
//   de la sisa a un punto del bajo de la manga (la exterior, por el borde
//   superior medido; la de la axila es muy corta) y cada FILA es una
//   fracción t de ese recorrido. No se usa el cuadrilátero de la camiseta.
// - Movimiento (corregido tras la prueba con cámara: la versión anterior
//   ataba toda la sisa, muy profunda en la foto en plano, al costado y la
//   manga se quedaba pegada al torso):
//   · Unión fija CORTA: del hombro de la costura (H) a S, la axila real
//     del cuerpo detectado (alturaUnion × ancho de hombros por debajo de la
//     articulación). Por debajo de S la sisa es un borde libre: al levantar
//     el brazo se separa del costado y se ve el cuerpo (como en Clemont).
//   · Objetivo (regla de Clemont, código propio): el centro del puño sobre
//     la recta del brazo (articulación del hombro → codo). En reposo se
//     conserva la caída de la foto (transicionReposo).
//   · Pesos a lo largo de la manga (filas, como Clemont): la flexión queda
//     junto a la unión y desde zonaFlexion la manga es una pieza rígida; el
//     tramo libre de la sisa se suelta hacia la axila.
//   · Pivote: H (junto a la articulación) al separar el brazo; más abajo en
//     la unión al acercarlo. Con el brazo pegado al cuerpo la manga solo
//     sigue al brazo en parte: seguirlo del todo plegaría el 25–37 % de la
//     tela (limitación conocida).
//   · Seguridad: la tela plegada (triángulos invertidos o aplastados) no
//     puede superar pliegueMax del área de la manga; si no, se reduce el giro.
//   · Brazo por encima de la cabeza (hasta anguloMax = 180°): el ángulo es
//     continuo pasada la vertical y el giro por encima de giroMezcla se
//     aplica como rotación con una zona de flexión corta (zonaFlexionAlta).
//   Descartado: bisagra rígida por columna (se cruzaba a ~40°); peso por
//   distancia a la sisa (la manga no seguía al brazo); pivote en el centro
//   de la unión al separar el brazo (aplastaba lo alto del hombro).

const GRADOS = 180 / Math.PI;
// Giro máximo de la manga (brazo a anguloMax = 180° más el giro propio de
// la foto en reposo): solo evita valores absurdos.
const GIRO_MAXIMO = 210;

const esNumero = (v) => typeof v === "number" && Number.isFinite(v);
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
const mezclar = (a, b, t) => a + (b - a) * t;
// Transición suave 0 → 1 (smoothstep).
const suave = (x) => x * x * (3 - 2 * x);
const mezclarPunto = (a, b, t) => ({ x: mezclar(a.x, b.x, t), y: mezclar(a.y, b.y, t) });
// Ángulo en (−180, 180].
const normalizarAngulo = (g) => {
  let a = g % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
};

/**
 * Parámetro t (a lo largo de la manga) de cada fila: la fila 0 es el solape
 * (t < 0, dentro del cuerpo); las filas 1 … filas van de la sisa (t = 0) al
 * bajo de la manga (t = 1).
 */
export function parametrosFilasMangaClasica(cm) {
  const t = [-cm.solape];
  for (let k = 0; k < cm.filas; k += 1) t.push(k / (cm.filas - 1));
  return t;
}

/** Punto (px) a la fracción s (0 … 1) de la LONGITUD de una polilínea en px. */
export function puntoEnPolilinea(puntos, s) {
  const largos = [0];
  for (let i = 1; i < puntos.length; i += 1) {
    largos.push(largos[i - 1] + Math.hypot(puntos[i].x - puntos[i - 1].x, puntos[i].y - puntos[i - 1].y));
  }
  const total = largos[largos.length - 1];
  if (!(total > 0)) return { ...puntos[0] };
  const objetivo = limitar(s, 0, 1) * total;
  for (let i = 1; i < puntos.length; i += 1) {
    if (objetivo <= largos[i]) {
      const tramo = largos[i] - largos[i - 1] || 1;
      return mezclarPunto(puntos[i - 1], puntos[i], (objetivo - largos[i - 1]) / tramo);
    }
  }
  return { ...puntos[puntos.length - 1] };
}

/**
 * UV del vértice de la manga en la columna a (0 = borde superior … 1 = axila)
 * y la fila t (0 = sisa … 1 = bajo; t < 0 = solape dentro del cuerpo).
 *
 * Columna a: de R(a) (en la sisa, recta hombro → axila) a B(a) (en el bajo
 * de la manga, por longitud de arco). La columna exterior sigue además la
 * curva medida del borde superior: su desviación respecto a la recta
 * hombro → puño se reparte con peso (1 − a).
 * Solape: desde la sisa hacia el interior del cuerpo, perpendicular a la
 * costura (en px, para no deformarla).
 */
export function uvManga(manga, a, t, imagen, uCentro) {
  const { ancho, alto } = imagen;
  const px = (p) => ({ x: p.x * ancho, y: p.y * alto });
  const hombro = px(manga.raizSuperior);
  const axila = px(manga.raizInferior);
  const punoExterior = px(manga.puntaSuperior);
  const raiz = mezclarPunto(hombro, axila, a);
  let p;
  if (t < 0) {
    const sx = axila.x - hombro.x;
    const sy = axila.y - hombro.y;
    const largoCostura = Math.hypot(sx, sy) || 1;
    let nx = -sy / largoCostura;
    let ny = sx / largoCostura;
    if (nx * (uCentro * ancho - hombro.x) < 0) {
      nx = -nx;
      ny = -ny;
    }
    p = { x: raiz.x + nx * -t * largoCostura, y: raiz.y + ny * -t * largoCostura };
  } else {
    // Bajo medido, con sus extremos llevados exactamente a las esquinas del puño.
    const contornoBajo = manga.contornoBajo.map(px);
    const bajo = puntoEnPolilinea(contornoBajo, a);
    const punoInterior = px(manga.puntaInferior);
    bajo.x -= mezclar(contornoBajo[0].x - punoExterior.x, contornoBajo[contornoBajo.length - 1].x - punoInterior.x, a);
    bajo.y -= mezclar(contornoBajo[0].y - punoExterior.y, contornoBajo[contornoBajo.length - 1].y - punoInterior.y, a);
    const exterior = puntoEnPolilinea(manga.contornoExterior.map(px), t);
    const recta = mezclarPunto(hombro, punoExterior, t);
    // Desviación del borde medido respecto a la recta hombro → puño, sin el
    // pequeño error de sus extremos (≤ 0,01 UV): la malla pasa EXACTAMENTE
    // por el hombro y la esquina del puño.
    const inicioE = px(manga.contornoExterior[0]);
    const finE = px(manga.contornoExterior[manga.contornoExterior.length - 1]);
    const errorX = mezclar(inicioE.x - hombro.x, finE.x - punoExterior.x, t);
    const errorY = mezclar(inicioE.y - hombro.y, finE.y - punoExterior.y, t);
    p = mezclarPunto(raiz, bajo, t);
    p.x += (1 - a) * (exterior.x - recta.x - errorX);
    p.y += (1 - a) * (exterior.y - recta.y - errorY);
  }
  return { x: p.x / ancho, y: p.y / alto };
}

// Signo del área (en UV) del triángulo que empieza en el índice i.
function signoTriangulo(uvs, indices, i) {
  const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
  const area = (uvs[2 * b] - uvs[2 * a]) * (uvs[2 * c + 1] - uvs[2 * a + 1]) - (uvs[2 * c] - uvs[2 * a]) * (uvs[2 * b + 1] - uvs[2 * a + 1]);
  return Math.sign(area);
}

/**
 * Da a los triángulos de cada manga el mismo sentido de giro que los del
 * cuerpo (misma razón que en el buzo: Three.js dibuja el material
 * transparente de doble cara en dos pasadas y, con el giro contrario, el
 * torso taparía la manga). Solo cambia el orden de los vértices.
 */
function unificarGiro(topologia) {
  const { indices, uvs, regiones } = topologia;
  const enRegion = (r, n) => n >= r.inicio && n < r.inicio + r.cantidad;
  const sentido = (r) => {
    let suma = 0;
    for (let i = 0; i < indices.length; i += 3) if (enRegion(r, indices[i])) suma += signoTriangulo(uvs, indices, i);
    return Math.sign(suma);
  };
  const cuerpo = sentido(regiones.cuerpo);
  for (const r of [regiones.mangaIzq, regiones.mangaDer]) {
    if (sentido(r) === cuerpo) continue;
    for (let i = 0; i < indices.length; i += 3) {
      if (!enRegion(r, indices[i])) continue;
      const b = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = b;
    }
  }
}

// Índices de los triángulos de una región (los tres vértices en ella), en caché.
function trianguloDeRegion(topologia, region) {
  topologia._triangulosRegion ??= new Map();
  let lista = topologia._triangulosRegion.get(region);
  if (!lista) {
    const { indices } = topologia;
    const dentro = (n) => n >= region.inicio && n < region.inicio + region.cantidad;
    const v = [];
    for (let i = 0; i < indices.length; i += 3) {
      if (dentro(indices[i]) && dentro(indices[i + 1]) && dentro(indices[i + 2])) v.push(indices[i], indices[i + 1], indices[i + 2]);
    }
    lista = Uint32Array.from(v);
    topologia._triangulosRegion.set(region, lista);
  }
  return lista;
}

/**
 * Topología de la camiseta clásica: el cuerpo de la camiseta
 * (construirTopologia con CONFIG_CAMISETA_CLASICA) y las mangas
 * reconstruidas sobre los contornos de la foto. Mismo esquema de vértices e
 * índices (rejilla de (filas + 1) × (columnas + 1) por manga): el
 * renderizador y el sombreado no cambian.
 *
 * @param anclajes  resultado de normalizarAnclajesCamisetaClasica.
 */
export function construirTopologiaCamisetaClasica(anclajes, config = CONFIG_CAMISETA_CLASICA) {
  const topologia = construirTopologia(anclajes, config);
  const cm = config.manga;
  const filasT = parametrosFilasMangaClasica(cm);
  if (filasT.length !== cm.filas + 1) throw new Error("Configuración de la manga incoherente (filas).");
  const { uvs, largoManga, regiones, textura } = topologia;
  const rehacerManga = (region, manga) => {
    filasT.forEach((t, k) => {
      for (let m = 0; m <= cm.columnas; m += 1) {
        const n = region.inicio + k * (cm.columnas + 1) + m;
        const uv = uvManga(manga, m / cm.columnas, t, anclajes.imagen, textura.uCentro);
        uvs[2 * n] = uv.x;
        uvs[2 * n + 1] = uv.y;
        largoManga[n] = t;
      }
    });
  };
  rehacerManga(regiones.mangaIzq, anclajes.izq.manga);
  rehacerManga(regiones.mangaDer, anclajes.der.manga);
  unificarGiro(topologia);
  topologia.filasManga = filasT;
  topologia.tipo = "camiseta-clasica";
  return topologia;
}

/**
 * Ángulo del brazo (grados en el marco del torso) y escorzo de un lado.
 * Acepta la salida del seguidor del buzo ({ codo, pesoCodo }: se mezcla con
 * la pose de reposo según el peso) o un estado ya calculado ({ angulo,
 * escorzo }, pruebas). Sin datos: reposo.
 */
export function estadoBrazoClasica(brazo, hombro, marco, afuera, config) {
  const cb = config.brazos;
  let angulo = cb.anguloReposo;
  let escorzo = 1;
  // Pasada la vertical (codo por encima de la cabeza), atan2 salta de +180°
  // a −180°: los ángulos por debajo de desenrolloDesde se leen como brazo
  // levantado (+360°) y la manga no cae de golpe al costado.
  const continuo = (a) => (esNumero(cb.desenrolloDesde) && a < cb.desenrolloDesde ? a + 360 : a);
  if (brazo && esNumero(brazo.angulo)) {
    angulo = continuo(brazo.angulo);
    escorzo = esNumero(brazo.escorzo) ? brazo.escorzo : 1;
  } else if (brazo?.codo && brazo.pesoCodo > 0) {
    const v = { x: brazo.codo.x - hombro.x, y: brazo.codo.y - hombro.y };
    const largoBrazo = Math.hypot(v.x, v.y);
    if (largoBrazo > 0 && marco.anchoHombros > 0) {
      const peso = limitar(brazo.pesoCodo, 0, 1);
      angulo = mezclar(cb.anguloReposo, continuo(anguloEnMarco(v, marco.abajo, afuera)), peso);
      escorzo = mezclar(1, limitar(largoBrazo / (marco.anchoHombros * cb.proporcionBrazo), cb.escorzoMin, 1), peso);
    }
  }
  return { angulo: limitar(angulo, cb.anguloMin, cb.anguloMax), escorzo: limitar(escorzo, cb.escorzoMin, 1) };
}

/**
 * Posiciones de todos los vértices de la camiseta clásica.
 *
 * @param brazos  { izq, der }: salida de crearSeguidorBrazosBuzo o estados
 *                { angulo, escorzo }; null = reposo.
 * @param diagnostico  objeto opcional: recibe, por lado, el giro aplicado,
 *                su objetivo y sus límites (pruebas y desarrollo).
 * @returns true si todas las posiciones son números finitos.
 */
export function calcularPosicionesCamisetaClasica(topologia, marco, escalas, brazos, config, salida, profundidad = null, diagnostico = null) {
  const p = { x: 0, y: 0, z: 0 };
  const { uvs, regiones } = topologia;
  const total = topologia.numVertices;
  // Como en la camiseta y el buzo: las mangas no siguen caderas anchas ni abdomen.
  const escalasMangas =
    esNumero(escalas.kCadAmplio) || esNumero(escalas.abdomen) ? { kH: escalas.kH, kCad: escalas.kCad, kV: escalas.kV } : escalas;

  for (let n = 0; n < total; n += 1) {
    mapearPunto(uvs[2 * n], uvs[2 * n + 1], marco, n < regiones.cuerpo.cantidad ? escalas : escalasMangas, topologia, config, p);
    salida[3 * n] = p.x;
    salida[3 * n + 1] = p.y;
    salida[3 * n + 2] = 0;
    if (profundidad) profundidad[n] = n < regiones.cuerpo.cantidad ? p.z : 0;
  }

  const cm = config.manga;
  const C = cm.columnas + 1;
  const filasT = topologia.filasManga;
  const ultima = filasT.length - 1;
  const { abajo } = marco;
  const areaMinima = cm.areaMinima ?? 0.25;
  const pliegueMax = cm.pliegueMax ?? 0;
  const areaDe = (xa, ya, xb, yb, xc, yc) => (xb - xa) * (yc - ya) - (xc - xa) * (yb - ya);

  const articularManga = (region, brazo, hombro, afuera, nombre) => {
    const inicio = region.inicio;
    const cantidad = region.cantidad;
    const punto = (k, m) => ({ x: salida[3 * (inicio + k * C + m)], y: salida[3 * (inicio + k * C + m) + 1] });

    // 1. Unión fija: tramo de la sisa del hombro de la costura (H) a S, a la
    //    altura de la axila REAL del cuerpo detectado (alturaUnion × ancho
    //    de hombros por debajo de la articulación). La foto, tomada en
    //    plano, tiene la axila mucho más baja; por debajo de S la sisa es un
    //    borde libre que se separa del costado al levantar el brazo.
    const H = punto(1, 0);
    const A = punto(1, C - 1);
    const bajadaSisa = (A.x - H.x) * abajo.x + (A.y - H.y) * abajo.y;
    const bajadaUnion = (hombro.x - H.x) * abajo.x + (hombro.y - H.y) * abajo.y + cm.alturaUnion * marco.anchoHombros;
    const fraccionUnion = bajadaSisa > 0 ? limitar(bajadaUnion / bajadaSisa, cm.fraccionUnionMin, 1) : 1;
    const S = mezclarPunto(H, A, fraccionUnion);
    // Normal a la unión hacia el lado de la manga (para el escorzo).
    const largoUnion = Math.hypot(S.x - H.x, S.y - H.y) || 1;
    let normalX = -(S.y - H.y) / largoUnion;
    let normalY = (S.x - H.x) / largoUnion;
    const puntaManga = punto(ultima, 0);
    if (normalX * (puntaManga.x - H.x) + normalY * (puntaManga.y - H.y) < 0) {
      normalX = -normalX;
      normalY = -normalY;
    }

    // 2. Pesos. Como en Clemont, el peso crece A LO LARGO de la manga (fila
    //    t): cada fila gira entera (sin cizalla entre columnas) y desde
    //    zonaFlexion la manga es una pieza rígida; la flexión queda junto
    //    a la unión. Además, el tramo libre de la sisa (por debajo de S) se
    //    suelta poco a poco y en la axila se mueve con la manga: la esquina
    //    del puño, pegada a la axila en la foto, no se estira.
    const centroPuno = Math.floor(C / 2);
    const iPuno = ultima * C + centroPuno;
    const puno = punto(ultima, centroPuno);
    const reposoX = new Float64Array(cantidad);
    const reposoY = new Float64Array(cantidad);
    const peso = new Float64Array(cantidad);
    // Peso del giro por encima de giroMezcla: la misma regla con una zona de
    // flexión más corta (zonaFlexionAlta), así el doblez extra queda junto
    // al hombro y la manga sube recta con el brazo (sin codo).
    const pesoAlto = new Float64Array(cantidad);
    const zonaAlta = cm.zonaFlexionAlta ?? cm.zonaFlexion;
    for (let i = 0; i < cantidad; i += 1) {
      const n = inicio + i;
      reposoX[i] = salida[3 * n];
      reposoY[i] = salida[3 * n + 1];
      const k = Math.floor(i / C);
      const a = (i % C) / (C - 1);
      const pesoFila = k === 0 ? 0 : suave(limitar(filasT[k] / cm.zonaFlexion, 0, 1));
      const pesoLibre = a <= fraccionUnion ? 0 : suave(limitar((a - fraccionUnion) / (1 - fraccionUnion), 0, 1));
      peso[i] = 1 - (1 - pesoFila) * (1 - pesoLibre);
      const pesoFilaAlta = k === 0 ? 0 : suave(limitar(filasT[k] / zonaAlta, 0, 1));
      pesoAlto[i] = 1 - (1 - pesoFilaAlta) * (1 - pesoLibre);
    }

    // 3. Objetivo (regla de Clemont, código propio): el centro del puño
    //    (peso 1) sobre la recta del brazo que sale de la articulación del
    //    hombro, a su distancia (con el escorzo) del pivote.
    //    Pivote: el hombro de la costura, junto a la articulación del brazo,
    //    al separar el brazo (con el pivote en el centro de la unión, la tela
    //    de lo alto del hombro se aplastaba). Al acercarlo al cuerpo, un punto
    //    de la unión más bajo (pivoteHaciaDentro): la manga, ancha y pegada
    //    al costado, se pliega menos y sigue mejor al brazo relajado.
    const { angulo: anguloBrazo, escorzo } = estadoBrazoClasica(brazo, hombro, marco, afuera, config);
    const reposo = config.brazos.anguloReposo;
    const desvanecer = limitar(1 - Math.abs(anguloBrazo - reposo) / cm.transicionReposo, 0, 1);
    const giroHacia = (pivote) => {
      const acortePuno = Math.max(0, (puno.x - H.x) * normalX + (puno.y - H.y) * normalY) * (1 - escorzo);
      const radio = Math.hypot(puno.x - normalX * acortePuno - pivote.x, puno.y - normalY * acortePuno - pivote.y);
      const anguloPuno = anguloEnMarco({ x: puno.x - pivote.x, y: puno.y - pivote.y }, abajo, afuera);
      const objetivo = (angulo) => {
        const r = angulo / GRADOS;
        const dx = abajo.x * Math.cos(r) + afuera.x * Math.sin(r);
        const dy = abajo.y * Math.cos(r) + afuera.y * Math.sin(r);
        const wx = hombro.x - pivote.x;
        const wy = hombro.y - pivote.y;
        const b = wx * dx + wy * dy;
        const discriminante = b * b - (wx * wx + wy * wy) + radio * radio;
        if (discriminante >= 0) {
          const s = -b + Math.sqrt(discriminante);
          if (s > 0) return anguloEnMarco({ x: wx + s * dx, y: wy + s * dy }, abajo, afuera);
        }
        return angulo; // sin solución: paralela al brazo
      };
      // En reposo la foto ya cuelga algo separada del brazo: esa diferencia
      // se conserva en la pose de reposo (apariencia actual) y se desvanece
      // en los primeros transicionReposo grados de movimiento.
      const desfaseReposo = normalizarAngulo(objetivo(reposo) - anguloPuno);
      // Continuo cerca de media vuelta: se toma el valor más próximo al giro
      // del propio brazo (no la vía corta, que salta de +180° a −180°).
      const aproximado = anguloBrazo - reposo;
      return aproximado + normalizarAngulo(objetivo(anguloBrazo) - anguloPuno - aproximado) - desfaseReposo * desvanecer;
    };
    let pivote = H;
    let giroDeseado = giroHacia(pivote);
    if (giroDeseado < 0 && cm.pivoteHaciaDentro > 0) {
      // Brazo hacia el cuerpo.
      pivote = mezclarPunto(H, S, cm.pivoteHaciaDentro);
      giroDeseado = giroHacia(pivote);
    }
    giroDeseado = limitar(giroDeseado, -GIRO_MAXIMO, GIRO_MAXIMO);

    // 4. Aplicación, en dos tramos.
    //    a) Hasta giroMezcla: cada vértice se mezcla (según su peso) entre su
    //       sitio en reposo y su sitio con la manga girada como una pieza
    //       alrededor del pivote. Escorzo: la manga girada se acorta por la
    //       normal a la unión (el borde libre de la sisa, sobre la misma
    //       recta, no se mueve; así no se pliega la axila).
    //    b) El resto del giro (brazo por encima de la cabeza) se aplica como
    //       ROTACIÓN de cada vértice, proporcional a pesoAlto, alrededor del
    //       mismo pivote. Mezclar posiciones con giros cercanos a media
    //       vuelta hace pasar la tela por el pivote y la aplasta (la manga
    //       dejaba de seguir al brazo desde ≈ 160°); rotar no la aplasta.
    const giroMezcla = cm.giroMezcla ?? Infinity;
    const aplicar = (giroTotal) => {
      const giro = limitar(giroTotal, -giroMezcla, giroMezcla);
      const resto = giroTotal - giro;
      const radianes = giro / GRADOS;
      const c = Math.cos(radianes);
      const s = Math.sin(radianes);
      for (let i = 0; i < cantidad; i += 1) {
        const w = peso[i];
        const n = inicio + i;
        if (w === 0) {
          salida[3 * n] = reposoX[i];
          salida[3 * n + 1] = reposoY[i];
          continue;
        }
        const acorte = Math.max(0, (reposoX[i] - H.x) * normalX + (reposoY[i] - H.y) * normalY) * (1 - escorzo);
        const rx = reposoX[i] - normalX * acorte - pivote.x;
        const ry = reposoY[i] - normalY * acorte - pivote.y;
        const al = rx * abajo.x + ry * abajo.y;
        const fu = rx * afuera.x + ry * afuera.y;
        const nuevoLargo = al * c - fu * s;
        const nuevoFuera = al * s + fu * c;
        const giradoX = pivote.x + abajo.x * nuevoLargo + afuera.x * nuevoFuera;
        const giradoY = pivote.y + abajo.y * nuevoLargo + afuera.y * nuevoFuera;
        let x = reposoX[i] + (giradoX - reposoX[i]) * w;
        let y = reposoY[i] + (giradoY - reposoY[i]) * w;
        if (resto !== 0) {
          const extra = (resto * pesoAlto[i]) / GRADOS;
          const ce = Math.cos(extra);
          const se = Math.sin(extra);
          const dx = x - pivote.x;
          const dy = y - pivote.y;
          const al2 = dx * abajo.x + dy * abajo.y;
          const fu2 = dx * afuera.x + dy * afuera.y;
          const largo2 = al2 * ce - fu2 * se;
          const fuera2 = al2 * se + fu2 * ce;
          x = pivote.x + abajo.x * largo2 + afuera.x * fuera2;
          y = pivote.y + abajo.y * largo2 + afuera.y * fuera2;
        }
        salida[3 * n] = x;
        salida[3 * n + 1] = y;
      }
    };

    // 5. Seguridad: la tela PLEGADA (triángulos invertidos o aplastados por
    //    debajo de areaMinima de su área en reposo) no puede superar
    //    pliegueMax del área de la manga. Si la supera, se reduce el giro
    //    (barrido descendente en pasos de pasoRecorte: la tela plegada no
    //    crece siempre con el giro, y una búsqueda binaria podía quedarse
    //    con un giro mucho menor del posible), afinado después dentro del
    //    último paso. Solo la franja de flexión puede plegarse (el resto
    //    de la manga se mueve como una pieza); en la práctica ocurre con el
    //    brazo pegado al cuerpo: un pequeño pliegue bajo la axila, como la
    //    tela real (Clemont, sin límite, pliega el 5–13 % de su manga).
    //    Se excluye la fila de solape (franja de ≈ 3 % de la sisa que en
    //    reposo tapa la costura): en el tramo libre se separa con la manga y
    //    junto a S puede invertirse sin que se vea un pliegue de la tela.
    const triangulos = trianguloDeRegion(topologia, region);
    const areaReposo = new Float64Array(triangulos.length / 3);
    for (let j = 0; j < areaReposo.length; j += 1) {
      const [a, b, c] = [triangulos[3 * j], triangulos[3 * j + 1], triangulos[3 * j + 2]];
      if (a - inicio < C || b - inicio < C || c - inicio < C) continue; // fila de solape: areaReposo 0
      areaReposo[j] = areaDe(salida[3 * a], salida[3 * a + 1], salida[3 * b], salida[3 * b + 1], salida[3 * c], salida[3 * c + 1]);
    }
    let areaTotal = 0;
    for (let j = 0; j < areaReposo.length; j += 1) areaTotal += Math.abs(areaReposo[j]);
    const areaPlegada = () => {
      let plegada = 0;
      for (let j = 0; j < areaReposo.length; j += 1) {
        if (Math.abs(areaReposo[j]) < 1e-6) continue; // degenerado en reposo o solape
        const [a, b, c] = [triangulos[3 * j], triangulos[3 * j + 1], triangulos[3 * j + 2]];
        const area = areaDe(salida[3 * a], salida[3 * a + 1], salida[3 * b], salida[3 * b + 1], salida[3 * c], salida[3 * c + 1]);
        if (!(area / areaReposo[j] >= areaMinima)) plegada += Math.abs(areaReposo[j]);
      }
      return areaTotal > 0 ? plegada / areaTotal : 0;
    };
    const sinPliegues = () => areaPlegada() <= pliegueMax;
    let fraccion = 1;
    aplicar(giroDeseado);
    if (!sinPliegues()) {
      const paso = cm.pasoRecorte ?? 0.02;
      fraccion = 0;
      for (let intento = 1 - paso; intento > 1e-9; intento -= paso) {
        aplicar(giroDeseado * intento);
        if (sinPliegues()) {
          fraccion = intento;
          break;
        }
      }
      // Afinado dentro del último paso (bisección local).
      let bajo = fraccion;
      let alto = Math.min(1, fraccion + paso);
      for (let iteracion = 0; iteracion < 10; iteracion += 1) {
        const medio = (bajo + alto) / 2;
        aplicar(giroDeseado * medio);
        if (sinPliegues()) bajo = medio;
        else alto = medio;
      }
      fraccion = bajo;
      aplicar(giroDeseado * fraccion);
    }
    if (diagnostico) {
      diagnostico[nombre] = {
        giro: giroDeseado * fraccion,
        giroDeseado,
        fraccion,
        recortado: fraccion < 1,
        anguloBrazo,
        escorzo,
        fraccionUnion,
        plegada: areaPlegada(),
        union: { hombro: H, s: S },
        puno: { x: salida[3 * (inicio + iPuno)], y: salida[3 * (inicio + iPuno) + 1] },
      };
    }
  };
  articularManga(regiones.mangaIzq, brazos?.izq, marco.hombroIzq, marco.afueraIzq, "izq");
  articularManga(regiones.mangaDer, brazos?.der, marco.hombroDer, marco.afueraDer, "der");

  for (let n = 0; n < total * 3; n += 1) {
    if (!Number.isFinite(salida[n])) return false;
  }
  return true;
}

/**
 * Deformador de la camiseta clásica: misma interfaz que
 * crearDeformadorCamiseta (topologia, posiciones, sombras, marco,
 * actualizar, reiniciar, establecerAbdomen, abdomen), para que la capa lo
 * use igual. `diagnostico` guarda el giro de cada manga del último cuadro.
 */
export function crearDeformadorCamisetaClasica(anclajes, config = CONFIG_CAMISETA_CLASICA) {
  const topologia = construirTopologiaCamisetaClasica(anclajes, config);
  const posiciones = new Float32Array(topologia.numVertices * 3);
  const sombreado = config.sombreado?.activo === true;
  const profundidad = new Float32Array(topologia.numVertices);
  const normales = new Float32Array(topologia.numVertices * 3);
  const sombras = new Float32Array(topologia.numVertices * 2);
  for (let n = 0; n < topologia.numVertices; n += 1) sombras[2 * n] = 1;
  const diagnostico = {};
  let escalasPrevias = null;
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
    diagnostico,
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
        abdomen: escalasPrevias === null ? abdomenObjetivo : limitar(abdomenObjetivo, abdomenActual - pasoAbdomen, abdomenActual + pasoAbdomen),
      };
      const valido = calcularPosicionesCamisetaClasica(topologia, marco, escalas, brazos, config, posiciones, profundidad, diagnostico);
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
