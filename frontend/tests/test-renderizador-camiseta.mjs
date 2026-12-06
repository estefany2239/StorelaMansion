// Pruebas del renderizador Three.js de la camiseta (etapa 4, fase 3).
// Sin navegador ni WebGL: el lienzo, el renderer WebGL y el bitmap se
// sustituyen por dobles que registran las llamadas. Three.js real construye
// la escena, la geometría y los materiales.
// Se ejecutan con: node tests/test-renderizador-camiseta.mjs

import { readFileSync } from 'node:fs'
import { DoubleSide, SRGBColorSpace } from 'three'
import { normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { crearDeformadorCamiseta } from '../src/features/mi-vestidor/utils/mallaCamiseta.js'
import {
  cargarTexturaCamiseta,
  CODIGO_ERROR,
  crearRenderizadorCamiseta,
  ErrorRenderizador,
} from '../src/features/mi-vestidor/render/renderizadorThree.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) =>
  comprobar(nombre, actual === esperado, `actual=${actual} esperado=${esperado}`)
const lanzaAsync = async (nombre, promesa, codigo) => {
  try {
    await promesa
    comprobar(nombre, false, 'no lanzó error')
  } catch (e) {
    comprobar(nombre, e instanceof ErrorRenderizador && e.codigo === codigo, `${e?.name} ${e?.codigo}: ${e?.message}`)
  }
}

const JSON_REAL = JSON.parse(
  readFileSync(new URL('../public/mi-vestidor/prendas/anclajes-camiseta-negra-clemont.json', import.meta.url), 'utf8'),
)
const ANCLAJES = normalizarAnclajes(JSON_REAL)

// --- Dobles de prueba ---
const crearLienzoFalso = () => {
  const oyentes = {}
  return {
    className: '',
    atributos: {},
    eliminado: false,
    setAttribute(k, v) { this.atributos[k] = v },
    addEventListener(tipo, fn) { (oyentes[tipo] ??= new Set()).add(fn) },
    removeEventListener(tipo, fn) { oyentes[tipo]?.delete(fn) },
    disparar(tipo) {
      const evento = { type: tipo, prevenido: false, preventDefault() { this.prevenido = true } }
      for (const fn of oyentes[tipo] ?? []) fn(evento)
      return evento
    },
    oyentes: (tipo) => oyentes[tipo]?.size ?? 0,
    remove() { this.eliminado = true },
  }
}
const crearRendererFalso = () => {
  const r = {
    llamadas: [],
    renders: [],
    tamano: null,
    setPixelRatio(v) { r.llamadas.push(['setPixelRatio', v]) },
    setClearColor(c, a) { r.llamadas.push(['setClearColor', c, a]) },
    setSize(w, h, estilo) { r.tamano = [w, h, estilo]; r.llamadas.push(['setSize', w, h, estilo]) },
    render(escena, camara) {
      const visibles = []
      escena.traverseVisible((o) => { if (o.isMesh) visibles.push(o) })
      r.renders.push({
        visibles: visibles.length,
        material: visibles[0]?.material,
        alambre: visibles.some((o) => o.material.wireframe),
        camara: { izq: camara.left, der: camara.right, arriba: camara.top, abajo: camara.bottom },
        version: visibles[0]?.geometry.getAttribute('position').version,
      })
    },
    dispose() { r.llamadas.push(['dispose']) },
    forceContextLoss() { r.llamadas.push(['forceContextLoss']) },
  }
  return r
}
const crearContenedor = () => ({ hijos: [], appendChild(n) { this.hijos.push(n) } })

const montar = (opciones = {}) => {
  const deformador = crearDeformadorCamiseta(ANCLAJES)
  const contenedor = crearContenedor()
  let renderer
  const rend = crearRenderizadorCamiseta(contenedor, deformador.topologia, deformador.posiciones, {
    ancho: 640,
    alto: 480,
    crearLienzo: crearLienzoFalso,
    crearRenderer: (canvas) => (renderer = crearRendererFalso(canvas)),
    ...opciones,
  })
  return { deformador, contenedor, rend, renderer }
}

// Medidas sintéticas del torso (formato de la etapa 3).
const MEDIDAS = {
  posicion: {
    hombroIzq: { x: 390 / 640, y: 140 / 480 },
    hombroDer: { x: 250 / 640, y: 140 / 480 },
    caderaIzq: { x: 375 / 640, y: 340 / 480 },
    caderaDer: { x: 265 / 640, y: 340 / 480 },
  },
  cuadro: { ancho: 640, alto: 480 },
}

console.log('--- Creación (modo sin textura) ---')
{
  const { contenedor, rend, renderer, deformador } = montar()
  igual('el lienzo se añade al contenedor', contenedor.hijos[0], rend.canvas)
  igual('clase del lienzo', rend.canvas.className, 'mv-lienzo-camiseta')
  igual('lienzo oculto a lectores de pantalla', rend.canvas.atributos['aria-hidden'], 'true')
  comprobar('pixelRatio 1', renderer.llamadas.some(([n, v]) => n === 'setPixelRatio' && v === 1))
  comprobar('fondo transparente', renderer.llamadas.some(([n, , a]) => n === 'setClearColor' && a === 0))
  igual('tamaño del búfer = cuadro de cámara, sin tocar el CSS', JSON.stringify(renderer.tamano), '[640,480,false]')
  igual('oyente de pérdida de contexto', rend.canvas.oyentes('webglcontextlost'), 1)
  igual('sin textura al inicio', rend.conTextura, false)

  deformador.actualizar(deformador.marco(MEDIDAS), null)
  comprobar('dibujar(true) devuelve true', rend.dibujar(true))
  const r = renderer.renders.at(-1)
  igual('una llamada de render', renderer.renders.length, 1)
  igual('malla + alambre visibles en modo sin textura', r.visibles, 2)
  comprobar('material de color plano semitransparente', !r.material.map && r.material.transparent && r.material.opacity < 1)
  igual('doble cara (eje Y hacia abajo)', r.material.side, DoubleSide)
  comprobar('sin prueba de profundidad', r.material.depthTest === false)
  comprobar('alambre de la malla visible', r.alambre)
  igual('cámara ortográfica en píxeles, Y hacia abajo', JSON.stringify(r.camara), '{"izq":0,"der":640,"arriba":0,"abajo":480}')
}

console.log('\n--- Geometría compartida con el deformador ---')
{
  const { rend, renderer, deformador } = montar()
  rend.dibujar(true)
  const v1 = renderer.renders.at(-1).version
  deformador.actualizar(deformador.marco(MEDIDAS), null)
  rend.dibujar(true)
  const v2 = renderer.renders.at(-1).version
  comprobar('cada dibujo marca las posiciones para subirlas a la GPU', v2 > v1, `versión ${v1} → ${v2}`)
}
{
  // La geometría usa EL MISMO arreglo del deformador (sin copias).
  const deformador = crearDeformadorCamiseta(ANCLAJES)
  let geometria
  const renderer = crearRendererFalso()
  renderer.render = (e) => e.traverse((o) => { if (o.isMesh) geometria = o.geometry })
  const rend = crearRenderizadorCamiseta(crearContenedor(), deformador.topologia, deformador.posiciones, {
    crearLienzo: crearLienzoFalso,
    crearRenderer: () => renderer,
  })
  rend.dibujar(true)
  igual('posiciones: mismo Float32Array que el deformador', geometria.getAttribute('position').array, deformador.posiciones)
  const nV = deformador.topologia.numVertices
  igual(`${nV} vértices`, geometria.getAttribute('position').count, nV)
  igual(`UV: ${nV} pares`, geometria.getAttribute('uv').count, nV)
  igual(`${deformador.topologia.numTriangulos} triángulos`, geometria.getIndex().count, deformador.topologia.indices.length)
  igual('uso dinámico de las posiciones', geometria.getAttribute('position').usage, 35048) // DynamicDrawUsage
  igual('sin opción «sombras» → sin atributo de sombreado', geometria.getAttribute('sombra'), undefined)
  igual('sin sombreado → materiales sin onBeforeCompile propio', rend.conSombreado, false)
}

console.log('\n--- Sombreado 2,5D (etapa C1) ---')
{
  const deformador = crearDeformadorCamiseta(ANCLAJES)
  comprobar('el deformador entrega sombras (sombreado activo por defecto)', deformador.sombras instanceof Float32Array)
  let geometria
  const materiales = new Set()
  const renderer = crearRendererFalso()
  const render = renderer.render
  renderer.render = (e, c) => {
    e.traverse((o) => { if (o.isMesh) { geometria = o.geometry; materiales.add(o.material) } })
    render(e, c)
  }
  const rend = crearRenderizadorCamiseta(crearContenedor(), deformador.topologia, deformador.posiciones, {
    crearLienzo: crearLienzoFalso,
    crearRenderer: () => renderer,
    sombras: deformador.sombras,
  })
  rend.dibujar(true)
  const atributo = geometria.getAttribute('sombra')
  comprobar('atributo «sombra»: mismo Float32Array que el deformador', atributo?.array === deformador.sombras)
  igual('atributo «sombra»: 2 valores por vértice (factor, brillo)', atributo?.itemSize, 2)
  igual('atributo «sombra»: uso dinámico', atributo?.usage, 35048)
  comprobar('renderizador con sombreado', rend.conSombreado)
  const v1 = atributo.version
  rend.dibujar(true)
  comprobar('cada dibujo sube las sombras a la GPU', atributo.version > v1)

  // El shader solo añade el sombreado DESPUÉS del color de la textura.
  const conTextura = [...materiales].find((m) => !m.wireframe)
  const alambre = [...materiales].find((m) => m.wireframe)
  const shader = {
    vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <map_fragment>\n#include <color_fragment>\n}',
  }
  conTextura.onBeforeCompile(shader)
  comprobar('vertex shader: atributo y varying de sombra', shader.vertexShader.includes('attribute vec2 sombra;') && shader.vertexShader.includes('vSombra = sombra;'))
  comprobar(
    'fragment shader: multiplica y suma sobre el color sRGB después de la textura',
    shader.fragmentShader.indexOf('#include <map_fragment>') < shader.fragmentShader.indexOf('vSombra.x') &&
      shader.fragmentShader.includes('sRGBTransferOETF') && shader.fragmentShader.includes('sRGBTransferEOTF') &&
      shader.fragmentShader.includes('sombraSRGB * vSombra.x + vSombra.y'),
  )
  comprobar('fragment shader: no toca la transparencia (alfa de la textura)', !/diffuseColor\.a\s*[*+]?=/.test(shader.fragmentShader))
  comprobar('el programa con sombreado tiene su propia clave de caché', conTextura.customProgramCacheKey() === 'mi-vestidor-sombra-v1')
  comprobar('el alambre (desarrollo) no se sombrea', alambre.customProgramCacheKey() !== 'mi-vestidor-sombra-v1')
  rend.establecerModo({ sinTextura: true })
  rend.dibujar(true)
  comprobar('modo sin textura: también sombreado (muestra el volumen)', renderer.renders.at(-1).material.customProgramCacheKey() === 'mi-vestidor-sombra-v1')
  try {
    crearRenderizadorCamiseta(crearContenedor(), deformador.topologia, deformador.posiciones, {
      crearLienzo: crearLienzoFalso,
      crearRenderer: crearRendererFalso,
      sombras: new Float32Array(5),
    })
    comprobar('sombras de tamaño incorrecto → error', false)
  } catch (e) {
    comprobar('sombras de tamaño incorrecto → error', e instanceof TypeError, e.message)
  }
  rend.destruir()
}

console.log('\n--- Visibilidad y tamaño ---')
{
  const { rend, renderer } = montar()
  igual('dibujar(false) devuelve false', rend.dibujar(false), false)
  igual('dibujar(false) limpia el lienzo (nada visible)', renderer.renders.at(-1).visibles, 0)
  rend.dibujar(true)
  igual('al volver a ser visible se dibuja de nuevo', renderer.renders.at(-1).visibles, 2)
  rend.redimensionar(1280, 720)
  igual('redimensionar cambia el búfer', JSON.stringify(renderer.tamano), '[1280,720,false]')
  rend.dibujar(true)
  igual('…y la cámara', renderer.renders.at(-1).camara.abajo, 720)
  const llamadas = renderer.llamadas.length
  rend.redimensionar(1280, 720)
  igual('mismo tamaño: no repite setSize', renderer.llamadas.length, llamadas)
  rend.redimensionar(0, Number.NaN)
  igual('tamaño inválido: se ignora', JSON.stringify(renderer.tamano), '[1280,720,false]')
}

console.log('\n--- Textura y modos ---')
{
  const { rend, renderer } = montar()
  const bitmap = { width: 1024, height: 787, cerrado: false, close() { this.cerrado = true } }
  const textura = await cargarTexturaCamiseta('/x.webp', {
    esperado: ANCLAJES.imagen,
    fetch: async () => ({ ok: true, blob: async () => ({}) }),
    crearBitmap: async () => bitmap,
  })
  igual('textura sin volteo vertical (UV desde arriba)', textura.flipY, false)
  igual('espacio de color sRGB', textura.colorSpace, SRGBColorSpace)
  igual('sin mipmaps', textura.generateMipmaps, false)
  rend.establecerTextura(textura)
  rend.dibujar(true)
  let r = renderer.renders.at(-1)
  igual('con textura: el material la usa', r.material.map, textura)
  igual('con textura: sin alambre', r.visibles, 1)
  rend.establecerModo({ alambre: true })
  rend.dibujar(true)
  igual('alambre a petición (desarrollo)', renderer.renders.at(-1).visibles, 2)
  rend.establecerModo({ alambre: false, sinTextura: true })
  rend.dibujar(true)
  r = renderer.renders.at(-1)
  comprobar('modo sin textura forzado (D11)', !r.material.map && r.alambre)
  rend.establecerModo({ sinTextura: false })

  let liberada = false
  textura.addEventListener('dispose', () => { liberada = true })
  const otra = await cargarTexturaCamiseta('/y.webp', {
    fetch: async () => ({ ok: true, blob: async () => ({}) }),
    crearBitmap: async () => ({ width: 10, height: 10, close() {} }),
  })
  rend.establecerTextura(otra)
  comprobar('al cambiar de textura se libera la anterior', liberada)
  comprobar('…y su bitmap decodificado', bitmap.cerrado)
  rend.establecerTextura(null)
  rend.dibujar(true)
  comprobar('establecerTextura(null) vuelve al modo sin textura', !renderer.renders.at(-1).material.map)
}

console.log('\n--- Errores de carga ---')
{
  const ok = { ok: true, blob: async () => ({}) }
  await lanzaAsync('HTTP 404 → TEXTURA', cargarTexturaCamiseta('/no.webp', { fetch: async () => ({ ok: false, status: 404 }) }), CODIGO_ERROR.TEXTURA)
  await lanzaAsync('fallo de red → TEXTURA', cargarTexturaCamiseta('/x', { fetch: async () => { throw new TypeError('red') } }), CODIGO_ERROR.TEXTURA)
  await lanzaAsync('no decodifica → TEXTURA', cargarTexturaCamiseta('/x', { fetch: async () => ok, crearBitmap: async () => { throw new Error('webp') } }), CODIGO_ERROR.TEXTURA)
  const cerrado = { width: 800, height: 800, cerrado: false, close() { this.cerrado = true } }
  await lanzaAsync(
    'proporción distinta a los anclajes → TEXTURA_DIMENSIONES',
    cargarTexturaCamiseta('/x', { esperado: ANCLAJES.imagen, fetch: async () => ok, crearBitmap: async () => cerrado }),
    CODIGO_ERROR.TEXTURA_DIMENSIONES,
  )
  comprobar('…y libera el bitmap', cerrado.cerrado)
  await lanzaAsync('bitmap vacío → TEXTURA', cargarTexturaCamiseta('/x', { fetch: async () => ok, crearBitmap: async () => ({ width: 0, height: 0 }) }), CODIGO_ERROR.TEXTURA)
  const control = new AbortController()
  const bm = { width: 1024, height: 787, cerrado: false, close() { this.cerrado = true } }
  const promesa = cargarTexturaCamiseta('/x', {
    signal: control.signal,
    fetch: async () => ok,
    crearBitmap: async () => { control.abort(); return bm },
  })
  await lanzaAsync('cancelada durante la decodificación → CANCELADO', promesa, CODIGO_ERROR.CANCELADO)
  comprobar('…y libera el bitmap', bm.cerrado)
  const abortado = new AbortController()
  abortado.abort()
  await lanzaAsync(
    'cancelada antes de descargar → CANCELADO',
    cargarTexturaCamiseta('/x', { signal: abortado.signal, fetch: async () => { throw new DOMException('x', 'AbortError') } }),
    CODIGO_ERROR.CANCELADO,
  )
  // Sin WebGL2: error claro (la cámara y el seguimiento siguen funcionando).
  try {
    crearRenderizadorCamiseta(crearContenedor(), crearDeformadorCamiseta(ANCLAJES).topologia, new Float32Array(crearDeformadorCamiseta(ANCLAJES).topologia.numVertices * 3), {
      crearLienzo: crearLienzoFalso,
      crearRenderer: () => { throw new Error('Error creating WebGL context.') },
    })
    comprobar('sin WebGL2 → SIN_WEBGL', false)
  } catch (e) {
    comprobar('sin WebGL2 → SIN_WEBGL', e instanceof ErrorRenderizador && e.codigo === CODIGO_ERROR.SIN_WEBGL, e.message)
  }
  try {
    crearRenderizadorCamiseta(crearContenedor(), crearDeformadorCamiseta(ANCLAJES).topologia, new Float32Array(3), {
      crearLienzo: crearLienzoFalso,
      crearRenderer: crearRendererFalso,
    })
    comprobar('posiciones de tamaño incorrecto → error', false)
  } catch (e) {
    comprobar('posiciones de tamaño incorrecto → error', e instanceof TypeError)
  }
}

console.log('\n--- Pérdida de contexto WebGL ---')
{
  let avisos = 0
  const { rend, renderer } = montar({ alPerderContexto: () => (avisos += 1) })
  const evento = rend.canvas.disparar('webglcontextlost')
  comprobar('se previene el comportamiento por defecto (permite restaurar)', evento.prevenido)
  igual('se avisa a la capa', avisos, 1)
  const n = renderer.renders.length
  igual('con el contexto perdido no se dibuja', rend.dibujar(true), false)
  igual('…ni se llama a render', renderer.renders.length, n)
  rend.canvas.disparar('webglcontextrestored')
  comprobar('al restaurarse vuelve a dibujar', rend.dibujar(true) && renderer.renders.length === n + 1)
}

console.log('\n--- Liberación de recursos (D9) ---')
{
  const { rend, renderer } = montar()
  const textura = await cargarTexturaCamiseta('/x', {
    fetch: async () => ({ ok: true, blob: async () => ({}) }),
    crearBitmap: async () => ({ width: 1024, height: 787, close() {} }),
  })
  rend.establecerTextura(textura)
  let geometria
  const materiales = new Set()
  renderer.render = (e) => e.traverse((o) => { if (o.isMesh) { geometria = o.geometry; materiales.add(o.material) } })
  rend.establecerModo({ alambre: true })
  rend.dibujar(true)
  rend.establecerModo({ sinTextura: true })
  rend.dibujar(true)
  const liberados = { geometria: 0, materiales: 0, textura: 0 }
  geometria.addEventListener('dispose', () => (liberados.geometria += 1))
  for (const m of materiales) m.addEventListener('dispose', () => (liberados.materiales += 1))
  textura.addEventListener('dispose', () => (liberados.textura += 1))

  rend.destruir()
  igual('geometría liberada', liberados.geometria, 1)
  igual('3 materiales liberados (textura, color plano, alambre)', liberados.materiales, 3)
  igual('textura liberada', liberados.textura, 1)
  comprobar('renderer liberado', renderer.llamadas.some(([n]) => n === 'dispose'))
  comprobar('contexto WebGL liberado (forceContextLoss)', renderer.llamadas.some(([n]) => n === 'forceContextLoss'))
  comprobar('lienzo retirado del DOM', rend.canvas.eliminado)
  igual('oyentes retirados', rend.canvas.oyentes('webglcontextlost') + rend.canvas.oyentes('webglcontextrestored'), 0)
  const llamadas = renderer.llamadas.length
  rend.destruir()
  igual('destruir dos veces no repite nada', renderer.llamadas.length, llamadas)
  igual('dibujar tras destruir → false', rend.dibujar(true), false)
  let tardía = false
  const tarde = await cargarTexturaCamiseta('/x', {
    fetch: async () => ({ ok: true, blob: async () => ({}) }),
    crearBitmap: async () => ({ width: 1024, height: 787, close() {} }),
  })
  tarde.addEventListener('dispose', () => { tardía = true })
  rend.establecerTextura(tarde)
  comprobar('una textura que llega tras destruir se libera', tardía)
}

console.log(`\n=== RESULTADO RENDERIZADOR CAMISETA: ${fallos === 0 ? 'TODO OK' : fallos + ' FALLO(S)'} ===`)
if (fallos) process.exit(1)
