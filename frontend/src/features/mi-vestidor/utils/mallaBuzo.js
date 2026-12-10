import { CONFIG_BUZO } from "./configBuzo.js";
import { calcularMarcoCuerpo, calcularSombreado, construirTopologia, mapearPunto } from "./mallaCamiseta.js";

// Malla deformable del BUZO (manga larga) de MI VESTIDOR.
//
// Lógica pura: sin React, Three.js ni navegador. Misma salida que la malla
// de la camiseta (uvs, índices, posiciones en px del cuadro sin espejo y
// sombras por vértice), así el mismo renderizador la dibuja.
//
// Qué se REUTILIZA de mallaCamiseta.js (sin modificarlo; solo se llaman sus
// funciones exportadas con CONFIG_BUZO):
// - el CUERPO completo: rejilla, envoltura 2,5D, hombros, caderas, abdomen,
//   marco del cuerpo y sombreado;
// - la colocación de cada punto de la textura (mapearPunto).
// Qué es PROPIO del buzo:
// - la rejilla de cada manga sigue los CONTORNOS medidos en la foto (la
//   manga larga cuelga y su borde exterior es curvo: un cuadrilátero la
//   recortaría);
// - la manga se articula en DOS tramos: el brazo (raíz → codo) apunta al
//   codo detectado y el antebrazo (codo → puño) a la muñeca detectada. Sin
//   codo o sin muñeca, el tramo vuelve suavemente a la pose de reposo.

const esNumero = (v) => typeof v === "number" && Number.isFinite(v);
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
const mezclar = (a, b, t) => a + (b - a) * t;
const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const suave = (t) => t * t * (3 - 2 * t);
const GRADOS = 180 / Math.PI;

/** x de una polilínea (y creciente) a la altura y; fuera de rango, su extremo. */
export function xEnAltura(polilinea, y) {
  if (y <= polilinea[0].y) return polilinea[0].x;
  for (let i = 1; i < polilinea.length; i += 1) {
    const a = polilinea[i - 1];
    const b = polilinea[i];
    if (y <= b.y) return mezclar(a.x, b.x, (y - a.y) / (b.y - a.y || 1));
  }
  return polilinea[polilinea.length - 1].x;
}

/**
 * Parámetro t (a lo largo de la manga) de cada fila: una fila de solape
 * (t < 0), la copa de la manga (0 … tramoHombro) y el resto hasta el puño.
 */
export function parametrosFilasManga(cm) {
  const t = [-cm.solape];
  for (let k = 0; k <= cm.filasHombro; k += 1) t.push((cm.tramoHombro * k) / cm.filasHombro);
  const resto = cm.filas - 1 - cm.filasHombro;
  for (let k = 1; k <= resto; k += 1) t.push(mezclar(cm.tramoHombro, 1, k / resto));
  return t;
}

/**
 * Bordes (UV) de la fila t de una manga: { exterior, interior }.
 * El borde interior baja en línea recta de la axila al puño; el exterior
 * recorre la copa (hombro → altura de la fila tramoHombro) y desde ahí va a
 * la MISMA altura que el interior: las filas del brazo son horizontales en
 * la foto (perpendiculares a la manga colgada).
 */
export function bordesFilaManga(manga, t, cm) {
  const { raizSuperior: hombro, raizInferior: axila, puntaSuperior: pExt, puntaInferior: pInt } = manga;
  const tc = limitar(t, 0, 1);
  const yInt = mezclar(axila.y, pInt.y, tc);
  const yCopa = mezclar(axila.y, pInt.y, cm.tramoHombro);
  const yExt = tc < cm.tramoHombro ? mezclar(hombro.y, yCopa, tc / cm.tramoHombro) : mezclar(yCopa, pExt.y, (tc - cm.tramoHombro) / (1 - cm.tramoHombro));
  return {
    exterior: { x: xEnAltura(manga.contornoExterior, yExt), y: yExt },
    interior: { x: xEnAltura(manga.contornoInterior, yInt), y: yInt },
  };
}

/**
 * Topología del buzo: la del cuerpo de la camiseta (construirTopologia con
 * CONFIG_BUZO) y las mangas reconstruidas sobre los contornos de la foto.
 * Mismo número de vértices e índices que produciría la camiseta con la
 * misma densidad: el renderizador no cambia.
 */
// Signo del área (en UV) del triángulo que empieza en el índice i.
function signoTriangulo(uvs, indices, i) {
  const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
  const area = (uvs[2 * b] - uvs[2 * a]) * (uvs[2 * c + 1] - uvs[2 * a + 1]) - (uvs[2 * c] - uvs[2 * a]) * (uvs[2 * b + 1] - uvs[2 * a + 1]);
  return Math.sign(area);
}

/**
 * Da a los triángulos de cada manga el mismo sentido de giro que los del
 * cuerpo. Three.js dibuja un material transparente de doble cara en dos
 * pasadas (caras traseras y luego delanteras): con el giro contrario, la
 * manga se pintaría ANTES que el cuerpo y el torso taparía el antebrazo
 * cuando este cruza por delante (codo doblado). Solo cambia el orden de los
 * vértices de cada triángulo, no su forma ni sus UV.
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

export function construirTopologiaBuzo(anclajes, config = CONFIG_BUZO) {
  const topologia = construirTopologia(anclajes, config);
  const cm = config.manga;
  const filas = parametrosFilasManga(cm);
  if (filas.length !== cm.filas + 1) throw new Error("Configuración de la manga incoherente (filas).");
  const { ancho, alto } = anclajes.imagen;
  const { uvs, largoManga, regiones, textura } = topologia;

  const rehacerManga = (region, manga) => {
    // Solape: la fila t < 0 se desplaza desde la costura hacia el cuerpo,
    // perpendicular a la costura (en píxeles, para no deformarla).
    const sx = (manga.raizInferior.x - manga.raizSuperior.x) * ancho;
    const sy = (manga.raizInferior.y - manga.raizSuperior.y) * alto;
    const largoCostura = Math.hypot(sx, sy) || 1;
    let nx = -sy / largoCostura;
    let ny = sx / largoCostura;
    const haciaCentro = (textura.uCentro - manga.raizSuperior.x) * ancho;
    if (nx * haciaCentro < 0) {
      nx = -nx;
      ny = -ny;
    }
    filas.forEach((t, k) => {
      const { exterior, interior } = bordesFilaManga(manga, t, cm);
      const dx = t < 0 ? (nx * -t * largoCostura) / ancho : 0;
      const dy = t < 0 ? (ny * -t * largoCostura) / alto : 0;
      for (let m = 0; m <= cm.columnas; m += 1) {
        const a = m / cm.columnas;
        const n = region.inicio + k * (cm.columnas + 1) + m;
        uvs[2 * n] = mezclar(exterior.x, interior.x, a) + dx;
        uvs[2 * n + 1] = mezclar(exterior.y, interior.y, a) + dy;
        largoManga[n] = t;
      }
    });
    const codo = bordesFilaManga(manga, cm.codo, cm);
    region.codoUV = medio(codo.exterior, codo.interior);
    region.punoUV = medio(manga.puntaSuperior, manga.puntaInferior);
  };
  rehacerManga(regiones.mangaIzq, anclajes.izq.manga);
  rehacerManga(regiones.mangaDer, anclajes.der.manga);
  unificarGiro(topologia);
  topologia.tipo = "buzo";
  return topologia;
}

// Rotación (ángulo en radianes) y escala de un vector.
const girar = (x, y, angulo, escala) => {
  const c = Math.cos(angulo) * escala;
  const s = Math.sin(angulo) * escala;
  return { x: x * c - y * s, y: x * s + y * c };
};
// Ángulo con signo que lleva el vector a hasta el vector b.
const anguloEntre = (a, b) => Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y);
const restar = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const largo = (v) => Math.hypot(v.x, v.y);
const mezclarPunto = (a, b, t) => ({ x: mezclar(a.x, b.x, t), y: mezclar(a.y, b.y, t) });

/**
 * Codo de REPOSO: el punto del brazo en reposo (recta desde la articulación
 * del hombro con anguloReposo) a la distancia `distancia` del pivote de la
 * manga. Misma construcción que la manga de la camiseta.
 */
function codoReposo(pivote, hombro, marco, afuera, distancia, config) {
  const radianes = config.brazos.anguloReposo / GRADOS;
  const dir = {
    x: marco.abajo.x * Math.cos(radianes) + afuera.x * Math.sin(radianes),
    y: marco.abajo.y * Math.cos(radianes) + afuera.y * Math.sin(radianes),
  };
  const w = restar(hombro, pivote);
  const b = w.x * dir.x + w.y * dir.y;
  const discriminante = b * b - (w.x * w.x + w.y * w.y) + distancia * distancia;
  const s = discriminante >= 0 ? -b + Math.sqrt(discriminante) : -1;
  if (s > 0) return { x: hombro.x + dir.x * s, y: hombro.y + dir.y * s };
  return { x: pivote.x + dir.x * distancia, y: pivote.y + dir.y * distancia };
}

const normalizar = (v) => {
  const l = Math.hypot(v.x, v.y);
  return l > 1e-9 ? { x: v.x / l, y: v.y / l } : null;
};

/**
 * Esqueleto de un brazo: hombro (articulación) → codo → muñeca, con el codo
 * REDONDEADO por una curva de Bézier cuadrática que pasa por el codo, de radio
 * radio × min(brazo, antebrazo). null si un tramo es degenerado.
 */
export function crearEsqueleto(hombro, codo, muneca, radio) {
  const u1 = normalizar(restar(codo, hombro));
  const u2 = normalizar(restar(muneca, codo));
  if (!u1 || !u2) return null;
  const l1 = largo(restar(codo, hombro));
  const l2 = largo(restar(muneca, codo));
  return { hombro, codo, muneca, u1, u2, l1, l2, h: radio * Math.min(l1, l2) };
}

/** Punto y tangente del esqueleto a la distancia s del hombro (s > l1: antebrazo). */
export function puntoEsqueleto(e, s, punto, tangente) {
  const { hombro, codo, u1, u2, l1, h } = e;
  if (s <= l1 - h || h <= 0) {
    const d = Math.min(s, l1);
    punto.x = hombro.x + u1.x * d + (s > l1 ? u2.x * (s - l1) : 0);
    punto.y = hombro.y + u1.y * d + (s > l1 ? u2.y * (s - l1) : 0);
    tangente.x = s > l1 ? u2.x : u1.x;
    tangente.y = s > l1 ? u2.y : u1.y;
    return;
  }
  if (s >= l1 + h) {
    punto.x = codo.x + u2.x * (s - l1);
    punto.y = codo.y + u2.y * (s - l1);
    tangente.x = u2.x;
    tangente.y = u2.y;
    return;
  }
  const tau = (s - (l1 - h)) / (2 * h);
  const ax = codo.x - u1.x * h;
  const ay = codo.y - u1.y * h;
  const bx = codo.x + u2.x * h;
  const by = codo.y + u2.y * h;
  // Control elegido para que la curva PASE por el codo (τ = ½): el eje de
  // la manga sigue la articulación y la tela se redondea por fuera.
  const kx = 2 * codo.x - (ax + bx) / 2;
  const ky = 2 * codo.y - (ay + by) / 2;
  const q = 1 - tau;
  punto.x = q * q * ax + 2 * tau * q * kx + tau * tau * bx;
  punto.y = q * q * ay + 2 * tau * q * ky + tau * tau * by;
  const tx = q * (kx - ax) + tau * (bx - kx);
  const ty = q * (ky - ay) + tau * (by - ky);
  const lt = Math.hypot(tx, ty) || 1;
  tangente.x = tx / lt;
  tangente.y = ty / lt;
}

/**
 * Posiciones de todos los vértices del buzo.
 *
 * @param brazos  salida de crearSeguidorBrazosBuzo ({ izq, der } con codo,
 *                pesoCodo, muneca, pesoMuneca) o null (reposo).
 * @returns true si todas las posiciones son números finitos.
 */
export function calcularPosicionesBuzo(topologia, marco, escalas, brazos, config, salida, profundidad = null) {
  const p = { x: 0, y: 0, z: 0 };
  const { uvs, regiones } = topologia;
  const total = topologia.numVertices;
  // Como en la camiseta: las mangas no siguen caderas anchas ni abdomen.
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
  const colocar = (uv) => {
    const q = { x: 0, y: 0 };
    mapearPunto(uv.x, uv.y, marco, escalasMangas, topologia, config, q);
    return q;
  };

  const C = cm.columnas + 1;
  const filasT = parametrosFilasManga(cm);
  const centroFila = (region, k) => {
    // Media de los vértices de la fila en la pose de REPOSO (ya en salida).
    let x = 0;
    let y = 0;
    for (let m = 0; m < C; m += 1) {
      const n = region.inicio + k * C + m;
      x += salida[3 * n];
      y += salida[3 * n + 1];
    }
    return { x: x / C, y: y / C };
  };

  const articularManga = (region, brazo, hombro, afuera) => {
    // Esqueleto de REPOSO (foto): articulación del hombro → codo y puño de
    // la manga colocados con el cuerpo.
    const codo0 = colocar(region.codoUV);
    const puno0 = colocar(region.punoUV);
    const reposo = crearEsqueleto(hombro, codo0, puno0, cm.radioCodo);
    if (!reposo) return;

    // Esqueleto de la POSE: codo detectado (o el de reposo) y muñeca
    // detectada (o el antebrazo sigue al brazo sin doblarse).
    let codo = codoReposo(hombro, hombro, marco, afuera, reposo.l1, config);
    if (brazo?.codo && brazo.pesoCodo > 0) codo = mezclarPunto(codo, brazo.codo, limitar(brazo.pesoCodo, 0, 1));
    const vBrazo = restar(codo, hombro);
    const l1 = reposo.l1 * limitar(largo(vBrazo) / reposo.l1, cm.escalaMin, cm.escalaMax);
    const u1 = normalizar(vBrazo) ?? reposo.u1;
    codo = { x: hombro.x + u1.x * l1, y: hombro.y + u1.y * l1 };
    const giroBrazo = anguloEntre(reposo.u1, u1);
    const antebrazo0 = girar(reposo.u2.x, reposo.u2.y, giroBrazo, 1);
    let muneca = { x: codo.x + antebrazo0.x * reposo.l2 * (l1 / reposo.l1), y: codo.y + antebrazo0.y * reposo.l2 * (l1 / reposo.l1) };
    if (brazo?.muneca && brazo.pesoMuneca > 0) muneca = mezclarPunto(muneca, brazo.muneca, limitar(brazo.pesoMuneca, 0, 1));
    const vAnte = restar(muneca, codo);
    const flexionMax = cm.flexionMax / GRADOS;
    const flexion = limitar(anguloEntre(u1, vAnte), -flexionMax, flexionMax);
    const l2 = reposo.l2 * limitar(largo(vAnte) / reposo.l2, cm.escalaMin, cm.escalaMax);
    const u2 = girar(u1.x, u1.y, flexion, 1);
    muneca = { x: codo.x + u2.x * l2, y: codo.y + u2.y * l2 };
    const pose = crearEsqueleto(hombro, codo, muneca, cm.radioCodo);
    if (!pose) return;
    const giroCopa = anguloEntre(reposo.u1, pose.u1);
    // Con el brazo muy elevado la copa sigue antes al brazo (si no, colgaría
    // de la costura como una solapa junto al torso).
    const ze = cm.copaElevada;
    const elevacion = ze ? suave(limitar((Math.abs(giroCopa) * GRADOS - ze.desde) / (ze.hasta - ze.desde), 0, 1)) : 0;
    const zona = cm.zonaRaiz * (1 - (1 - (ze?.factor ?? 1)) * elevacion);
    // Axila: la costura de debajo del brazo sigue unida al costado del
    // torso. La columna interior pasa del costado al brazo en una zona más
    // larga (zonaAxila) y las intermedias la interpolan: la tela cubre el
    // triángulo entre la sisa y el brazo en lugar de girar con él.
    const za = cm.zonaAxila;
    // Separación del brazo (0 en reposo → 1 desde `za.anclaje.hasta` grados):
    // la tela de la axila se ancla a la COSTURA de la sisa (fila t = 0) en vez
    // de a la manga colgante, que queda por debajo de la axila.
    const an = za?.anclaje;
    const separacion = an ? suave(limitar((Math.abs(giroCopa) * GRADOS - an.desde) / (an.hasta - an.desde), 0, 1)) : 0;
    const kCostura = filasT.indexOf(0);
    const costura = [];
    for (let m = 0; m < C; m += 1) {
      const n = region.inicio + kCostura * C + m;
      costura.push({ x: salida[3 * n], y: salida[3 * n + 1] });
    }
    const pesoColumna = (m) => Math.pow(m / cm.columnas, za?.curva ?? 2);
    const zonaColumna = (m) => {
      if (!(za?.largo > 0)) return zona;
      const f = pesoColumna(m);
      return mezclar(zona, za.largo * (1 - (1 - (za.factorElevado ?? 1)) * elevacion), f);
    };

    // Cada FILA se sitúa en el esqueleto por su centro (en reposo) y cada
    // vértice conserva su desplazamiento local (a lo largo / a lo ancho):
    // la manga se curva con el brazo, el puño queda perpendicular al
    // antebrazo y el ancho es el de la foto. La copa (t < zonaRaiz) pasa
    // gradualmente de la costura (pegada al torso) al brazo.
    const pr = { x: 0, y: 0 };
    const tr = { x: 0, y: 0 };
    const pp = { x: 0, y: 0 };
    const tp = { x: 0, y: 0 };
    const mc = cm.mezclaCodo;
    const zc = mc ? mc.ancho * Math.min(reposo.l1, reposo.l2) : 0;
    const n1r = { x: -reposo.u1.y, y: reposo.u1.x };
    const n2r = { x: -reposo.u2.y, y: reposo.u2.x };
    const n1p = { x: -pose.u1.y, y: pose.u1.x };
    const n2p = { x: -pose.u2.y, y: pose.u2.x };
    const k1 = pose.l1 / reposo.l1;
    const k2 = pose.l2 / reposo.l2;
    // Giro de cada hueso (reposo → pose) y lado cóncavo del codo.
    const alfa1 = anguloEntre(reposo.u1, pose.u1);
    // Desenrollado respecto al brazo: con el codo muy doblado el antebrazo
    // puede girar más de 180° desde el reposo y la interpolación tomaría el
    // camino largo.
    const alfa2 = alfa1 + anguloEntre(girar(reposo.u2.x, reposo.u2.y, alfa1, 1), pose.u2);
    const signoConcavo = Math.sign(Math.sin(anguloEntre(pose.u1, pose.u2) - anguloEntre(reposo.u1, reposo.u2))) || 1;
    for (let k = 0; k < filasT.length; k += 1) {
      const t = filasT[k];
      const c = centroFila(region, k);
      const s = t < cm.codo
        ? (c.x - hombro.x) * reposo.u1.x + (c.y - hombro.y) * reposo.u1.y
        : reposo.l1 + (c.x - codo0.x) * reposo.u2.x + (c.y - codo0.y) * reposo.u2.y;
      const sPose = s <= reposo.l1 ? (s * pose.l1) / reposo.l1 : pose.l1 + ((s - reposo.l1) * pose.l2) / reposo.l2;
      puntoEsqueleto(reposo, s, pr, tr);
      puntoEsqueleto(pose, sPose, pp, tp);
      const n0 = region.inicio + k * C;
      const anchoFila = Math.max(1, Math.hypot(salida[3 * n0] - salida[3 * (n0 + C - 1)], salida[3 * n0 + 1] - salida[3 * (n0 + C - 1) + 1]) / 2);
      for (let m = 0; m < C; m += 1) {
        const n = region.inicio + k * C + m;
        const dx = salida[3 * n] - pr.x;
        const dy = salida[3 * n + 1] - pr.y;
        const a = dx * tr.x + dy * tr.y; // a lo largo
        const b = -dx * tr.y + dy * tr.x; // a lo ancho (normal = (−t.y, t.x))
        let x = pp.x + a * tp.x - b * tp.y;
        let y = pp.y + a * tp.y + b * tp.x;
        if (zc > 0 && Math.abs(s - reposo.l1) < zc) {
          // Codo: mezcla suave de los marcos del brazo y del antebrazo (cada
          // vértice, rígido con cada hueso). El exterior forma un arco y el
          // interior se recoge sin cruzarse.
          const rx = salida[3 * n] - hombro.x;
          const ry = salida[3 * n + 1] - hombro.y;
          const a1 = rx * reposo.u1.x + ry * reposo.u1.y;
          const b1 = rx * n1r.x + ry * n1r.y;
          const qx = salida[3 * n] - reposo.codo.x;
          const qy = salida[3 * n + 1] - reposo.codo.y;
          const a2 = qx * reposo.u2.x + qy * reposo.u2.y;
          const b2 = qx * n2r.x + qy * n2r.y;
          const x1 = hombro.x + pose.u1.x * a1 * k1 + n1p.x * b1;
          const y1 = hombro.y + pose.u1.y * a1 * k1 + n1p.y * b1;
          const x2 = pose.codo.x + pose.u2.x * a2 * k2 + n2p.x * b2;
          const y2 = pose.codo.y + pose.u2.y * a2 * k2 + n2p.y * b2;
          const wc = suave(limitar((s - (reposo.l1 - zc)) / (2 * zc), 0, 1));
          // Exterior (convexo): giro alrededor de la articulación con ángulo
          // interpolado; conserva el radio y la manga no se separa del codo.
          const vx = salida[3 * n] - reposo.codo.x;
          const vy = salida[3 * n + 1] - reposo.codo.y;
          const g = girar(vx, vy, mezclar(alfa1, alfa2, wc), mezclar(k1, k2, wc));
          const xr = pose.codo.x + g.x;
          const yr = pose.codo.y + g.y;
          // Interior (cóncavo): mezcla de los dos marcos; la tela se recoge.
          const xl = mezclar(x1, x2, wc);
          const yl = mezclar(y1, y2, wc);
          const lado = suave(limitar(0.5 + (signoConcavo * b1) / (2 * (mc.transicion ?? 0.5) * anchoFila), 0, 1));
          x = mezclar(xr, xl, lado);
          y = mezclar(yr, yl, lado);
        }
        const w = suave(limitar(t / zonaColumna(m), 0, 1));
        // Origen de la transición: la manga en reposo o, con el brazo
        // separado, la costura de la sisa (columnas de la axila).
        const ancla = separacion * pesoColumna(m) * (t > 0 ? 1 : 0);
        const ox = mezclar(salida[3 * n], costura[m].x, ancla);
        const oy = mezclar(salida[3 * n + 1], costura[m].y, ancla);
        salida[3 * n] = mezclar(ox, x, w);
        salida[3 * n + 1] = mezclar(oy, y, w);
      }
    }
  };
  articularManga(regiones.mangaIzq, brazos?.izq, marco.hombroIzq, marco.afueraIzq);
  articularManga(regiones.mangaDer, brazos?.der, marco.hombroDer, marco.afueraDer);

  for (let n = 0; n < total * 3; n += 1) {
    if (!Number.isFinite(salida[n])) return false;
  }
  return true;
}

/**
 * Deformador del buzo: misma interfaz que crearDeformadorCamiseta
 * (topologia, posiciones, sombras, marco, actualizar, reiniciar,
 * establecerAbdomen, abdomen), para que la capa lo use igual.
 */
export function crearDeformadorBuzo(anclajes, config = CONFIG_BUZO) {
  const topologia = construirTopologiaBuzo(anclajes, config);
  const posiciones = new Float32Array(topologia.numVertices * 3);
  const sombreado = config.sombreado?.activo === true;
  const profundidad = new Float32Array(topologia.numVertices);
  const normales = new Float32Array(topologia.numVertices * 3);
  const sombras = new Float32Array(topologia.numVertices * 2);
  for (let n = 0; n < topologia.numVertices; n += 1) sombras[2 * n] = 1;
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
      const valido = calcularPosicionesBuzo(topologia, marco, escalas, brazos, config, posiciones, profundidad);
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
