// Pruebas de la capa de la camiseta (etapa 4, fase 4): carga de anclajes y
// textura, emparejamiento de cuadros de las etapas 2 y 3, deformación,
// seguimiento del movimiento, errores y liberación de recursos.
// Sin navegador: el módulo del renderizador y fetch se sustituyen por
// dobles; anclajes, malla y brazos son los reales.
// Se ejecutan con: node tests/test-capa-camiseta.mjs

import { readFileSync } from 'node:fs'
import { CONFIG_CAMISETA, obtenerPrendaVirtual } from '../src/features/mi-vestidor/utils/configCamiseta.js'
import { normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { crearDeformadorCamiseta } from '../src/features/mi-vestidor/utils/mallaCamiseta.js'
import { PUNTO } from '../src/features/mi-vestidor/utils/puntosCorporales.js'
import { CODIGO_ERROR_CAPA, crearCapaCamiseta, ESTADO_CAPA } from '../src/features/mi-vestidor/render/capaCamiseta.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) =>
  comprobar(nombre, actual === esperado, `actual=${actual} esperado=${esperado}`)
const cerca = (nombre, actual, esperado, tol = 1e-6) =>
  comprobar(nombre, Math.abs(actual - esperado) <= tol, `actual=${actual} esperado=${esperado}`)

// Los errores esperados se registran con console.error: se silencian y cuentan.
const erroresConsola = []
console.error = (...args) => erroresConsola.push(args.join(' '))

const TEXTO_JSON = readFileSync(
  new URL('../public/mi-vestidor/prendas/anclajes-camiseta-negra-clemont.json', import.meta.url),
  'utf8',
)
const PRENDA = obtenerPrendaVirtual({ id_producto: 49 }, 'Negro')
const ANCHO = 640
const ALTO = 480
const espera = () => new Promise((r) => setTimeout(r, 0))

// --- Dobles ---
const crearFetch = ({ json = TEXTO_JSON, estadoJson = 200 } = {}) => {
  const llamadas = []
  const fn = async (url, opciones) => {
    llamadas.push({ url, signal: opciones?.signal })
    if (opciones?.signal?.aborted) throw new DOMException('cancelado', 'AbortError')
    return { ok: estadoJson === 200, status: estadoJson, json: async () => JSON.parse(json) }
  }
  fn.llamadas = llamadas
  return fn
}

const crearModuloFalso = ({ errorRenderer, errorTextura, retrasoTextura = 0, dibujarLanza = false } = {}) => {
  const registro = { renderizadores: [], texturas: [] }
  registro.modulo = {
    crearRenderizadorCamiseta(contenedor, topologia, posiciones, opciones) {
      if (errorRenderer) throw errorRenderer
      const r = {
        topologia, posiciones, opciones,
        textura: null, modo: { sinTextura: opciones.sinTextura, alambre: opciones.alambre },
        dibujos: [], tamano: null, destruido: false,
        establecerTextura(t) { r.textura = t },
        establecerModo(m) { r.modo = { ...m } },
        redimensionar(a, b) { r.tamano = [a, b] },
        dibujar(visible) {
          if (dibujarLanza) throw new Error('fallo GPU simulado')
          r.dibujos.push({ visible, posiciones: Float32Array.from(posiciones) })
          return visible
        },
        destruir() { r.destruido = true },
      }
      contenedor.lienzos = (contenedor.lienzos ?? 0) + 1
      registro.renderizadores.push(r)
      return r
    },
    async cargarTexturaCamiseta(url, { signal, esperado }) {
      registro.urlTextura = url
      registro.esperado = esperado
      if (retrasoTextura) await new Promise((r) => setTimeout(r, retrasoTextura))
      if (signal?.aborted) throw Object.assign(new Error('cancelado'), { codigo: 'cancelado' })
      if (errorTextura) throw errorTextura
      const t = { liberada: false, dispose() { t.liberada = true } }
      registro.texturas.push(t)
      return t
    },
  }
  return registro
}

const crearContenedor = () => ({ dataset: {} })

const montar = async (op = {}) => {
  const registro = crearModuloFalso(op)
  const estados = []
  const visibles = []
  const contenedor = crearContenedor()
  const capa = crearCapaCamiseta({
    contenedor,
    prenda: op.prenda ?? PRENDA,
    ...(op.config ? { config: op.config } : {}),
    sinTextura: op.sinTextura,
    alambre: op.alambre,
    ...(op.abdomen !== undefined ? { abdomen: op.abdomen } : {}),
    fetch: op.fetch ?? crearFetch(),
    cargarRenderizador: op.cargarRenderizador ?? (async () => registro.modulo),
    opcionesRenderizador: { crearLienzo: 'inyectado' },
    alCambiarEstado: (e) => estados.push(e),
    alCambiarVisible: (v) => visibles.push(v),
  })
  if (!op.noEsperar) await capa.listo
  return { capa, registro, estados, visibles, contenedor }
}

// Cuadro sintético: salida de la etapa 3 + resultado de la etapa 2.
let marca = 1000
const cuadro = ({ dx = 0, dy = 0, escala = 1, valido = true, codos = true } = {}) => {
  marca += 33
  const p = (x, y) => ({ x: (320 + (x - 320) * escala + dx) / ANCHO, y: (240 + (y - 240) * escala + dy) / ALTO })
  const posicion = {
    hombroIzq: p(390, 140), hombroDer: p(250, 140), caderaIzq: p(375, 340), caderaDer: p(265, 340),
  }
  const puntos = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }))
  puntos[PUNTO.HOMBRO_IZQ] = { ...posicion.hombroIzq, visibility: 0.99 }
  puntos[PUNTO.HOMBRO_DER] = { ...posicion.hombroDer, visibility: 0.99 }
  if (codos) {
    puntos[PUNTO.CODO_IZQ] = { ...p(420, 250), visibility: 0.9 }
    puntos[PUNTO.CODO_DER] = { ...p(220, 250), visibility: 0.9 }
  } else {
    puntos[PUNTO.CODO_IZQ].visibility = 0.1
    puntos[PUNTO.CODO_DER].visibility = 0.1
  }
  const salida = {
    estado: valido ? 'frontal' : 'girado', valido, anguloGiro: 0, metodoGiro: 'profundidad', marcaTiempo: marca,
    medidas: valido ? { posicion, cuadro: { ancho: ANCHO, alto: ALTO }, marcaTiempo: marca } : null,
  }
  const resultado = { puntos, puntosMundo: null, marcaTiempo: marca, ancho: ANCHO, alto: ALTO }
  return { salida, resultado }
}
const enviar = (capa, c, orden = 'torso-primero') => {
  if (orden === 'torso-primero') { capa.torso(c.salida); capa.deteccion(c.resultado) } else { capa.deteccion(c.resultado); capa.torso(c.salida) }
}

console.log('--- Carga ---')
{
  const fetch = crearFetch()
  const { capa, registro, estados, contenedor } = await montar({ fetch })
  igual('estado final: lista', capa.estado.estado, ESTADO_CAPA.LISTA)
  igual('estados: cargando no se emite, luego lista', estados.map((e) => e.estado).join(','), 'lista')
  igual('descarga los anclajes de la prenda piloto', fetch.llamadas[0].url, PRENDA.anclajes)
  comprobar('la descarga se puede cancelar (AbortSignal)', fetch.llamadas[0].signal instanceof AbortSignal)
  // Etapa A: se dibuja la superficie FRONTAL (sin tela trasera), nunca la foto original.
  igual('carga la textura FRONTAL de la prenda', registro.urlTextura, PRENDA.imagenFrente)
  comprobar('la textura frontal no es la foto original', PRENDA.imagenFrente !== PRENDA.imagen)
  {
    // Una prenda sin imagen frontal sigue funcionando con su foto original.
    const { imagenFrente, ...sinFrente } = PRENDA
    const otra = await montar({ prenda: sinFrente })
    igual('sin imagenFrente → usa la foto original', otra.registro.urlTextura, PRENDA.imagen)
    otra.capa.destruir()
  }
  igual('comprueba la proporción con los anclajes (1024×787)', `${registro.esperado.ancho}x${registro.esperado.alto}`, '1024x787')
  igual('un solo renderizador', registro.renderizadores.length, 1)
  const r = registro.renderizadores[0]
  igual('textura aplicada', r.textura, registro.texturas[0])
  {
    const esperada = crearDeformadorCamiseta(normalizarAnclajes(JSON.parse(readFileSync(new URL(`../public${PRENDA.anclajes}`, import.meta.url), 'utf8')))).topologia
    igual(`topología del deformador (${esperada.numVertices} vértices)`, r.topologia.numVertices, esperada.numVertices)
  }
  // Etapa C1: el sombreado del deformador se comparte con el renderizador.
  comprobar('sombras del deformador transmitidas (Float32Array de numVertices × 2)',
    r.opciones.sombras instanceof Float32Array && r.opciones.sombras.length === r.topologia.numVertices * 2)
  {
    // Sombreado desactivado en la configuración: el renderizador no recibe sombras.
    const sinSombreado = { ...CONFIG_CAMISETA, sombreado: { ...CONFIG_CAMISETA.sombreado, activo: false } }
    const otra = await montar({ config: sinSombreado })
    igual('sombreado inactivo → sin sombras para el renderizador', otra.registro.renderizadores[0].opciones.sombras, null)
    otra.capa.destruir()
  }
  igual('opciones del renderizador transmitidas', r.opciones.crearLienzo, 'inyectado')
  igual('sin cuadros: oculta', contenedor.dataset.visible, 'false')
  igual('sin cuadros: no dibuja', r.dibujos.length, 0)
}

console.log('\n--- Cuadros emparejados ---')
{
  const { capa, registro, visibles, contenedor } = await montar()
  const r = registro.renderizadores[0]
  enviar(capa, cuadro())
  igual('cuadro válido: dibuja', r.dibujos.length, 1)
  igual('…visible', r.dibujos[0].visible, true)
  igual('…dataset.visible = true', contenedor.dataset.visible, 'true')
  igual('…tamaño del cuadro de cámara', JSON.stringify(r.tamano), `[${ANCHO},${ALTO}]`)
  comprobar('…posiciones finitas', r.dibujos[0].posiciones.every(Number.isFinite))
  enviar(capa, cuadro(), 'deteccion-primero')
  igual('orden inverso (detección antes que torso): también dibuja', r.dibujos.length, 2)
  capa.torso(cuadro().salida)
  igual('solo torso, sin detección del mismo cuadro: no dibuja', r.dibujos.length, 2)
  enviar(capa, cuadro({ valido: false }))
  igual('persona girada o sin caderas: oculta la prenda', r.dibujos.at(-1).visible, false)
  igual('…dataset.visible = false', contenedor.dataset.visible, 'false')
  const n = r.dibujos.length
  enviar(capa, cuadro({ valido: false }))
  igual('…y no vuelve a limpiar en cada cuadro', r.dibujos.length, n)
  enviar(capa, cuadro())
  igual('vuelve a aparecer al recuperar el cuerpo', r.dibujos.at(-1).visible, true)
  igual('avisos de visibilidad: true, false, true', visibles.join(','), 'true,false,true')
  const est = capa.estadisticas()
  comprobar('estadísticas de desarrollo', est.cuadros >= 3 && est.msPromedio >= 0 && est.visible === true, JSON.stringify(est))
  igual('modo de los brazos: codo visible', est.brazos.izq, 'codo')
  enviar(capa, cuadro({ codos: false }))
  igual('codos no visibles: retenido', capa.estadisticas().brazos.izq, 'retenido')
}

console.log('\n--- Seguimiento del movimiento (forma y posición) ---')
{
  const { capa, registro } = await montar()
  const r = registro.renderizadores[0]
  const fila = (pos, f, c) => ({ x: pos[3 * (f * 9 + c)], y: pos[3 * (f * 9 + c) + 1] })
  // Referencias: costuras de hombros (fila 2) y centro del bajo (fila 10).
  const medir = (pos) => {
    const hi = fila(pos, 2, 8)
    const hd = fila(pos, 2, 0)
    const bajo = fila(pos, 10, 4)
    const centro = { x: (hi.x + hd.x) / 2, y: (hi.y + hd.y) / 2 }
    return { centro, ancho: Math.hypot(hi.x - hd.x, hi.y - hd.y), largo: Math.hypot(bajo.x - centro.x, bajo.y - centro.y) }
  }
  enviar(capa, cuadro())
  const base = medir(r.dibujos.at(-1).posiciones)
  let maxErrPos = 0
  let maxErrForma = 0
  for (let i = 1; i <= 40; i += 1) {
    const dx = 3 * i
    const dy = -1 * i
    enviar(capa, cuadro({ dx, dy }))
    const m = medir(r.dibujos.at(-1).posiciones)
    maxErrPos = Math.max(maxErrPos, Math.hypot(m.centro.x - (base.centro.x + dx), m.centro.y - (base.centro.y + dy)))
    maxErrForma = Math.max(maxErrForma, Math.abs(m.ancho / base.ancho - 1), Math.abs(m.largo / base.largo - 1))
  }
  comprobar('desplazarse 120 px: la prenda sigue a los hombros', maxErrPos < 1e-3, `error máx ${maxErrPos.toFixed(5)} px`)
  comprobar('…sin cambiar de forma', maxErrForma < 1e-6, `variación máx ${(maxErrForma * 100).toFixed(5)} %`)

  // Acercarse (escala ×1,3 de golpe): el ancho llega en pocos cuadros, ±8 %.
  const anchos = []
  for (let i = 0; i < 6; i += 1) {
    enviar(capa, cuadro({ dx: 120, dy: -40, escala: 1.3 }))
    anchos.push(medir(r.dibujos.at(-1).posiciones).ancho / base.ancho)
  }
  cerca('acercarse: el primer cuadro crece como máximo 8 %', anchos[0], 1.08, 1e-3)
  cerca('…y en pocos cuadros alcanza la escala real', anchos.at(-1), 1.3, 1e-3)
  const proporcion = medir(r.dibujos.at(-1).posiciones)
  cerca('…con la misma proporción alto/ancho', proporcion.largo / proporcion.ancho, base.largo / base.ancho, 1e-3)
}

console.log('\n--- Modos de desarrollo ---')
{
  const { capa, registro } = await montar({ alambre: true })
  const r = registro.renderizadores[0]
  igual('alambre inicial transmitido', r.modo.alambre, true)
  capa.establecerModo({ sinTextura: true })
  comprobar('sin textura (D11) se transmite y conserva el alambre', r.modo.sinTextura === true && r.modo.alambre === true)
  capa.establecerModo({ alambre: false })
  igual('alambre desactivable', r.modo.alambre, false)
}

console.log('\n--- Forma del abdomen (etapa 2, paso 3) ---')
{
  // Ancho de una fila del cuerpo en un dibujo.
  const cc = CONFIG_CAMISETA.cuerpo
  const cols = cc.columnas
  const fAxila = cc.filasCuello + cc.filasHombroAxila
  const fAbdomen = fAxila + cc.filasAxilaFondo - 2
  const anchoFila = (P, f) => {
    const a = 3 * f * (cols + 1)
    const b = a + 3 * cols
    return Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1])
  }
  const ultimo = (r) => r.dibujos.at(-1).posiciones

  const recta = await montar()
  enviar(recta.capa, cuadro())
  const pRecta = ultimo(recta.registro.renderizadores[0])
  const conCero = await montar({ abdomen: 0 })
  enviar(conCero.capa, cuadro())
  comprobar('sin elección = recta (0): misma malla', ultimo(conCero.registro.renderizadores[0]).every((v, i) => v === pRecta[i]))

  // Elegida antes de terminar la carga: se aplica al primer cuadro sin transición.
  const antes = await montar({ noEsperar: true })
  antes.capa.establecerAbdomen(1)
  await antes.capa.listo
  enviar(antes.capa, cuadro())
  const pCurva = ultimo(antes.registro.renderizadores[0])
  comprobar('curva elegida durante la carga → abdomen más ancho desde el primer cuadro',
    anchoFila(pCurva, fAbdomen) > anchoFila(pRecta, fAbdomen) * 1.05,
    `${anchoFila(pRecta, fAbdomen).toFixed(1)} → ${anchoFila(pCurva, fAbdomen).toFixed(1)} px`)
  comprobar('curva: hasta las axilas la malla no cambia', pCurva.slice(0, 3 * (fAxila + 1) * (cols + 1)).every((v, i) => v === pRecta[i]))
  const inicial = await montar({ abdomen: 1 })
  enviar(inicial.capa, cuadro())
  comprobar('abdomen inicial por opciones = establecerAbdomen', ultimo(inicial.registro.renderizadores[0]).every((v, i) => v === pCurva[i]))

  // Cambio en vivo: transición gradual (sin saltos) y reversible.
  const vivo = await montar()
  const r = vivo.registro.renderizadores[0]
  enviar(vivo.capa, cuadro())
  vivo.capa.establecerAbdomen(1)
  const anchos = []
  for (let i = 0; i < 12; i += 1) {
    enviar(vivo.capa, cuadro())
    anchos.push(anchoFila(ultimo(r), fAbdomen))
  }
  comprobar('recta → curva: crece de forma gradual', anchos[0] < anchos.at(-1) && anchos.every((a, i) => i === 0 || a >= anchos[i - 1] - 1e-6),
    anchos.map((a) => a.toFixed(1)).join(' '))
  comprobar('recta → curva: el primer cuadro no salta al valor final', anchos[0] < anchoFila(pCurva, fAbdomen) - 1)
  comprobar('recta → curva: termina igual que curva', Math.abs(anchos.at(-1) - anchoFila(pCurva, fAbdomen)) < 1e-3)
  vivo.capa.establecerAbdomen(0)
  for (let i = 0; i < 12; i += 1) enviar(vivo.capa, cuadro())
  comprobar('curva → recta: vuelve a la malla recta', ultimo(r).every((v, i) => Math.abs(v - pRecta[i]) < 1e-4))
  let lanza = false
  try {
    vivo.capa.establecerAbdomen(1)
    vivo.capa.establecerAbdomen(Number.NaN)
    for (let i = 0; i < 12; i += 1) enviar(vivo.capa, cuadro())
  } catch {
    lanza = true
  }
  comprobar('valor no numérico → recta, sin errores', !lanza && ultimo(r).every((v, i) => Math.abs(v - pRecta[i]) < 1e-4))
  vivo.capa.destruir()
  lanza = false
  try { vivo.capa.establecerAbdomen(1) } catch { lanza = true }
  comprobar('establecerAbdomen tras destruir no lanza', !lanza)
}

console.log('\n--- Errores: la capa falla sola, sin romper la cámara ---')
{
  const casos = [
    ['anclajes 404', { fetch: crearFetch({ estadoJson: 404 }) }, CODIGO_ERROR_CAPA.ANCLAJES],
    ['anclajes inválidos', { fetch: crearFetch({ json: JSON.stringify({ version: 9 }) }) }, CODIGO_ERROR_CAPA.ANCLAJES],
    ['JSON corrupto', { fetch: crearFetch({ json: '{ roto' }) }, CODIGO_ERROR_CAPA.ANCLAJES],
    ['no se descarga Three.js', { cargarRenderizador: async () => { throw new TypeError('Failed to fetch dynamically imported module') } }, CODIGO_ERROR_CAPA.MODULO],
    ['sin WebGL2', { errorRenderer: Object.assign(new Error('webgl'), { codigo: 'sin-webgl' }) }, CODIGO_ERROR_CAPA.SIN_WEBGL],
    ['otro error al crear el renderizador', { errorRenderer: new TypeError('x') }, CODIGO_ERROR_CAPA.PROCESO],
    ['textura no disponible', { errorTextura: Object.assign(new Error('404'), { codigo: 'textura' }) }, CODIGO_ERROR_CAPA.TEXTURA],
    ['textura de otro tamaño', { errorTextura: Object.assign(new Error('dim'), { codigo: 'textura-dimensiones' }) }, CODIGO_ERROR_CAPA.TEXTURA],
  ]
  for (const [nombre, op, codigo] of casos) {
    const { capa, registro, estados } = await montar(op)
    const final = estados.at(-1)
    comprobar(`${nombre} → error «${codigo}» con mensaje`, final?.estado === ESTADO_CAPA.ERROR && final.codigo === codigo && Boolean(final.mensaje), JSON.stringify(final))
    comprobar(`${nombre}: el renderizador creado se libera`, registro.renderizadores.every((r) => r.destruido))
    let lanza = false
    try { enviar(capa, cuadro()) } catch { lanza = true }
    comprobar(`${nombre}: los cuadros siguientes no lanzan error (la cámara sigue)`, !lanza)
    comprobar(`${nombre}: no se dibuja nada`, registro.renderizadores.every((r) => r.dibujos.length === 0))
  }
  // Error del renderizador al dibujar: se oculta; tras 30 seguidos se desactiva.
  const { capa, estados } = await montar({ dibujarLanza: true })
  let lanza = false
  for (let i = 0; i < 29; i += 1) { try { enviar(capa, cuadro()) } catch { lanza = true } }
  comprobar('errores al dibujar: no se propagan a la detección', !lanza)
  igual('…29 errores seguidos: sigue activa', capa.estado.estado, ESTADO_CAPA.LISTA)
  enviar(capa, cuadro())
  igual('…30 errores seguidos: se desactiva', estados.at(-1).codigo, CODIGO_ERROR_CAPA.PROCESO)
  comprobar('los errores se registran en la consola', erroresConsola.length > 0)
}

console.log('\n--- Cancelación y liberación (D9) ---')
{
  // Cerrar el modal mientras se descarga la textura.
  const { capa, registro, estados } = await montar({ retrasoTextura: 20, noEsperar: true })
  await espera()
  await espera()
  capa.destruir()
  await capa.listo
  igual('destruir durante la carga → estado destruida', capa.estado.estado, ESTADO_CAPA.DESTRUIDA)
  comprobar('…sin pasar por error', !estados.some((e) => e.estado === ESTADO_CAPA.ERROR))
  comprobar('…renderizador liberado', registro.renderizadores.every((r) => r.destruido))
  igual('…ninguna textura queda aplicada', registro.renderizadores.filter((r) => r.textura).length, 0)
}
{
  // Destruir antes de que lleguen los anclajes.
  const { capa, registro } = await montar({ noEsperar: true })
  capa.destruir()
  await capa.listo
  igual('destruir de inmediato: no se crea renderizador', registro.renderizadores.length, 0)
}
{
  const { capa, registro, contenedor } = await montar()
  const r = registro.renderizadores[0]
  enviar(capa, cuadro())
  capa.pausar()
  igual('pausar (cámara detenida): oculta', contenedor.dataset.visible, 'false')
  const c = cuadro()
  capa.torso(c.salida)
  capa.pausar()
  capa.deteccion(c.resultado)
  igual('pausar olvida el cuadro a medio emparejar', r.dibujos.filter((d) => d.visible).length, 1)
  capa.destruir()
  comprobar('destruir libera el renderizador', r.destruido)
  igual('estado destruida', capa.estado.estado, ESTADO_CAPA.DESTRUIDA)
  let lanza = false
  try { enviar(capa, cuadro()); capa.establecerModo({ alambre: true }); capa.destruir() } catch { lanza = true }
  comprobar('tras destruir: cuadros, modos y destruir de nuevo no lanzan', !lanza)
  igual('…ni dibujan', r.dibujos.filter((d) => d.visible).length, 1)
}
{
  // StrictMode: montar, destruir y volver a montar.
  const a = await montar()
  a.capa.destruir()
  const b = await montar()
  enviar(b.capa, cuadro())
  comprobar('montaje → destrucción → montaje: la segunda capa funciona', b.registro.renderizadores[0].dibujos.at(-1).visible && a.registro.renderizadores[0].destruido)
}

console.log(`\n=== RESULTADO CAPA CAMISETA: ${fallos === 0 ? 'TODO OK' : fallos + ' FALLO(S)'} ===`)
if (fallos) process.exit(1)
