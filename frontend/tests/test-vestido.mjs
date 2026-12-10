// Pruebas del VESTIDO de MI VESTIDOR (Vestido casual, producto 236; etapa K2).
// Lógica pura: sin navegador, cámara ni red. Solo leen archivos.
// Se ejecutan con: node tests/test-vestido.mjs
//
// Secciones (en el orden de K2):
//   1. Tipo y anclajes de los tres colores.
//   2. Geometría propia (malla, proporciones, tirantes, falda proporcional).
//   3. Seguimiento del vestido (rodillas, falda con rodillas, brazos arriba).
//   4. Máscara propia de brazos y manos (tirantes protegidos).
//   5. Renderizador (compartido + pasada de máscara) y capa del vestido.
//   6. Producto 236 integrado: carga real de los tres colores.

import { readFileSync } from 'node:fs'
import { TIPOS_PRENDA, TIPOS_PRENDA_ADICIONALES, TODOS_LOS_TIPOS_PRENDA, obtenerTipoPrenda, obtenerTipoPorCategoria, leerPuntosAjuste } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { TIPO_VESTIDO } from '../src/features/mi-vestidor/tipos/vestido/definicion.js'
import { normalizarAnclajesVestido, ErrorAnclajes } from '../src/features/mi-vestidor/utils/anclajesVestido.js'
import { ErrorAnclajes as ErrorAnclajesCamiseta } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { CONFIG_VESTIDO } from '../src/features/mi-vestidor/utils/configVestido.js'
import {
  construirTopologiaVestido, xEnContorno, calcularMarcoVestido, calcularEscalasVestido, calcularPosicionesVestido, crearDeformadorVestido, elevacionBrazos,
  perfilVerticalVestido, crearMapeoVestido, calcularFaldaVestido, REFERENCIA_INFERIOR,
} from '../src/features/mi-vestidor/utils/mallaVestido.js'
import { crearSeguidorVestido, crearSeguidorRodillas, rodillaFiable, MODO_RODILLAS } from '../src/features/mi-vestidor/utils/seguimientoVestido.js'
import { crearMascaraBrazosVestido, coberturaMascara } from '../src/features/mi-vestidor/utils/mascaraBrazosVestido.js'
import { CustomBlending, DoubleSide, OneMinusSrcAlphaFactor, ZeroFactor } from 'three'
import { CAPAS_POR_TIPO, crearCapaPrenda } from '../src/features/mi-vestidor/render/capaPrenda.js'
import { crearCapaVestido, leerCalibracionURL, crearConfigCalibrable, PARAMETROS_CALIBRACION } from '../src/features/mi-vestidor/render/capaVestido.js'
import { crearCapaCamiseta, ESTADO_CAPA } from '../src/features/mi-vestidor/render/capaCamiseta.js'
import { crearCapaBuzo } from '../src/features/mi-vestidor/render/capaBuzo.js'
import { crearCapaCamisetaClasica } from '../src/features/mi-vestidor/render/capaCamisetaClasica.js'
import { crearRenderizadorCamiseta as crearRenderizadorVestido, cargarTexturaCamiseta as cargarTexturaVestido } from '../src/features/mi-vestidor/render/renderizadorVestido.js'
import { cargarTexturaCamiseta } from '../src/features/mi-vestidor/render/renderizadorThree.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) => comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const cerca = (nombre, actual, esperado, tolerancia) =>
  comprobar(nombre, Math.abs(actual - esperado) <= tolerancia, `actual=${actual?.toFixed?.(2)} esperado=${esperado}±${tolerancia}`)
const rechaza = (nombre, fn, texto = '') => {
  try {
    fn()
    comprobar(nombre, false, 'no lanzó')
  } catch (error) {
    comprobar(nombre, error instanceof ErrorAnclajes && error.message.includes(texto), error.message)
  }
}

const COLORES = ['cafe', 'negro', 'gris']
const leerJson = (c) => JSON.parse(readFileSync(new URL(`../public/mi-vestidor/prendas/anclajes-vestido-casual-${c}.json`, import.meta.url), 'utf8'))
const JSONS = Object.fromEntries(COLORES.map((c) => [c, leerJson(c)]))

// ===========================================================================
console.log('\n--- 1. Tipo «vestido» y anclajes de los tres colores ---')
// ===========================================================================
igual('registrado por id', obtenerTipoPrenda('vestido'), TIPO_VESTIDO)
igual('registrado por categoría «vestidos»', obtenerTipoPorCategoria('vestidos'), TIPO_VESTIDO)
igual('la categoría camisetas sigue en «camiseta»', obtenerTipoPorCategoria('camisetas')?.id, 'camiseta')
igual('ErrorAnclajes es la clase de la camiseta (la capa usa instanceof)', ErrorAnclajes, ErrorAnclajesCamiseta)
// Registro en dos listas: el vestido es un tipo ADICIONAL (la lista de
// tipos originales la fijan las pruebas protegidas de Karl y Coach).
comprobar('vestido en TIPOS_PRENDA_ADICIONALES y no en TIPOS_PRENDA', TIPOS_PRENDA_ADICIONALES.includes(TIPO_VESTIDO) && !TIPOS_PRENDA.includes(TIPO_VESTIDO))
// 5 tipos desde el pantalón jogger (producto 237), también adicional.
igual('registro completo: 5 tipos', TODOS_LOS_TIPOS_PRENDA.length, 5)
igual('registro completo: ids únicos', new Set(TODOS_LOS_TIPOS_PRENDA.map((t) => t.id)).size, 5)
// «camisetas» la comparten camiseta y camiseta clásica (se resuelve a la
// primera); el resto de categorías no se repite. «vestidos» es solo del vestido.
igual('solo el vestido usa la categoría «vestidos»', TODOS_LOS_TIPOS_PRENDA.filter((t) => t.categoriaCatalogo === 'vestidos').length, 1)

// Valores medidos en K1 (INFORME-K1.md), en px de la foto de 1024×1536.
const K1 = {
  cafe: { color: 'Cafe', axila: 547, cintura: 466, bajo: 680 },
  negro: { color: 'Negro', axila: 551, cintura: 469, bajo: 664 },
  gris: { color: 'Gris', axila: 541, cintura: 463, bajo: 667 },
}
const N = {}
for (const c of COLORES) {
  const json = JSONS[c]
  igual(`${c}: idProducto 236`, json.idProducto, 236)
  igual(`${c}: color exacto`, json.color, K1[c].color)
  igual(`${c}: tipo vestido (sin marca de propuesta)`, json.tipo === 'vestido' && !('estadoTipo' in json), true)
  igual(`${c}: recurso propio`, json.recurso, `vestido-casual-${c}.webp`)
  igual(`${c}: frente propio`, json.frente.recurso, `vestido-casual-${c}-frente.webp`)
  let n = null
  try {
    n = normalizarAnclajesVestido(json)
  } catch (error) {
    comprobar(`${c}: anclajes válidos`, false, error.message)
    continue
  }
  N[c] = n
  comprobar(`${c}: anclajes válidos`, true)
  comprobar(`${c}: resultado inmutable`, Object.isFrozen(n) && Object.isFrozen(n.niveles) && Object.isFrozen(n.contornos.izquierda))
  igual(`${c}: imagen 1024×1536`, `${n.imagen.ancho}×${n.imagen.alto}`, '1024×1536')
  cerca(`${c}: ancho en axilas`, n.anchos.axila, K1[c].axila, 1.5)
  cerca(`${c}: ancho en cintura`, n.anchos.cintura, K1[c].cintura, 1.5)
  cerca(`${c}: ancho del bajo`, n.anchos.bajo, K1[c].bajo, 1.5)
  comprobar(`${c}: cintura/axilas ≈ 0,85`, Math.abs(n.anchos.cintura / n.anchos.axila - 0.852) < 0.01, (n.anchos.cintura / n.anchos.axila).toFixed(3))
  comprobar(`${c}: eje central cerca del centro de la imagen`, Math.abs(n.eje - 512) < 12, n.eje.toFixed(1))
  comprobar(`${c}: contornos de arriba a abajo`, n.contornos.izquierda[0].y < n.contornos.izquierda.at(-1).y && n.contornos.derecha[0].y < n.contornos.derecha.at(-1).y)
  comprobar(`${c}: caja dentro de la imagen`, n.caja.x0 > 0 && n.caja.x1 < 1024 && n.caja.y0 > 0 && n.caja.y1 < 1536)
  const puntos = leerPuntosAjuste(TIPO_VESTIDO, json)
  igual(`${c}: se leen los ${TIPO_VESTIDO.puntos.length} puntos de ajuste`, Object.keys(puntos).length, TIPO_VESTIDO.puntos.length)
}
// Cada color conserva SU foto: el gris es otra toma (tirantes más juntos,
// escote más profundo) y no se iguala a los demás.
if (N.cafe && N.gris && N.negro) {
  comprobar('gris: tirantes ≥ 4 % más juntos que café', N.gris.anchos.tirantes < N.cafe.anchos.tirantes * 0.96, `${N.gris.anchos.tirantes.toFixed(1)} / ${N.cafe.anchos.tirantes.toFixed(1)}`)
  comprobar('gris: escote ≥ 10 px más profundo que café', N.gris.niveles.cuello - N.gris.niveles.tirantes > N.cafe.niveles.cuello - N.cafe.niveles.tirantes + 10)
  comprobar('café y negro: casi la misma toma (axilas ±6 px)', Math.abs(N.cafe.anchos.axila - N.negro.anchos.axila) <= 6)
}

// Rechazos.
const base = JSONS.cafe
const copia = (cambiar) => {
  const j = structuredClone(base)
  cambiar(j)
  return j
}
rechaza('no es objeto', () => normalizarAnclajesVestido(null))
rechaza('versión distinta', () => normalizarAnclajesVestido(copia((j) => (j.version = 2))), 'Versión')
rechaza('tipo camiseta', () => normalizarAnclajesVestido(copia((j) => (j.tipo = 'camiseta'))), 'vestido')
rechaza('imagen sin dimensiones', () => normalizarAnclajesVestido(copia((j) => delete j.imagen)), 'imagen')
rechaza('falta la cintura', () => normalizarAnclajesVestido(copia((j) => delete j.cuerpo.cinturaIzquierda)), 'cinturaIzquierda')
rechaza('punto fuera de 0..1', () => normalizarAnclajesVestido(copia((j) => (j.cuerpo.axilaDerecha.x = 1.2))), 'axilaDerecha')
rechaza('lados cruzados', () => normalizarAnclajesVestido(copia((j) => ([j.cuerpo.axilaIzquierda, j.cuerpo.axilaDerecha] = [j.cuerpo.axilaDerecha, j.cuerpo.axilaIzquierda]))), 'izquierda')
rechaza('cintura por encima de las axilas', () => normalizarAnclajesVestido(copia((j) => (j.cuerpo.cinturaIzquierda.y = j.cuerpo.cinturaDerecha.y = 0.2))), 'Orden vertical')
rechaza('sin tirantes', () => normalizarAnclajesVestido(copia((j) => delete j.tirantes)), 'tirantes')
rechaza('contorno que no llega a la axila', () => normalizarAnclajesVestido(copia((j) => (j.contornos.sisaIzquierda = j.contornos.sisaIzquierda.slice(0, -8)))), 'sisaIzquierda')
rechaza('costado demasiado corto', () => normalizarAnclajesVestido(copia((j) => (j.contornos.costadoDerecho = j.contornos.costadoDerecho.slice(0, 2)))), 'costadoDerecho')
rechaza('sin curva del frente', () => normalizarAnclajesVestido(copia((j) => delete j.frente.cuello)), 'frente.cuello')

// ===========================================================================
console.log('\n--- 2. Geometría propia del vestido ---')
// ===========================================================================
// Cuerpo sintético en un cuadro de 640×480 SIN espejo: el hombro IZQUIERDO
// de la persona (11) queda a la DERECHA de la imagen (x mayor).
const ANCHO = 640
const ALTO = 480
const GRADOS = 180 / Math.PI
function cuerpo({ S = 120, L = 160, caderas = 0.72, cx = 320, y0 = 90, inclinacion = 0, hombroIzqArriba = 0 } = {}) {
  // inclinacion: grados del eje del torso (giro alrededor del centro de caderas).
  const a = inclinacion / GRADOS
  const cc = { x: cx, y: y0 + L }
  const rot = (x, y) => ({ x: cc.x + (x - cc.x) * Math.cos(a) - (y - cc.y) * Math.sin(a), y: cc.y + (x - cc.x) * Math.sin(a) + (y - cc.y) * Math.cos(a) })
  const p = {
    hombroIzq: rot(cx + S / 2, y0 - hombroIzqArriba),
    hombroDer: rot(cx - S / 2, y0),
    caderaIzq: rot(cx + (S * caderas) / 2, y0 + L),
    caderaDer: rot(cx - (S * caderas) / 2, y0 + L),
  }
  const norm = (q) => ({ x: q.x / ANCHO, y: q.y / ALTO })
  return {
    S, L, cx, y0, p,
    medidas: { cuadro: { ancho: ANCHO, alto: ALTO }, posicion: Object.fromEntries(Object.entries(p).map(([k, q]) => [k, norm(q)])) },
  }
}
// Brazos (codos) a `angulo` grados del eje del torso (0 = abajo, 180 = arriba).
function brazos(c, angulo, peso = 1) {
  const largo = c.S * 0.9
  const lado = (h, s) => ({ codo: { x: h.x + s * Math.sin(angulo / GRADOS) * largo, y: h.y + Math.cos(angulo / GRADOS) * largo }, pesoCodo: peso, modo: 'codo' })
  return { izq: lado(c.p.hombroIzq, 1), der: lado(c.p.hombroDer, -1) }
}
// Coloca puntos concretos de la FOTO con la misma función de la malla
// (topología mínima con solo esos puntos).
function mapear(anclajes, puntosFoto, marco, escalas, estado = {}) {
  const topo = construirTopologiaVestido(anclajes)
  const foto = Float32Array.from(puntosFoto.flatMap((q) => [q.x, q.y]))
  const salida = new Float32Array(puntosFoto.length * 3)
  const ok = calcularPosicionesVestido({ ...topo, foto, numVertices: puntosFoto.length }, marco, escalas, estado, CONFIG_VESTIDO, salida)
  return ok ? puntosFoto.map((_, i) => ({ x: salida[3 * i], y: salida[3 * i + 1] })) : null
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const pxFoto = (n, q) => ({ x: q.x * n.imagen.ancho, y: q.y * n.imagen.alto })

const C0 = cuerpo()
const MARCO0 = calcularMarcoVestido(C0.medidas)
comprobar('marco del cuerpo válido', MARCO0 !== null && Math.abs(MARCO0.anchoHombros - 120) < 1e-6 && Math.abs(MARCO0.largoTorso - 160) < 1e-6)
igual('medidas sin cuadro → sin marco', calcularMarcoVestido({ posicion: C0.medidas.posicion }), null)
igual('medidas sin caderas → sin marco', calcularMarcoVestido({ ...C0.medidas, posicion: { ...C0.medidas.posicion, caderaIzq: null } }), null)

for (const c of COLORES) {
  const n = N[c]
  if (!n) continue
  // --- Topología
  const topo = construirTopologiaVestido(n)
  const nC = topo.columnas + 1
  igual(`${c}: vértices de la rejilla`, topo.numVertices, nC * (topo.filas + 1))
  comprobar(`${c}: UV dentro de 0..1`, topo.uvs.every((u) => u >= 0 && u <= 1))
  comprobar(`${c}: índices válidos (triángulos completos)`, topo.indices.length % 3 === 0 && topo.indices.every((i) => i < topo.numVertices))
  comprobar(`${c}: se descartan celdas fuera de la silueta, pero no la mayoría`, topo.celdas < topo.columnas * topo.filas && topo.celdas > 0.6 * topo.columnas * topo.filas, `${topo.celdas} de ${topo.columnas * topo.filas}`)
  const celdas = new Set()
  for (let i = 0; i < topo.indices.length; i += 6) celdas.add(topo.indices[i])
  const anchoCelda = (topo.caja.x1 - topo.caja.x0) / topo.columnas
  const altoCelda = (topo.caja.y1 - topo.caja.y0) / topo.filas
  const cubierto = (q) => {
    const col = Math.min(topo.columnas - 1, Math.floor((q.x - topo.caja.x0) / anchoCelda))
    const fil = Math.min(topo.filas - 1, Math.floor((q.y - topo.caja.y0) / altoCelda))
    return celdas.has(fil * nC + col)
  }
  const contorno = [...n.contornos.izquierda, ...n.contornos.derecha]
  comprobar(`${c}: todo el contorno (sisas, costados) cae en celdas de la malla`, contorno.every(cubierto), `${contorno.filter((q) => !cubierto(q)).length} sin cubrir`)
  comprobar(`${c}: tirantes, escote y bajo cubiertos`, ['tiranteIzquierdo', 'tiranteDerecho', 'cuelloCentro', 'dobladilloIzquierdo', 'dobladilloDerecho'].every((k) => cubierto(pxFoto(n, n.puntos[k]))))
  comprobar(`${c}: sombras en 0,8..1 y sin sombra en los tirantes`, topo.sombraBase.every((v, i) => (i % 2 ? v === 0 : v >= 0.8 && v <= 1)) &&
    Array.from({ length: topo.numVertices }, (_, i) => i).filter((i) => topo.foto[2 * i + 1] < n.niveles.tirantes + 40).every((i) => topo.sombraBase[2 * i] === 1))

  // --- Proporciones de la foto conservadas en el cuerpo
  const esc = calcularEscalasVestido(MARCO0, topo)
  comprobar(`${c}: escala de transición ky/kx dentro de sus límites`, esc.ky / esc.kx >= CONFIG_VESTIDO.cuerpo.transicionMin - 1e-9 && esc.ky / esc.kx <= CONFIG_VESTIDO.cuerpo.transicionMax + 1e-9, (esc.ky / esc.kx).toFixed(3))
  const P = n.puntos
  const claves = ['axilaIzquierda', 'axilaDerecha', 'cinturaIzquierda', 'cinturaDerecha', 'tiranteIzquierdo', 'tiranteDerecho', 'cuelloCentro', 'aperturaMaximaIzquierda', 'aperturaMaximaDerecha']
  const m = Object.fromEntries(claves.map((k, i) => [k, mapear(n, claves.map((q) => pxFoto(n, P[q])), MARCO0, esc)[i]]))
  const rFoto = n.anchos.cintura / n.anchos.axila
  const rCuerpo = dist(m.cinturaIzquierda, m.cinturaDerecha) / dist(m.axilaIzquierda, m.axilaDerecha)
  comprobar(`${c}: cintura/axilas igual que en su foto (±1 %)`, Math.abs(rCuerpo / rFoto - 1) < 0.01, `${rCuerpo.toFixed(3)} / ${rFoto.toFixed(3)}`)
  const rTirFoto = n.anchos.tirantes / n.anchos.axila
  const rTirCuerpo = dist(m.tiranteIzquierdo, m.tiranteDerecho) / dist(m.axilaIzquierda, m.axilaDerecha)
  comprobar(`${c}: separación de tirantes/axilas igual que en su foto (±1 %)`, Math.abs(rTirCuerpo / rTirFoto - 1) < 0.01, `${rTirCuerpo.toFixed(3)} / ${rTirFoto.toFixed(3)}`)
  cerca(`${c}: ancho de axilas = anchoPecho × S`, dist(m.axilaIzquierda, m.axilaDerecha), CONFIG_VESTIDO.cuerpo.anchoPecho * C0.S, 0.5)
  const yTirante = (m.tiranteIzquierdo.y + m.tiranteDerecho.y) / 2
  cerca(`${c}: arriba de los tirantes, ${CONFIG_VESTIDO.cuerpo.alturaTirante}·S sobre los hombros`, yTirante, C0.y0 - CONFIG_VESTIDO.cuerpo.alturaTirante * C0.S, 1.5)
  const mCadera = mapear(n, [{ x: n.eje, y: n.niveles.cadera }], MARCO0, esc)[0]
  comprobar(`${c}: el nivel de la cadera de la foto va al centro de las caderas`, dist(mCadera, { x: C0.cx, y: C0.y0 + C0.L }) < 0.5)
  // Espejo: la derecha de la IMAGEN (donde está el logo) va al lado DERECHO
  // de la persona = x MENOR en el cuadro sin espejo (invertirTexturaU).
  const logo = mapear(n, [{ x: 764, y: 1399 }], MARCO0, esc)[0]
  comprobar(`${c}: el logo (derecha de la foto) queda en el lado derecho de la persona`, logo.x < C0.cx - 10, logo.x.toFixed(1))
  // Falda proporcional (sin rodillas): el bajo a (bajo − cadera de la foto) × kyFalda.
  const bajo = mapear(n, [{ x: n.eje, y: n.niveles.inferior }], MARCO0, esc)[0]
  cerca(`${c}: largo de la falda proporcional al torso`, bajo.y - (C0.y0 + C0.L), (n.niveles.inferior - n.niveles.cadera) * esc.kyFalda, 0.5)
  comprobar(`${c}: falda recta sin rodillas (bajo centrado bajo las caderas)`, Math.abs(bajo.x - C0.cx) < 0.5)
}

// --- Cada color con sus propios anclajes: mismo cuerpo, prendas distintas.
if (N.cafe && N.gris) {
  const sep = (n) => {
    const q = mapear(n, [pxFoto(n, n.puntos.tiranteIzquierdo), pxFoto(n, n.puntos.tiranteDerecho)], MARCO0, calcularEscalasVestido(MARCO0, construirTopologiaVestido(n)))
    return dist(q[0], q[1])
  }
  comprobar('mismo cuerpo: el gris conserva sus tirantes más juntos que el café', sep(N.gris) < sep(N.cafe) * 0.97, `${sep(N.gris).toFixed(1)} / ${sep(N.cafe).toFixed(1)}`)
}

// --- Deformador: interfaz, brazos, tirantes y límites (con el café).
if (N.cafe) {
  const n = N.cafe
  const reposo = (def, c, est = null, cuadros = 12) => {
    for (let i = 0; i < cuadros; i += 1) def.actualizar(def.marco(c.medidas), est)
    return Float32Array.from(def.posiciones)
  }
  const maxDif = (a, b, filtro = () => true) => {
    let d = 0
    for (let i = 0; i < a.length / 3; i += 1) if (filtro(i)) d = Math.max(d, Math.hypot(a[3 * i] - b[3 * i], a[3 * i + 1] - b[3 * i + 1]))
    return d
  }
  const def = crearDeformadorVestido(n)
  comprobar('interfaz del deformador (la de las demás prendas)', ['marco', 'actualizar', 'reiniciar', 'establecerAbdomen'].every((k) => typeof def[k] === 'function') &&
    def.posiciones.length === def.topologia.numVertices * 3 && def.sombras?.length === def.topologia.numVertices * 2)
  igual('actualizar sin marco → false', def.actualizar(null, null), false)
  const P0 = reposo(def, C0)
  comprobar('posiciones finitas', P0.every(Number.isFinite))
  const yFoto = (i) => def.topologia.foto[2 * i + 1]
  const esTirante = (i) => yFoto(i) < n.niveles.axila
  const esCuerpo = (i) => yFoto(i) >= n.niveles.axila

  // Triángulos sin invertir ni degenerar (misma orientación que en la foto,
  // con el volteo del espejo).
  const area = (pos, a, b, c, paso) => (pos[paso * b] - pos[paso * a]) * (pos[paso * c + 1] - pos[paso * a + 1]) - (pos[paso * c] - pos[paso * a]) * (pos[paso * b + 1] - pos[paso * a + 1])
  let invertidos = 0
  let signo = 0
  for (let i = 0; i < def.topologia.indices.length; i += 3) {
    const [a, b, c] = def.topologia.indices.slice(i, i + 3)
    const s = Math.sign(area(P0, a, b, c, 3)) * Math.sign(area(def.topologia.foto, a, b, c, 2))
    if (!signo) signo = s
    if (s !== signo || s === 0) invertidos += 1
  }
  igual('reposo: ningún triángulo invertido ni degenerado', invertidos, 0)

  // Ningún vértice sigue al codo: con el cuerpo quieto, los brazos en
  // cualquier ángulo dejan el vestido EXACTAMENTE igual.
  let maxBrazos = 0
  for (const angulo of [0, 30, 60, 90, 120, 150, 180]) {
    const d = crearDeformadorVestido(n)
    maxBrazos = Math.max(maxBrazos, maxDif(P0, reposo(d, C0, brazos(C0, angulo))))
  }
  comprobar('brazos de 0° a 180° con el cuerpo quieto: ningún vértice se mueve', maxBrazos < 1e-3, `máx ${maxBrazos.toFixed(4)} px`)

  // Brazos arriba como los ve MediaPipe: los puntos de los hombros suben
  // (7 % de L) y se juntan (8 % de S). Escalas congeladas: los tirantes y el
  // cuerpo apenas se mueven. Sin congelar (sin codos) sí se moverían.
  const CA = cuerpo({ S: 120 * 0.92, L: 160 * 1.07, y0: 90 - 160 * 0.07 })
  const conBrazos = crearDeformadorVestido(n)
  reposo(conBrazos, C0)
  for (let i = 0; i < 25; i += 1) conBrazos.actualizar(conBrazos.marco(CA.medidas), brazos(CA, 175))
  const sinCodos = crearDeformadorVestido(n)
  reposo(sinCodos, C0)
  for (let i = 0; i < 25; i += 1) sinCodos.actualizar(sinCodos.marco(CA.medidas), null)
  const movTirantes = maxDif(P0, conBrazos.posiciones, esTirante)
  const movCuerpo = maxDif(P0, conBrazos.posiciones, esCuerpo)
  const movSinCongelar = maxDif(P0, sinCodos.posiciones, esTirante)
  comprobar('brazos arriba: los tirantes se mueven menos de 2 px', movTirantes < 2, `${movTirantes.toFixed(2)} px`)
  comprobar('brazos arriba: el cuerpo se mueve menos de 2 px', movCuerpo < 2, `${movCuerpo.toFixed(2)} px`)
  comprobar('control: sin brazos elevados ese mismo cambio sí movería los tirantes (> 8 px)', movSinCongelar > 8, `${movSinCongelar.toFixed(1)} px`)
  cerca('elevación de los brazos a 175°: 1 en ambos lados', elevacionBrazos(CA ? conBrazos.marco(CA.medidas) : null, brazos(CA, 175)).izq + elevacionBrazos(conBrazos.marco(CA.medidas), brazos(CA, 175)).der, 2, 1e-9)
  igual('elevación con el brazo abajo: 0', elevacionBrazos(MARCO0, brazos(C0, 10)).izq, 0)
  igual('elevación sin codo visible: 0', elevacionBrazos(MARCO0, { izq: { codo: null, pesoCodo: 0 } }).izq, 0)

  // Un hombro más alto (sin brazos elevados): su tirante lo sigue en
  // vertical, con límite; el cuerpo bajo las axilas no se tuerce.
  const alto = crearDeformadorVestido(n)
  const PH = reposo(alto, cuerpo({ hombroIzqArriba: 6 }))
  const lado = (i, izq) => (def.topologia.foto[2 * i] < n.eje) === izq // izquierda de la FOTO = izquierda de la persona
  const subida = (izq) => Math.max(...Array.from({ length: def.topologia.numVertices }, (_, i) => i).filter((i) => yFoto(i) < n.niveles.tirantes + 5 && lado(i, izq)).map((i) => P0[3 * i + 1] - PH[3 * i + 1]))
  comprobar('hombro izquierdo 6 px más alto: el tirante izquierdo sube', subida(true) > 2, `${subida(true).toFixed(2)} px`)
  // Con un hombro MUY alto el torso medido también se alarga (todo el vestido
  // sube con la escala vertical); el límite de los tirantes se aplica a la
  // DIFERENCIA entre un tirante y el otro: como mucho 2 × desplazamientoMax·L
  // (cada lado ± desplazamientoMax·L) más la inclinación del eje del torso.
  const CH = cuerpo({ hombroIzqArriba: 40 })
  const PH2 = reposo(crearDeformadorVestido(n), CH)
  const topeTirantes = (pos, izq) => Math.min(...Array.from({ length: def.topologia.numVertices }, (_, i) => i).filter((i) => yFoto(i) < n.niveles.tirantes + 5 && lado(i, izq)).map((i) => pos[3 * i + 1]))
  const diferencia = topeTirantes(PH2, false) - topeTirantes(PH2, true)
  const inclinacionEje = (40 / 2) * (C0.S * 0.73) / C0.S // lo que inclina el eje del torso entre los dos tirantes (aprox.)
  const limite = 2 * CONFIG_VESTIDO.tirantes.desplazamientoMax * CH.L * 1.03 + inclinacionEje
  comprobar('hombro 40 px más alto: la diferencia entre tirantes se limita', diferencia > 0 && diferencia < limite, `${diferencia.toFixed(1)} px (límite ${limite.toFixed(1)})`)

  // Torso inclinado: el vestido gira con él.
  const inc = crearDeformadorVestido(n)
  const PI = reposo(inc, cuerpo({ inclinacion: 12 }))
  comprobar('torso inclinado 12°: posiciones finitas', PI.every(Number.isFinite))
  const ejeVestido = (pos) => {
    // del centro de los tirantes al centro del bajo
    const arriba = []; const abajo = []
    for (let i = 0; i < pos.length / 3; i += 1) {
      const y = yFoto(i)
      if (Math.abs(def.topologia.foto[2 * i] - n.eje) < 30) { if (y < n.niveles.axila) arriba.push(i); else if (y > n.niveles.cadera - 30 && y < n.niveles.cadera + 30) abajo.push(i) }
    }
    const m = (lst) => lst.reduce((s, i) => ({ x: s.x + pos[3 * i] / lst.length, y: s.y + pos[3 * i + 1] / lst.length }), { x: 0, y: 0 })
    const a = m(arriba); const b = m(abajo)
    return Math.atan2(b.x - a.x, b.y - a.y) * GRADOS
  }
  cerca('torso inclinado 12°: el eje del vestido gira lo mismo', ejeVestido(PI) - ejeVestido(P0), -12, 1)

  // Cambio brusco de tamaño: limitado al 12 % por cuadro.
  const salto = crearDeformadorVestido(n)
  reposo(salto, C0)
  const k0 = salto.diagnostico.escalas.kx
  salto.actualizar(salto.marco(cuerpo({ S: 240 }).medidas), null)
  cerca('salto de S al doble: kx crece como máximo un 12 % en un cuadro', salto.diagnostico.escalas.kx / k0, 1.12, 1e-6)
  salto.reiniciar()
  salto.actualizar(salto.marco(cuerpo({ S: 240 }).medidas), null)
  cerca('tras reiniciar: la escala nueva se aplica entera', salto.diagnostico.escalas.kx / k0, 2, 1e-6)
  def.establecerAbdomen(0.7)
  igual('abdomen: se guarda (interfaz común) sin cambiar la forma', def.abdomen, 0.7)
  const PA = reposo(def, C0, null, 2)
  comprobar('abdomen: la forma no cambia', maxDif(P0, PA) < 1e-4)
}

// ===========================================================================
console.log('\n--- 3. Seguimiento del vestido: rodillas, falda y brazos ---')
// ===========================================================================
// Puntos de MediaPipe sintéticos (normalizados) para un cuerpo de la sección
// 2: hombros, caderas, codos y muñecas (ángulo de los brazos) y rodillas.
const lm = (q, visibility = 0.95) => ({ x: q.x / ANCHO, y: q.y / ALTO, visibility })
function puntosCuerpo(c, { angulo = 10, rodillas = null } = {}) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.05 }))
  p[11] = lm(c.p.hombroIzq); p[12] = lm(c.p.hombroDer); p[23] = lm(c.p.caderaIzq); p[24] = lm(c.p.caderaDer)
  const b = brazos(c, angulo)
  p[13] = lm(b.izq.codo); p[14] = lm(b.der.codo)
  const muneca = (h, co) => ({ x: co.x + (co.x - h.x) * 0.9, y: co.y + (co.y - h.y) * 0.9 })
  p[15] = lm(muneca(c.p.hombroIzq, b.izq.codo)); p[16] = lm(muneca(c.p.hombroDer, b.der.codo))
  if (rodillas) {
    p[25] = lm(rodillas.izq, rodillas.visibilidad ?? 0.95)
    p[26] = lm(rodillas.der, rodillas.visibilidad ?? 0.95)
  }
  return p
}
// Rodillas «normales»: a `muslo`·L bajo cada cadera, con `separacion` (× S)
// entre ellas y el centro desplazado `lateral` (px; + = izquierda de la
// persona = x mayor).
const rodillasDe = (c, { muslo = 0.9, separacion = 0.5, lateral = 0, visibilidad = 0.95 } = {}) => {
  const y = c.p.caderaIzq.y + muslo * c.L
  return { izq: { x: c.cx + lateral + (separacion * c.S) / 2, y }, der: { x: c.cx + lateral - (separacion * c.S) / 2, y }, visibilidad }
}
const CR = cuerpo({ caderas: 0.6, y0: 70, L: 140, S: 105 }) // cabe hasta las rodillas en 640×480
const MARCO_R = calcularMarcoVestido(CR.medidas)
const T0 = 1000
const MS = 1000 / 30

// --- Fiabilidad de una rodilla en un cuadro.
{
  const r = rodillasDe(CR)
  const ok = (q, vis = 0.95) => rodillaFiable(lm(q, vis), MARCO_R.caderaIzq, MARCO_R)
  igual('rodilla normal: fiable', ok(r.izq), true)
  igual('visibilidad baja (0,5): no fiable', ok(r.izq, 0.5), false)
  igual('fuera del cuadro: no fiable', ok({ x: r.izq.x, y: ALTO * 0.995 }), false)
  igual('pegada a la cadera (0,3·L): no fiable', ok({ x: r.izq.x, y: CR.p.caderaIzq.y + 0.3 * CR.L }), false)
  igual('demasiado lejos (1,6·L): no fiable', ok({ x: r.izq.x, y: CR.p.caderaIzq.y + 1.6 * CR.L }), false)
  igual('por encima de la cadera: no fiable', ok({ x: r.izq.x + 0.8 * CR.L, y: CR.p.caderaIzq.y - 0.1 * CR.L }), false)
  igual('sin punto: no fiable', rodillaFiable(null, MARCO_R.caderaIzq, MARCO_R), false)
}

// --- Histéresis, retención y transición gradual.
{
  const seg = crearSeguidorRodillas()
  const conRodillas = puntosCuerpo(CR, { rodillas: rodillasDe(CR) })
  const sinRodillas = puntosCuerpo(CR)
  const salidas = []
  let t = T0
  for (let i = 0; i < 4; i += 1) salidas.push(seg.actualizar(conRodillas, (t += MS), MARCO_R))
  comprobar('4 cuadros con rodillas: todavía proporcional, peso 0', salidas.every((s) => s.modo === MODO_RODILLAS.PROPORCIONAL && s.peso === 0))
  const quinto = seg.actualizar(conRodillas, (t += MS), MARCO_R)
  comprobar('5.º cuadro: modo rodillas, el peso empieza a subir (gradual)', quinto.modo === MODO_RODILLAS.RODILLAS && quinto.peso > 0 && quinto.peso < 0.2, `peso=${quinto.peso.toFixed(3)}`)
  let cuadrosHastaUno = 1
  let s = quinto
  while (s.peso < 1 && cuadrosHastaUno < 50) { s = seg.actualizar(conRodillas, (t += MS), MARCO_R); cuadrosHastaUno += 1 }
  cerca('la transición completa dura ≈ 300 ms (9 cuadros a 30 FPS)', cuadrosHastaUno, 9, 1)
  comprobar('las rodillas devueltas están cerca de las reales', Math.hypot(s.izq.x - rodillasDe(CR).izq.x, s.izq.y - rodillasDe(CR).izq.y) < 1)
  let retenidas = 0
  for (let i = 0; i < 8; i += 1) {
    const r = seg.actualizar(sinRodillas, (t += MS), MARCO_R)
    if (r.modo === MODO_RODILLAS.RODILLAS && r.peso === 1 && r.izq) retenidas += 1
  }
  igual('sin rodillas: se retienen las últimas 8 cuadros (peso 1)', retenidas, 8)
  const noveno = seg.actualizar(sinRodillas, (t += MS), MARCO_R)
  comprobar('9.º cuadro sin rodillas: vuelve a proporcional y el peso BAJA gradualmente', noveno.modo === MODO_RODILLAS.PROPORCIONAL && noveno.peso < 1 && noveno.peso > 0.8, `peso=${noveno.peso.toFixed(3)}`)
  let r = noveno
  for (let i = 0; i < 20; i += 1) r = seg.actualizar(sinRodillas, (t += MS), MARCO_R)
  comprobar('después: peso 0 y sin rodillas', r.peso === 0 && r.izq === null && r.der === null)
  // Un cuadro suelto sin rodillas durante la confirmación reinicia la cuenta.
  const seg2 = crearSeguidorRodillas()
  let t2 = T0
  for (let i = 0; i < 4; i += 1) seg2.actualizar(conRodillas, (t2 += MS), MARCO_R)
  seg2.actualizar(sinRodillas, (t2 += MS), MARCO_R)
  for (let i = 0; i < 4; i += 1) seg2.actualizar(conRodillas, (t2 += MS), MARCO_R)
  igual('un cuadro sin rodillas reinicia la confirmación', seg2.actualizar(sinRodillas, (t2 += MS), MARCO_R).modo, MODO_RODILLAS.PROPORCIONAL)
  // Una sola rodilla fiable no basta.
  const seg3 = crearSeguidorRodillas()
  const unaSola = puntosCuerpo(CR, { rodillas: rodillasDe(CR) })
  unaSola[26] = { ...unaSola[26], visibility: 0.3 }
  let t3 = T0
  let m3 = null
  for (let i = 0; i < 20; i += 1) m3 = seg3.actualizar(unaSola, (t3 += MS), MARCO_R)
  comprobar('una sola rodilla fiable: falda proporcional', m3.modo === MODO_RODILLAS.PROPORCIONAL && m3.peso === 0)
  // Rodillas con visibilidad baja todo el tiempo.
  const seg4 = crearSeguidorRodillas()
  let m4 = null
  for (let i = 0; i < 20; i += 1) m4 = seg4.actualizar(puntosCuerpo(CR, { rodillas: rodillasDe(CR, { visibilidad: 0.55 }) }), T0 + i * MS, MARCO_R)
  comprobar('rodillas poco visibles (0,55): falda proporcional', m4.modo === MODO_RODILLAS.PROPORCIONAL && m4.peso === 0)
  // Datos ausentes: sin excepción.
  let sinExcepcion = true
  try { seg4.actualizar(null, T0, MARCO_R); seg4.actualizar([], T0, null) } catch { sinExcepcion = false }
  comprobar('puntos o marco ausentes: no falla', sinExcepcion)
  seg.reiniciar()
  const trasReiniciar = seg.actualizar(conRodillas, T0, MARCO_R)
  comprobar('reiniciar: vuelve a pedir confirmación', trasReiniciar.modo === MODO_RODILLAS.PROPORCIONAL && trasReiniciar.peso === 0)
}

// --- Suavizado: el temblor de las rodillas se reduce.
{
  const seg = crearSeguidorRodillas()
  const base = rodillasDe(CR)
  let semilla = 7
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647 - 0.5) * 2
  const entrada = []
  const salida = []
  for (let i = 0; i < 90; i += 1) {
    const ruido = { x: azar() * 3, y: azar() * 3 }
    const r = { izq: { x: base.izq.x + ruido.x, y: base.izq.y + ruido.y }, der: base.der }
    const s = seg.actualizar(puntosCuerpo(CR, { rodillas: r }), T0 + i * MS, MARCO_R)
    if (i > 30) { entrada.push(r.izq.x); salida.push(s.izq.x) }
  }
  const desv = (v) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) }
  comprobar('ruido de ±3 px en la rodilla: la salida tiembla menos de la mitad', desv(salida) < desv(entrada) / 2, `${desv(salida).toFixed(2)} px frente a ${desv(entrada).toFixed(2)} px`)
}

// --- La falda con rodillas (deformador + seguidor reales del vestido).
if (N.cafe) {
  const n = N.cafe
  // Ejecuta `cuadros` cuadros con el seguidor y el deformador del vestido.
  const ejecutar = (c, { angulo = 10, rodillas = null, cuadros = 30, def = crearDeformadorVestido(n), seg = crearSeguidorVestido(), t0 = T0 } = {}) => {
    let estado = null
    for (let i = 0; i < cuadros; i += 1) {
      const marco = def.marco(c.medidas)
      estado = seg.actualizar(puntosCuerpo(c, { angulo, rodillas }), t0 + i * MS, marco)
      def.actualizar(marco, estado)
    }
    return { def, seg, estado, pos: Float32Array.from(def.posiciones), t: t0 + cuadros * MS }
  }
  const topo = construirTopologiaVestido(n)
  const yFoto = (i) => topo.foto[2 * i + 1]
  const indicesDe = (filtro) => Array.from({ length: topo.numVertices }, (_, i) => i).filter(filtro)
  const cuerpoYTirantes = indicesDe((i) => yFoto(i) <= n.niveles.cadera)
  const bajo = indicesDe((i) => Math.abs(yFoto(i) - topo.caja.y1) < 1e-3 && Math.abs(topo.foto[2 * i] - n.eje) < 40)
  const centro = (pos, lista) => lista.reduce((s, i) => ({ x: s.x + pos[3 * i] / lista.length, y: s.y + pos[3 * i + 1] / lista.length }), { x: 0, y: 0 })
  const maxDif = (a, b, lista) => Math.max(...lista.map((i) => Math.hypot(a[3 * i] - b[3 * i], a[3 * i + 1] - b[3 * i + 1])))
  const anchoBajo = (pos) => {
    const fila = indicesDe((i) => Math.abs(yFoto(i) - topo.caja.y1) < 1e-3)
    const xs = fila.map((i) => pos[3 * i])
    return Math.max(...xs) - Math.min(...xs)
  }

  const sinRod = ejecutar(CR)
  igual('sin rodillas: modo proporcional', sinRod.estado.rodillas.modo, MODO_RODILLAS.PROPORCIONAL)
  igual('sin rodillas: falda proporcional (sin datos de rodillas en la malla)', sinRod.def.diagnostico.falda, null)
  const normal = ejecutar(CR, { rodillas: rodillasDe(CR) })
  comprobar('rodillas a la altura esperada: modo rodillas, peso 1', normal.estado.rodillas.modo === MODO_RODILLAS.RODILLAS && normal.estado.rodillas.peso === 1)
  cerca('rodillas a la altura esperada: el largo apenas cambia', normal.def.diagnostico.falda.factorLargo, 1, 0.03)
  comprobar('las rodillas NO mueven el cuerpo ni los tirantes', maxDif(sinRod.pos, normal.pos, cuerpoYTirantes) < 1e-3, `${maxDif(sinRod.pos, normal.pos, cuerpoYTirantes).toFixed(4)} px`)

  const largas = ejecutar(CR, { rodillas: rodillasDe(CR, { muslo: 1.0 }) })
  const yBajo = (r) => centro(r.pos, bajo).y
  comprobar('piernas más largas (muslo 1,0·L): el bajo baja', yBajo(largas) > yBajo(normal) + 3, `${(yBajo(largas) - yBajo(normal)).toFixed(1)} px`)
  const cortas = ejecutar(CR, { rodillas: rodillasDe(CR, { muslo: 0.75 }) })
  comprobar('piernas más cortas (muslo 0,75·L): el bajo sube', yBajo(cortas) < yBajo(normal) - 3, `${(yBajo(normal) - yBajo(cortas)).toFixed(1)} px`)
  const muyLargas = ejecutar(CR, { rodillas: rodillasDe(CR, { muslo: 1.35 }) })
  cerca('muslo 1,35·L: el largo se limita a ×1,15', muyLargas.def.diagnostico.falda.factorLargo, CONFIG_VESTIDO.falda.largoMax, 1e-9)

  const aLaIzq = ejecutar(CR, { rodillas: rodillasDe(CR, { lateral: 0.3 * CR.L }) })
  comprobar('rodillas desplazadas hacia la izquierda de la persona: el bajo las sigue', centro(aLaIzq.pos, bajo).x > centro(normal.pos, bajo).x + 5, `${(centro(aLaIzq.pos, bajo).x - centro(normal.pos, bajo).x).toFixed(1)} px`)
  const muyLejos = ejecutar(CR, { rodillas: rodillasDe(CR, { lateral: 1.2 * CR.L, muslo: 0.6 }) })
  const cad = { x: CR.cx, y: CR.y0 + CR.L }
  const finMuyLejos = muyLejos.def.diagnostico.falda?.fin
  const anguloFalda = finMuyLejos ? Math.atan2(finMuyLejos.x - cad.x, finMuyLejos.y - cad.y) * GRADOS : null
  comprobar(`desplazamiento extremo: la falda se inclina como mucho ${CONFIG_VESTIDO.falda.anguloMax}°`, muyLejos.estado.rodillas.modo === MODO_RODILLAS.PROPORCIONAL || Math.abs(anguloFalda) <= CONFIG_VESTIDO.falda.anguloMax + 1e-6,
    `modo=${muyLejos.estado.rodillas.modo} ángulo=${anguloFalda?.toFixed(1)}`)

  const abiertas = ejecutar(CR, { rodillas: rodillasDe(CR, { separacion: 1.0 }) })
  comprobar('piernas separadas: el bajo se ensancha', anchoBajo(abiertas.pos) > anchoBajo(normal.pos) * 1.05, `${anchoBajo(abiertas.pos).toFixed(1)} / ${anchoBajo(normal.pos).toFixed(1)} px`)
  comprobar(`piernas separadas: ensanche limitado a ×${CONFIG_VESTIDO.falda.factorAnchoMax}`, abiertas.def.diagnostico.falda.factorAncho <= CONFIG_VESTIDO.falda.factorAnchoMax + 1e-9)
  const muyAbiertas = ejecutar(CR, { rodillas: rodillasDe(CR, { separacion: 2.5 }) })
  cerca('piernas muy separadas: ensanche en el límite', muyAbiertas.def.diagnostico.falda.factorAncho, CONFIG_VESTIDO.falda.factorAnchoMax, 1e-9)

  // Transición sin saltos: al aparecer las rodillas (con piernas largas) el
  // bajo se desplaza poco a poco.
  const trans = ejecutar(CR, { cuadros: 10 })
  let previo = yBajo({ pos: trans.pos })
  let saltoMax = 0
  for (let i = 0; i < 20; i += 1) {
    const marco = trans.def.marco(CR.medidas)
    const est = trans.seg.actualizar(puntosCuerpo(CR, { rodillas: rodillasDe(CR, { muslo: 1.05 }) }), trans.t + i * MS, marco)
    trans.def.actualizar(marco, est)
    const y = centro(trans.def.posiciones, bajo).y
    saltoMax = Math.max(saltoMax, Math.abs(y - previo))
    previo = y
  }
  const recorrido = previo - yBajo(sinRod)
  comprobar('aparecen las rodillas: el bajo se desplaza gradualmente (ningún salto > 30 % del recorrido)', recorrido > 3 && saltoMax < 0.3 * recorrido, `salto máx ${saltoMax.toFixed(2)} de ${recorrido.toFixed(1)} px`)

  // Brazos arriba con rodillas: caderas, tirantes y bajo estables (los
  // hombros de MediaPipe suben y se juntan; las rodillas no se mueven).
  const reposoR = ejecutar(CR, { rodillas: rodillasDe(CR) })
  const CA = cuerpo({ caderas: 0.6, S: 105 * 0.92, L: 140 * 1.07, y0: 70 - 140 * 0.07 })
  const r = rodillasDe(CR)
  const arriba = ejecutar(CA, { angulo: 175, rodillas: r, def: reposoR.def, seg: reposoR.seg, t0: reposoR.t })
  const todos = indicesDe(() => true)
  const tirantes = indicesDe((i) => yFoto(i) < n.niveles.axila)
  comprobar('brazos arriba con rodillas: tirantes estables (< 2 px)', maxDif(reposoR.pos, arriba.pos, tirantes) < 2, `${maxDif(reposoR.pos, arriba.pos, tirantes).toFixed(2)} px`)
  comprobar('brazos arriba con rodillas: todo el vestido estable (< 2 px)', maxDif(reposoR.pos, arriba.pos, todos) < 2, `${maxDif(reposoR.pos, arriba.pos, todos).toFixed(2)} px`)
  comprobar('brazos arriba: las rodillas siguen en uso', arriba.estado.rodillas.modo === MODO_RODILLAS.RODILLAS && arriba.estado.rodillas.peso === 1)
  comprobar('el seguidor del vestido entrega los brazos del seguidor del buzo (izq/der con modo)', typeof arriba.estado.izq?.modo === 'string' && typeof arriba.estado.der?.modo === 'string' && arriba.estado.izq.codo !== undefined)
}

// ===========================================================================
console.log('\n--- 4. Máscara propia de brazos y manos ---')
// ===========================================================================
// Poses con codos, muñecas y manos explícitos (px del cuadro sin espejo).
function puntosPose(c, { izq = {}, der = {} } = {}) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.05 }))
  p[11] = lm(c.p.hombroIzq); p[12] = lm(c.p.hombroDer); p[23] = lm(c.p.caderaIzq); p[24] = lm(c.p.caderaDer)
  const brazoDe = (lado, h, s) => ({
    codo: lado.codo ?? { x: h.x + s * 0.17 * c.S, y: h.y + 0.85 * c.S },
    muneca: lado.muneca ?? { x: h.x + s * 0.3 * c.S, y: h.y + 1.6 * c.S },
  })
  const bi = brazoDe(izq, c.p.hombroIzq, 1)
  const bd = brazoDe(der, c.p.hombroDer, -1)
  p[13] = lm(bi.codo); p[14] = lm(bd.codo); p[15] = lm(bi.muneca); p[16] = lm(bd.muneca)
  if (izq.zMuneca !== undefined) { p[15].z = izq.zMuneca; p[11].z = 0 }
  for (const [lado, indices] of [[izq, [17, 19, 21]], [der, [18, 20, 22]]]) {
    if (lado.mano) for (const i of indices) p[i] = lm(lado.mano, lado.visibilidadMano ?? 0.9)
  }
  if (izq.sinCodo) p[13] = { ...p[13], visibility: 0.1 }
  return p
}
// Ejecuta la capa «a mano» (seguidor + deformador + máscara) `cuadros` veces.
function ejecutarMascara(color, c, pose, cuadros = 30) {
  const def = crearDeformadorVestido(N[color])
  const seg = crearSeguidorVestido()
  const mascara = crearMascaraBrazosVestido()
  let m = null
  let estado = null
  for (let i = 0; i < cuadros; i += 1) {
    const puntos = puntosPose(c, pose)
    const marco = def.marco(c.medidas)
    estado = seg.actualizar(puntos, T0 + i * MS, marco)
    def.actualizar(marco, estado)
    m = mascara.actualizar(puntos, marco, estado, def.diagnostico)
  }
  return { def, seg, mascara, m, estado }
}
const CM = cuerpo({ caderas: 0.6, y0: 70, L: 140, S: 105 })
const CMA = cuerpo({ caderas: 0.6, S: 105 * 0.92, L: 140 * 1.07, y0: 70 - 140 * 0.07 })
const hIzq = CM.p.hombroIzq
const hDer = CM.p.hombroDer

if (N.cafe) {
  // --- Interfaz y malla fija.
  {
    const r = ejecutarMascara('cafe', CM, {}, 3)
    const { mascara } = r
    const { largo, ancho } = CONFIG_VESTIDO.mascara.malla
    igual('malla de tamaño fijo: 6 tramos × (largo+1)(ancho+1) vértices', mascara.numVertices, 6 * (largo + 1) * (ancho + 1))
    comprobar('índices dentro de rango y triángulos completos', mascara.indices.length % 3 === 0 && Math.max(...mascara.indices) < mascara.numVertices)
    const pos = mascara.posiciones
    const alf = mascara.alfas
    r.mascara.actualizar(puntosPose(CMA, { izq: { codo: { x: hIzq.x + 20, y: 10 } } }), r.def.marco(CMA.medidas), r.estado, r.def.diagnostico)
    comprobar('los búferes se reutilizan entre cuadros (mismos objetos)', mascara.posiciones === pos && mascara.alfas === alf)
    comprobar('posiciones y alfas finitos; alfas en [0, 1]', Array.from(mascara.posiciones).every(Number.isFinite) && Array.from(mascara.alfas).every((a) => a >= 0 && a <= 1))
    igual('tramos por lado: brazo, antebrazo, mano', r.m.tramos.map((t) => `${t.lado}.${t.tramo}`).join(','), 'izq.brazo,izq.antebrazo,izq.mano,der.brazo,der.antebrazo,der.mano')
  }

  for (const color of ['cafe', 'negro', 'gris']) {
    if (!N[color]) continue
    const topo = construirTopologiaVestido(N[color])
    const yFoto = (i) => topo.foto[2 * i + 1]
    const xFoto = (i) => topo.foto[2 * i]
    // Vértices de la prenda que de verdad se ven (dentro del contorno).
    const visibles = Array.from({ length: topo.numVertices }, (_, i) => i).filter((i) => {
      const y = yFoto(i)
      if (y < N[color].niveles.tirantes || y > topo.caja.y1) return false
      const x = xFoto(i)
      return x >= xEnContorno(N[color].contornos.izquierda, y) && x <= xEnContorno(N[color].contornos.derecha, y)
    })
    const T = N[color].niveles.tirantes
    const C = N[color].niveles.cuello
    // Zona de los tirantes (foto): entre T y el escote, a < anchoTirante del contorno.
    const anchoT = CONFIG_VESTIDO.mascara.tirantes.anchoRelativo * N[color].anchos.axila
    const deTirante = visibles.filter((i) => {
      const y = yFoto(i)
      if (y > C) return false
      const x = xFoto(i)
      return x - xEnContorno(N[color].contornos.izquierda, y) <= anchoT || xEnContorno(N[color].contornos.derecha, y) - x <= anchoT
    })
    const coberturaMax = (r, lista) => Math.max(0, ...lista.map((i) => r.mascara.cobertura(r.def.posiciones[3 * i], r.def.posiciones[3 * i + 1])))
    const fraccionCubierta = (r, lista) => lista.filter((i) => r.mascara.cobertura(r.def.posiciones[3 * i], r.def.posiciones[3 * i + 1]) > 0.5).length / lista.length

    // --- Brazos en reposo, a 90° y arriba: los tirantes NO se recortan.
    const reposo = ejecutarMascara(color, CM, {})
    const lateral = ejecutarMascara(color, CM, { izq: { codo: { x: hIzq.x + 0.85 * CM.S, y: hIzq.y }, muneca: { x: hIzq.x + 1.6 * CM.S, y: hIzq.y - 5 } }, der: { codo: { x: hDer.x - 0.85 * CM.S, y: hDer.y }, muneca: { x: hDer.x - 1.6 * CM.S, y: hDer.y - 5 } } })
    const arriba = ejecutarMascara(color, CMA, { izq: { codo: { x: CMA.p.hombroIzq.x + 10, y: CMA.p.hombroIzq.y - 0.85 * CM.S }, muneca: { x: CMA.p.hombroIzq.x + 5, y: CMA.p.hombroIzq.y - 1.6 * CM.S } }, der: { codo: { x: CMA.p.hombroDer.x - 10, y: CMA.p.hombroDer.y - 0.85 * CM.S }, muneca: { x: CMA.p.hombroDer.x - 5, y: CMA.p.hombroDer.y - 1.6 * CM.S } } })
    comprobar(`${color}: hay vértices de tirante para comprobar`, deTirante.length > 20, `${deTirante.length}`)
    for (const [nombre, r] of [['reposo', reposo], ['brazos a 90°', lateral], ['brazos arriba', arriba]]) {
      comprobar(`${color}, ${nombre}: la máscara no recorta los tirantes (cobertura máx < 0,05)`, coberturaMax(r, deTirante) < 0.05, `${coberturaMax(r, deTirante).toFixed(3)}`)
    }
    // Brazos en reposo: solo se tapa el borde lateral (el brazo va por
    // delante del costado), nunca el centro del vestido.
    const centro = visibles.filter((i) => Math.abs(xFoto(i) - N[color].eje) < 0.3 * N[color].anchos.axila)
    comprobar(`${color}, reposo: el centro del vestido no se recorta`, coberturaMax(reposo, centro) < 0.01, `${coberturaMax(reposo, centro).toFixed(3)}`)
    comprobar(`${color}, reposo: se recorta menos del 12 % del vestido visible`, fraccionCubierta(reposo, visibles) < 0.12, `${(100 * fraccionCubierta(reposo, visibles)).toFixed(1)} %`)
    comprobar(`${color}, brazos arriba: el cuerpo del vestido no se recorta`, coberturaMax(arriba, visibles.filter((i) => yFoto(i) > C)) < 0.01)
    comprobar(`${color}, reposo: el codo y la muñeca quedan por delante (cobertura ≈ 1)`, reposo.mascara.cobertura(reposo.estado.izq.codo.x, reposo.estado.izq.codo.y) > 0.98 && reposo.mascara.cobertura(reposo.estado.der.muneca.x, reposo.estado.der.muneca.y) > 0.98)

    // --- Mano sobre el vientre (antebrazo cruzando por delante).
    const vientre = { x: CM.cx - 0.1 * CM.S, y: CM.y0 + 0.75 * CM.L }
    const cruzado = ejecutarMascara(color, CM, { izq: { codo: { x: hIzq.x + 0.1 * CM.S, y: hIzq.y + 0.8 * CM.S }, muneca: vientre, mano: { x: vientre.x - 0.12 * CM.S, y: vientre.y + 0.02 * CM.S } } })
    comprobar(`${color}, mano sobre el vientre: la mano y el antebrazo tapan el vestido`, cruzado.mascara.cobertura(vientre.x, vientre.y) > 0.98 && cruzado.mascara.cobertura(vientre.x - 0.1 * CM.S, vientre.y) > 0.9)
    const lejos = visibles.filter((i) => {
      const x = cruzado.def.posiciones[3 * i]
      const y = cruzado.def.posiciones[3 * i + 1]
      return Math.hypot(x - vientre.x, y - vientre.y) > 0.5 * CM.S && x < CM.cx - 0.05 * CM.S && y > CM.y0 + 0.4 * CM.L
    })
    comprobar(`${color}, mano sobre el vientre: el resto del vestido se mantiene`, coberturaMax(cruzado, lejos) < 0.01)
  }

  // --- Mano sobre el hombro: tapa el tirante (antebrazo y mano no se protegen).
  {
    const r = ejecutarMascara('cafe', CM, {})
    const zona = r.def.diagnostico.tirantes.der
    const medio = { x: (zona.a.x + zona.b.x) / 2, y: (zona.a.y + zona.b.y) / 2 }
    const sobreHombro = ejecutarMascara('cafe', CM, { izq: { codo: { x: CM.cx + 0.2 * CM.S, y: CM.y0 + 0.75 * CM.S }, muneca: { x: medio.x + 0.12 * CM.S, y: medio.y + 0.15 * CM.S }, mano: medio } })
    comprobar('mano izquierda sobre el tirante derecho: la mano lo tapa', sobreHombro.mascara.cobertura(medio.x, medio.y) > 0.9, `${sobreHombro.mascara.cobertura(medio.x, medio.y).toFixed(3)}`)
    comprobar('zonas de tirante: una por lado, dentro de la parte alta del torso', ['izq', 'der'].every((l) => { const z = r.def.diagnostico.tirantes[l]; return z && z.radio > 0 && z.a.y < z.b.y && z.b.y < CM.y0 + 0.6 * CM.L }))
    comprobar('zona del tirante izquierdo de la persona a la izquierda de la persona (x mayor)', r.def.diagnostico.tirantes.izq.a.x > CM.cx && r.def.diagnostico.tirantes.der.a.x < CM.cx)
  }

  // --- Confianza, profundidad y mano estimada.
  {
    const base = ejecutarMascara('cafe', CM, {})
    const alfasLado = (m, lado) => m.tramos.filter((t) => t.lado === lado)
    const sinCodo = ejecutarMascara('cafe', CM, { izq: { sinCodo: true } }, 40)
    comprobar('sin codo izquierdo: ese lado no recorta nada (pesos 0)', alfasLado(sinCodo.m, 'izq').every((t) => t.peso === 0) && alfasLado(sinCodo.m, 'der').every((t) => t.peso > 0))
    comprobar('sin codo izquierdo: los alfas de la malla de ese lado son 0', Array.from(sinCodo.mascara.alfas.subarray(0, sinCodo.mascara.numVertices / 2)).every((a) => a === 0))
    const detras = ejecutarMascara('cafe', CM, { izq: { zMuneca: 0.4 } })
    const tramo = (r, lado, nombre) => r.m.tramos.find((t) => t.lado === lado && t.tramo === nombre)
    comprobar('muñeca claramente detrás (z): antebrazo y mano no recortan; el brazo sí', tramo(detras, 'izq', 'antebrazo').peso === 0 && tramo(detras, 'izq', 'mano').peso === 0 && tramo(detras, 'izq', 'brazo').peso > 0)
    const delante = ejecutarMascara('cafe', CM, { izq: { zMuneca: -0.2 } })
    comprobar('muñeca delante (z): antebrazo y mano recortan', tramo(delante, 'izq', 'antebrazo').peso > 0 && tramo(delante, 'izq', 'mano').peso > 0)
    const mi = tramo(base, 'izq', 'mano')
    cerca('sin puntos de mano: mano estimada con peso × 0,8', mi.peso, tramo(base, 'izq', 'antebrazo').peso * CONFIG_VESTIDO.mascara.pesoManoEstimada, 1e-9)
    const conMano = ejecutarMascara('cafe', CM, { izq: { mano: { x: hIzq.x + 0.6 * CM.S, y: hIzq.y + 1.75 * CM.S } } })
    const mc = tramo(conMano, 'izq', 'mano')
    comprobar('con puntos de mano visibles: la mano va hacia ellos, con peso completo', mc.peso === tramo(conMano, 'izq', 'antebrazo').peso && mc.b.x > mc.a.x + 0.2 * CM.S)
    const manoPocoVisible = ejecutarMascara('cafe', CM, { izq: { mano: { x: hIzq.x + 0.6 * CM.S, y: hIzq.y + 1.75 * CM.S }, visibilidadMano: 0.3 } })
    cerca('puntos de mano poco visibles: se ignoran (mano estimada)', tramo(manoPocoVisible, 'izq', 'mano').peso, tramo(manoPocoVisible, 'izq', 'antebrazo').peso * CONFIG_VESTIDO.mascara.pesoManoEstimada, 1e-9)

    // Borde suave y peso parcial.
    const t = tramo(base, 'der', 'antebrazo')
    const cfg = CONFIG_VESTIDO.mascara
    const sobre = (d) => { const len = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y); const n = { x: -(t.b.y - t.a.y) / len, y: (t.b.x - t.a.x) / len }; const m = { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 }; return { x: m.x + n.x * d, y: m.y + n.y * d } }
    const soloAntebrazo = { tramos: [t], tirantes: null }
    const a0 = coberturaMascara(soloAntebrazo, sobre(t.radio * (1 - cfg.borde) * 0.9).x, sobre(t.radio * (1 - cfg.borde) * 0.9).y)
    const a1 = coberturaMascara(soloAntebrazo, sobre(t.radio * (1 - cfg.borde / 2)).x, sobre(t.radio * (1 - cfg.borde / 2)).y)
    const a2 = coberturaMascara(soloAntebrazo, sobre(t.radio * 1.01).x, sobre(t.radio * 1.01).y)
    comprobar('borde suave: núcleo 1, mitad del borde entre 0 y 1, fuera 0', Math.abs(a0 - t.peso) < 1e-9 && a1 > 0.2 && a1 < 0.8 && a2 === 0, `${a0.toFixed(2)} ${a1.toFixed(2)} ${a2.toFixed(2)}`)
    const medio = coberturaMascara({ tramos: [{ ...t, peso: 0.5 }], tirantes: null }, sobre(0).x, sobre(0).y)
    cerca('peso 0,5 del seguidor: cobertura 0,5 (aparece y desaparece gradualmente)', medio, 0.5, 1e-9)
    comprobar('radio del antebrazo ∝ ancho de hombros de referencia', Math.abs(t.radio - cfg.radios.antebrazo * base.def.diagnostico.anchoReferencia) < 1e-9)
    // La malla coincide con la cobertura evaluada en cada vértice.
    let maxDif = 0
    const { posiciones, alfas, numVertices } = base.mascara
    const porTramo = numVertices / 6
    for (let v = 0; v < numVertices; v += 1) {
      const tr = base.m.tramos[Math.floor(v / porTramo)]
      const solo = coberturaMascara({ tramos: [tr], tirantes: base.m.tirantes }, posiciones[3 * v], posiciones[3 * v + 1])
      maxDif = Math.max(maxDif, Math.abs(solo - alfas[v]))
    }
    // Tolerancia 1e-4: las posiciones se guardan en Float32Array (redondeo).
    comprobar('alfa de cada vértice de la malla = cobertura de su tramo en ese punto', maxDif < 1e-4, `${maxDif.toExponential(1)}`)
    let sinExcepcion = true
    try {
      const m = crearMascaraBrazosVestido()
      const vacia = m.actualizar(null, null, null, null)
      sinExcepcion = vacia.tramos.every((x) => x.peso === 0) && Array.from(m.alfas).every((a) => a === 0)
    } catch { sinExcepcion = false }
    comprobar('sin puntos, marco ni estado: no falla y no recorta nada', sinExcepcion)
  }
}

// ===========================================================================
console.log('\n--- 5. Integración del renderizador y de la capa del vestido ---')
// ===========================================================================
{
  // --- Registro de capas: el vestido tiene la suya; las demás, las mismas.
  comprobar('capa del vestido registrada', CAPAS_POR_TIPO.vestido === crearCapaVestido)
  comprobar('las demás capas son las de siempre', CAPAS_POR_TIPO.camiseta === crearCapaCamiseta && CAPAS_POR_TIPO.buzo === crearCapaBuzo && CAPAS_POR_TIPO['camiseta-clasica'] === crearCapaCamisetaClasica)
  comprobar('los 4 tipos registrados tienen capa', TODOS_LOS_TIPOS_PRENDA.every((t) => typeof CAPAS_POR_TIPO[t.id] === 'function'))
  igual('registro de capas inmutable', Object.isFrozen(CAPAS_POR_TIPO), true)

  // --- Dobles de prueba (Three.js real; sin WebGL ni DOM).
  const lienzoFalso = () => {
    const oyentes = {}
    return {
      className: '', setAttribute() {}, remove() { this.eliminado = true },
      addEventListener(t, fn) { (oyentes[t] ??= new Set()).add(fn) },
      removeEventListener(t, fn) { oyentes[t]?.delete(fn) },
      disparar(t) { for (const fn of oyentes[t] ?? []) fn({ preventDefault() {} }) },
    }
  }
  const rendererFalso = () => {
    const r = {
      autoClear: true, renders: [], llamadas: [],
      setPixelRatio(v) { r.llamadas.push(['setPixelRatio', v]) },
      setClearColor(c, a) { r.llamadas.push(['setClearColor', c, a]) },
      setSize(w, h) { r.llamadas.push(['setSize', w, h]) },
      render(escena, camara) {
        const mallas = []
        escena.traverseVisible((o) => { if (o.isMesh) mallas.push(o) })
        r.renders.push({ escena, camara, autoClear: r.autoClear, mallas })
      },
      dispose() { r.llamadas.push(['dispose']) },
      forceContextLoss() { r.llamadas.push(['forceContextLoss']) },
    }
    return r
  }

  // --- Renderizador del vestido: compartido + pasada de máscara.
  const def = crearDeformadorVestido(N.cafe)
  const seg = crearSeguidorVestido()
  const mascara = crearMascaraBrazosVestido()
  const vientre = { x: CM.cx - 0.1 * CM.S, y: CM.y0 + 0.75 * CM.L }
  const pose = { izq: { codo: { x: hIzq.x + 0.1 * CM.S, y: hIzq.y + 0.8 * CM.S }, muneca: vientre, mano: { x: vientre.x - 0.15 * CM.S, y: vientre.y } } }
  for (let i = 0; i < 20; i += 1) {
    const p = puntosPose(CM, pose)
    const m = def.marco(CM.medidas)
    const e = seg.actualizar(p, T0 + i * MS, m)
    def.actualizar(m, e)
    mascara.actualizar(p, m, e, def.diagnostico)
  }
  let renderer = null
  const contenedor = { hijos: [], appendChild(n) { this.hijos.push(n) } }
  const rend = crearRenderizadorVestido(contenedor, def.topologia, def.posiciones, {
    ancho: ANCHO, alto: ALTO, sombras: def.sombras, mascaraVestido: mascara,
    crearLienzo: lienzoFalso, crearRenderer: (c) => (renderer = rendererFalso(c)),
  })
  comprobar('el lienzo se añade al contenedor (renderizador compartido)', contenedor.hijos.length === 1 && rend.canvas === contenedor.hijos[0])
  comprobar('configuración del renderer intacta (pixelRatio 1, fondo transparente)', renderer.llamadas.some((l) => l[0] === 'setPixelRatio' && l[1] === 1) && renderer.llamadas.some((l) => l[0] === 'setClearColor' && l[2] === 0))
  rend.establecerTextura({ dispose() {} })
  igual('dibujar(true): devuelve true', rend.dibujar(true), true)
  igual('cada cuadro hace 2 pasadas: vestido y máscara', renderer.renders.length, 2)
  const [pVestido, pMascara] = renderer.renders
  comprobar('1.ª pasada: la escena del vestido, borrando el lienzo', pVestido.autoClear === true && pVestido.mallas.some((o) => o.geometry.getAttribute('position').array === def.posiciones))
  comprobar('2.ª pasada: la máscara, SIN borrar el lienzo, con la misma cámara', pMascara.autoClear === false && pMascara.camara === pVestido.camara)
  igual('tras la máscara se restaura autoClear', renderer.autoClear, true)
  const mMascara = pMascara.mallas[0]
  comprobar('la máscara comparte los búferes (sin copias por cuadro)', mMascara.geometry.getAttribute('position').array === mascara.posiciones && mMascara.geometry.getAttribute('alfa').array === mascara.alfas && mMascara.geometry.getIndex().array === mascara.indices)
  const mat = mMascara.material
  comprobar('mezcla de borrado: destino × (1 − alfa) en color y alfa', mat.blending === CustomBlending && mat.blendSrc === ZeroFactor && mat.blendDst === OneMinusSrcAlphaFactor && mat.blendSrcAlpha === ZeroFactor && mat.blendDstAlpha === OneMinusSrcAlphaFactor)
  comprobar('la máscara no usa profundidad y se ve por ambas caras', mat.depthTest === false && mat.depthWrite === false && mat.side === DoubleSide && mat.transparent === true)
  comprobar('el sombreador de la máscara solo escribe alfa (color negro)', /vec4\(0\.0, 0\.0, 0\.0,/.test(mat.fragmentShader) && /attribute float alfa/.test(mat.vertexShader))
  comprobar('la máscara del cuadro tapa la mano sobre el vientre', mascara.cobertura(vientre.x, vientre.y) > 0.98 && Math.max(...mascara.alfas) > 0.98)
  const versionAntes = mMascara.geometry.getAttribute('alfa').version
  rend.dibujar(true)
  comprobar('cada cuadro sube de nuevo posiciones y alfas de la máscara', mMascara.geometry.getAttribute('alfa').version > versionAntes)
  igual('conMascara', rend.conMascara, true)
  rend.establecerMascara(false)
  const antes = renderer.renders.length
  rend.dibujar(true)
  igual('máscara desactivada (desarrollo): una sola pasada', renderer.renders.length - antes, 1)
  rend.establecerMascara(true)
  rend.redimensionar(800, 600)
  comprobar('redimensionar llega al renderer real', renderer.llamadas.some((l) => l[0] === 'setSize' && l[1] === 800 && l[2] === 600))
  rend.destruir()
  comprobar('destruir: libera el renderer y el contexto una sola vez', renderer.llamadas.filter((l) => l[0] === 'dispose').length === 1 && renderer.llamadas.some((l) => l[0] === 'forceContextLoss'))
  // Sin máscara: igual que el compartido.
  let r2 = null
  const sinMascara = crearRenderizadorVestido({ appendChild() {} }, def.topologia, def.posiciones, { crearLienzo: lienzoFalso, crearRenderer: (c) => (r2 = rendererFalso(c)) })
  sinMascara.dibujar(true)
  comprobar('sin máscara: una sola pasada, como el renderizador compartido', r2.renders.length === 1 && sinMascara.conMascara === false)
  sinMascara.destruir()
  // WebGL no disponible: el mismo error que el compartido (la capa lo reconoce).
  let codigo = null
  try { crearRenderizadorVestido({ appendChild() {} }, def.topologia, def.posiciones, { crearLienzo: lienzoFalso, crearRenderer: () => { throw new Error('sin WebGL') } }) } catch (e) { codigo = e?.codigo }
  igual('sin WebGL: error «sin-webgl» del renderizador compartido', codigo, 'sin-webgl')
  comprobar('la textura se carga con la función compartida', cargarTexturaVestido === cargarTexturaCamiseta)

  // --- Capa completa del vestido (ciclo de vida compartido) para los 3 colores.
  const publico = (ruta) => new URL(`../public${ruta}`, import.meta.url)
  const pedidos = []
  const fetchLocal = async (url) => { pedidos.push(url); return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(publico(url), 'utf8')) } }
  const errorOriginal = console.error
  console.error = () => {}
  for (const color of ['cafe', 'negro', 'gris']) {
    pedidos.length = 0
    const prenda = {
      tipo: 'vestido', idProducto: 236,
      imagen: `/mi-vestidor/prendas/vestido-casual-${color}.webp`,
      imagenFrente: `/mi-vestidor/prendas/vestido-casual-${color}-frente.webp`,
      anclajes: `/mi-vestidor/prendas/anclajes-vestido-casual-${color}.json`,
    }
    let rendererCapa = null
    let opcionesRecibidas = null
    let urlTextura = null
    const modulo = {
      crearRenderizadorCamiseta: (c, t, p, o) => { opcionesRecibidas = o; return crearRenderizadorVestido(c, t, p, { ...o, crearLienzo: lienzoFalso, crearRenderer: (cv) => (rendererCapa = rendererFalso(cv)) }) },
      cargarTexturaCamiseta: async (url) => { urlTextura = url; return { dispose() {} } },
    }
    const estados = []
    const capa = crearCapaPrenda({ contenedor: { dataset: {}, appendChild() {} }, prenda, fetch: fetchLocal, cargarRenderizador: async () => modulo, alCambiarEstado: (e) => estados.push(e.estado) })
    await capa.listo
    igual(`${color}: capa lista`, capa.estado.estado, ESTADO_CAPA.LISTA)
    igual(`${color}: anclajes de su color`, pedidos[0], prenda.anclajes)
    igual(`${color}: textura = frente de su color`, urlTextura, prenda.imagenFrente)
    comprobar(`${color}: el renderizador recibe la máscara del vestido y las sombras`, opcionesRecibidas?.mascaraVestido === capa.mascara && opcionesRecibidas?.sombras instanceof Float32Array)
    for (let i = 0; i < 25; i += 1) {
      const marca = 5000 + i * MS
      capa.torso({ estado: 'frontal', valido: true, anguloGiro: 0, metodoGiro: 'profundidad', marcaTiempo: marca, medidas: { ...CM.medidas, marcaTiempo: marca } })
      capa.deteccion({ puntos: puntosPose(CM, pose), puntosMundo: null, marcaTiempo: marca, ancho: ANCHO, alto: ALTO })
    }
    igual(`${color}: el vestido se ve`, capa.visible, true)
    const ultimos = rendererCapa.renders.slice(-2)
    comprobar(`${color}: cada cuadro dibuja vestido + máscara`, rendererCapa.renders.length >= 2 && ultimos[1].autoClear === false && ultimos[1].mallas[0]?.geometry.getAttribute('alfa').array === capa.mascara.alfas)
    comprobar(`${color}: la máscara de la capa tapa la mano sobre el vientre`, capa.mascara.cobertura(vientre.x, vientre.y) > 0.98, `${capa.mascara.cobertura(vientre.x, vientre.y).toFixed(3)}`)
    const zonas = capa.mascara.ultima.tirantes
    comprobar(`${color}: la capa protege los tirantes (zonas calculadas)`, Boolean(zonas?.izq && zonas?.der))
    const ests = capa.estadisticas()
    comprobar(`${color}: estadísticas con los modos de brazos del seguidor`, typeof ests.brazos?.izq === 'string' && ests.cuadros > 0)
    // Cuerpo perdido: se oculta y la máscara queda vacía.
    capa.torso({ estado: 'sin-cuerpo', valido: false, marcaTiempo: 9000, medidas: null })
    capa.deteccion({ puntos: [], puntosMundo: null, marcaTiempo: 9000, ancho: ANCHO, alto: ALTO })
    comprobar(`${color}: sin cuerpo: oculto y máscara vacía`, capa.visible === false && Array.from(capa.mascara.alfas).every((a) => a === 0))
    capa.destruir()
    igual(`${color}: destruida`, capa.estado.estado, ESTADO_CAPA.DESTRUIDA)
    comprobar(`${color}: destruir libera el renderer`, rendererCapa.llamadas.some((l) => l[0] === 'dispose'))
  }
  // Anclajes inválidos: error controlado de la capa.
  const fetchMalo = async () => ({ ok: true, status: 200, json: async () => ({ version: 1, tipo: 'buzo' }) })
  const capaMala = crearCapaPrenda({ contenedor: { dataset: {} }, prenda: { tipo: 'vestido', anclajes: 'x.json', imagen: 'x.webp' }, fetch: fetchMalo, cargarRenderizador: async () => { throw new Error('no debería cargarse') } })
  await capaMala.listo
  comprobar('anclajes que no son de vestido: error «anclajes» (no válidos)', capaMala.estado.estado === ESTADO_CAPA.ERROR && capaMala.estado.codigo === 'anclajes' && /no son válidos/.test(capaMala.estado.mensaje), JSON.stringify(capaMala.estado))
  console.error = errorOriginal
  // El cargador por defecto es el módulo propio del vestido.
  const mod = await import('../src/features/mi-vestidor/render/renderizadorVestido.js')
  comprobar('el módulo del renderizador del vestido expone la interfaz de la capa', typeof mod.crearRenderizadorCamiseta === 'function' && typeof mod.cargarTexturaCamiseta === 'function')
}

// ===========================================================================
console.log('\n--- 6. Producto 236 integrado: carga real de los tres colores ---')
// ===========================================================================
// Cadena REAL de la tienda: obtenerPrendaVirtual → crearCapaPrenda → capa del
// vestido → import() por defecto de renderizadorVestido.js →
// cargarTexturaCamiseta compartida. Solo se sustituye lo que Node no tiene:
// lienzo, renderer WebGL y createImageBitmap (este, solo durante la prueba).
{
  const { obtenerPrendaVirtual, PRENDAS_VIRTUALES_ADICIONALES } = await import('../src/features/mi-vestidor/prendas/prendasVirtuales.js')
  const tamanoWebp = (b) => {
    if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null
    const trozo = b.toString('ascii', 12, 16)
    if (trozo === 'VP8X') return { ancho: 1 + b.readUIntLE(24, 3), alto: 1 + b.readUIntLE(27, 3) }
    if (trozo === 'VP8L') { const v = b.readUInt32LE(21); return { ancho: 1 + (v & 0x3fff), alto: 1 + ((v >> 14) & 0x3fff) } }
    if (trozo === 'VP8 ') return { ancho: b.readUInt16LE(26) & 0x3fff, alto: b.readUInt16LE(28) & 0x3fff }
    return null
  }
  const lienzoFalso = () => ({ className: '', setAttribute() {}, remove() {}, addEventListener() {}, removeEventListener() {} })
  const crearRendererFalso = () => {
    const r = {
      autoClear: true, renders: [], llamadas: [],
      setPixelRatio() {}, setClearColor() {}, setSize() {},
      render(escena) {
        const mallas = []
        escena.traverseVisible((o) => { if (o.isMesh) mallas.push(o) })
        r.renders.push({ autoClear: r.autoClear, mallas })
      },
      dispose() { r.llamadas.push('dispose') },
      forceContextLoss() { r.llamadas.push('forceContextLoss') },
    }
    return r
  }
  const bitmapOriginal = globalThis.createImageBitmap
  const errorOriginal = console.error
  const errores = []
  console.error = (...a) => errores.push(a.join(' '))
  try {
    for (const [color, clave] of [['Cafe', 'cafe'], ['Negro', 'negro'], ['Gris', 'gris']]) {
      const prenda = obtenerPrendaVirtual({ id_producto: 236, categoryId: 'vestidos' }, color)
      comprobar(`${color}: prenda del registro (adicional, tipo vestido)`, prenda && PRENDAS_VIRTUALES_ADICIONALES.includes(prenda) && prenda.tipo === 'vestido' && prenda.id === `vestido-casual-${clave}`)
      comprobar(`${color}: la capa del tipo es la del vestido`, CAPAS_POR_TIPO[prenda.tipo] === crearCapaVestido)
      const pedidos = []
      const bitmaps = []
      const fetchLocal = async (url) => {
        pedidos.push(url)
        const bytes = readFileSync(new URL(`../public${url}`, import.meta.url))
        return { ok: true, status: 200, json: async () => JSON.parse(bytes.toString('utf8')), blob: async () => ({ bytes }) }
      }
      // Bitmap con el tamaño REAL del WebP descargado (la textura compartida
      // comprueba que coincida con los anclajes).
      globalThis.createImageBitmap = async (blob) => { const t = tamanoWebp(blob.bytes); const b = { width: t.ancho, height: t.alto, close() {} }; bitmaps.push(b); return b }
      let renderer = null
      const capa = crearCapaPrenda({
        contenedor: { dataset: {}, appendChild() {} },
        prenda,
        fetch: fetchLocal,
        // SIN cargarRenderizador: se usa el import() por defecto de la capa.
        opcionesRenderizador: { crearLienzo: lienzoFalso, crearRenderer: () => (renderer = crearRendererFalso()) },
      })
      await capa.listo
      igual(`${color}: capa lista con el renderizador por defecto`, capa.estado.estado, ESTADO_CAPA.LISTA)
      igual(`${color}: 1.º pedido = sus anclajes`, pedidos[0], `/mi-vestidor/prendas/anclajes-vestido-casual-${clave}.json`)
      igual(`${color}: 2.º pedido = su imagen frontal`, pedidos[1], `/mi-vestidor/prendas/vestido-casual-${clave}-frente.webp`)
      comprobar(`${color}: no pide recursos de otro color ni de otra prenda`, pedidos.length === 2 && pedidos.every((u) => u.includes(`vestido-casual-${clave}`)), pedidos.join(' '))
      comprobar(`${color}: textura de 1024×1536 aceptada (igual que los anclajes)`, bitmaps.length === 1 && bitmaps[0].width === 1024 && bitmaps[0].height === 1536)
      for (let i = 0; i < 25; i += 1) {
        const marca = 7000 + i * MS
        capa.torso({ estado: 'frontal', valido: true, anguloGiro: 0, metodoGiro: 'profundidad', marcaTiempo: marca, medidas: { ...CM.medidas, marcaTiempo: marca } })
        capa.deteccion({ puntos: puntosPose(CM, { izq: { codo: { x: hIzq.x + 0.1 * CM.S, y: hIzq.y + 0.8 * CM.S }, muneca: { x: CM.cx - 0.1 * CM.S, y: CM.y0 + 0.75 * CM.L } } }), puntosMundo: null, marcaTiempo: marca, ancho: ANCHO, alto: ALTO })
      }
      igual(`${color}: el vestido se ve`, capa.visible, true)
      const [ultVestido, ultMascara] = renderer.renders.slice(-2)
      comprobar(`${color}: usa renderizadorVestido (cada cuadro: vestido + máscara)`, renderer.renders.length % 2 === 0 && ultVestido.autoClear === true && ultMascara.autoClear === false && ultMascara.mallas[0]?.geometry.getAttribute('alfa')?.array === capa.mascara.alfas)
      const malla = ultVestido.mallas.find((m) => m.material.map)
      comprobar(`${color}: el vestido se dibuja con su textura`, Boolean(malla?.material.map?.image) && malla.material.map.image === bitmaps[0])
      comprobar(`${color}: la mano sobre el vientre queda por delante`, capa.mascara.cobertura(CM.cx - 0.1 * CM.S, CM.y0 + 0.75 * CM.L) > 0.98)
      capa.destruir()
      comprobar(`${color}: destruir libera el renderer y el contexto`, renderer.llamadas.includes('dispose') && renderer.llamadas.includes('forceContextLoss'))
    }
    igual('ningún error durante la carga de los tres colores', errores.length, 0)
  } finally {
    globalThis.createImageBitmap = bitmapOriginal
    console.error = errorOriginal
  }
}

// ===========================================================================
console.log('\n--- 7. Fase 1 del ajuste: proporciones de la parte de arriba con L/S 1,35 · 1,5 · 1,65 ---')
// ===========================================================================
// Los tirantes, el escote y la sisa se colocan con las proporciones de SU
// foto desde los hombros (no dependen del largo del torso de MediaPipe); el
// tramo axila → cadera absorbe la diferencia con una transición continua.
// Medidas en unidades de S (ancho entre los puntos de los hombros): no son
// dimensiones corporales universales.
{
  const CC = CONFIG_VESTIDO.cuerpo
  const RELACIONES = [1.35, 1.5, 1.65]
  const S = 120
  for (const color of ['cafe', 'negro', 'gris']) {
    const n = N[color]
    if (!n) continue
    const topo = construirTopologiaVestido(n)
    const { tirantes: T, cuello: Cu, axila: A, cadera: H } = n.niveles
    const filas = []
    for (const LS of RELACIONES) {
      const c = cuerpo({ S, L: S * LS })
      const marco = calcularMarcoVestido(c.medidas)
      const esc = calcularEscalasVestido(marco, topo)
      const enEje = (Y) => mapear(n, [{ x: n.eje, y: Y }], marco, esc)[0]
      const pT = enEje(T), pCu = enEje(Cu), pA = enEje(A), pH = enEje(H)
      const kySup = CC.escalaVerticalCuerpo * esc.kx
      const et = `${color} L/S ${LS}`
      cerca(`${et}: extremo de los tirantes ${CC.alturaTirante}·S sobre los hombros`, pT.y, c.y0 - CC.alturaTirante * S, 0.5)
      // Tirante visible (extremo → escote) con las proporciones de la foto (±1 %).
      const tirante = pCu.y - pT.y
      comprobar(`${et}: tirante visible = (escote − tirantes) × kx de su foto (±1 %)`, Math.abs(tirante / ((Cu - T) * kySup) - 1) < 0.01, `${(tirante / S).toFixed(3)}·S`)
      cerca(`${et}: sisa (axila) con las proporciones de la foto`, pA.y - pT.y, (A - T) * kySup, 0.5)
      // Sin límite, la cadera de la foto llega a las caderas del cuerpo; con
      // la transición limitada queda por encima exactamente lo que falta.
      const limitada = esc.ky / esc.kx >= CC.transicionMax - 1e-9
      const falta = esc.alcance - perfilVerticalVestido(topo, esc).vH
      if (limitada) comprobar(`${et}: transición en su límite → la cadera del vestido no se fuerza (${(falta / S).toFixed(3)}·S por encima)`, falta > 0 && Math.abs(pH.y - (c.y0 + c.L - falta)) < 0.5 && Math.abs(pH.x - c.cx) < 0.5)
      else comprobar(`${et}: el nivel de cadera de la foto va a las caderas del cuerpo`, dist(pH, { x: c.cx, y: c.y0 + c.L }) < 0.5, `${dist(pH, { x: c.cx, y: c.y0 + c.L }).toFixed(2)} px`)
      comprobar(`${et}: escala de transición dentro de sus límites`, esc.ky / esc.kx >= CC.transicionMin - 1e-9 && esc.ky / esc.kx <= CC.transicionMax + 1e-9, (esc.ky / esc.kx).toFixed(3))
      // Continuidad de la escala vertical local en la axila y en la cadera.
      const perfil = perfilVerticalVestido(topo, esc)
      const local = (Y, h = 0.5) => (perfil.v(Y + h) - perfil.v(Y - h)) / (2 * h)
      comprobar(`${et}: escala local continua en la axila (sin quiebre)`, Math.abs(local(A - 1) - local(A + 1)) / kySup < 0.01, `${(local(A - 1) / esc.kx).toFixed(3)} → ${(local(A + 1) / esc.kx).toFixed(3)}`)
      comprobar(`${et}: escala local en la cadera = la de la falda (sin quiebre)`, Math.abs(local(H - 0.5, 0.5) / esc.kyFalda - 1) < 0.01 && Math.abs(enEje(H + 2).y - pH.y - 2 * esc.kyFalda) < 0.05, `${(local(H - 0.5, 0.5) / esc.kx).toFixed(3)} / ${(esc.kyFalda / esc.kx).toFixed(3)}`)
      cerca(`${et}: la falda usa la escala media del cuerpo (como antes), no la de transición`, esc.kyFalda, Math.min(Math.max(esc.alcance / (H - T), esc.kx / CC.anisotropiaFaldaMax), esc.kx * CC.anisotropiaFaldaMax), 1e-9)
      let monotona = true
      for (let Y = T; Y < H; Y += 4) if (!(perfil.v(Y + 4) > perfil.v(Y))) monotona = false
      comprobar(`${et}: el perfil vertical crece siempre (no se pliega)`, monotona)
      // Ningún triángulo invertido.
      const pos = new Float32Array(topo.numVertices * 3)
      comprobar(`${et}: posiciones finitas`, calcularPosicionesVestido(topo, marco, esc, { elevacion: { izq: 0, der: 0 }, falda: null }, CONFIG_VESTIDO, pos))
      let signo = 0, invertidos = 0
      for (let i = 0; i < topo.indices.length; i += 3) {
        const [a, b, d] = [topo.indices[i], topo.indices[i + 1], topo.indices[i + 2]]
        const area = (pos[3 * b] - pos[3 * a]) * (pos[3 * d + 1] - pos[3 * a + 1]) - (pos[3 * b + 1] - pos[3 * a + 1]) * (pos[3 * d] - pos[3 * a])
        const areaFoto = (topo.foto[2 * b] - topo.foto[2 * a]) * (topo.foto[2 * d + 1] - topo.foto[2 * a + 1]) - (topo.foto[2 * b + 1] - topo.foto[2 * a + 1]) * (topo.foto[2 * d] - topo.foto[2 * a])
        const s2 = Math.sign(area * areaFoto)
        if (!signo) signo = s2
        if (s2 !== signo) invertidos += 1
      }
      igual(`${et}: ningún triángulo invertido`, invertidos, 0)
      filas.push({ LS, tirante: tirante / S, escote: (pCu.y - c.y0) / S, axila: (pA.y - c.y0) / S, kyKx: esc.ky / esc.kx, faldaKx: esc.kyFalda / esc.kx, falta: limitada ? falta / S : 0 })
    }
    // Independencia del largo del torso: la parte de arriba no cambia con L/S.
    const rango = (k) => Math.max(...filas.map((f) => f[k])) - Math.min(...filas.map((f) => f[k]))
    comprobar(`${color}: tirante visible igual con L/S 1,35 – 1,65`, rango('tirante') < 0.002, rango('tirante').toFixed(4))
    comprobar(`${color}: el escote no baja al alargarse el torso`, rango('escote') < 0.002, rango('escote').toFixed(4))
    comprobar(`${color}: la axila no baja al alargarse el torso`, rango('axila') < 0.002, rango('axila').toFixed(4))
    comprobar(`${color}: la transición absorbe el largo del torso (ky crece con L/S)`, filas[0].kyKx < filas[1].kyKx && filas[1].kyKx <= filas[2].kyKx)
    for (const f of filas) console.log(`   ${color} L/S ${f.LS}: tirante visible ${f.tirante.toFixed(3)}·S | escote ${f.escote.toFixed(3)}·S y axila ${f.axila.toFixed(3)}·S bajo la línea de hombros | ky/kx transición ${f.kyKx.toFixed(3)} | falda ${f.faldaKx.toFixed(3)}${f.falta ? ` | cadera del vestido ${f.falta.toFixed(3)}·S por encima` : ''}`)

    // Torso fuera de rango: la transición se limita y la cadera no se fuerza;
    // los tirantes y el escote siguen en su sitio.
    for (const LS of [0.9, 2.4]) {
      const c = cuerpo({ S, L: S * LS })
      const marco = calcularMarcoVestido(c.medidas)
      const esc = calcularEscalasVestido(marco, topo)
      const enEje = (Y) => mapear(n, [{ x: n.eje, y: Y }], marco, esc)[0]
      const limite = LS < 1 ? CC.transicionMin : CC.transicionMax
      cerca(`${color} L/S ${LS}: transición limitada a ${limite}·kx`, esc.ky / esc.kx, limite, 1e-9)
      cerca(`${color} L/S ${LS}: tirantes siguen ${CC.alturaTirante}·S sobre los hombros`, enEje(T).y, c.y0 - CC.alturaTirante * S, 0.5)
      cerca(`${color} L/S ${LS}: escote con las proporciones de la foto`, enEje(Cu).y - enEje(T).y, (Cu - T) * CC.escalaVerticalCuerpo * esc.kx, 0.5)
      const pos = new Float32Array(topo.numVertices * 3)
      comprobar(`${color} L/S ${LS}: posiciones finitas`, calcularPosicionesVestido(topo, marco, esc, { elevacion: { izq: 0, der: 0 }, falda: null }, CONFIG_VESTIDO, pos))
    }

    // Brazos arriba: el alcance se congela con las escalas (los hombros de
    // MediaPipe suben y se juntan, el vestido no).
    {
      const c = cuerpo({ S, L: S * 1.5 })
      const arriba = cuerpo({ S: S * 0.92, L: S * 1.5 * 1.07, y0: c.y0 - S * 1.5 * 0.07 })
      const def = crearDeformadorVestido(n)
      for (let i = 0; i < 12; i += 1) def.actualizar(def.marco(c.medidas), brazos(c, 0))
      const alcance0 = def.diagnostico.escalas.alcance
      const P0 = Float32Array.from(def.posiciones)
      for (let i = 0; i < 25; i += 1) def.actualizar(def.marco(arriba.medidas), brazos(arriba, 175))
      comprobar(`${color}: brazos arriba, el alcance queda congelado (±1 %)`, Math.abs(def.diagnostico.escalas.alcance / alcance0 - 1) < 0.01, (def.diagnostico.escalas.alcance / alcance0).toFixed(4))
      let mov = 0
      for (let i = 0; i < topo.numVertices; i += 1) if (def.topologia.foto[2 * i + 1] < A) mov = Math.max(mov, Math.hypot(def.posiciones[3 * i] - P0[3 * i], def.posiciones[3 * i + 1] - P0[3 * i + 1]))
      comprobar(`${color}: brazos arriba, tirantes y escote se mueven menos de 2 px`, mov < 2, `${mov.toFixed(2)} px`)
      comprobar(`${color}: brazos arriba, posiciones finitas`, def.posiciones.every(Number.isFinite))
    }
  }
}

// ===========================================================================
console.log('\n--- 8. Objetivos corporales del escote y los tirantes + calibración (desarrollo) ---')
// ===========================================================================
// Los valores de esta sección son de PRUEBA (no calibrados): solo comprueban
// que la malla lleva el escote, el apoyo y la separación de los tirantes
// exactamente a donde dice la configuración, con cualquier cuerpo.
{
  const mapearCon = (cfg, n, puntos, marco, esc) => {
    const topo = construirTopologiaVestido(n, cfg)
    const foto = Float32Array.from(puntos.flatMap((q) => [q.x, q.y]))
    const salida = new Float32Array(puntos.length * 3)
    const ok = calcularPosicionesVestido({ ...topo, foto, numVertices: puntos.length }, marco, esc, { elevacion: { izq: 0, der: 0 }, falda: null }, cfg, salida)
    return ok ? puntos.map((_, i) => ({ x: salida[3 * i], y: salida[3 * i + 1] })) : null
  }
  const conCuerpo = (valores) => crearConfigCalibrable(CONFIG_VESTIDO, valores).config
  const PRUEBA = { escote: 0.22, apoyo: 0.15, tirantes: 0.7, corpino: 0.9 }
  const cfg = conCuerpo(PRUEBA)

  // Valores por defecto (null): idéntico a la fase 1.
  igual('por defecto el escote se deduce de la foto (sin calibrar)', CONFIG_VESTIDO.cuerpo.alturaEscote, null)
  igual('por defecto la separación de los tirantes es la de la foto (sin calibrar)', CONFIG_VESTIDO.cuerpo.separacionTirantes, null)

  for (const color of ['cafe', 'negro', 'gris']) {
    const n = N[color]
    if (!n) continue
    const { tirantes: T, cuello: Cu, axila: A, cadera: H } = n.niveles
    const topo = construirTopologiaVestido(n, cfg)
    // Con escote nulo la calibración no cambia nada respecto a la fase 1.
    {
      const marco = calcularMarcoVestido(cuerpo({ S: 120, L: 180 }).medidas)
      const base = calcularEscalasVestido(marco, topo)
      const nulo = conCuerpo({ escote: null, tirantes: null })
      const pts = [{ x: n.eje, y: T }, { x: n.eje, y: Cu }, { x: n.eje, y: A }, pxFoto(n, n.puntos.tiranteIzquierdo)]
      const a1 = mapearCon(CONFIG_VESTIDO, n, pts, marco, base)
      const a2 = mapearCon(nulo, n, pts, marco, calcularEscalasVestido(marco, topo, nulo))
      comprobar(`${color}: escote y separación nulos = fase 1 exacta`, a1.every((q, i) => dist(q, a2[i]) < 1e-6))
    }
    let peorEscote = 0, peorApoyo = 0, peorSep = 0
    for (const S of [100, 120, 150]) {
      for (const LS of [1.35, 1.5, 1.65]) {
        const c = cuerpo({ S, L: S * LS })
        const marco = calcularMarcoVestido(c.medidas)
        const esc = calcularEscalasVestido(marco, topo, cfg)
        const [pT, pCu, pA, pH, tI, tD] = mapearCon(cfg, n, [{ x: n.eje, y: T }, { x: n.eje, y: Cu }, { x: n.eje, y: A }, { x: n.eje, y: H }, pxFoto(n, n.puntos.tiranteIzquierdo), pxFoto(n, n.puntos.tiranteDerecho)], marco, esc)
        peorApoyo = Math.max(peorApoyo, Math.abs(pT.y - (c.y0 - PRUEBA.apoyo * S)))
        peorEscote = Math.max(peorEscote, Math.abs(pCu.y - (c.y0 + PRUEBA.escote * S)))
        peorSep = Math.max(peorSep, Math.abs(dist(tI, tD) - PRUEBA.tirantes * S))
        const et = `${color} S=${S} L/S ${LS}`
        // La axila no se mueve: misma posición que sin calibrar (fase 1).
        const escF1 = calcularEscalasVestido(marco, topo)
        const pAF1 = mapearCon(CONFIG_VESTIDO, n, [{ x: n.eje, y: A }], marco, escF1)[0]
        comprobar(`${et}: la axila queda donde en la fase 1`, dist(pA, pAF1) < 1e-6, `${dist(pA, pAF1).toExponential(1)} px`)
        const perfil = perfilVerticalVestido(topo, esc, cfg)
        const local = (Y, h = 0.01) => (perfil.v(Y + h) - perfil.v(Y - h)) / (2 * h)
        comprobar(`${et}: escala continua en el escote y en la axila`, Math.abs(local(Cu - 0.03) - local(Cu + 0.03)) / esc.kx < 0.01 && Math.abs(local(A - 0.03) - local(A + 0.03)) / esc.kx < 0.01,
          `escote ${(local(Cu - 0.03) / esc.kx).toFixed(3)}→${(local(Cu + 0.03) / esc.kx).toFixed(3)} axila ${(local(A - 0.03) / esc.kx).toFixed(3)}→${(local(A + 0.03) / esc.kx).toFixed(3)}`)
        let monotona = true
        for (let Y = T; Y < H; Y += 3) if (!(perfil.v(Y + 3) > perfil.v(Y))) monotona = false
        comprobar(`${et}: perfil vertical sin pliegues`, monotona)
        const limitada = esc.ky / esc.kx >= CONFIG_VESTIDO.cuerpo.transicionMax - 1e-9
        if (!limitada) comprobar(`${et}: la cadera de la foto sigue llegando a las caderas (fase 1 intacta)`, dist(pH, { x: c.cx, y: c.y0 + c.L }) < 0.5)
        const pos = new Float32Array(topo.numVertices * 3)
        calcularPosicionesVestido(topo, marco, esc, { elevacion: { izq: 0, der: 0 }, falda: null }, cfg, pos)
        let signo = 0, invertidos = 0
        for (let i = 0; i < topo.indices.length; i += 3) {
          const [a, b, d] = [topo.indices[i], topo.indices[i + 1], topo.indices[i + 2]]
          const ar = (pos[3 * b] - pos[3 * a]) * (pos[3 * d + 1] - pos[3 * a + 1]) - (pos[3 * b + 1] - pos[3 * a + 1]) * (pos[3 * d] - pos[3 * a])
          const af = (topo.foto[2 * b] - topo.foto[2 * a]) * (topo.foto[2 * d + 1] - topo.foto[2 * a + 1]) - (topo.foto[2 * b + 1] - topo.foto[2 * a + 1]) * (topo.foto[2 * d] - topo.foto[2 * a])
          const s2 = Math.sign(ar * af)
          if (!signo) signo = s2
          if (s2 !== signo || s2 === 0) invertidos += 1
        }
        igual(`${et}: ningún triángulo invertido ni degenerado`, invertidos, 0)
      }
    }
    comprobar(`${color}: el extremo de los tirantes queda en apoyo·S sobre los hombros (cualquier S y L/S)`, peorApoyo < 0.5, `${peorApoyo.toFixed(3)} px`)
    comprobar(`${color}: el centro del escote queda en escote·S bajo los hombros (cualquier S y L/S)`, peorEscote < 0.5, `${peorEscote.toFixed(3)} px`)
    comprobar(`${color}: los tirantes quedan separados tirantes·S (cualquier S y L/S)`, peorSep < 0.5, `${peorSep.toFixed(3)} px`)

    // Deformador con la configuración calibrable: cambiar el escote en vivo
    // lo mueve al nuevo objetivo (suavizado, sin saltos) y la máscara de los
    // tirantes lo sigue.
    {
      const calib = crearConfigCalibrable(CONFIG_VESTIDO, { escote: 0.3, apoyo: 0.12 })
      const def = crearDeformadorVestido(n, calib.config)
      const c = cuerpo({ S: 120, L: 180 })
      const escoteActual = () => {
        const pf = perfilVerticalVestido(def.topologia, def.diagnostico.escalas, calib.config)
        return (pf.v(Cu) - pf.v(T)) / 120 - calib.config.cuerpo.alturaTirante
      }
      for (let i = 0; i < 15; i += 1) def.actualizar(def.marco(c.medidas), null)
      cerca(`${color}: deformador con escote 0,3·S`, escoteActual(), 0.3, 1e-3)
      calib.ajustar({ escote: 0.2 })
      def.actualizar(def.marco(c.medidas), null)
      const tras1 = escoteActual()
      comprobar(`${color}: al cambiar en vivo, el primer cuadro se mueve con suavizado (sin salto)`, tras1 < 0.3 && tras1 > 0.2 + 1e-3, tras1.toFixed(3))
      for (let i = 0; i < 20; i += 1) def.actualizar(def.marco(c.medidas), null)
      cerca(`${color}: … y llega al nuevo objetivo (0,2·S)`, escoteActual(), 0.2, 1e-3)
      const zt = def.diagnostico.tirantes
      comprobar(`${color}: zonas de los tirantes (máscara) finitas y sobre los hombros`, [zt.izq, zt.der].every((z) => z && [z.a.x, z.a.y, z.b.x, z.b.y, z.radio].every(Number.isFinite) && z.a.y < c.y0))
      comprobar(`${color}: posiciones finitas tras la calibración en vivo`, def.posiciones.every(Number.isFinite))
    }
  }

  // --- Lectura de la URL (solo desarrollo) y configuración calibrable.
  const u = leerCalibracionURL('?mv-escote=0.22&mv-apoyo=0.15&mv-tirantes=0.7&mv-corpino=0.9')
  comprobar('URL: lee los cuatro parámetros', u.activa && u.avisos.length === 0 && u.valores.escote === 0.22 && u.valores.apoyo === 0.15 && u.valores.tirantes === 0.7 && u.valores.corpino === 0.9)
  igual('URL sin parámetros mv-: calibración inactiva', leerCalibracionURL('?color=Cafe').activa, false)
  igual('URL vacía o ausente: inactiva', leerCalibracionURL(undefined).activa, false)
  comprobar('URL con mv-calibrar: activa sin valores', leerCalibracionURL('?mv-calibrar').activa && Object.keys(leerCalibracionURL('?mv-calibrar').valores).length === 0)
  const fuera = leerCalibracionURL('?mv-escote=2&mv-apoyo=abc&mv-tirantes=')
  comprobar('URL: valores fuera de rango o no numéricos se ignoran con aviso', fuera.activa && Object.keys(fuera.valores).length === 0 && fuera.avisos.length === 3)
  const cc = crearConfigCalibrable(CONFIG_VESTIDO, { escote: 0.25 })
  comprobar('configuración calibrable: copia, el original queda intacto', cc.config.cuerpo.alturaEscote === 0.25 && CONFIG_VESTIDO.cuerpo.alturaEscote === null && cc.config.mascara === CONFIG_VESTIDO.mascara)
  igual('ajuste con parámetro desconocido: aviso', cc.ajustar({ cuello: 0.1 }).length, 1)
  igual('ajuste fuera de rango: aviso y sin cambio', [cc.ajustar({ escote: 0.9 }).length, cc.config.cuerpo.alturaEscote].join(), '1,0.25')
  cc.ajustar({ escote: null })
  igual('escote null: vuelve a la proporción de la foto', cc.config.cuerpo.alturaEscote, null)
  comprobar('cuatro parámetros calibrables con su rango', Object.values(PARAMETROS_CALIBRACION).every((p) => p.url.startsWith('mv-') && p.min < p.max) && Object.keys(PARAMETROS_CALIBRACION).join() === 'escote,apoyo,tirantes,corpino')
  // Fuera del servidor de desarrollo (Node, producción) nunca se activa,
  // aunque la URL lo pida.
  const ventanaOriginal = globalThis.window
  globalThis.window = { location: { search: '?mv-escote=0.22' } }
  const errorConsola = console.error
  console.error = () => {} // la capa sin prenda registra un error de carga esperado
  try {
    const capa = crearCapaVestido({ cargarRenderizador: async () => ({}) })
    comprobar('fuera de desarrollo: la URL no cambia nada ni crea calibrarVestido()', typeof globalThis.window.calibrarVestido === 'undefined')
    capa.destruir?.()
  } finally {
    console.error = errorConsola
    if (ventanaOriginal === undefined) delete globalThis.window
    else globalThis.window = ventanaOriginal
  }
}

// ===========================================================================
console.log('\n--- 9. Escote y apoyo calibrados: la sisa en la axila, la cintura, la cadera, la transición y la falda NO cambian ---')
// ===========================================================================
// Se comparan TODOS los vértices de la malla que están a la altura de la
// axila o por debajo (Y ≥ axila en la foto) contra el resultado de la fase 1
// (configuración sin calibrar). Deben ser idénticos.
{
  const conCuerpo = (valores) => crearConfigCalibrable(CONFIG_VESTIDO, valores).config
  const PRUEBAS = [
    ['apoyo 0,15', { apoyo: 0.15 }],
    ['escote 0,26', { escote: 0.26 }],
    ['tirantes 0,70', { tirantes: 0.7 }],
    ['apoyo 0,15 + escote 0,26 + tirantes 0,70', { apoyo: 0.15, escote: 0.26, tirantes: 0.7 }],
    ['escote 0,18 (muy alto)', { escote: 0.18 }],
    ['escote 0,40 (bajo)', { escote: 0.4 }],
    ['apoyo 0,25 + escote 0,20', { apoyo: 0.25, escote: 0.2 }],
    ['apoyo 0,02', { apoyo: 0.02 }],
    ['corpiño 0,85 (sin escote)', { corpino: 0.85 }],
  ]
  const RODILLAS = (c) => ({ izq: { x: c.cx + 0.25 * c.S, y: c.y0 + c.L * 1.9 }, der: { x: c.cx - 0.2 * c.S, y: c.y0 + c.L * 1.9 }, peso: 1 })
  for (const color of ['cafe', 'negro', 'gris']) {
    const n = N[color]
    if (!n) continue
    const { tirantes: T, cuello: Cu, axila: A, cintura: W, cadera: H } = n.niveles
    const topo = construirTopologiaVestido(n)
    const inferiores = Array.from({ length: topo.numVertices }, (_, i) => i).filter((i) => topo.foto[2 * i + 1] >= A)
    comprobar(`${color}: hay vértices de la sisa (axila), cintura, cadera y falda que comparar`, inferiores.length > 0.6 * topo.numVertices && inferiores.some((i) => topo.foto[2 * i + 1] < W) && inferiores.some((i) => topo.foto[2 * i + 1] > H), `${inferiores.length} de ${topo.numVertices}`)
    for (const [nombre, valores] of PRUEBAS) {
      const cfg = conCuerpo(valores)
      let peor = 0, peorFalda = 0, escalasIguales = true, peorSuperior = 0
      for (const S of [100, 150]) {
        for (const LS of [1.35, 1.5, 1.65, 1.9]) {
          const c = cuerpo({ S, L: S * LS, inclinacion: LS === 1.5 ? 6 : 0 })
          const marco = calcularMarcoVestido(c.medidas)
          const e1 = calcularEscalasVestido(marco, topo)
          const e2 = calcularEscalasVestido(marco, topo, cfg)
          for (const k of ['kx', 'ky', 'kxCad', 'alcance', 'kyFalda']) if (e1[k] !== e2[k]) escalasIguales = false
          for (const falda of [null, calcularFaldaVestido(marco, e1, topo, RODILLAS(c))]) {
            const est = { elevacion: { izq: 0, der: 0 }, falda }
            const f2 = falda && calcularFaldaVestido(marco, e2, topo, RODILLAS(c), cfg)
            const p1 = new Float32Array(topo.numVertices * 3)
            const p2 = new Float32Array(topo.numVertices * 3)
            calcularPosicionesVestido(topo, marco, e1, est, CONFIG_VESTIDO, p1)
            calcularPosicionesVestido(topo, marco, e2, { ...est, falda: f2 }, cfg, p2)
            for (const i of inferiores) {
              const d = Math.hypot(p1[3 * i] - p2[3 * i], p1[3 * i + 1] - p2[3 * i + 1])
              peor = Math.max(peor, d)
              if (topo.foto[2 * i + 1] > H) peorFalda = Math.max(peorFalda, d)
            }
            for (let i = 0; i < topo.numVertices; i += 1) if (topo.foto[2 * i + 1] < Cu) peorSuperior = Math.max(peorSuperior, Math.hypot(p1[3 * i] - p2[3 * i], p1[3 * i + 1] - p2[3 * i + 1]))
          }
        }
      }
      comprobar(`${color} · ${nombre}: escalas de la parte inferior idénticas (transición, cadera, falda)`, escalasIguales)
      comprobar(`${color} · ${nombre}: axila, cintura, cadera y falda idénticas a la fase 1 (con y sin rodillas)`, peor === 0, `máx ${peor} px (falda ${peorFalda} px)`)
      comprobar(`${color} · ${nombre}: la parte de arriba sí cambia (la calibración tiene efecto)`, peorSuperior > 0.1, `${peorSuperior.toFixed(1)} px`)
    }

    // Escote y apoyo exactos y largo visible del tirante = apoyo + escote.
    for (const [apoyo, escote] of [[0.15, 0.26], [0.1, 0.26], [0.15, 0.3], [0.2, 0.22]]) {
      const cfg = conCuerpo({ apoyo, escote })
      const c = cuerpo({ S: 140, L: 210 })
      const marco = calcularMarcoVestido(c.medidas)
      const esc = calcularEscalasVestido(marco, topo, cfg)
      const est = { elevacion: { izq: 0, der: 0 }, falda: null }
      const m = crearMapeoVestido(topo, marco, esc, est, cfg)
      const pT = m(n.eje, T), pCu = m(n.eje, Cu)
      const et = `${color} apoyo ${apoyo} escote ${escote}`
      cerca(`${et}: extremo del tirante en apoyo·S`, pT.y, c.y0 - apoyo * 140, 0.01)
      cerca(`${et}: centro del escote en escote·S`, pCu.y, c.y0 + escote * 140, 0.01)
      cerca(`${et}: largo visible del tirante = (apoyo + escote)·S`, pCu.y - pT.y, (apoyo + escote) * 140, 0.01)
      const perfil = perfilVerticalVestido(topo, esc, cfg)
      comprobar(`${et}: estiramiento máximo del corpiño informado (${(perfil.escalaMaxCorpino / esc.kx).toFixed(2)}·kx)`, perfil.escalaMaxCorpino > 0 && Number.isFinite(perfil.escalaMaxCorpino))
    }

    // Deformador cuadro a cuadro (suavizado, brazos arriba incluidos): con
    // escote y apoyo calibrados, la parte inferior es la de la fase 1 en
    // CADA cuadro, también mientras el cambio en vivo se está suavizando.
    {
      const calib = crearConfigCalibrable(CONFIG_VESTIDO, { apoyo: 0.15 })
      const d1 = crearDeformadorVestido(n)
      const d2 = crearDeformadorVestido(n, calib.config)
      const c = cuerpo({ S: 130, L: 200 })
      const arriba = cuerpo({ S: 130 * 0.92, L: 200 * 1.07, y0: 90 - 200 * 0.07 })
      let peor = 0
      const comparar = () => {
        for (let i = 0; i < topo.numVertices; i += 1) {
          if (d1.topologia.foto[2 * i + 1] < A) continue
          peor = Math.max(peor, Math.hypot(d1.posiciones[3 * i] - d2.posiciones[3 * i], d1.posiciones[3 * i + 1] - d2.posiciones[3 * i + 1]))
        }
      }
      for (let i = 0; i < 10; i += 1) { d1.actualizar(d1.marco(c.medidas), brazos(c, 0)); d2.actualizar(d2.marco(c.medidas), brazos(c, 0)); comparar() }
      calib.ajustar({ escote: 0.24 })
      for (let i = 0; i < 10; i += 1) { d1.actualizar(d1.marco(c.medidas), brazos(c, 0)); d2.actualizar(d2.marco(c.medidas), brazos(c, 0)); comparar() }
      for (let i = 0; i < 20; i += 1) { d1.actualizar(d1.marco(arriba.medidas), brazos(arriba, 175)); d2.actualizar(d2.marco(arriba.medidas), brazos(arriba, 175)); comparar() }
      comprobar(`${color}: deformador, cambio en vivo y brazos arriba: parte inferior idéntica en todos los cuadros`, peor === 0, `máx ${peor} px`)
      comprobar(`${color}: deformador calibrado sin valores no finitos`, d2.posiciones.every(Number.isFinite))
    }
  }
  igual('referencia de la parte inferior = valores por defecto de la fase 1', JSON.stringify(REFERENCIA_INFERIOR), JSON.stringify({ alturaTirante: CONFIG_VESTIDO.cuerpo.alturaTirante, escalaVerticalCuerpo: CONFIG_VESTIDO.cuerpo.escalaVerticalCuerpo }))
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTodas las pruebas pasaron.')
process.exit(fallos ? 1 : 0)
