// Pruebas del PANTALÓN JOGGER de MI VESTIDOR (Sudadera Clasicas, producto
// 237; tipo «pantalon-jogger»). Lógica pura: sin navegador, cámara ni red.
// Solo leen archivos. Se ejecutan con: node tests/test-pantalon.mjs
//
// Secciones:
//   1. Tipo, registro y anclajes de los tres colores (Cafe, Gris, Blanco).
//   2. Topología propia (pelvis + dos perneras con vértices propios).
//   3. Geometría de pie: cintura, entrepierna, cadera, rodillas, bajo, puño.
//   4. Seguimiento de las piernas: independencia, flexión, apertura,
//      visibilidad, saltos, suavizado, brazos arriba.
//   5. Capa del pantalón (ciclo de vida compartido, máscara de manos).
//   6. Producto 237 integrado: búsqueda por producto y color, recursos.
// Las pruebas con cámara real NO se pueden hacer aquí.

import { readFileSync } from 'node:fs'
import { TIPOS_PRENDA, TIPOS_PRENDA_ADICIONALES, TODOS_LOS_TIPOS_PRENDA, obtenerTipoPrenda, obtenerTipoPorCategoria, leerPuntosAjuste } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { TIPO_PANTALON, PUNTOS_PANTALON } from '../src/features/mi-vestidor/tipos/pantalon-jogger/definicion.js'
import { normalizarAnclajesPantalon, ErrorAnclajes, anchoPernera, coordenadasPernera } from '../src/features/mi-vestidor/utils/anclajesPantalon.js'
import { ErrorAnclajes as ErrorAnclajesCamiseta } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { CONFIG_PANTALON } from '../src/features/mi-vestidor/utils/configPantalon.js'
import { construirTopologiaPantalon, crearEnvoltura, crearDeformadorPantalon, calcularMarcoPantalon, calcularEscalasPantalon } from '../src/features/mi-vestidor/utils/mallaPantalon.js'
import { crearSeguidorPantalon, crearSeguidorPuntoPierna, bajoDesdePie, MODO_PUNTO } from '../src/features/mi-vestidor/utils/seguimientoPantalon.js'
import { CAPAS_POR_TIPO, crearCapaPrenda } from '../src/features/mi-vestidor/render/capaPrenda.js'
import { crearCapaPantalon, leerCalibracionPantalonURL, crearConfigPantalonCalibrable } from '../src/features/mi-vestidor/render/capaPantalon.js'
import { GUIAS_CALIBRACION_PANTALON, leerCalibracionPantalon, lineasCalibracionPantalon, dibujarSuperposicionPantalon } from '../src/features/mi-vestidor/render/superposicionPantalon.js'
import { crearCapaCamiseta, ESTADO_CAPA } from '../src/features/mi-vestidor/render/capaCamiseta.js'
import { crearCapaBuzo } from '../src/features/mi-vestidor/render/capaBuzo.js'
import { crearCapaCamisetaClasica } from '../src/features/mi-vestidor/render/capaCamisetaClasica.js'
import { crearCapaVestido } from '../src/features/mi-vestidor/render/capaVestido.js'
import { crearRenderizadorCamiseta as crearRenderizadorVestido } from '../src/features/mi-vestidor/render/renderizadorVestido.js'
import { PRENDAS_VIRTUALES, PRENDAS_VIRTUALES_ADICIONALES, obtenerPrendaVirtual } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
import { disponibilidadVestidor, ESTADO_VESTIDOR } from '../src/features/mi-vestidor/utils/compatibilidad.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) => comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const cerca = (nombre, actual, esperado, tolerancia) =>
  comprobar(nombre, Math.abs(actual - esperado) <= tolerancia, `actual=${actual?.toFixed?.(3)} esperado=${esperado?.toFixed?.(3) ?? esperado}±${tolerancia}`)
const rechaza = (nombre, fn, texto = '') => {
  try {
    fn()
    comprobar(nombre, false, 'no lanzó')
  } catch (error) {
    comprobar(nombre, error instanceof ErrorAnclajes && error.message.includes(texto), error.message)
  }
}
const GRADOS = 180 / Math.PI
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

const COLORES = [['cafe', 'Cafe'], ['gris', 'Gris'], ['blanco', 'Blanco']]
const publico = (ruta) => new URL(`../public${ruta}`, import.meta.url)
const leerJson = (c) => JSON.parse(readFileSync(publico(`/mi-vestidor/prendas/anclajes-pantalon-deportivo-${c}.json`), 'utf8'))
const JSONS = Object.fromEntries(COLORES.map(([c]) => [c, leerJson(c)]))
const N = {}

// Dimensiones de un WebP (VP8L sin pérdida, VP8X o VP8).
function dimensionesWebp(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null
  const tipo = buffer.toString('ascii', 12, 16)
  if (tipo === 'VP8L') {
    const b = buffer.readUInt32LE(21)
    return { ancho: (b & 0x3fff) + 1, alto: ((b >>> 14) & 0x3fff) + 1, sinPerdida: true }
  }
  if (tipo === 'VP8X') return { ancho: buffer.readUIntLE(24, 3) + 1, alto: buffer.readUIntLE(27, 3) + 1, sinPerdida: buffer.includes('VP8L') }
  if (tipo === 'VP8 ') return { ancho: buffer.readUInt16LE(26) & 0x3fff, alto: buffer.readUInt16LE(28) & 0x3fff, sinPerdida: false }
  return null
}

// ===========================================================================
console.log('\n--- 1. Tipo «pantalon-jogger», registro y anclajes ---')
// ===========================================================================
igual('registrado por id', obtenerTipoPrenda('pantalon-jogger'), TIPO_PANTALON)
igual('registrado por categoría «blusas» (Sudaderas en el catálogo)', obtenerTipoPorCategoria('blusas'), TIPO_PANTALON)
comprobar('en TIPOS_PRENDA_ADICIONALES, no en los originales', TIPOS_PRENDA_ADICIONALES.includes(TIPO_PANTALON) && !TIPOS_PRENDA.includes(TIPO_PANTALON))
igual('los tipos originales no cambian', TIPOS_PRENDA.map((t) => t.id).join(), 'camiseta,buzo,camiseta-clasica')
igual('el id «pantalon» sigue libre (lo usan otras pruebas como tipo no registrado)', obtenerTipoPrenda('pantalon'), null)
igual('solo el pantalón usa la categoría «blusas»', TODOS_LOS_TIPOS_PRENDA.filter((t) => t.categoriaCatalogo === 'blusas').length, 1)
igual('las demás categorías no cambian', ['camisetas', 'busos', 'vestidos'].map((c) => obtenerTipoPorCategoria(c)?.id).join(), 'camiseta,buzo,vestido')
comprobar('tipo inmutable, sin preparación automática, sin mangas ni curvas de frente',
  Object.isFrozen(TIPO_PANTALON) && Object.isFrozen(PUNTOS_PANTALON[0]) && TIPO_PANTALON.preparacionAutomatica === false && TIPO_PANTALON.contornosManga.length === 0 && TIPO_PANTALON.curvasFrente.length === 0)
igual('usa su propia validación de anclajes', TIPO_PANTALON.normalizarAnclajes, normalizarAnclajesPantalon)
igual('ErrorAnclajes es la clase compartida (la capa la reconoce)', ErrorAnclajes, ErrorAnclajesCamiseta)
for (const p of PUNTOS_PANTALON) {
  if (p.pareja) {
    const q = PUNTOS_PANTALON.find((x) => x.id === p.pareja)
    comprobar(`pareja recíproca: ${p.id} ↔ ${p.pareja}`, q?.pareja === p.id && q.grupo === p.grupo)
  } else igual(`sin pareja ⇒ movimiento vertical: ${p.id}`, p.movimiento, 'vertical')
}

for (const [c, color] of COLORES) {
  const json = JSONS[c]
  comprobar(`${c}: JSON del producto 237, color «${color}», tipo pantalon-jogger`, json.idProducto === 237 && json.color === color && json.tipo === 'pantalon-jogger' && json.recurso === `pantalon-deportivo-${c}.webp`)
  let n = null
  try { n = normalizarAnclajesPantalon(json) } catch (e) { comprobar(`${c}: anclajes válidos`, false, e.message) }
  if (!n) continue
  N[c] = n
  comprobar(`${c}: anclajes válidos`, true)
  const puntos = leerPuntosAjuste(TIPO_PANTALON, json)
  igual(`${c}: se leen los 17 puntos`, Object.keys(puntos).length, 17)
  comprobar(`${c}: puntos en 0..1`, Object.values(puntos).every((q) => q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1))
  const webp = readFileSync(publico(`/mi-vestidor/prendas/${json.recurso}`))
  const dim = dimensionesWebp(webp)
  comprobar(`${c}: la imagen es WebP SIN PÉRDIDA con las dimensiones del JSON`, dim?.ancho === json.imagen.ancho && dim?.alto === json.imagen.alto && dim.sinPerdida, JSON.stringify(dim))
  comprobar(`${c}: la imagen tiene transparencia (alfa)`, webp.includes('ALPH') || dim?.sinPerdida)
  // Perneras: ejes simétricos, abiertos hacia fuera como en la foto.
  const ang = (l) => Math.atan2(n.piernas[l].eje.dir.x, n.piernas[l].eje.dir.y) * GRADOS
  comprobar(`${c}: eje de la pernera izquierda abierto hacia fuera (5–13°)`, ang('izquierda') < -5 && ang('izquierda') > -13, ang('izquierda').toFixed(1))
  comprobar(`${c}: eje de la pernera derecha abierto hacia fuera (5–13°)`, ang('derecha') > 5 && ang('derecha') < 13, ang('derecha').toFixed(1))
  cerca(`${c}: perneras simétricas (ángulo)`, ang('izquierda') + ang('derecha'), 0, 1.5)
  for (const l of ['izquierda', 'derecha']) {
    const p = n.piernas[l]
    comprobar(`${c} · ${l}: puño (costura → bajo) entre 40 y 80 px`, p.sBajo - p.sPuno > 40 && p.sBajo - p.sPuno < 80, (p.sBajo - p.sPuno).toFixed(1))
    comprobar(`${c} · ${l}: la pernera se estrecha hacia el puño`, anchoPernera(p.tabla, 0).hw > anchoPernera(p.tabla, p.sPuno / 2).hw && anchoPernera(p.tabla, p.sPuno / 2).hw > anchoPernera(p.tabla, p.sPuno).hw)
    // El eje pasa por el centro de la pernera a media altura (± 3 px).
    const y = n.entrepierna.y + 0.5 * (n.niveles.puno - n.entrepierna.y)
    const ext = l === 'izquierda' ? n.contornos.exteriorIzquierdo : n.contornos.exteriorDerecho
    const int = l === 'izquierda' ? n.contornos.interiorIzquierdo : n.contornos.interiorDerecho
    const xEn = (k) => { for (let i = 1; i < k.length; i += 1) if (k[i].y >= y) { const t = (y - k[i - 1].y) / (k[i].y - k[i - 1].y); return k[i - 1].x + t * (k[i].x - k[i - 1].x) } return k[k.length - 1].x }
    const q = coordenadasPernera(p, (xEn(ext) + xEn(int)) / 2, y)
    comprobar(`${c} · ${l}: el eje pasa por el centro de la pernera (± 4 px, ajuste por mínimos cuadrados)`, Math.abs(q.d) < 4, q.d.toFixed(2))
  }
  comprobar(`${c}: niveles ordenados (cintura < pretina < entrepierna < puño < bajo)`, n.niveles.cintura < n.niveles.pretina && n.niveles.pretina < n.niveles.entrepierna && n.niveles.entrepierna < n.niveles.puno && n.niveles.puno < n.niveles.bajo)
  comprobar(`${c}: eje central cerca del centro de la imagen`, Math.abs(n.eje - json.imagen.ancho / 2) < 15, n.eje.toFixed(1))
}
// Rechazos.
{
  const base = JSONS.cafe
  const copia = (cambio) => { const j = structuredClone(base); cambio(j); return j }
  rechaza('versión desconocida', () => normalizarAnclajesPantalon(copia((j) => { j.version = 2 })), 'Versión')
  rechaza('anclajes de otro tipo', () => normalizarAnclajesPantalon(copia((j) => { j.tipo = 'vestido' })), 'no son de un pantalón')
  rechaza('sin entrepierna', () => normalizarAnclajesPantalon(copia((j) => { delete j.cuerpo.entrepierna })), 'entrepierna')
  rechaza('caderas invertidas', () => normalizarAnclajesPantalon(copia((j) => { [j.cuerpo.caderaIzquierda, j.cuerpo.caderaDerecha] = [j.cuerpo.caderaDerecha, j.cuerpo.caderaIzquierda] })), 'caderaIzquierda')
  rechaza('puño en la pernera equivocada', () => normalizarAnclajesPantalon(copia((j) => { j.piernas.izquierda.punoExterior = j.piernas.derecha.punoExterior })), 'pernera')
  rechaza('contorno que no termina en su punto', () => normalizarAnclajesPantalon(copia((j) => { const u = j.contornos.exteriorIzquierdo.at(-1); u.x -= 0.05 })), 'bajo exterior izquierdo')
  rechaza('contorno que sube', () => normalizarAnclajesPantalon(copia((j) => { j.contornos.interiorDerecho.reverse() })), 'arriba a abajo')
  rechaza('pretina por debajo de la entrepierna', () => normalizarAnclajesPantalon(copia((j) => { j.cuerpo.pretinaIzquierda.y = 0.6; j.cuerpo.pretinaDerecha.y = 0.6 })), 'Orden vertical')
  rechaza('sin datos', () => normalizarAnclajesPantalon(null), 'no son un objeto')
}

// ===========================================================================
console.log('\n--- 2. Topología propia ---')
// ===========================================================================
const { columnasPorLado: NC, filasPelvis: FP, filasPiernas: FL } = CONFIG_PANTALON.malla
for (const [c] of COLORES) {
  const n = N[c]
  if (!n) continue
  const t = construirTopologiaPantalon(n)
  igual(`${c}: número de vértices = pelvis + 2 perneras`, t.numVertices, (FP + 1) * (2 * NC + 1) + 2 * FL * (NC + 1))
  comprobar(`${c}: índices válidos (triángulos completos y en rango)`, t.indices.length % 3 === 0 && Math.max(...t.indices) < t.numVertices)
  comprobar(`${c}: se descartan celdas fuera de la silueta`, t.celdas < FP * 2 * NC + 2 * FL * NC && t.celdas > 0.5 * (FP * 2 * NC + 2 * FL * NC), `${t.celdas}`)
  // La línea central por debajo de la entrepierna tiene DOS vértices (uno por pernera) y la fila de la entrepierna, uno.
  const vI = t.vertice.pierna(0, 3, NC)
  const vD = t.vertice.pierna(1, 3, 0)
  comprobar(`${c}: bajo la entrepierna, la línea central tiene un vértice por pernera`, vI !== vD && t.foto[2 * vI] === t.foto[2 * vD] && t.foto[2 * vI + 1] === t.foto[2 * vD + 1])
  igual(`${c}: en la fila de la entrepierna el vértice central es común`, t.vertice.pierna(0, 0, NC), t.vertice.pierna(1, 0, 0))
  // Ningún triángulo une las dos perneras.
  let mezclados = 0
  for (let i = 0; i < t.indices.length; i += 3) {
    const lados = new Set([t.indices[i], t.indices[i + 1], t.indices[i + 2]].map((v) => t.lado[v]).filter((l) => l >= 0))
    if (lados.size > 1) mezclados += 1
  }
  igual(`${c}: ningún triángulo une la pernera izquierda con la derecha`, mezclados, 0)
  comprobar(`${c}: UV dentro de la imagen`, Array.from(t.uvs).every((u) => u >= 0 && u <= 1))
  comprobar(`${c}: sombreado base entre 1 − intensidad y 1`, Array.from(t.sombraBase).every((s, i) => i % 2 === 1 ? s === 0 : s >= 1 - CONFIG_PANTALON.sombreado.intensidad - 1e-6 && s <= 1))
}
{
  const g = crearEnvoltura(0.72)
  cerca('envoltura: g(0) = 0', g(0), 0, 1e-12)
  cerca('envoltura: pendiente 1 en el centro (el estampado central conserva su escala)', (g(0.001) - g(-0.001)) / 0.002, 1, 1e-4)
  cerca('envoltura: g(1) = curvatura', g(1), 0.72, 1e-6)
  let monotona = true
  for (let u = -2; u < 2; u += 0.01) if (!(g(u + 0.01) > g(u))) monotona = false
  comprobar('envoltura monótona en [−2, 2] (nunca se pliega)', monotona)
  cerca('envoltura con curvatura 1: identidad', crearEnvoltura(1)(0.7), 0.7, 1e-12)
}

// ===========================================================================
console.log('\n--- 3. Geometría de pie ---')
// ===========================================================================
const ANCHO = 640
const ALTO = 480
const T0 = 1000
const MS = 1000 / 30
const lm = (q, visibility = 0.95) => ({ x: q.x / ANCHO, y: q.y / ALTO, z: 0, visibility })

// Cuerpo sintético de frente (px del cuadro sin espejo). izq = persona izquierda = x mayor.
function cuerpo({ S = 60, L = 75, caderas = 0.65, cx = 320, y0 = 90, anchoCaderasPx = null } = {}) {
  const C = anchoCaderasPx ?? caderas * S
  const p = { hombroIzq: { x: cx + S / 2, y: y0 }, hombroDer: { x: cx - S / 2, y: y0 }, caderaIzq: { x: cx + C / 2, y: y0 + L }, caderaDer: { x: cx - C / 2, y: y0 + L } }
  return {
    S, L, C, cx, y0, p,
    medidas: { cuadro: { ancho: ANCHO, alto: ALTO }, posicion: Object.fromEntries(Object.entries(p).map(([k, q]) => [k, { x: q.x / ANCHO, y: q.y / ALTO }])) },
  }
}
const CU = cuerpo()

// Pose completa: rodillas y tobillos por lado (px); `ocultar` baja la visibilidad.
function pose(c, { rodillaIzq, rodillaDer, tobilloIzq, tobilloDer, ocultar = [], codos = 'abajo' } = {}) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.05 }))
  p[11] = lm(c.p.hombroIzq); p[12] = lm(c.p.hombroDer); p[23] = lm(c.p.caderaIzq); p[24] = lm(c.p.caderaDer)
  // codos: 'abajo' | 'arriba' | fracción 0…1 de la subida (giro desde el hombro).
  const e = codos === 'arriba' ? 1 : codos === 'abajo' ? 0 : codos
  const brazo = (h, signo, largo) => {
    const a = (8 + e * 165) * Math.PI / 180 // ángulo desde la vertical hacia fuera y arriba
    return { x: h.x + signo * Math.sin(a) * largo, y: h.y + Math.cos(a) * largo }
  }
  p[13] = lm(brazo(c.p.hombroIzq, 1, 50)); p[14] = lm(brazo(c.p.hombroDer, -1, 50))
  p[15] = lm(brazo(c.p.hombroIzq, 1, 95)); p[16] = lm(brazo(c.p.hombroDer, -1, 95))
  const rI = rodillaIzq ?? { x: c.p.caderaIzq.x + 2, y: c.p.caderaIzq.y + 0.9 * c.L }
  const rD = rodillaDer ?? { x: c.p.caderaDer.x - 2, y: c.p.caderaDer.y + 0.9 * c.L }
  const tI = tobilloIzq ?? { x: rI.x + 1, y: rI.y + 0.86 * c.L }
  const tD = tobilloDer ?? { x: rD.x - 1, y: rD.y + 0.86 * c.L }
  p[25] = lm(rI); p[26] = lm(rD); p[27] = lm(tI); p[28] = lm(tD)
  p[29] = lm({ x: tI.x - 1, y: tI.y + 6 }); p[30] = lm({ x: tD.x + 1, y: tD.y + 6 })
  p[31] = lm({ x: tI.x + 3, y: tI.y + 14 }); p[32] = lm({ x: tD.x - 3, y: tD.y + 14 })
  for (const i of ocultar) p[i] = { ...p[i], visibility: 0.1 }
  return p
}

// Ejecuta seguidor + deformador `cuadros` veces con la misma pose (o una función de i).
function ejecutar(color, c, opciones = {}, { cuadros = 30, def = null, seg = null, t0 = T0 } = {}) {
  def ??= crearDeformadorPantalon(N[color])
  seg ??= crearSeguidorPantalon()
  let estado = null
  let valido = false
  let t = t0
  for (let i = 0; i < cuadros; i += 1) {
    const cuerpoI = typeof c === 'function' ? c(i) : c
    const op = typeof opciones === 'function' ? opciones(i) : opciones
    t = t0 + i * MS
    const marco = def.marco(cuerpoI.medidas)
    estado = seg.actualizar(pose(cuerpoI, op), t, marco)
    valido = def.actualizar(marco, estado)
  }
  return { def, seg, estado, valido, t: t + MS, pos: Float32Array.from(def.posiciones) }
}
const maxDif = (a, b, indices) => indices.reduce((m, i) => Math.max(m, Math.hypot(a[3 * i] - b[3 * i], a[3 * i + 1] - b[3 * i + 1])), 0)
const verticesDe = (t, f) => Array.from({ length: t.numVertices }, (_, i) => i).filter((i) => f(i))
// Triángulos visibles (algún vértice dentro de la silueta, aproximado por las celdas conservadas).
function areas(t, pos) {
  const r = []
  for (let i = 0; i < t.indices.length; i += 3) {
    const [a, b, c] = [t.indices[i], t.indices[i + 1], t.indices[i + 2]]
    r.push(((pos[3 * b] - pos[3 * a]) * (pos[3 * c + 1] - pos[3 * a + 1]) - (pos[3 * c] - pos[3 * a]) * (pos[3 * b + 1] - pos[3 * a + 1])) / 2)
  }
  return r
}
// Triángulos de tela (los tres vértices dentro de la silueta de la foto, con margen).
function trianguloDeTela(t, n) {
  const dentro = (v) => {
    const X = t.foto[2 * v]
    const Y = t.foto[2 * v + 1]
    if (Y < n.niveles.superior + 2 || Y > n.niveles.bajo - 2) return false
    const xi = (k) => { for (let i = 1; i < k.length; i += 1) if (k[i].y >= Y) { const s = (Y - k[i - 1].y) / Math.max(1e-9, k[i].y - k[i - 1].y); return k[i - 1].x + s * (k[i].x - k[i - 1].x) } return k[k.length - 1].x }
    if (Y <= n.entrepierna.y) return X > xi(n.contornos.exteriorIzquierdo) + 3 && X < xi(n.contornos.exteriorDerecho) - 3
    if (t.lado[v] === 0 || (t.lado[v] === -1 && X <= n.entrepierna.x)) return X > xi(n.contornos.exteriorIzquierdo) + 3 && X < xi(n.contornos.interiorIzquierdo) - 3
    return X > xi(n.contornos.interiorDerecho) + 3 && X < xi(n.contornos.exteriorDerecho) - 3
  }
  const r = []
  for (let i = 0; i < t.indices.length; i += 3) r.push([t.indices[i], t.indices[i + 1], t.indices[i + 2]].every(dentro))
  return r
}
// Compara áreas de los triángulos de tela de una pose con las de la pose de pie.
function deformacion(t, n, posBase, pos, filtro = () => true) {
  const a0 = areas(t, posBase)
  const a1 = areas(t, pos)
  const tela = trianguloDeTela(t, n)
  let invertidos = 0
  let min = Infinity
  let max = 0
  for (let k = 0; k < a0.length; k += 1) {
    if (!tela[k] || !filtro(k)) continue
    if (Math.sign(a0[k]) !== Math.sign(a1[k]) || Math.abs(a1[k]) < 1e-9) invertidos += 1
    const r = Math.abs(a1[k]) / Math.max(1e-9, Math.abs(a0[k]))
    min = Math.min(min, r)
    max = Math.max(max, r)
  }
  return { invertidos, min, max }
}

const DE_PIE = {}
for (const [c] of COLORES) {
  const n = N[c]
  if (!n) continue
  const r = ejecutar(c, CU)
  DE_PIE[c] = r
  const d = r.def.diagnostico
  comprobar(`${c}: de pie, posiciones finitas`, r.valido && Array.from(r.pos).every(Number.isFinite))
  const sobre = (p) => CU.y0 + CU.L - p.y
  // ETAPA 1 — la cintura manda: alturaCintura·L sobre las caderas en los
  // cuerpos de C/S 0,55–0,65 (cuerpo de las pruebas: 0,65); la entrepierna
  // cae donde la pone la prenda (tiro = escalaTiro × horizontal) dentro de
  // [entrepiernaMin, entrepiernaMax]·L.
  const cb = CONFIG_PANTALON.cuerpo
  cerca(`${c}: borde de la cintura a alturaCintura·L (0,15) sobre las caderas`, sobre(d.cintura) / CU.L, cb.alturaCintura, 0.005)
  comprobar(`${c}: cintura por debajo del ombligo estimado`, sobre(d.cintura) / CU.L < GUIAS_CALIBRACION_PANTALON.ombligo.min)
  cerca(`${c}: entrepierna donde la colocan las escalas (± 0,3 px: transición a las perneras)`, -sobre(d.entrepierna), d.escalas.bajadaEntrepierna, 0.3)
  comprobar(`${c}: entrepierna dentro de [entrepiernaMin, entrepiernaMax]·L`, d.escalas.bajadaEntrepierna >= cb.entrepiernaMin * CU.L - 1e-6 && d.escalas.bajadaEntrepierna <= cb.entrepiernaMax * CU.L + 1e-6, (d.escalas.bajadaEntrepierna / CU.L).toFixed(3))
  // Adulto típico (C = 0,55·S, L = 1,35·S): tiro con la proporción de la foto
  // (escalaTiro, sin límites) y entrepierna más abajo que la anatómica.
  {
    const AD = cuerpo({ S: 60, L: 81, caderas: 0.55, y0: 80 })
    const ra = ejecutar(c, AD)
    const da = ra.def.diagnostico
    const sobreA = (p) => AD.y0 + AD.L - p.y
    comprobar(`${c}: adulto típico: tiro = escalaTiro × horizontal, sin límites`, Math.abs(da.escalas.kyP / da.escalas.kH - cb.escalaTiro) < 1e-9 && da.escalas.entrepiernaLimitada === null && da.escalas.anisotropiaLimitada === null)
    cerca(`${c}: adulto típico: cintura a 0,15·L`, sobreA(da.cintura) / AD.L, cb.alturaCintura, 0.005)
    const e = -sobreA(da.entrepierna) / AD.L
    comprobar(`${c}: adulto típico: entrepierna de jogger holgado (0,30–0,40·L)`, e > 0.3 && e < 0.4, e.toFixed(3))
  }
  // Caderas muy anchas (cadera visible al máximo): la entrepierna llega a
  // entrepiernaMax y el tiro se comprime (sin pasar de anisotropiaMin): la
  // cintura sigue a 0,15·L.
  {
    const AN = cuerpo({ S: 60, L: 81, caderas: 0.75, y0: 80 })
    const da = ejecutar(c, AN).def.diagnostico
    const t = da.escalas.kyP / da.escalas.kH
    // O la entrepierna llega a su máximo y se comprime el tiro (Cafe, Gris), o cabe justo (Blanco: 0,497·L).
    comprobar(`${c}: caderas muy anchas: entrepierna en su máximo con el tiro comprimido ≥ anisotropiaMin, o dentro del rango sin comprimir`, (da.escalas.entrepiernaLimitada === 'max' && t >= cb.anisotropiaMin - 1e-9 && t < cb.escalaTiro) || (da.escalas.entrepiernaLimitada === null && Math.abs(t - cb.escalaTiro) < 1e-9 && da.escalas.bajadaEntrepierna <= cb.entrepiernaMax * AN.L), `tiro ${t.toFixed(3)} entrepierna ${(da.escalas.bajadaEntrepierna / AN.L).toFixed(3)}`)
    cerca(`${c}: caderas muy anchas: la cintura no sube`, (AN.y0 + AN.L - da.cintura.y) / AN.L, cb.alturaCintura, 0.005)
  }
  cerca(`${c}: cintura y entrepierna centradas`, Math.abs(d.cintura.x - CU.cx) + Math.abs(d.entrepierna.x - CU.cx), 0, 1)
  const esc = d.escalas
  const anis = esc.kyP / esc.kH
  comprobar(`${c}: anisotropía de la pelvis dentro de los límites`, anis >= CONFIG_PANTALON.cuerpo.anisotropiaMin - 1e-9 && anis <= CONFIG_PANTALON.cuerpo.anisotropiaMax + 1e-9, anis.toFixed(3))
  comprobar(`${c}: ancho visible de la cadera ≈ objetivo (anchoCadera × caderas, limitado por S)`, esc.visibleCadera >= CONFIG_PANTALON.cuerpo.caderaMinS * CU.S - 1e-6 && esc.visibleCadera <= CONFIG_PANTALON.cuerpo.caderaMaxS * CU.S + 1e-6, esc.visibleCadera.toFixed(1))
  // Rodillas y bajo en sus objetivos; perneras en su lado.
  for (const [l, persona] of [['izquierda', 'izq'], ['derecha', 'der']]) {
    const p = d.piernas[l]
    igual(`${c}: la pernera ${l} de la foto sigue a la pierna ${persona} de la persona`, p.persona, persona)
    comprobar(`${c} · ${l}: rodilla de la pernera en la rodilla del cuerpo (< 1 px)`, dist(p.rodilla, p.objetivos.rodilla) < 1, dist(p.rodilla, p.objetivos.rodilla).toFixed(2))
    comprobar(`${c} · ${l}: bajo del puño en su objetivo (< 1 px)`, dist(p.bajo, p.objetivos.bajo) < 1, dist(p.bajo, p.objetivos.bajo).toFixed(2))
    comprobar(`${c} · ${l}: estiramientos dentro de los límites`, [p.estiramientoMuslo, p.estiramientoPierna].every((e) => e >= CONFIG_PANTALON.piernas.estiramientoMin - 1e-9 && e <= CONFIG_PANTALON.piernas.estiramientoMax + 1e-9), `${p.estiramientoMuslo.toFixed(2)} ${p.estiramientoPierna.toFixed(2)}`)
  }
  comprobar(`${c}: pernera izquierda de la foto → x mayor (izquierda de la persona, sin espejo)`, d.piernas.izquierda.bajo.x > CU.cx && d.piernas.derecha.bajo.x < CU.cx)
  // Simetría: la pose es simétrica respecto a cx.
  cerca(`${c}: perneras simétricas (bajo)`, (d.piernas.izquierda.bajo.x - CU.cx) + (d.piernas.derecha.bajo.x - CU.cx), 0, 1.5)
  // Proporciones conservadas: pretina y puño con la escala horizontal de la cadera.
  const { kH } = esc
  // El puño (costura → bajo) conserva la escala kH: cabe entre rodilla y bajo.
  for (const l of ['izquierda', 'derecha']) {
    const esperado = (n.piernas[l].sBajo - n.piernas[l].sPuno) * kH
    const p = d.piernas[l]
    comprobar(`${c} · ${l}: el puño conserva su largo (no se estira)`, esperado > 0 && dist(p.bajo, p.rodilla) > esperado, `${esperado.toFixed(1)} px de puño`)
  }
}

// ===========================================================================
console.log('\n--- 4. Seguimiento de las piernas ---')
// ===========================================================================
if (N.cafe) {
  const n = N.cafe
  const base = DE_PIE.cafe
  const t = base.def.topologia
  const ladoFoto = (v) => t.lado[v]
  // Vértices de cada pernera por debajo de la zona de la entrepierna (peso de pernera 1).
  const soloIzq = verticesDe(t, (v) => ladoFoto(v) === 0 && t.pesoPierna[v] === 1)
  const soloDer = verticesDe(t, (v) => ladoFoto(v) === 1 && t.pesoPierna[v] === 1)
  const pelvisAlta = verticesDe(t, (v) => ladoFoto(v) === -1 && t.pesoPierna[v] === 0)

  // --- Seguidor: estado inicial, confirmación y pesos.
  {
    const r = ejecutar('cafe', CU, {}, { cuadros: 2 })
    igual('2 cuadros: rodilla aún confirmando', r.estado.piernas.izq.modoRodilla, MODO_PUNTO.CONFIRMANDO)
    igual('2 cuadros: peso 0 (pierna proporcional)', r.estado.piernas.izq.pesoRodilla, 0)
    comprobar('30 cuadros: rodilla seguida con peso 1', base.estado.piernas.izq.modoRodilla === MODO_PUNTO.SEGUIDO && Math.abs(base.estado.piernas.izq.pesoRodilla - 1) < 1e-9)
    igual('el bajo sale del tobillo (con talón)', base.estado.piernas.der.fuenteBajo, 'tobillo')
    comprobar('el seguidor entrega los brazos del buzo (izq/der con modo)', typeof base.estado.izq?.modo === 'string' && typeof base.estado.der?.modo === 'string')
  }

  // --- Independencia: mover la rodilla izquierda no mueve la pernera derecha.
  {
    const rI = { x: CU.p.caderaIzq.x + 28, y: CU.p.caderaIzq.y + 0.82 * CU.L }
    const r = ejecutar('cafe', CU, { rodillaIzq: rI, tobilloIzq: { x: rI.x + 18, y: rI.y + 0.85 * CU.L } })
    comprobar('pierna izquierda abierta: su pernera se mueve (> 10 px)', maxDif(base.pos, r.pos, soloIzq) > 10, `${maxDif(base.pos, r.pos, soloIzq).toFixed(1)} px`)
    comprobar('pierna izquierda abierta: la pernera DERECHA no se mueve (< 0,01 px)', maxDif(base.pos, r.pos, soloDer) < 0.01, `${maxDif(base.pos, r.pos, soloDer).toFixed(4)} px`)
    comprobar('pierna izquierda abierta: la pelvis alta no se mueve (< 0,01 px)', maxDif(base.pos, r.pos, pelvisAlta) < 0.01)
    const p = r.def.diagnostico.piernas.izquierda
    comprobar('la pernera llega a la rodilla y al tobillo nuevos (< 1,5 px)', dist(p.rodilla, p.objetivos.rodilla) < 1.5 && dist(p.bajo, p.objetivos.bajo) < 1.5, `${dist(p.rodilla, p.objetivos.rodilla).toFixed(2)} ${dist(p.bajo, p.objetivos.bajo).toFixed(2)}`)
    const def = deformacion(t, n, base.pos, r.pos)
    igual('pierna abierta: ningún triángulo de tela se invierte', def.invertidos, 0)
    comprobar('pierna abierta: ninguna celda de tela se estira o encoge más de ×2', def.min > 0.5 && def.max < 2, `${def.min.toFixed(2)}…${def.max.toFixed(2)}`)
  }

  // --- Entrepierna: con las piernas muy abiertas, la zona de la entrepierna no se deforma en exceso.
  {
    const abrir = (lado, signo) => ({ x: CU.p[lado].x + signo * 0.55 * CU.L, y: CU.p[lado].y + 0.7 * CU.L })
    const rI = abrir('caderaIzq', 1)
    const rD = abrir('caderaDer', -1)
    const r = ejecutar('cafe', CU, { rodillaIzq: rI, rodillaDer: rD, tobilloIzq: { x: rI.x + 0.45 * CU.L, y: rI.y + 0.7 * CU.L }, tobilloDer: { x: rD.x - 0.45 * CU.L, y: rD.y + 0.7 * CU.L } })
    const zona = (k) => { const v = t.indices[3 * k]; const Y = t.foto[2 * v + 1]; return Y > n.entrepierna.y - 60 && Y < n.entrepierna.y + 0.3 * t.largoPierna }
    const def = deformacion(t, n, base.pos, r.pos, zona)
    const ang = Math.atan2(r.def.diagnostico.piernas.izquierda.rodilla.x - CU.p.caderaIzq.x, r.def.diagnostico.piernas.izquierda.rodilla.y - CU.p.caderaIzq.y) * GRADOS
    comprobar('piernas muy abiertas (~38°): la pernera sigue al muslo', ang > 30, `${ang.toFixed(1)}°`)
    igual('piernas muy abiertas: ningún triángulo de la entrepierna se invierte', def.invertidos, 0)
    // Con la entrepierna a 0,30·L (calibración 1) la zona se comprime algo más
    // al abrir mucho las piernas (~×0,44): límite ×0,4.
    // Calibración 2: la entrepierna más baja (tiro de la prenda) deja más tela
    // entre los muslos; con las piernas muy abiertas esa zona se comprime
    // hasta ~×0,32 (sin invertirse). Límite ×0,3.
    comprobar('piernas muy abiertas: la entrepierna se deforma ×0,3…×2,5 como mucho', def.min > 0.3 && def.max < 2.5, `${def.min.toFixed(2)}…${def.max.toFixed(2)}`)
    const sinAbrir = r.def.diagnostico.entrepierna
    comprobar('la entrepierna se desplaza poco (< 0,1·L)', dist(sinAbrir, base.def.diagnostico.entrepierna) < 0.1 * CU.L, dist(sinAbrir, base.def.diagnostico.entrepierna).toFixed(2))
  }

  // --- Flexión de rodilla (vista de frente: la pierna se dobla hacia un lado).
  {
    const rI = { x: CU.p.caderaIzq.x + 10, y: CU.p.caderaIzq.y + 0.88 * CU.L }
    const tI = { x: rI.x + 0.6 * CU.L, y: rI.y + 0.55 * CU.L } // ~48° de flexión visible
    const r = ejecutar('cafe', CU, { rodillaIzq: rI, tobilloIzq: tI })
    const p = r.def.diagnostico.piernas.izquierda
    comprobar('rodilla flexionada (~45°): flexión medida', p.flexion > 35 && p.flexion < 60, `${p.flexion.toFixed(1)}°`)
    comprobar('rodilla flexionada: el bajo llega al tobillo (< 1,5 px)', dist(p.bajo, p.objetivos.bajo) < 1.5, dist(p.bajo, p.objetivos.bajo).toFixed(2))
    const def = deformacion(t, n, base.pos, r.pos)
    igual('rodilla flexionada: ningún triángulo de tela se invierte (rodilla redondeada)', def.invertidos, 0)
    comprobar('rodilla flexionada: las celdas de tela se deforman ×0,4…×2,5 como mucho', def.min > 0.4 && def.max < 2.5, `${def.min.toFixed(2)}…${def.max.toFixed(2)}`)
    // Flexión extrema: se limita a anguloMaxRodilla.
    const tExt = { x: rI.x + 0.2 * CU.L, y: rI.y - 0.6 * CU.L }
    const rExt = ejecutar('cafe', CU, { rodillaIzq: rI, tobilloIzq: tExt })
    comprobar(`flexión extrema: limitada a ${CONFIG_PANTALON.piernas.anguloMaxRodilla}°`, rExt.def.diagnostico.piernas.izquierda.flexion <= CONFIG_PANTALON.piernas.anguloMaxRodilla + 1e-6 && rExt.valido)
  }

  // --- Rodilla levantada (marcha): la pernera sube, sin valores no finitos.
  {
    const rI = { x: CU.p.caderaIzq.x + 6, y: CU.p.caderaIzq.y + 0.5 * CU.L }
    const r = ejecutar('cafe', CU, { rodillaIzq: rI, tobilloIzq: { x: rI.x + 2, y: rI.y + 0.8 * CU.L } })
    comprobar('rodilla levantada: válida y finita', r.valido && Array.from(r.pos).every(Number.isFinite))
    comprobar('rodilla levantada: la rodilla de la pernera sube', r.def.diagnostico.piernas.izquierda.rodilla.y < base.def.diagnostico.piernas.izquierda.rodilla.y - 10)
    comprobar('rodilla levantada: el muslo se acorta con límite', r.def.diagnostico.piernas.izquierda.estiramientoMuslo >= CONFIG_PANTALON.piernas.estiramientoMin - 1e-9)
  }

  // --- Apertura extrema: el muslo se limita a anguloMaxApertura.
  {
    const rI = { x: CU.p.caderaIzq.x + 1.0 * CU.L, y: CU.p.caderaIzq.y + 0.1 * CU.L }
    const r = ejecutar('cafe', CU, { rodillaIzq: rI })
    const o = r.def.diagnostico.piernas.izquierda.objetivos
    const ang = Math.atan2(o.rodilla.x - o.cadera.x, o.rodilla.y - o.cadera.y) * GRADOS
    comprobar(`apertura extrema: el muslo se limita a ${CONFIG_PANTALON.piernas.anguloMaxApertura}°`, Math.abs(ang) <= CONFIG_PANTALON.piernas.anguloMaxApertura + 1e-6 && r.valido, `${ang.toFixed(1)}°`)
  }

  // --- Visibilidad independiente: sin la pierna izquierda (rodilla, tobillo, talón y punta).
  {
    const r = ejecutar('cafe', CU, { ocultar: [25, 27, 29, 31] })
    igual('pierna izquierda oculta: rodilla sin datos', r.estado.piernas.izq.modoRodilla, MODO_PUNTO.SIN_DATOS)
    igual('pierna izquierda oculta: bajo sin datos', r.estado.piernas.izq.modoBajo, MODO_PUNTO.SIN_DATOS)
    igual('pierna izquierda oculta: la derecha sigue seguida', r.estado.piernas.der.modoRodilla, MODO_PUNTO.SEGUIDO)
    comprobar('pierna izquierda oculta: su pernera usa la proporción (válida y finita)', r.valido && Array.from(r.pos).every(Number.isFinite))
    comprobar('pierna izquierda oculta: la pernera derecha no cambia (< 0,01 px)', maxDif(base.pos, r.pos, soloDer) < 0.01)
    const prop = r.def.diagnostico.piernas.izquierda.objetivos.rodilla
    const esperado = CONFIG_PANTALON.piernas.proporcionMuslo * CU.L
    cerca('rodilla proporcional a proporcionMuslo·L de su cadera', dist(prop, CU.p.caderaIzq), esperado, 0.5)
    // Reaparece con otra posición: transición gradual, sin saltos.
    const rI = { x: CU.p.caderaIzq.x + 22, y: CU.p.caderaIzq.y + 0.85 * CU.L }
    let previo = r.def.diagnostico.piernas.izquierda.rodilla
    let saltoMax = 0
    let t2 = r.t
    for (let i = 0; i < 20; i += 1) {
      const marco = r.def.marco(CU.medidas)
      const e = r.seg.actualizar(pose(CU, { rodillaIzq: rI }), t2, marco)
      r.def.actualizar(marco, e)
      const k = r.def.diagnostico.piernas.izquierda.rodilla
      saltoMax = Math.max(saltoMax, dist(k, previo))
      previo = k
      t2 += MS
    }
    const recorrido = dist(previo, prop)
    comprobar('la pierna reaparece: la pernera se desplaza gradualmente (ningún salto > 35 % del recorrido)', recorrido > 5 && saltoMax < 0.35 * recorrido, `salto máx ${saltoMax.toFixed(2)} de ${recorrido.toFixed(1)} px`)
  }

  // --- Respaldos del bajo: talón y punta.
  {
    const r = ejecutar('cafe', CU, { ocultar: [27] })
    igual('sin tobillo izquierdo: el bajo sale del talón', r.estado.piernas.izq.fuenteBajo, 'talon')
    const r2 = ejecutar('cafe', CU, { ocultar: [27, 29] })
    igual('sin tobillo ni talón: el bajo sale de la punta', r2.estado.piernas.izq.fuenteBajo, 'punta')
    const marco = calcularMarcoPantalon(CU.medidas)
    igual('sin tobillo, talón ni punta: sin bajo', bajoDesdePie({ tobillo: null, talon: null, punta: null }, { x: 330, y: 230 }, marco), null)
    const lejos = bajoDesdePie({ tobillo: { x: 330, y: 470 }, talon: null, punta: null }, { x: 330, y: 230 }, marco)
    igual('tobillo implausible (muy lejos de la rodilla): se descarta', lejos, null)
  }

  // --- Saltos: un cuadro con la rodilla 2·L lejos no mueve la pernera; un cambio que persiste, sí.
  {
    const r = ejecutar('cafe', CU)
    const antes = r.def.diagnostico.piernas.izquierda.rodilla
    const marco = r.def.marco(CU.medidas)
    const ruido = { x: CU.p.caderaIzq.x + 2, y: CU.p.caderaIzq.y + 0.9 * CU.L + 0.9 * CU.L }
    let e = r.seg.actualizar(pose(CU, { rodillaIzq: ruido, tobilloIzq: { x: ruido.x, y: ruido.y + 40 } }), r.t, marco)
    r.def.actualizar(marco, e)
    comprobar('un cuadro con un salto de 0,9·L (ruido): la rodilla de la pernera no se mueve (< 1 px)', dist(r.def.diagnostico.piernas.izquierda.rodilla, antes) < 1, dist(r.def.diagnostico.piernas.izquierda.rodilla, antes).toFixed(2))
    igual('el salto se trata como pérdida breve (retenido)', e.piernas.izq.modoRodilla, MODO_PUNTO.RETENIDO)
    const s = crearSeguidorPuntoPierna()
    let res
    for (let i = 0; i < 10; i += 1) res = s.actualizar({ x: 100, y: 100 }, T0 + i * MS, 75)
    const persistente = []
    for (let i = 0; i < CONFIG_PANTALON.seguimiento.cuadrosRetencion + 4; i += 1) persistente.push(s.actualizar({ x: 100, y: 200 }, T0 + (10 + i) * MS, 75))
    comprobar('un salto que persiste se acepta tras la retención', persistente.at(-1).modo === MODO_PUNTO.SEGUIDO && persistente.at(-1).punto.y > 150, JSON.stringify(persistente.at(-1)))
    comprobar('mientras no se acepta, el punto retenido no se mueve', persistente[0].punto.y === res.punto.y)
  }

  // --- Suavizado: un temblor de ± 3 px en la rodilla se reduce.
  {
    const def = crearDeformadorPantalon(N.cafe)
    const seg = crearSeguidorPantalon()
    let previo = null
    let movCrudo = 0
    let movPernera = 0
    for (let i = 0; i < 60; i += 1) {
      const temblor = (i % 2 ? 3 : -3)
      const rI = { x: CU.p.caderaIzq.x + 2 + temblor, y: CU.p.caderaIzq.y + 0.9 * CU.L - temblor }
      const marco = def.marco(CU.medidas)
      def.actualizar(marco, seg.actualizar(pose(CU, { rodillaIzq: rI }), T0 + i * MS, marco))
      const k = def.diagnostico.piernas.izquierda.rodilla
      if (i > 30) { movCrudo += Math.hypot(6, 6); movPernera += dist(k, previo) }
      previo = k
    }
    comprobar('temblor de ± 3 px: la rodilla de la pernera se mueve menos de un tercio', movPernera < movCrudo / 3, `${movPernera.toFixed(1)} de ${movCrudo.toFixed(1)} px`)
  }

  // --- Brazos arriba: MediaPipe sube y junta los hombros; el pantalón no se mueve.
  {
    const r = ejecutar('cafe', CU)
    // Subida en 18 cuadros (0,6 s). Con el brazo por encima de la horizontal,
    // MediaPipe junta y sube los hombros (S −10 %, L +8 %); las caderas no se
    // mueven. Modelo: la distorsión crece de ~70° a ~170° de elevación (la
    // que aparece antes de 55° no se congela: ver pendientes con cámara).
    const e = (i) => Math.min(1, i / 18)
    const h = (i) => { const x = Math.min(1, Math.max(0, (e(i) - 0.38) / 0.57)); return x * x * (3 - 2 * x) }
    const cuerpoI = (i) => cuerpo({ S: 60 * (1 - 0.1 * h(i)), L: 75 * (1 + 0.08 * h(i)), y0: 90 - 75 * 0.08 * h(i), anchoCaderasPx: CU.C })
    // Piernas quietas (rodillas y tobillos en px, independientes de L).
    const rI = { x: CU.p.caderaIzq.x + 2, y: CU.p.caderaIzq.y + 0.9 * CU.L }
    const rD = { x: CU.p.caderaDer.x - 2, y: CU.p.caderaDer.y + 0.9 * CU.L }
    const rodillas = { rodillaIzq: rI, rodillaDer: rD, tobilloIzq: { x: rI.x + 1, y: rI.y + 0.86 * CU.L }, tobilloDer: { x: rD.x - 1, y: rD.y + 0.86 * CU.L } }
    const r2 = ejecutar('cafe', cuerpoI, (i) => ({ codos: e(i), ...rodillas }), { def: r.def, seg: r.seg, t0: r.t, cuadros: 40 })
    const todos = verticesDe(t, () => true)
    comprobar('brazos arriba: el pantalón no se mueve (< 1,5 px)', maxDif(r.pos, r2.pos, todos) < 1.5, `${maxDif(r.pos, r2.pos, todos).toFixed(2)} px`)
    comprobar('brazos arriba: referencias congeladas', Math.abs(r2.def.diagnostico.referencias.L - 75) < 1 && Math.abs(r2.def.diagnostico.referencias.S - 60) < 1)
  }

  // --- Escalas: variación limitada por cuadro (sin saltos al cambiar de distancia).
  {
    const r = ejecutar('cafe', CU)
    const lejos = cuerpo({ S: 40, L: 50, cx: 320, y0: 120 })
    const marco = r.def.marco(lejos.medidas)
    r.def.actualizar(marco, r.seg.actualizar(pose(lejos), r.t, marco))
    const v = CONFIG_PANTALON.cuerpo.variacionEscalaMax
    cerca(`cambio brusco de distancia: L varía como mucho ${v * 100} % en un cuadro`, r.def.diagnostico.referencias.L, 75 * (1 - v), 1e-9)
  }

  // --- Sin marco: no se dibuja.
  igual('sin marco: actualizar devuelve false', crearDeformadorPantalon(N.cafe).actualizar(null, null), false)
  igual('marco sin medidas: null', calcularMarcoPantalon(null), null)
}

// ===========================================================================
console.log('\n--- 5. Capa del pantalón ---')
// ===========================================================================
{
  comprobar('capa del pantalón registrada', CAPAS_POR_TIPO['pantalon-jogger'] === crearCapaPantalon)
  comprobar('las demás capas son las de siempre', CAPAS_POR_TIPO.camiseta === crearCapaCamiseta && CAPAS_POR_TIPO.buzo === crearCapaBuzo && CAPAS_POR_TIPO['camiseta-clasica'] === crearCapaCamisetaClasica && CAPAS_POR_TIPO.vestido === crearCapaVestido)
  comprobar('todos los tipos registrados tienen capa', TODOS_LOS_TIPOS_PRENDA.every((t) => typeof CAPAS_POR_TIPO[t.id] === 'function'))

  const lienzoFalso = () => ({ className: '', setAttribute() {}, remove() {}, addEventListener() {}, removeEventListener() {} })
  const rendererFalso = () => {
    const r = {
      autoClear: true, renders: [], llamadas: [],
      setPixelRatio() {}, setClearColor() {}, setSize() {},
      render(escena, camara) { const mallas = []; escena.traverseVisible((o) => { if (o.isMesh) mallas.push(o) }); r.renders.push({ escena, camara, autoClear: r.autoClear, mallas }) },
      dispose() { r.llamadas.push('dispose') },
      forceContextLoss() {},
    }
    return r
  }
  const pedidos = []
  const fetchLocal = async (url) => { pedidos.push(url); return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(publico(url), 'utf8')) } }
  const errorOriginal = console.error
  console.error = () => {}
  for (const [c] of COLORES) {
    pedidos.length = 0
    const prenda = obtenerPrendaVirtual({ id_producto: 237 }, COLORES.find((x) => x[0] === c)[1])
    let rendererCapa = null
    let opciones = null
    let urlTextura = null
    const modulo = {
      crearRenderizadorCamiseta: (cont, top, pos, o) => { opciones = o; return crearRenderizadorVestido(cont, top, pos, { ...o, crearLienzo: lienzoFalso, crearRenderer: (cv) => (rendererCapa = rendererFalso(cv)) }) },
      cargarTexturaCamiseta: async (url) => { urlTextura = url; return { dispose() {} } },
    }
    const capa = crearCapaPrenda({ contenedor: { dataset: {}, appendChild() {} }, prenda, fetch: fetchLocal, cargarRenderizador: async () => modulo })
    await capa.listo
    igual(`${c}: capa lista`, capa.estado.estado, ESTADO_CAPA.LISTA)
    igual(`${c}: anclajes de su color`, pedidos[0], prenda.anclajes)
    igual(`${c}: textura = imagen de su color (sin imagen frontal aparte)`, urlTextura, prenda.imagen)
    comprobar(`${c}: el renderizador recibe la máscara de manos y las sombras`, opciones?.mascaraVestido === capa.mascara && opciones?.sombras instanceof Float32Array)
    // Mano izquierda delante del muslo izquierdo.
    const mano = { x: CU.p.caderaIzq.x + 4, y: CU.p.caderaIzq.y + 30 }
    for (let i = 0; i < 25; i += 1) {
      const marca = 5000 + i * MS
      const p = pose(CU)
      p[13] = lm({ x: CU.p.hombroIzq.x + 10, y: CU.p.hombroIzq.y + 48 })
      p[15] = lm(mano)
      for (const k of [17, 19, 21]) p[k] = lm({ x: mano.x - 2, y: mano.y + 12 }, 0.9)
      capa.torso({ estado: 'frontal', valido: true, anguloGiro: 0, metodoGiro: 'profundidad', marcaTiempo: marca, medidas: { ...CU.medidas, marcaTiempo: marca } })
      capa.deteccion({ puntos: p, puntosMundo: null, marcaTiempo: marca, ancho: ANCHO, alto: ALTO })
    }
    igual(`${c}: el pantalón se ve`, capa.visible, true)
    const ultimos = rendererCapa.renders.slice(-2)
    comprobar(`${c}: cada cuadro dibuja pantalón + máscara`, ultimos.length === 2 && ultimos[1].autoClear === false && ultimos[1].mallas[0]?.geometry.getAttribute('alfa').array === capa.mascara.alfas)
    comprobar(`${c}: la mano delante del muslo recorta el pantalón`, capa.mascara.cobertura(mano.x, mano.y + 6) > 0.9, capa.mascara.cobertura(mano.x, mano.y + 6).toFixed(3))
    comprobar(`${c}: lejos de la mano, el pantalón no se recorta`, capa.mascara.cobertura(CU.p.caderaDer.x, CU.p.caderaDer.y + 60) === 0)
    comprobar(`${c}: diagnóstico disponible (piernas seguidas)`, capa.diagnostico?.piernas?.izquierda?.persona === 'izq')
    const est = capa.estadisticas()
    comprobar(`${c}: estadísticas con los modos de brazos`, typeof est.brazos?.izq === 'string' && est.cuadros > 0)
    capa.torso({ estado: 'sin-cuerpo', valido: false, marcaTiempo: 9000, medidas: null })
    capa.deteccion({ puntos: [], puntosMundo: null, marcaTiempo: 9000, ancho: ANCHO, alto: ALTO })
    comprobar(`${c}: sin cuerpo: oculto y máscara vacía`, capa.visible === false && Array.from(capa.mascara.alfas).every((a) => a === 0))
    capa.destruir()
    igual(`${c}: destruida`, capa.estado.estado, ESTADO_CAPA.DESTRUIDA)
    comprobar(`${c}: destruir libera el renderer`, rendererCapa.llamadas.includes('dispose'))
  }
  const fetchMalo = async () => ({ ok: true, status: 200, json: async () => JSONS.cafe && { ...JSONS.cafe, tipo: 'vestido' } })
  const capaMala = crearCapaPrenda({ contenedor: { dataset: {} }, prenda: { tipo: 'pantalon-jogger', anclajes: 'x.json', imagen: 'x.webp' }, fetch: fetchMalo, cargarRenderizador: async () => { throw new Error('no debería cargarse') } })
  await capaMala.listo
  comprobar('anclajes que no son de pantalón: error «anclajes» (no válidos)', capaMala.estado.estado === ESTADO_CAPA.ERROR && capaMala.estado.codigo === 'anclajes' && /no son válidos/.test(capaMala.estado.mensaje), JSON.stringify(capaMala.estado))
  console.error = errorOriginal

  // Calibración de desarrollo (no actúa en Node: no hay import.meta.env.DEV).
  const url = leerCalibracionPantalonURL('?mv-cintura=0.3&mv-cadera=9')
  comprobar('calibración: lee valores válidos y avisa de los fuera de rango', url.activa && url.valores.cintura === 0.3 && url.valores.cadera === undefined && url.avisos.length === 1)
  igual('calibración: sin parámetros, inactiva', leerCalibracionPantalonURL('?x=1').activa, false)
  const cal = crearConfigPantalonCalibrable(CONFIG_PANTALON, { cintura: 0.3, tiro: 0.8, curvaPiernas: 0.8 })
  comprobar('calibración: copia con los valores, la configuración original intacta', cal.config.cuerpo.alturaCintura === 0.3 && cal.config.cuerpo.escalaTiro === 0.8 && cal.config.curvatura.piernas === 0.8 && CONFIG_PANTALON.cuerpo.alturaCintura === 0.15 && CONFIG_PANTALON.curvatura.piernas === 0.72 && Object.isFrozen(CONFIG_PANTALON.cuerpo))
  comprobar('calibración: los parámetros antiguos (entrepierna, rodilla) ya no existen', cal.ajustar({ entrepierna: 0.3, rodilla: 0.5 }).length === 2)
}

// ===========================================================================
console.log('\n--- 5b. Calibración: lectura, superposición y parámetros ---')
// ===========================================================================
{
  // Contexto 2D y lienzo falsos: registran las llamadas.
  const ctxFalso = () => {
    const llamadas = []
    const ctx = new Proxy({ llamadas }, {
      get(obj, k) {
        if (k in obj) return obj[k]
        if (k === 'measureText') return (t) => ({ width: String(t).length * 6 })
        return (...args) => llamadas.push([k, ...args])
      },
      set(obj, k, v) { obj[k] = v; return true },
    })
    return ctx
  }
  const lienzoFalso2D = () => {
    const ctx = ctxFalso()
    return { className: '', style: {}, width: 0, height: 0, retirado: false, setAttribute() {}, remove() { this.retirado = true }, getContext: (t) => (t === '2d' ? ctx : null), ctx }
  }

  // Lectura en un adulto típico de pie: sin avisos, valores coherentes.
  const AD = cuerpo({ S: 60, L: 81, caderas: 0.55, y0: 80 })
  const ra = ejecutar('cafe', AD)
  const marcoA = ra.def.marco(AD.medidas)
  const la = leerCalibracionPantalon(ra.def.diagnostico, marcoA, ra.estado, CONFIG_PANTALON)
  comprobar('lectura: referencias en px y proporciones', la.referencias.L === 81 && la.referencias.S === 60 && la.referencias.C === 33 && la.referencias['C/S'] === 0.55, JSON.stringify(la.referencias))
  cerca('lectura: cintura real 0,15·L', la.cintura.real, 0.15, 0.005)
  comprobar('lectura: entrepierna real, con su rango y sin límite', la.entrepierna.real > 0.3 && la.entrepierna.real < 0.4 && la.entrepierna.limitada === null && la.entrepierna.rango.join() === '0.25,0.5', JSON.stringify(la.entrepierna))
  comprobar('lectura: tiro = escalaTiro (0,9), sin límite', la.tiro.valor === 0.9 && la.tiro.escalaTiro === 0.9 && la.tiro.limitada === null, JSON.stringify(la.tiro))
  comprobar('lectura: cadera visible y sin límite (× S)', Math.abs(la.cadera.sinLimiteS - 1.55 * 0.55) < 0.002 && la.cadera.limitada === null, JSON.stringify(la.cadera))
  comprobar('lectura: una entrada por pierna de la persona, seguidas', la.piernas.izq?.rodilla === MODO_PUNTO.SEGUIDO && la.piernas.der?.rodilla === MODO_PUNTO.SEGUIDO, JSON.stringify(la.piernas))
  // Opción B (estiramientoMax 1,7): en un adulto típico la pierna llega al
  // límite y el bajo queda algo por encima del tobillo (< 0,1·L); se avisa.
  // ETAPA 2 (Cafe, adulto típico): estiramiento uniforme dentro del límite,
  // el bajo llega al tobillo y no hay avisos.
  comprobar('adulto típico (Cafe): muslo y pierna con el mismo estiramiento, sin límite', ['izq', 'der'].every((p) => la.piernas[p].estiramientoMuslo === la.piernas[p].estiramientoPierna && la.piernas[p].piernaLimitada === null), JSON.stringify(la.piernas.izq))
  comprobar('adulto típico (Cafe): el bajo llega al tobillo', ['izq', 'der'].every((p) => la.piernas[p].huecoBajoPx < 1), JSON.stringify(la.piernas.izq))
  comprobar('adulto típico (Cafe): pies visibles, ancho del muslo leído', ['izq', 'der'].every((p) => la.piernas[p].pie === 'visible' && la.piernas[p].anchoMusloS > 0.2))
  igual('adulto típico (Cafe): sin avisos', la.avisos.length, 0)
  // Blanco (pernera más corta en la foto), mismo cuerpo: el estiramiento llega
  // al máximo y el bajo queda corto: LIMITACIÓN DE LA IMAGEN, se avisa.
  {
    const rb = ejecutar('blanco', AD)
    const lb = leerCalibracionPantalon(rb.def.diagnostico, rb.def.marco(AD.medidas), rb.estado, CONFIG_PANTALON)
    comprobar('adulto típico (Blanco): estiramiento al máximo, bajo < 0,15·L por encima del tobillo, avisado', lb.piernas.izq.piernaLimitada === 'max' && lb.piernas.izq.huecoBajoL > 0.05 && lb.piernas.izq.huecoBajoL < 0.15 && lb.avisos.some((x) => x.startsWith('Pernera izq') && x.includes('más corta')), JSON.stringify(lb.piernas.izq))
  }
  igual('lectura: sin diagnóstico → null', leerCalibracionPantalon(null, marcoA, null, CONFIG_PANTALON), null)

  // Avisos: cadera limitada por los hombros.
  const estrecho = cuerpo({ S: 60, L: 81, caderas: 0.4, y0: 80 })
  const re = ejecutar('cafe', estrecho)
  const le = leerCalibracionPantalon(re.def.diagnostico, re.def.marco(estrecho.medidas), re.estado, CONFIG_PANTALON)
  comprobar('aviso: cadera limitada por caderaMinS (mv-cadera no tendría efecto)', le.cadera.limitada === 'min' && le.avisos.some((x) => x.includes('caderaMinS')), le.avisos.join(' | '))
  // Avisos: el puño no llega al tobillo (estiramiento al máximo).
  const largas = (c) => ({ rodillaIzq: { x: c.p.caderaIzq.x + 2, y: c.p.caderaIzq.y + 1.3 * c.L }, tobilloIzq: { x: c.p.caderaIzq.x + 3, y: c.p.caderaIzq.y + 1.3 * c.L + 1.4 * c.L } })
  const AL = cuerpo({ S: 60, L: 60, caderas: 0.55, y0: 60 })
  const rl = ejecutar('cafe', AL, largas(AL))
  const ll = leerCalibracionPantalon(rl.def.diagnostico, rl.def.marco(AL.medidas), rl.estado, CONFIG_PANTALON)
  comprobar('aviso: pernera al estiramiento máximo con hueco en el bajo', ll.piernas.izq.piernaLimitada === 'max' && ll.piernas.izq.huecoBajoPx > 5 && ll.avisos.some((x) => x.startsWith('Pernera izq') && x.includes('al máximo (1.7)')), ll.avisos.join(' | '))
  const lineas = lineasCalibracionPantalon(ll)
  comprobar('panel: referencias, cintura, cadera, anisotropía, piernas y avisos', lineas[0].startsWith('L ') && lineas.some((l) => l.startsWith('cintura')) && lineas.some((l) => l.startsWith('cadera visible')) && lineas.some((l) => l.startsWith('tiro ')) && lineas.some((l) => l.startsWith('izq:') && l.includes('[LÍMITE max]')) && lineas.some((l) => l.startsWith('! ')))
  igual('panel sin lectura', lineasCalibracionPantalon(null)[0], 'Calibración del pantalón: sin cuerpo válido.')

  // Dibujo: borra, dibuja referencias y escribe el panel invertido (espejo CSS).
  const ctx = ctxFalso()
  dibujarSuperposicionPantalon(ctx, { diagnostico: ra.def.diagnostico, marco: marcoA, lectura: la })
  const nombres = ctx.llamadas.map((l) => l[0])
  comprobar('dibujo: empieza borrando el cuadro entero', ctx.llamadas[0][0] === 'clearRect' && ctx.llamadas[0][3] === ANCHO && ctx.llamadas[0][4] === ALTO)
  comprobar('dibujo: caderas, cintura, entrepierna, cadera y perneras (trazos y puntos)', nombres.filter((n) => n === 'stroke').length >= 14 && nombres.filter((n) => n === 'arc').length >= 8)
  comprobar('dibujo: el texto se escribe invertido (se lee bien tras el espejo)', ctx.llamadas.some((l) => l[0] === 'setTransform' && l[1] === -1 && l[5] === ANCHO))
  igual('dibujo: una línea de texto por línea del panel + 8 de leyenda', nombres.filter((n) => n === 'fillText').length, lineasCalibracionPantalon(la).length + 8)
  const ctxVacio = ctxFalso()
  dibujarSuperposicionPantalon(ctxVacio, { diagnostico: null, marco: marcoA, lectura: null })
  comprobar('dibujo sin lectura: solo borra', ctxVacio.llamadas.length === 1 && ctxVacio.llamadas[0][0] === 'clearRect')

  // Parámetros nuevos de calibración (límites de la cadera).
  const url = leerCalibracionPantalonURL('?mv-cadera-min=0.95&mv-cadera-max=1.1&mv-cadera=1.8')
  comprobar('URL: mv-cadera-min y mv-cadera-max', url.activa && url.valores.caderaMin === 0.95 && url.valores.caderaMax === 1.1 && url.valores.cadera === 1.8 && url.avisos.length === 0, JSON.stringify(url))
  const cal = crearConfigPantalonCalibrable(CONFIG_PANTALON, { caderaMin: 1.2, caderaMax: 1.0 })
  comprobar('límites incoherentes: aviso', cal.avisos.some((x) => x.includes('caderaMin es mayor')))
  comprobar('límites de cadera en la copia, original intacto', cal.config.cuerpo.caderaMinS === 1.2 && CONFIG_PANTALON.cuerpo.caderaMinS === 0.8 && CONFIG_PANTALON.cuerpo.caderaMaxS === 1.15)
  comprobar('configuración actual: cintura 0,15, escalaTiro 0,9, entrepierna 0,25–0,5, anisotropía 0,75, estiramiento 1,7', CONFIG_PANTALON.cuerpo.alturaCintura === 0.15 && CONFIG_PANTALON.cuerpo.escalaTiro === 0.9 && CONFIG_PANTALON.cuerpo.entrepiernaMin === 0.25 && CONFIG_PANTALON.cuerpo.entrepiernaMax === 0.5 && CONFIG_PANTALON.cuerpo.anisotropiaMin === 0.75 && CONFIG_PANTALON.piernas.estiramientoMax === 1.7 && CONFIG_PANTALON.cuerpo.nivelEntrepierna === undefined && CONFIG_PANTALON.piernas.fraccionRodilla === undefined)

  // Capa con calibración (en la tienda: npm run dev + ?mv-calibrar).
  const lienzoFalso = () => ({ className: '', setAttribute() {}, remove() {}, addEventListener() {}, removeEventListener() {} })
  const rendererFalso = () => ({ autoClear: true, setPixelRatio() {}, setClearColor() {}, setSize() {}, render() {}, dispose() {}, forceContextLoss() {} })
  const modulo = {
    crearRenderizadorCamiseta: (cont, top, pos, o) => crearRenderizadorVestido(cont, top, pos, { ...o, crearLienzo: lienzoFalso, crearRenderer: rendererFalso }),
    cargarTexturaCamiseta: async () => ({ dispose() {} }),
  }
  const fetchLocal = async (u) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(publico(u), 'utf8')) })
  const prenda = obtenerPrendaVirtual({ id_producto: 237 }, 'Gris')
  const hijos = []
  let lienzo2D = null
  const infoOriginal = console.info
  const tablaOriginal = console.table
  const salidas = []
  console.info = (...a) => salidas.push(a.join(' '))
  console.table = () => {}
  const capa = crearCapaPantalon({ contenedor: { dataset: {}, appendChild: (x) => hijos.push(x) }, prenda, fetch: fetchLocal, cargarRenderizador: async () => modulo, calibracion: { valores: {}, crearLienzo: () => (lienzo2D = lienzoFalso2D()) } })
  await capa.listo
  comprobar('calibración: la superposición se añade al contenedor', hijos[0] === lienzo2D && lienzo2D.className === 'mv-calibracion-pantalon' && lienzo2D.style.pointerEvents === 'none')
  const cuadroA = (i) => {
    const marcaT = 7000 + i * MS
    capa.torso({ estado: 'frontal', valido: true, anguloGiro: 0, metodoGiro: 'profundidad', marcaTiempo: marcaT, medidas: { ...AD.medidas, marcaTiempo: marcaT } })
    capa.deteccion({ puntos: pose(AD), puntosMundo: null, marcaTiempo: marcaT, ancho: ANCHO, alto: ALTO })
  }
  for (let i = 0; i < 25; i += 1) cuadroA(i)
  comprobar('calibración: se dibuja cada cuadro al tamaño del cuadro', lienzo2D.width === ANCHO && lienzo2D.height === ALTO && lienzo2D.ctx.llamadas.some((l) => l[0] === 'fillText'))
  cerca('calibración: lectura del último cuadro (cintura 0,15·L)', capa.superposicion.ultima.cintura.real, 0.15, 0.005)
  const r1 = capa.calibrar({ cintura: 0.13 })
  igual('calibrar(): devuelve los valores actuales', r1.valores.cintura, 0.13)
  comprobar('calibrar(): imprime el panel en la consola', salidas.some((x) => x.includes('cintura ') && x.includes('·L')))
  for (let i = 25; i < 50; i += 1) cuadroA(i)
  cerca('calibrar({ cintura: 0.13 }): el siguiente cuadro usa el valor nuevo', capa.superposicion.ultima.cintura.real, 0.13, 0.005)
  igual('calibrar no toca la configuración original', CONFIG_PANTALON.cuerpo.alturaCintura, 0.15)
  igual('calibrar.superposicion(false): oculta', capa.calibrar.superposicion(false), false)
  const nAntes = lienzo2D.ctx.llamadas.length
  cuadroA(51)
  comprobar('superposición oculta: no se dibuja (solo se borró)', lienzo2D.ctx.llamadas.slice(nAntes).every((l) => l[0] === 'clearRect'))
  capa.calibrar.superposicion(true)
  capa.torso({ estado: 'sin-cuerpo', valido: false, marcaTiempo: 9900, medidas: null })
  capa.deteccion({ puntos: [], puntosMundo: null, marcaTiempo: 9900, ancho: ANCHO, alto: ALTO })
  capa.destruir()
  comprobar('destruir: retira la superposición', lienzo2D.retirado === true)
  console.info = infoOriginal
  console.table = tablaOriginal

  // Sin calibración (producción y pruebas normales): sin superposición.
  const hijos2 = []
  const normal = crearCapaPantalon({ contenedor: { dataset: {}, appendChild: (x) => hijos2.push(x) }, prenda, fetch: fetchLocal, cargarRenderizador: async () => modulo })
  await normal.listo
  comprobar('sin calibración: ni superposición ni calibrar()', normal.superposicion === null && normal.calibrar === undefined && hijos2.every((x) => x.className !== 'mv-calibracion-pantalon'))
  normal.destruir()
}

// ===========================================================================
console.log('\n--- 5c. Calibración 2: etapas 1–4 ---')
// ===========================================================================
{
  const cb = CONFIG_PANTALON.cuerpo
  const conCuerpo = (cambios) => ({ ...CONFIG_PANTALON, cuerpo: { ...cb, ...cambios } })
  const AD = cuerpo({ S: 60, L: 81, caderas: 0.55, y0: 80 })
  const topo = construirTopologiaPantalon(N.cafe)
  const refAD = { S: 60, L: 81, C: 33 }

  // ETAPA 1 — ramas de la colocación de la pelvis.
  {
    const e = calcularEscalasPantalon(refAD, topo, CONFIG_PANTALON)
    cerca('etapa 1: altura de la cintura = alturaCintura·L', e.alturaCinturaPx / refAD.L, cb.alturaCintura, 1e-9)
    cerca('etapa 1: cintura + entrepierna = alto del pantalón hasta la entrepierna', e.alturaCinturaPx + e.bajadaEntrepierna, (topo.niveles.pretina - topo.niveles.superior) * e.kH + (topo.niveles.entrepierna - topo.niveles.pretina) * e.kyP, 1e-9)
    // La entrepierna no cabe ni comprimiendo al mínimo: la cintura sube (único caso).
    const cfgSube = conCuerpo({ entrepiernaMax: 0.2 })
    const es = calcularEscalasPantalon(refAD, topo, cfgSube)
    comprobar('etapa 1: si ni con anisotropiaMin cabe, la entrepierna queda en su máximo y la cintura SUBE', es.entrepiernaLimitada === 'max' && es.anisotropiaLimitada === 'min' && Math.abs(es.bajadaEntrepierna - 0.2 * refAD.L) < 1e-9 && es.alturaCinturaPx > cb.alturaCintura * refAD.L + 1 && Math.abs(es.kyP / es.kH - cb.anisotropiaMin) < 1e-9, `cintura ${(es.alturaCinturaPx / refAD.L).toFixed(3)}·L`)
    const r = ejecutar('cafe', AD, {}, { def: crearDeformadorPantalon(N.cafe, cfgSube) })
    const l = leerCalibracionPantalon(r.def.diagnostico, r.def.marco(AD.medidas), r.estado, cfgSube)
    comprobar('etapa 1: la cintura subida se avisa (con la causa)', l.avisos.some((x) => x.startsWith('Cintura a') && x.includes('entrepiernaMax') && x.includes('anisotropiaMin')), l.avisos.join(' | '))
    // Entrepierna demasiado alta: se estira el tiro manteniendo la cintura.
    const ea = calcularEscalasPantalon(refAD, topo, conCuerpo({ entrepiernaMin: 0.42 }))
    comprobar('etapa 1: entrepierna por encima de su mínimo: se estira el tiro y la cintura NO se mueve', ea.entrepiernaLimitada === 'min' && ea.kyP / ea.kH > cb.escalaTiro && Math.abs(ea.bajadaEntrepierna - 0.42 * refAD.L) < 1e-9 && Math.abs(ea.alturaCinturaPx - cb.alturaCintura * refAD.L) < 1e-9)
    // escalaTiro calibrable: más tiro ⇒ entrepierna más baja, misma cintura.
    const e8 = calcularEscalasPantalon(refAD, topo, conCuerpo({ escalaTiro: 0.8 }))
    comprobar('etapa 1: escalaTiro menor ⇒ entrepierna más alta, la cintura no cambia', e8.bajadaEntrepierna < e.bajadaEntrepierna && Math.abs(e8.alturaCinturaPx - e.alturaCinturaPx) < 1e-9)
  }

  // ETAPA 2 — estiramiento uniforme y rodilla de la foto.
  {
    const r = ejecutar('cafe', AD)
    for (const lado of ['izquierda', 'derecha']) {
      const p = r.def.diagnostico.piernas[lado]
      cerca(`etapa 2 · ${lado}: muslo y pierna con el MISMO estiramiento`, p.estiramientoMuslo, p.estiramientoPierna, 1e-9)
      const c = r.def.diagnostico.piernas[lado]
      const pn = N.cafe.piernas[lado]
      const puno = (pn.sBajo - pn.sPuno) * r.def.diagnostico.escalas.kH
      const muslo = dist(c.T0, c.objetivos.rodilla)
      const fr = muslo / (muslo + dist(c.objetivos.rodilla, c.objetivos.bajo) - puno)
      cerca(`etapa 2 · ${lado}: rodilla de la foto = muslo / (muslo + pierna − puño)`, c.fraccionRodilla, fr, 1e-9)
      comprobar(`etapa 2 · ${lado}: la rodilla de la pernera cae en la rodilla del cuerpo`, dist(c.rodilla, c.objetivos.rodilla) < 1)
    }
    // Rodilla flexionada (~45°): sigue uniforme.
    const rI = { x: AD.p.caderaIzq.x + 10, y: AD.p.caderaIzq.y + 0.88 * AD.L }
    const rf = ejecutar('cafe', AD, { rodillaIzq: rI, tobilloIzq: { x: rI.x + 0.6 * AD.L, y: rI.y + 0.55 * AD.L } })
    const pf = rf.def.diagnostico.piernas.izquierda
    cerca('etapa 2: rodilla flexionada: estiramiento uniforme', pf.estiramientoMuslo, pf.estiramientoPierna, 1e-9)
    // Rodilla levantada (muslo muy corto en la imagen): la rodilla de la foto se limita a rodillaMin.
    const rl = { x: AD.p.caderaIzq.x + 4, y: AD.p.caderaIzq.y + 0.42 * AD.L }
    const pl = ejecutar('cafe', AD, { rodillaIzq: rl, tobilloIzq: { x: rl.x + 2, y: rl.y + 0.86 * AD.L } }).def.diagnostico.piernas.izquierda
    comprobar('etapa 2: rodilla levantada: rodilla de la foto limitada a [rodillaMin, rodillaMax]', pl.fraccionRodilla >= CONFIG_PANTALON.piernas.rodillaMin - 1e-9 && pl.fraccionRodilla <= CONFIG_PANTALON.piernas.rodillaMax + 1e-9, pl.fraccionRodilla.toFixed(3))
    // Uniforme también en el contraste con la versión anterior: ningún triángulo invertido de pie.
    const base = ejecutar('cafe', AD)
    igual('etapa 2: de pie, ningún triángulo de tela invertido', deformacion(base.def.topologia, N.cafe, base.pos, base.pos).invertidos, 0)
  }

  // ETAPA 3 — contornos de las perneras (bajo demanda).
  {
    const def = crearDeformadorPantalon(N.cafe)
    igual('etapa 3: sin cuadro, sin contornos', def.diagnostico.contornosPerneras(), null)
    const r = ejecutar('cafe', AD, {}, { def })
    const k = def.diagnostico.contornosPerneras()
    comprobar('etapa 3: contornos exterior e interior de cada pernera', ['izquierda', 'derecha'].every((l) => k[l].exterior.length >= 10 && k[l].interior.length >= 10 && k[l].exterior.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))))
    // Pernera izquierda de la foto = pierna izquierda de la persona = x mayor (sin espejo).
    const xMedia = (ps) => ps.reduce((m, p) => m + p.x, 0) / ps.length
    comprobar('etapa 3: cada contorno a su lado y el exterior por fuera del interior', xMedia(k.izquierda.exterior) > xMedia(k.izquierda.interior) && xMedia(k.izquierda.interior) > AD.cx && xMedia(k.derecha.exterior) < xMedia(k.derecha.interior) && xMedia(k.derecha.interior) < AD.cx)
    const bajoIzq = def.diagnostico.piernas.izquierda.bajo
    comprobar('etapa 3: los contornos llegan hasta el bajo de la pernera', Math.abs(k.izquierda.exterior.at(-1).y - bajoIzq.y) < 0.1 * AD.L)
    comprobar('etapa 3: ancho del muslo entre 0,2 y 0,8 × hombros', ['izquierda', 'derecha'].every((l) => k[l].anchoMuslo / AD.S > 0.2 && k[l].anchoMuslo / AD.S < 0.8), (k.izquierda.anchoMuslo / AD.S).toFixed(3))
    void r
    def.reiniciar()
    igual('etapa 3: reiniciar borra los contornos', def.diagnostico.contornosPerneras(), null)
    // La curvatura de las perneras (calibrable) cambia su ancho visible.
    const cfgCurva = { ...CONFIG_PANTALON, curvatura: { ...CONFIG_PANTALON.curvatura, piernas: 0.85 } }
    const d2 = crearDeformadorPantalon(N.cafe, cfgCurva)
    ejecutar('cafe', AD, {}, { def: d2 })
    comprobar('etapa 3: curva-piernas mayor ⇒ perneras más anchas', d2.diagnostico.contornosPerneras().izquierda.anchoMuslo > k.izquierda.anchoMuslo)
  }

  // ETAPA 4 — avisos de pies no visibles.
  {
    const lee = (r) => leerCalibracionPantalon(r.def.diagnostico, r.def.marco(AD.medidas), r.estado, CONFIG_PANTALON)
    const oculto = lee(ejecutar('cafe', AD, { ocultar: [27, 29, 31] }))
    comprobar('etapa 4: pie izquierdo no visible: «estimado» y aviso', oculto.piernas.izq.pie === 'estimado' && oculto.avisos.some((x) => x.startsWith('Pie izq no visible')) && !oculto.avisos.some((x) => x.startsWith('Pie der')), oculto.avisos.join(' | '))
    const ambos = lee(ejecutar('cafe', AD, { ocultar: [27, 28, 29, 30, 31, 32] }))
    igual('etapa 4: sin pies: dos avisos (uno por pie)', ambos.avisos.filter((x) => x.startsWith('Pie')).length, 2)
    // Pie perdido 2 cuadros tras verse: retenido.
    const r = ejecutar('cafe', AD)
    let est = null
    for (let i = 0; i < 2; i += 1) {
      const m = r.def.marco(AD.medidas)
      est = r.seg.actualizar(pose(AD, { ocultar: [28, 30, 32] }), r.t + i * MS, m)
      r.def.actualizar(m, est)
    }
    const ret = leerCalibracionPantalon(r.def.diagnostico, r.def.marco(AD.medidas), est, CONFIG_PANTALON)
    comprobar('etapa 4: pie derecho perdido 2 cuadros: «retenido» y aviso', ret.piernas.der.pie === 'retenido' && ret.avisos.some((x) => x.startsWith('Pie der perdido')), ret.avisos.join(' | '))
    const punta = lee(ejecutar('cafe', AD, { ocultar: [27, 29] }))
    comprobar('etapa 4: solo la punta del pie: aviso de precisión', punta.piernas.izq.fuenteBajo === 'punta' && punta.avisos.some((x) => x.includes('punta del pie')))
    const rod = lee(ejecutar('cafe', AD, { ocultar: [25] }))
    comprobar('etapa 4: rodilla no visible: aviso', rod.avisos.some((x) => x.startsWith('Rodilla izq no visible')), rod.avisos.join(' | '))
    const visibles = lee(ejecutar('cafe', AD))
    comprobar('etapa 4: pies visibles: sin avisos de seguimiento', !visibles.avisos.some((x) => x.startsWith('Pie') || x.startsWith('Rodilla')))
    // Dibujo: tobillo estimado con círculo (no cruz).
    const r2 = ejecutar('cafe', AD, { ocultar: [27, 29, 31] })
    const ctx = { llamadas: [], measureText: (t) => ({ width: String(t).length * 6 }) }
    const proxy = new Proxy(ctx, { get: (o, k) => (k in o ? o[k] : (...a) => o.llamadas.push([k, ...a])), set: (o, k, v) => { o.llamadas.push(['=' + String(k), v]); return true } })
    dibujarSuperposicionPantalon(proxy, { diagnostico: r2.def.diagnostico, marco: r2.def.marco(AD.medidas), lectura: lee(r2) })
    comprobar('etapa 4: el tobillo estimado se dibuja en naranja', ctx.llamadas.some((l) => l[0] === '=strokeStyle' && l[1] === '#ff961e'))
  }

  // Parámetros de calibración nuevos.
  const url = leerCalibracionPantalonURL('?mv-tiro=0.85&mv-entrepierna-min=0.3&mv-entrepierna-max=0.45&mv-curva-piernas=0.8')
  comprobar('URL: mv-tiro, mv-entrepierna-min/max, mv-curva-piernas', url.valores.tiro === 0.85 && url.valores.entrepiernaMin === 0.3 && url.valores.entrepiernaMax === 0.45 && url.valores.curvaPiernas === 0.8 && url.avisos.length === 0, JSON.stringify(url))
  comprobar('URL: mv-entrepierna y mv-rodilla ya no son parámetros (sin efecto)', Object.keys(leerCalibracionPantalonURL('?mv-entrepierna=0.3&mv-rodilla=0.5').valores).length === 0)
  const inco = crearConfigPantalonCalibrable(CONFIG_PANTALON, { entrepiernaMin: 0.5, entrepiernaMax: 0.3 })
  comprobar('entrepiernaMin > entrepiernaMax: aviso', inco.avisos.some((x) => x.includes('entrepiernaMin es mayor')))
}

// ===========================================================================
console.log('\n--- 6. Producto 237 integrado ---')
// ===========================================================================
{
  const jogger = PRENDAS_VIRTUALES_ADICIONALES.filter((p) => p.idProducto === 237)
  igual('tres prendas del producto 237', jogger.map((p) => p.id).join(), 'pantalon-jogger-cafe,pantalon-jogger-gris,pantalon-jogger-blanco')
  comprobar('ninguna en la lista original (Clemont, Coach, Karl intactas)', PRENDAS_VIRTUALES.every((p) => p.idProducto !== 237 && p.tipo !== 'pantalon-jogger'))
  igual('la lista original sigue con 8 prendas', PRENDAS_VIRTUALES.length, 8)
  for (const [c, color] of COLORES) {
    const prenda = obtenerPrendaVirtual({ id_producto: 237 }, color)
    comprobar(`${color}: prenda del registro (tipo pantalon-jogger, producto 237, origen local)`, prenda?.id === `pantalon-jogger-${c}` && prenda.tipo === 'pantalon-jogger' && prenda.idProducto === 237 && prenda.color === color && prenda.origen === 'local' && prenda.nombre === `Pantalón jogger ${color}`)
    igual(`${color}: imagen de SU color`, prenda.imagen, `/mi-vestidor/prendas/pantalon-deportivo-${c}.webp`)
    igual(`${color}: anclajes de SU color`, prenda.anclajes, `/mi-vestidor/prendas/anclajes-pantalon-deportivo-${c}.json`)
    igual(`${color}: sin imagen frontal aparte (la imagen ya es el frente)`, prenda.imagenFrente, null)
    comprobar(`${color}: el JSON es de su color y apunta a su imagen`, JSONS[c].color === color && prenda.imagen.endsWith(`/${JSONS[c].recurso}`))
    const d = disponibilidadVestidor({ id_producto: 237, categoryId: 'blusas', color }, color)
    comprobar(`${color}: disponible en la ficha (categoría blusas)`, d.estado === ESTADO_VESTIDOR.DISPONIBLE && d.prenda === prenda)
    igual(`${color}: misma identidad en cada búsqueda`, obtenerPrendaVirtual({ id_producto: '237' }, ` ${color.toLowerCase()} `), prenda)
  }
  igual('«Café» con tilde → el café', obtenerPrendaVirtual({ id_producto: 237 }, 'Café')?.id, 'pantalon-jogger-cafe')
  igual('237 en otro color (Negro) → sin prenda', obtenerPrendaVirtual({ id_producto: 237 }, 'Negro'), null)
  // Imágenes distintas por color (no se reutiliza otra foto).
  const imagenes = new Set(jogger.map((p) => readFileSync(publico(p.imagen)).subarray(0, 4096).toString('base64')))
  igual('tres imágenes distintas', imagenes.size, 3)
  // Las demás prendas siguen resolviéndose igual.
  igual('Clemont (49) Negro', obtenerPrendaVirtual({ id_producto: 49 }, 'Negro')?.id, 'camiseta-negra-clemont')
  igual('Coach (83) Blanco', obtenerPrendaVirtual({ id_producto: 83 }, 'Blanco')?.id, 'buzo-blanco-coach')
  igual('Karl (94) Rojo', obtenerPrendaVirtual({ id_producto: 94 }, 'Rojo')?.id, 'camiseta-karl-rojo')
  igual('Vestido (236) Gris', obtenerPrendaVirtual({ id_producto: 236 }, 'Gris')?.id, 'vestido-casual-gris')
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTodas las pruebas pasaron.')
process.exit(fallos ? 1 : 0)
