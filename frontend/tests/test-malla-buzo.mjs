// Pruebas del tipo «buzo» (Buzo Estampado Coach, producto 83): anclajes por
// color, recursos, malla de manga larga articulada (hombro, codo y muñeca),
// seguidor de brazos y selección de la capa de render por tipo.
// Sin navegador: el renderizador Three.js y fetch se sustituyen por dobles;
// anclajes, malla y brazos son los reales.
// Se ejecutan con: node tests/test-malla-buzo.mjs

import { readFileSync, existsSync } from 'node:fs'
import { TIPOS_PRENDA, obtenerTipoPrenda, obtenerTipoPorCategoria } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { TIPO_BUZO } from '../src/features/mi-vestidor/tipos/buzo/definicion.js'
import { PRENDAS_VIRTUALES, obtenerPrendaVirtual } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
import { CONFIG_BUZO } from '../src/features/mi-vestidor/utils/configBuzo.js'
import { CONFIG_CAMISETA } from '../src/features/mi-vestidor/utils/configCamiseta.js'
import { normalizarAnclajesBuzo, ErrorAnclajes } from '../src/features/mi-vestidor/utils/anclajesBuzo.js'
import { crearDeformadorBuzo, parametrosFilasManga } from '../src/features/mi-vestidor/utils/mallaBuzo.js'
import { crearSeguidorBrazosBuzo } from '../src/features/mi-vestidor/utils/brazosBuzo.js'
import { crearCapaPrenda, CAPAS_POR_TIPO } from '../src/features/mi-vestidor/render/capaPrenda.js'
import { crearDeformadorCamiseta } from '../src/features/mi-vestidor/utils/mallaCamiseta.js'
import { crearCapaCamiseta, ESTADO_CAPA } from '../src/features/mi-vestidor/render/capaCamiseta.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) => comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const lanza = (nombre, fn, Clase = Error) => {
  try { fn(); comprobar(nombre, false, 'no lanzó') } catch (e) { comprobar(nombre, e instanceof Clase, String(e)) }
}
const publico = (ruta) => new URL(`../public${ruta}`, import.meta.url)
const leerJson = (ruta) => JSON.parse(readFileSync(publico(ruta), 'utf8'))

// Tamaño de un WebP (VP8, VP8L o VP8X) leyendo solo su cabecera.
function tamanoWebp(ruta) {
  const b = readFileSync(publico(ruta))
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null
  const trozo = b.toString('ascii', 12, 16)
  if (trozo === 'VP8X') return { ancho: 1 + b.readUIntLE(24, 3), alto: 1 + b.readUIntLE(27, 3) }
  if (trozo === 'VP8L') {
    const v = b.readUInt32LE(21)
    return { ancho: (v & 0x3fff) + 1, alto: ((v >> 14) & 0x3fff) + 1 }
  }
  if (trozo === 'VP8 ') return { ancho: b.readUInt16LE(26) & 0x3fff, alto: b.readUInt16LE(28) & 0x3fff }
  return null
}

const COLORES = [
  ['Negro', 'buzo-negro-coach'],
  ['Azul Oscuro', 'buzo-azul-oscuro-coach'],
  ['Blanco', 'buzo-blanco-coach'],
]

// ===========================================================================
console.log('\n--- 1. Tipo y prendas ---')
// ===========================================================================
igual('el registro incluye el tipo buzo', obtenerTipoPrenda('buzo'), TIPO_BUZO)
igual('categoría «busos» → tipo buzo', obtenerTipoPorCategoria('busos'), TIPO_BUZO)
igual('el tipo camiseta sigue en el registro', obtenerTipoPrenda('camiseta')?.categoriaCatalogo, 'camisetas')
igual('tipos registrados (camiseta, buzo y camiseta clásica)', TIPOS_PRENDA.length, 3)
comprobar('el buzo usa su propia validación de anclajes', TIPO_BUZO.normalizarAnclajes === normalizarAnclajesBuzo)
igual('el buzo no tiene preparación automática', TIPO_BUZO.preparacionAutomatica, false)

const buzos = PRENDAS_VIRTUALES.filter((p) => p.tipo === 'buzo')
igual('tres prendas de tipo buzo', buzos.length, 3)
comprobar('todas del producto 83', buzos.every((p) => p.idProducto === 83))
const rutas = buzos.flatMap((p) => [p.imagen, p.imagenFrente, p.anclajes])
igual('cada color con archivos propios (sin repetir)', new Set(rutas).size, 9)
for (const [color, id] of COLORES) {
  const p = obtenerPrendaVirtual({ id_producto: 83 }, color)
  comprobar(`83 · «${color}» → ${id}`, p?.id === id && p.color === color && p.tipo === 'buzo', String(p?.id))
  comprobar(`${id}: rutas con su nombre`, p.imagen.endsWith(`/${id}.webp`) && p.imagenFrente.endsWith(`/${id}-frente.webp`) && p.anclajes.endsWith(`/anclajes-${id}.json`))
  igual(`${id}: no se asocia por id_variante (solo producto + color)`, obtenerPrendaVirtual({ id_producto: 83, id_variante: 220 }, color), p)
}
igual('83 · color sin prenda → null', obtenerPrendaVirtual({ id_producto: 83 }, 'Rosado'), null)
igual('83 · normaliza mayúsculas y espacios', obtenerPrendaVirtual({ id_producto: 83 }, ' azul oscuro '), obtenerPrendaVirtual({ id_producto: 83 }, 'Azul Oscuro'))
igual('otro producto con color Negro → no es el buzo', obtenerPrendaVirtual({ id_producto: 84 }, 'Negro'), null)

// ===========================================================================
console.log('\n--- 2. Anclajes y recursos por color ---')
// ===========================================================================
const ANCLAJES = {}
for (const [color, id] of COLORES) {
  const prenda = obtenerPrendaVirtual({ id_producto: 83 }, color)
  const json = leerJson(prenda.anclajes)
  igual(`${id}: tipo buzo en el JSON`, json.tipo, 'buzo')
  igual(`${id}: producto 83 en el JSON`, json.idProducto, 83)
  igual(`${id}: color exacto en el JSON`, json.color, color)
  igual(`${id}: recurso propio`, json.recurso, `${id}.webp`)
  igual(`${id}: recurso de frente propio`, json.frente?.recurso, `${id}-frente.webp`)
  let a = null
  try { a = normalizarAnclajesBuzo(json, { invertirTexturaU: true }) } catch (e) { comprobar(`${id}: anclajes válidos`, false, String(e)) }
  if (a) comprobar(`${id}: anclajes válidos`, true)
  ANCLAJES[color] = a
  comprobar(`${id}: documenta qué se midió y qué no`, typeof json.medicion?.noMedido === 'string' && /codo/i.test(json.medicion.noMedido))
  for (const campo of ['imagen', 'imagenFrente']) {
    comprobar(`${id}: ${campo} existe`, existsSync(publico(prenda[campo])), prenda[campo])
    const t = tamanoWebp(prenda[campo])
    comprobar(`${id}: ${campo} del tamaño declarado en los anclajes`, t?.ancho === json.imagen.ancho && t?.alto === json.imagen.alto, JSON.stringify(t))
  }
  for (const lado of ['izquierda', 'derecha']) {
    const m = json.mangas[lado]
    comprobar(`${id}: manga ${lado} larga (puño por debajo del 85 % de la imagen)`, m.puntaSuperior.y > 0.85 && m.puntaInferior.y > 0.85)
    comprobar(`${id}: manga ${lado} con contornos medidos (≥ 5 puntos)`, m.contornoExterior.length >= 5 && m.contornoInterior.length >= 5)
  }
}
const hombros = Object.values(ANCLAJES).map((a) => a && `${a.izq.hombro.x.toFixed(4)},${a.izq.hombro.y.toFixed(4)}`)
igual('cada color tiene sus propios anclajes (hombros distintos)', new Set(hombros).size, 3)

// Errores de anclajes.
const jsonNegro = leerJson(obtenerPrendaVirtual({ id_producto: 83 }, 'Negro').anclajes)
const copia = () => structuredClone(jsonNegro)
lanza('anclajes de camiseta rechazados por el buzo', () => normalizarAnclajesBuzo(leerJson('/mi-vestidor/prendas/anclajes-camiseta-negra-clemont.json')), ErrorAnclajes)
lanza('sin contorno exterior → error', () => { const j = copia(); delete j.mangas.izquierda.contornoExterior; normalizarAnclajesBuzo(j) }, ErrorAnclajes)
lanza('contorno interior que no baja → error', () => { const j = copia(); j.mangas.derecha.contornoInterior.reverse(); normalizarAnclajesBuzo(j) }, ErrorAnclajes)
lanza('contorno que no empieza en el hombro → error', () => { const j = copia(); j.mangas.izquierda.contornoExterior[0].x += 0.05; normalizarAnclajesBuzo(j) }, ErrorAnclajes)
lanza('versión desconocida → error', () => normalizarAnclajesBuzo({ ...copia(), version: 2 }), ErrorAnclajes)
igual('los anclajes de camiseta siguen siendo válidos para la camiseta',
  (() => { try { obtenerTipoPrenda('camiseta').normalizarAnclajes(leerJson('/mi-vestidor/prendas/anclajes-camiseta-negra-clemont.json')); return true } catch { return false } })(), true)

// ===========================================================================
console.log('\n--- 3. Malla articulada en poses ---')
// ===========================================================================
// Mismo sentido de giro en cuerpo y mangas: el material es transparente de
// doble cara y Three.js pinta primero las caras traseras; con giro opuesto,
// el torso taparía el antebrazo cuando cruza por delante (codo doblado).
for (const [color, id] of COLORES) {
  const a = ANCLAJES[color]
  if (!a) continue
  const t = crearDeformadorBuzo(a, CONFIG_BUZO).topologia
  const sentidos = ['cuerpo', 'mangaIzq', 'mangaDer'].map((k) => {
    const r = t.regiones[k]
    const s = new Set()
    for (let i = 0; i < t.indices.length; i += 3) {
      const [p, q, w] = [t.indices[i], t.indices[i + 1], t.indices[i + 2]]
      if (p < r.inicio || p >= r.inicio + r.cantidad) continue
      s.add(Math.sign(areaConSigno([t.uvs[2 * p], t.uvs[2 * p + 1], t.uvs[2 * q], t.uvs[2 * q + 1], t.uvs[2 * w], t.uvs[2 * w + 1]])))
    }
    return [...s].join()
  })
  comprobar(`${id}: cuerpo y mangas con el mismo sentido de giro (en reposo)`, sentidos.every((s) => s === sentidos[0] && !s.includes(',')), sentidos.join(' | '))
}
const ANCHO = 1280
const ALTO = 720
const ANCHO_HOMBROS = 0.2 * ANCHO
const POSES = {
  'brazos abajo': { ci: [0.62, 0.5], cd: [0.38, 0.5], mi: [0.63, 0.68], md: [0.37, 0.68] },
  'brazos abiertos': { ci: [0.7, 0.42], cd: [0.3, 0.42], mi: [0.8, 0.52], md: [0.2, 0.52] },
  'brazos en cruz': { ci: [0.72, 0.3], cd: [0.28, 0.3], mi: [0.84, 0.3], md: [0.16, 0.3] },
  'codo doblado (antebrazo al pecho)': { ci: [0.64, 0.52], cd: [0.36, 0.52], mi: [0.55, 0.42], md: [0.45, 0.42] },
  'brazos levantados': { ci: [0.66, 0.16], cd: [0.34, 0.16], mi: [0.67, 0.02], md: [0.33, 0.02] },
}
const filas = parametrosFilasManga(CONFIG_BUZO.manga)
const COLUMNAS = CONFIG_BUZO.manga.columnas + 1
const filaCodo = filas.reduce((b, t, k) => (Math.abs(t - CONFIG_BUZO.manga.codo) < Math.abs(filas[b] - CONFIG_BUZO.manga.codo) ? k : b), 0)
const centroFila = (reg, k) => reg.inicio + k * COLUMNAS + Math.floor(COLUMNAS / 2)

const v = (x, y, visibility = 0.95) => ({ x, y, visibility })
function cuadro(P) {
  const p = Array.from({ length: 33 }, () => v(0.5, 0.5, 0.1))
  p[11] = v(0.6, 0.3); p[12] = v(0.4, 0.3); p[23] = v(0.57, 0.72); p[24] = v(0.43, 0.72)
  if (P?.ci) { p[13] = v(...P.ci); p[14] = v(...P.cd) }
  if (P?.mi) { p[15] = v(...P.mi); p[16] = v(...P.md) }
  const medidas = { cuadro: { ancho: ANCHO, alto: ALTO }, posicion: { hombroIzq: p[11], hombroDer: p[12], caderaIzq: p[23], caderaDer: p[24] } }
  return { p, medidas }
}
function deformar(anclajes, P, cuadros = 30) {
  const def = crearDeformadorBuzo(anclajes, CONFIG_BUZO)
  const seg = crearSeguidorBrazosBuzo(CONFIG_BUZO.brazos)
  const { p, medidas } = cuadro(P)
  const marco = def.marco(medidas)
  let ok = false
  for (let t = 0; t < cuadros; t += 1) ok = def.actualizar(marco, seg.actualizar(p, 1000 + 33 * t, marco))
  return { def, ok }
}
function areaConSigno(q) { return (q[2] - q[0]) * (q[5] - q[1]) - (q[4] - q[0]) * (q[3] - q[1]) }
// Triángulos cuya orientación cambia respecto a la textura (la mayoría fija
// el sentido: invertirTexturaU refleja toda la malla).
function invertidos(def, filtro) {
  const { indices, uvs } = def.topologia
  const pos = def.posiciones
  let cambia = 0
  let total = 0
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    if (!filtro(a)) continue
    const s1 = Math.sign(areaConSigno([uvs[2 * a], uvs[2 * a + 1], uvs[2 * b], uvs[2 * b + 1], uvs[2 * c], uvs[2 * c + 1]]))
    const s2 = Math.sign(areaConSigno([pos[3 * a], pos[3 * a + 1], pos[3 * b], pos[3 * b + 1], pos[3 * c], pos[3 * c + 1]]))
    total += 1
    if (s1 !== s2) cambia += 1
  }
  return Math.min(cambia, total - cambia) / total
}

for (const [color, id] of COLORES) {
  const anclajes = ANCLAJES[color]
  if (!anclajes) continue
  let cuerpoReferencia = null
  for (const [nombre, P] of Object.entries(POSES)) {
    const { def, ok } = deformar(anclajes, P)
    const pos = def.posiciones
    const { mangaIzq, mangaDer, cuerpo } = def.topologia.regiones
    comprobar(`${id} · ${nombre}: posiciones finitas`, ok && pos.every(Number.isFinite))
    // Persona izquierda (landmarks 11/13/15) = manga izquierda de la malla.
    for (const [lado, reg, codo, muneca] of [['izq', mangaIzq, P.ci, P.mi], ['der', mangaDer, P.cd, P.md]]) {
      const c = centroFila(reg, filaCodo)
      const m = centroFila(reg, filas.length - 1)
      const dCodo = Math.hypot(pos[3 * c] - codo[0] * ANCHO, pos[3 * c + 1] - codo[1] * ALTO)
      const dPuno = Math.hypot(pos[3 * m] - muneca[0] * ANCHO, pos[3 * m + 1] - muneca[1] * ALTO)
      comprobar(`${id} · ${nombre} · ${lado}: el codo de la manga sigue al codo (≤ 5 % del ancho de hombros)`, dCodo <= 0.05 * ANCHO_HOMBROS, `${dCodo.toFixed(1)} px`)
      comprobar(`${id} · ${nombre} · ${lado}: el puño llega a la muñeca (≤ 3 px)`, dPuno <= 3, `${dPuno.toFixed(1)} px`)
      const inv = invertidos(def, (n) => n >= reg.inicio && n < reg.inicio + reg.cantidad)
      comprobar(`${id} · ${nombre} · ${lado}: pliegues acotados (≤ 5 % de triángulos de la manga invertidos)`, inv <= 0.05, `${(100 * inv).toFixed(1)} %`)
    }
    const invTotal = invertidos(def, () => true)
    comprobar(`${id} · ${nombre}: ≤ 3 % de triángulos invertidos en toda la prenda`, invTotal <= 0.03, `${(100 * invTotal).toFixed(2)} %`)
    let dentro = true
    for (let n = 0; n < def.topologia.numVertices; n += 1) {
      const x = pos[3 * n]; const y = pos[3 * n + 1]
      if (x < -0.25 * ANCHO || x > 1.25 * ANCHO || y < -0.25 * ALTO || y > 1.25 * ALTO) dentro = false
    }
    comprobar(`${id} · ${nombre}: la prenda queda alrededor del cuadro`, dentro)
    // Los brazos no mueven el torso (ajustes de hombros, cadera y abdomen intactos).
    const cuerpoActual = Array.from(pos.subarray(0, 3 * cuerpo.cantidad))
    if (cuerpoReferencia === null) cuerpoReferencia = cuerpoActual
    else comprobar(`${id} · ${nombre}: el torso no cambia con la pose de los brazos`, cuerpoActual.every((x, i) => Math.abs(x - cuerpoReferencia[i]) < 1e-3))
  }

  // Sin codos ni muñecas visibles: brazos en reposo, mangas hacia abajo.
  const { def, ok } = deformar(anclajes, null)
  const pos = def.posiciones
  for (const [lado, reg] of [['izq', def.topologia.regiones.mangaIzq], ['der', def.topologia.regiones.mangaDer]]) {
    const yCodo = pos[3 * centroFila(reg, filaCodo) + 1]
    const yPuno = pos[3 * centroFila(reg, filas.length - 1) + 1]
    const yHombro = pos[3 * centroFila(reg, 1) + 1]
    comprobar(`${id} · reposo · ${lado}: finita y colgando (hombro < codo < puño)`, ok && yHombro < yCodo && yCodo < yPuno)
  }
  // Codo visible y muñeca no: el antebrazo sigue recto la dirección del brazo.
  {
    const P = POSES['brazos abiertos']
    const { def: d2, ok: ok2 } = deformar(anclajes, { ci: P.ci, cd: P.cd })
    const reg = d2.topologia.regiones.mangaIzq
    const q = (k) => ({ x: d2.posiciones[3 * centroFila(reg, k)], y: d2.posiciones[3 * centroFila(reg, k) + 1] })
    const pivote = q(1); const codo = q(filaCodo); const puno = q(filas.length - 1)
    const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x)
    const desvio = Math.abs(((ang(codo, puno) - ang(pivote, codo) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)
    comprobar(`${id} · muñeca no visible: antebrazo sin girar respecto al brazo (< 25°)`, ok2 && desvio * 57.3 < 25, `${(desvio * 57.3).toFixed(1)}°`)
  }
}

// Flexión limitada: una muñeca imposible (detrás del hombro) no rompe la malla.
if (ANCLAJES.Negro) {
  const { def, ok } = deformar(ANCLAJES.Negro, { ci: [0.64, 0.52], cd: [0.36, 0.52], mi: [0.61, 0.31], md: [0.39, 0.31] })
  comprobar('muñeca pegada al hombro: posiciones finitas (flexión y escala limitadas)', ok && def.posiciones.every(Number.isFinite))
}

// ===========================================================================
console.log('\n--- 4. Seguidor de brazos (codo y muñeca) ---')
// ===========================================================================
{
  const def = crearDeformadorBuzo(ANCLAJES.Negro, CONFIG_BUZO)
  const { p, medidas } = cuadro(POSES['brazos abiertos'])
  const marco = def.marco(medidas)
  const seg = crearSeguidorBrazosBuzo(CONFIG_BUZO.brazos)
  let r = null
  for (let t = 0; t < 30; t += 1) r = seg.actualizar(p, 1000 + 33 * t, marco)
  comprobar('codo y muñeca seguidos con peso 1 tras estabilizarse', r.izq.pesoCodo === 1 && r.izq.pesoMuneca === 1 && r.der.pesoCodo === 1 && r.der.pesoMuneca === 1, JSON.stringify(r.izq))
  comprobar('codo en píxeles del cuadro', Math.abs(r.izq.codo.x - 0.7 * ANCHO) < 1 && Math.abs(r.izq.codo.y - 0.42 * ALTO) < 1)
  const sinCodo = structuredClone(p)
  sinCodo[13].visibility = 0.05
  sinCodo[14].visibility = 0.05
  const seg2 = crearSeguidorBrazosBuzo(CONFIG_BUZO.brazos)
  for (let t = 0; t < 30; t += 1) r = seg2.actualizar(sinCodo, 1000 + 33 * t, marco)
  comprobar('sin codo visible, la muñeca no cuenta (peso 0)', r.izq.pesoMuneca === 0 && r.der.pesoMuneca === 0)
}

// ===========================================================================
console.log('\n--- 5. Selección de la capa por tipo ---')
// ===========================================================================
comprobar('capa de la camiseta: la misma de siempre', CAPAS_POR_TIPO.camiseta === crearCapaCamiseta)
comprobar('el registro de capas cubre todos los tipos', TIPOS_PRENDA.every((t) => typeof CAPAS_POR_TIPO[t.id] === 'function'))
lanza('tipo sin capa → error', () => crearCapaPrenda({ prenda: { tipo: 'pantalon' } }))
lanza('sin prenda → error', () => crearCapaPrenda({}))

const crearModuloFalso = () => {
  const registro = { renderizadores: [], urlTextura: null }
  registro.modulo = {
    crearRenderizadorCamiseta(contenedor, topologia, posiciones, opciones) {
      const r = {
        topologia, posiciones, opciones, dibujos: 0, visibles: 0,
        establecerTextura() {}, establecerModo() {}, redimensionar() {},
        dibujar(visible) { r.dibujos += 1; if (visible) r.visibles += 1; return visible },
        destruir() {},
      }
      registro.renderizadores.push(r)
      return r
    },
    async cargarTexturaCamiseta(url) {
      registro.urlTextura = url
      return { dispose() {} }
    },
  }
  return registro
}
const fetchLocal = async (url) => ({ ok: true, status: 200, json: async () => leerJson(url) })
async function montar(prenda) {
  const registro = crearModuloFalso()
  const capa = crearCapaPrenda({
    contenedor: { dataset: {} },
    prenda,
    fetch: fetchLocal,
    cargarRenderizador: async () => registro.modulo,
    opcionesRenderizador: { crearLienzo: 'inyectado' },
    alCambiarEstado: () => {},
    alCambiarVisible: () => {},
  })
  await capa.listo
  return { capa, registro }
}
console.error = () => {}
for (const [color, id] of COLORES) {
  const prenda = obtenerPrendaVirtual({ id_producto: 83 }, color)
  const { capa, registro } = await montar(prenda)
  igual(`${id}: capa lista`, capa.estado.estado, ESTADO_CAPA.LISTA)
  igual(`${id}: el renderizador recibe la malla del buzo`, registro.renderizadores[0]?.topologia.tipo, 'buzo')
  igual(`${id}: textura del frente de su color`, registro.urlTextura, prenda.imagenFrente)
  // Un cuadro completo: torso + detección.
  const { p, medidas } = cuadro(POSES['codo doblado (antebrazo al pecho)'])
  const marca = 2000
  capa.torso({ estado: 'frontal', valido: true, anguloGiro: 0, metodoGiro: 'profundidad', marcaTiempo: marca, medidas: { ...medidas, marcaTiempo: marca } })
  capa.deteccion({ puntos: p, puntosMundo: null, marcaTiempo: marca, ancho: ANCHO, alto: ALTO })
  const r = registro.renderizadores[0]
  comprobar(`${id}: la capa procesa el cuadro y dibuja la prenda visible con posiciones finitas`, r.visibles > 0 && r.posiciones.every(Number.isFinite), `dibujos=${r.dibujos} visibles=${r.visibles}`)
  capa.destruir()
}
for (const prenda of PRENDAS_VIRTUALES.filter((p) => p.tipo === 'camiseta')) {
  const { capa, registro } = await montar(prenda)
  igual(`${prenda.id}: capa lista`, capa.estado.estado, ESTADO_CAPA.LISTA)
  const t = registro.renderizadores[0]?.topologia
  comprobar(`${prenda.id}: sigue usando la malla de la camiseta`, t && t.tipo === undefined && t.numVertices === crearDeformadorCamiseta(obtenerTipoPrenda('camiseta').normalizarAnclajes(leerJson(prenda.anclajes), { invertirTexturaU: CONFIG_CAMISETA.invertirTexturaU }), CONFIG_CAMISETA).topologia.numVertices)
  capa.destruir()
}

// ===========================================================================
console.log('\n--- Codo muy doblado: curva sin muesca ni pliegues ---')
// ===========================================================================
// El contorno de la manga (columnas exterior e interior) junto al codo no
// debe dar la vuelta sobre sí mismo (muesca): giro máximo entre segmentos
// consecutivos ≤ 90°. Antes de la mezcla de marcos del codo: 148–177°.
{
  const POSES_CODO = {
    'codo doblado': POSES['codo doblado (antebrazo al pecho)'],
    'codo muy doblado': { ci: [0.63, 0.501], cd: [0.37, 0.501], mi: [0.556, 0.369], md: [0.444, 0.369] },
    'brazo al lado, codo muy doblado': { ci: [0.701, 0.404], cd: [0.299, 0.404], mi: [0.665, 0.228], md: [0.335, 0.228] },
    'codo ligeramente doblado': { ci: [0.624, 0.504], cd: [0.376, 0.504], mi: [0.701, 0.632], md: [0.299, 0.632] },
  }
  const enCodo = (k) => Math.abs(filas[k] - CONFIG_BUZO.manga.codo) < 0.2
  for (const [color, id] of COLORES) {
    const anclajes = ANCLAJES[color]
    if (!anclajes) continue
    for (const [nombre, P] of Object.entries(POSES_CODO)) {
      const { def, ok } = deformar(anclajes, P)
      const pos = def.posiciones
      const { mangaIzq, mangaDer } = def.topologia.regiones
      comprobar(`${id} · ${nombre}: posiciones finitas`, ok)
      for (const [lado, reg] of [['izq', mangaIzq], ['der', mangaDer]]) {
        let peor = 0
        for (const m of [0, COLUMNAS - 1]) {
          const pts = filas.map((_, k) => k).filter(enCodo).map((k) => { const n = reg.inicio + k * COLUMNAS + m; return [pos[3 * n], pos[3 * n + 1]] })
          for (let i = 1; i < pts.length - 1; i += 1) {
            const d1 = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]
            const d2 = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]]
            peor = Math.max(peor, Math.abs(Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1])) * (180 / Math.PI))
          }
        }
        comprobar(`${id} · ${nombre} · ${lado}: contorno del codo sin muesca (giro ≤ 90°)`, peor <= 90, `${peor.toFixed(0)}°`)
        const r = reg.inicio
        const pl = invertidos(def, (n) => n >= r && n < r + reg.cantidad && enCodo(Math.floor((n - r) / COLUMNAS)))
        comprobar(`${id} · ${nombre} · ${lado}: pliegues junto al codo ≤ 7 %`, pl <= 0.07, `${(100 * pl).toFixed(1)} %`)
      }
    }
  }
}

if (fallos === 0) console.log('\n=== RESULTADO MALLA BUZO: TODO OK ===')
else console.log(`\n=== RESULTADO MALLA BUZO: ${fallos} FALLO(S) ===`)
process.exit(fallos ? 1 : 0)
