// Pruebas de INTEGRACIÓN de MI VESTIDOR (etapa 3, T5–T7), sin red.
// Ejecutar desde frontend/:  node tests/test-integracion-vestidor.mjs
//
// 1. Contrato navegador ↔ servidor: los anclajes que produce la preparación
//    automática con una foto REAL (Clemont rosada sobre blanco) pasan la
//    validación del backend, y lo que guarda el backend sigue siendo válido
//    para el probador (mismo resultado de geometría).
// 2. obtenerPrendaVirtual (D1): Clemont intacta y con prioridad; prendas del
//    catálogo con identidad estable por id + versión; datos inválidos → null.
// 3. Catálogo (useCatalogo): prenda_virtual por variante y prendas_virtuales
//    por producto; productos antiguos sin el campo siguen funcionando.
// 4. Registro tras guardar (registroVestidor.js): por color, un fallo no
//    detiene a los demás.
// El catálogo se carga con Vite en memoria (ssrLoadModule, como
// tests/test-roles-render.mjs) arrancado con envDir = carpeta VACÍA: no lee
// frontend/.env. fetch está SIMULADO; cualquier URL no prevista falla.
// Los componentes React (useVestidorFormulario, EstadoVestidorColor,
// AgregadorFotos, Productos) se prueban en un navegador real con
// tests/navegador/vestidor-admin.mjs (este proyecto no tiene
// jsdom instalado).

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepararPrendaAutomatica, DECISION, VERSION_PREPARACION } from '../src/features/admin/prendas-virtuales/automatico/prepararPrendaAutomatica.js'
import { validarGeometria } from '../src/features/admin/prendas-virtuales/automatico/validacionGeometria.js'
import {
  ESTADO_VESTIDOR_COLOR as ESTADO, DECISION_APROBADA, estadoDesdeResultado, cuerpoRegistro, registrarPrendasAprobadas, resumenRegistro, archivoTextura,
} from '../src/features/admin/prendas-virtuales/automatico/registroVestidor.js'
import { normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { PRENDAS_VIRTUALES, obtenerPrendaVirtual } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
import { disponibilidadVestidor, ESTADO_VESTIDOR } from '../src/features/mi-vestidor/utils/compatibilidad.js'
import * as servidorPrendas from '../../backend/src/services/prendasVirtuales.js'
import { revalidarPrenda } from '../../backend/src/services/revalidacionPrenda.js'

let fallos = 0
let omitidas = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const esperar = async (condicion, ms = 3000) => {
  const fin = Date.now() + ms
  while (Date.now() < fin) {
    if (condicion()) return true
    await new Promise((r) => setTimeout(r, 10))
  }
  return condicion()
}

const ANCLAJES_PRUEBA = JSON.parse(readFileSync(new URL('../public/mi-vestidor/prendas/anclajes-camiseta-rosada-clemont.json', import.meta.url), 'utf8'))
delete ANCLAJES_PRUEBA.frente
const GEOMETRIA = { valida: true, poses: 20, peor: { invertidos: 0.0099, estiramientoP99: 1.7, compresionP01: 0.41 } }
const aprobadaFalsa = (blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' })) => ({
  version: 'e3-auto-1', decision: DECISION.APROBADA, motivos: [], avisos: [{ codigo: 'margen-ajustado', mensaje: 'Margen ajustado.' }],
  tipo: 'camiseta', anclajes: ANCLAJES_PRUEBA, textura: { width: 1482, height: 1061, blob },
  informe: { pasos: { geometria: GEOMETRIA } }, archivo: { sha256: 'b'.repeat(64) },
})
const rechazadaFalsa = () => ({
  version: 'e3-auto-1', decision: DECISION.RECHAZADA, motivos: [{ codigo: 'manga-larga', mensaje: 'Parece una prenda de manga larga.' }],
  avisos: [], tipo: null, anclajes: null, textura: null, informe: { pasos: {} }, archivo: { sha256: null },
})

// ===========================================================================
console.log('--- 1. Contrato navegador ↔ servidor (foto real) ---')
// ===========================================================================
{
  let foto = null
  try {
    const codigo = "import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGBA');bg=Image.new('RGBA',im.size,(255,255,255,255));bg.alpha_composite(im);sys.stdout.buffer.write(im.size[0].to_bytes(4,'little')+im.size[1].to_bytes(4,'little')+bg.tobytes())"
    const ruta = new URL('../public/mi-vestidor/prendas/camiseta-rosada-clemont.webp', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replaceAll('%20', ' ')
    const buf = execFileSync('python', ['-c', codigo, ruta], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })
    const width = buf.readUInt32LE(0), height = buf.readUInt32LE(4)
    foto = { width, height, data: new Uint8ClampedArray(buf.buffer, buf.byteOffset + 8, width * height * 4) }
  } catch {
    console.log('OMITIDA - contrato con foto real: no se pudo decodificar (requiere Python 3 + Pillow)')
    omitidas += 1
  }
  if (foto) {
    const r = prepararPrendaAutomatica({ imagen: foto, categoria: 'camisetas' }, { generarTextura: false })
    comprobar('foto real Clemont rosada: aprobada', r.decision === DECISION.APROBADA, r.motivos.map((m) => m.codigo).join(','))
    const cuerpo = cuerpoRegistro('Rosado', { ...r, archivo: { sha256: 'c'.repeat(64) } }, 'https://res.cloudinary.com/x/image/upload/storelamansion/productos/a.webp')
    const enServidor = servidorPrendas.validarAnclajes(cuerpo.anclajes)
    comprobar('el backend acepta los anclajes generados', !enServidor.error, enServidor.error)
    comprobar('I3: el backend admite la versión actual del proceso (VERSION_PREPARACION)', servidorPrendas.VERSIONES_PREPARACION.includes(VERSION_PREPARACION), VERSION_PREPARACION)
    const prep = servidorPrendas.validarPreparacion(cuerpo.preparacion)
    comprobar('el backend acepta el informe de la preparación', !prep.error, prep.error)
    let normal = null
    try { normal = normalizarAnclajes(enServidor.anclajes) } catch (e) { comprobar('lo guardado es válido para el probador', false, e.message) }
    if (normal) comprobar('lo guardado es válido para el probador (normalizarAnclajes)', true)
    const g1 = validarGeometria(r.anclajes)
    const g2 = validarGeometria(enServidor.anclajes)
    comprobar('lo guardado da la MISMA geometría que lo aprobado', JSON.stringify(g1.peor) === JSON.stringify(g2.peor) && g2.valida, JSON.stringify(g2.peor))
    // I3: el servidor revalida lo generado por la foto real y llega a las mismas métricas.
    const rev = await revalidarPrenda(enServidor.anclajes, { versionPreparacion: cuerpo.preparacion.version })
    comprobar('I3: la revalidación del servidor aprueba lo generado por la foto real', rev.disponible && rev.valida, JSON.stringify(rev.motivos ?? rev.causa))
    comprobar('I3: métricas del servidor = métricas del navegador (mismos anclajes)', JSON.stringify(rev.geometria?.peor) === JSON.stringify(g1.peor) && rev.geometria?.origen === 'servidor',
      `${JSON.stringify(rev.geometria?.peor)} vs ${JSON.stringify(g1.peor)}`)
    comprobar('el cuerpo del registro cabe en el límite del backend (100 kB)', Buffer.byteLength(JSON.stringify(cuerpo)) < 100 * 1024, `${Buffer.byteLength(JSON.stringify(cuerpo))} B`)
    comprobar('categoría del tipo idéntica en ambos lados', servidorPrendas.TIPOS_PRENDA.camiseta.categoria === 'camisetas')
  }
}

// ===========================================================================
console.log('\n--- 2. obtenerPrendaVirtual (excepción D1) ---')
// ===========================================================================
const datosPanel = (cambios = {}) => ({
  idPrendaVirtual: 7, version: 3, tipo: 'camiseta', color: 'Azul Rey',
  imagen: 'https://res.cloudinary.com/x/image/upload/v1/storelamansion/productos/camisetas/azul/p-vestidor.webp',
  anclajes: 'http://localhost:3000/api/prendas-virtuales/7/anclajes?v=3', ...cambios,
})
const grupo = (cambios = {}) => ({ id_producto: 120, name: 'Camiseta Azul', categoryId: 'camisetas', prendas_virtuales: [datosPanel()], ...cambios })
{
  const p1 = obtenerPrendaVirtual(grupo(), 'Azul Rey')
  comprobar('prenda del panel encontrada por producto y color', p1?.id === 'panel-7' && p1.origen === 'panel' && p1.idProducto === 120)
  comprobar('usa la textura y los anclajes del catálogo', p1?.imagen === datosPanel().imagen && p1?.anclajes === datosPanel().anclajes && p1?.imagenFrente === null)
  comprobar('objeto inmutable', Object.isFrozen(p1))
  comprobar('identidad estable: mismo objeto en cada llamada', obtenerPrendaVirtual(grupo(), 'azul rey ') === p1)
  comprobar('identidad estable con un catálogo refrescado (misma versión)', obtenerPrendaVirtual(grupo({ prendas_virtuales: [datosPanel()] }), 'Azul Rey') === p1)
  const p2 = obtenerPrendaVirtual(grupo({ prendas_virtuales: [datosPanel({ version: 4, anclajes: 'http://localhost:3000/api/prendas-virtuales/7/anclajes?v=4' })] }), 'Azul Rey')
  comprobar('versión nueva → objeto nuevo (no reutiliza la anterior)', p2 && p2 !== p1 && p2.anclajes.endsWith('v=4'))
  comprobar('también desde variantes[].prenda_virtual', obtenerPrendaVirtual({ id_producto: 120, variantes: [{ prenda_virtual: datosPanel() }] }, 'Azul Rey') === p1)
  comprobar('otro color del mismo producto → null', obtenerPrendaVirtual(grupo(), 'Negro') === null)
  comprobar('sin datos del catálogo → null', obtenerPrendaVirtual({ id_producto: 120 }, 'Azul Rey') === null)
  for (const [nombre, d] of [
    ['versión 0', datosPanel({ version: 0 })], ['id de texto', datosPanel({ idPrendaVirtual: 'x' })], ['sin anclajes', datosPanel({ anclajes: '' })],
    ['tipo no registrado', datosPanel({ tipo: 'pantaloneta' })], ['sin imagen', datosPanel({ imagen: null })],
  ]) comprobar(`dato inválido (${nombre}) → null, sin lanzar`, obtenerPrendaVirtual(grupo({ prendas_virtuales: [d] }), 'Azul Rey') === null)

  // Prendas locales (Clemont y buzo Coach): prioridad y objetos intactos
  // aunque el catálogo traiga otra cosa para su mismo producto y color.
  for (const local of PRENDAS_VIRTUALES) {
    const conPanel = { id_producto: local.idProducto, prendas_virtuales: [datosPanel({ color: local.color, idPrendaVirtual: 99 })] }
    comprobar(`${local.id}: la local tiene prioridad sobre el catálogo`, obtenerPrendaVirtual(conPanel, local.color) === local)
    comprobar(`${local.id}: rutas de imágenes intactas`, local.imagen.endsWith(`${local.id}.webp`) && local.imagenFrente.endsWith(`${local.id}-frente.webp`) && local.origen === 'local')
  }
  igual('PRENDAS_VIRTUALES: 2 Clemont (49) + 3 colores del buzo Coach (83) + 3 de la camiseta Karl (94)', PRENDAS_VIRTUALES.map((p) => `${p.idProducto}:${p.color}`).join(), '49:Negro,49:Rosado,83:Negro,83:Azul Oscuro,83:Blanco,94:Negro,94:Rojo,94:Amarillo')

  const disp = disponibilidadVestidor(grupo(), 'Azul Rey')
  comprobar('ficha: prenda del panel → DISPONIBLE', disp.estado === ESTADO_VESTIDOR.DISPONIBLE && disp.prenda === obtenerPrendaVirtual(grupo(), 'Azul Rey') && disp.prenda.id === 'panel-7')
  comprobar('ficha: otro color → SIN_REPRESENTACION', disponibilidadVestidor(grupo(), 'Negro').estado === ESTADO_VESTIDOR.SIN_REPRESENTACION)
  comprobar('ficha: categoría no compatible → NO_COMPATIBLE aunque haya datos', disponibilidadVestidor(grupo({ categoryId: 'tenis' }), 'Azul Rey').estado === ESTADO_VESTIDOR.NO_COMPATIBLE)
  comprobar('ficha: prenda del panel de tipo camiseta en categoría busos → SIN_REPRESENTACION', disponibilidadVestidor(grupo({ categoryId: 'busos' }), 'Azul Rey').estado === ESTADO_VESTIDOR.SIN_REPRESENTACION)
}
function igual(nombre, a, b) { comprobar(nombre, Object.is(a, b), `actual=${a} esperado=${b}`) }

// ===========================================================================
console.log('\n--- 4. Registro tras guardar (registroVestidor.js) ---')
// ===========================================================================
{
  comprobar('DECISION_APROBADA coincide con la del proceso', DECISION_APROBADA === DECISION.APROBADA)
  comprobar('aprobada → estado «lista»', estadoDesdeResultado(aprobadaFalsa(), 'a.jpg').estado === ESTADO.LISTA)
  const no = estadoDesdeResultado(rechazadaFalsa(), 'b.jpg')
  comprobar('rechazada → «no-apta» con el motivo', no.estado === ESTADO.NO_APTA && no.motivos[0].codigo === 'manga-larga' && no.resultado === null)
  comprobar('aprobada sin textura → «no-apta» (nunca lista sin imagen)', estadoDesdeResultado({ ...aprobadaFalsa(), textura: null }).estado === ESTADO.NO_APTA)
  const arch = archivoTextura(new Blob([new Uint8Array(3)], { type: 'image/webp' }), 'Camiseta Básica', 'Azul Rey')
  comprobar('archivo de textura con nombre y tipo correctos', arch.name === 'camiseta-basica-azul-rey-vestidor.webp' && arch.type === 'image/webp')

  const subidas = []
  const registros = []
  const subirTextura = async (archivo, ctx) => {
    subidas.push({ archivo, ctx })
    if (ctx.color === 'Rojo') throw new Error('Error de red al subir la imagen a Cloudinary.')
    return `https://res.cloudinary.com/x/image/upload/v1/storelamansion/productos/camisetas/${ctx.color.toLowerCase()}/p.webp`
  }
  const registrar = async (id, cuerpo) => {
    registros.push({ id, cuerpo })
    if (cuerpo.color === 'Verde') throw Object.assign(new Error('MI VESTIDOR todavía no está activado en la base de datos.'), { status: 503 })
    return { id: 1, version: 1, color: cuerpo.color }
  }
  const res = await registrarPrendasAprobadas(55, [
    { color: 'Azul', resultado: aprobadaFalsa() },
    { color: 'Rojo', resultado: aprobadaFalsa() },
    { color: 'Verde', resultado: aprobadaFalsa() },
    { color: 'Gris', resultado: rechazadaFalsa() },
  ], { categoria: 'Camisetas', nombreProducto: 'Camiseta Básica' }, { subirTextura, registrar })
  comprobar('registro: un resultado por color, en orden', res.map((r) => r.color).join() === 'Azul,Rojo,Verde,Gris')
  comprobar('registro: Azul registrado', res[0].ok && res[0].prenda.color === 'Azul')
  comprobar('registro: fallo de Cloudinary en Rojo informado, no detiene a los demás', !res[1].ok && /subir la imagen/.test(res[1].error) && res[2] && res[3])
  comprobar('registro: fallo del backend en Verde informado', !res[2].ok && /no está activado/.test(res[2].error))
  comprobar('registro: una rechazada nunca se sube ni registra', !res[3].ok && !subidas.some((s) => s.ctx.color === 'Gris') && !registros.some((r) => r.cuerpo.color === 'Gris'))
  comprobar('registro: sube a la carpeta del producto con sufijo «vestidor»', subidas[0].ctx.categoria === 'Camisetas' && subidas[0].ctx.producto === 'Camiseta Básica vestidor')
  comprobar('registro: cuerpo con anclajes, textura y preparación aprobada', registros[0].id === 55 && registros[0].cuerpo.anclajes === ANCLAJES_PRUEBA &&
    registros[0].cuerpo.preparacion.decision === 'aprobada' && registros[0].cuerpo.preparacion.geometria.valida === true)
  comprobar('registro: el cuerpo pasa la validación del backend', !servidorPrendas.validarPreparacion(registros[0].cuerpo.preparacion).error && !servidorPrendas.validarAnclajes(registros[0].cuerpo.anclajes).error)
  const sinId = await registrarPrendasAprobadas(undefined, [{ color: 'Azul', resultado: aprobadaFalsa() }], { categoria: 'Camisetas', nombreProducto: 'x' }, { subirTextura, registrar })
  comprobar('registro: sin id de producto → error informado, sin subir', !sinId[0].ok && subidas.length === 3)
  const resumen = resumenRegistro(res)
  comprobar('resumen: tipo error y nombra colores correctos y fallidos', resumen.tipo === 'error' && /Azul registrado/.test(resumen.mensaje) && /Rojo/.test(resumen.mensaje) && /se guardó/.test(resumen.mensaje))
  comprobar('resumen: todo bien → éxito', resumenRegistro([{ color: 'Azul', ok: true }]).tipo === 'exito')
  comprobar('resumen: nada que registrar → null', resumenRegistro([]) === null)
}

// ===========================================================================
console.log('\n--- 3. Catálogo (useCatalogo, Vite en memoria) ---')
// ===========================================================================
// fetch simulado: solo GET /api/productos; cualquier otra URL hace fallar.
const filasCatalogo = [
  { id_variante: 1, id_producto: 120, nombre: 'Camiseta Azul', precio: 10, genero: 'unisex', categoria: 'Camisetas', talla: 'S', color: 'Azul Rey', stock: 2, imagen: '', imagenes: [], imagenes_por_color: {},
    prenda_virtual: { id: 7, tipo: 'camiseta', textura: datosPanel().imagen, version: 3, ancho: 1024, alto: 936 } },
  { id_variante: 2, id_producto: 120, nombre: 'Camiseta Azul', precio: 10, genero: 'unisex', categoria: 'Camisetas', talla: 'M', color: 'Azul Rey', stock: 2, imagen: '', imagenes: [], imagenes_por_color: {},
    prenda_virtual: { id: 7, tipo: 'camiseta', textura: datosPanel().imagen, version: 3, ancho: 1024, alto: 936 } },
  { id_variante: 3, id_producto: 120, nombre: 'Camiseta Azul', precio: 10, genero: 'unisex', categoria: 'Camisetas', talla: 'M', color: 'Negro', stock: 2, imagen: '', imagenes: [], imagenes_por_color: {}, prenda_virtual: null },
  // Backend antiguo / sin la tabla: la fila no trae el campo.
  { id_variante: 4, id_producto: 121, nombre: 'Tenis', precio: 50, genero: 'unisex', categoria: 'Tenis', talla: '38', color: 'Blanco', stock: 1, imagen: '', imagenes: [], imagenes_por_color: {} },
  // Dato corrupto: textura http (no https).
  { id_variante: 5, id_producto: 122, nombre: 'Camiseta Roja', precio: 10, genero: 'unisex', categoria: 'Camisetas', talla: 'M', color: 'Rojo', stock: 1, imagen: '', imagenes: [], imagenes_por_color: {},
    prenda_virtual: { id: 9, tipo: 'camiseta', textura: 'http://otro/a.webp', version: 1 } },
]
globalThis.fetch = async (url, opciones = {}) => {
  const u = new URL(String(url))
  if (u.origin === 'http://localhost:3000' && (opciones.method || 'GET') === 'GET' && u.pathname === '/api/productos') {
    return new Response(JSON.stringify(filasCatalogo), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  throw new Error(`URL no prevista en la prueba: ${url}`)
}

const carpetaEnv = mkdtempSync(join(tmpdir(), 'vestidor-env-vacio-'))
const { createServer } = await import('vite')
const servidor = await createServer({
  root: process.cwd(), configFile: false, envDir: carpetaEnv, logLevel: 'error',
  server: { middlewareMode: true, hmr: false }, appType: 'custom',
})
try {
  const catalogo = await servidor.ssrLoadModule('/src/shared/hooks/useCatalogo.js')
  const productos = await catalogo.refrescarCatalogo()
  const p120 = productos.find((p) => p.id_producto === 120)
  comprobar('catálogo: variante con prenda_virtual adaptada', p120.variantes[0].prenda_virtual?.idPrendaVirtual === 7 &&
    p120.variantes[0].prenda_virtual.anclajes === 'http://localhost:3000/api/prendas-virtuales/7/anclajes?v=3')
  comprobar('catálogo: textura SIN transformaciones de Cloudinary', p120.variantes[0].prenda_virtual.imagen === datosPanel().imagen)
  comprobar('catálogo: prendas_virtuales sin repetir por talla (1 para 2 tallas)', p120.prendas_virtuales.length === 1)
  comprobar('catálogo: variante sin prenda → null', p120.variantes.find((v) => v.color === 'Negro').prenda_virtual === null)
  const p121 = productos.find((p) => p.id_producto === 121)
  comprobar('catálogo: fila antigua sin el campo → prenda_virtual null, prendas_virtuales []', p121.variantes[0].prenda_virtual === null && p121.prendas_virtuales.length === 0 && p121.name === 'Tenis')
  const p122 = productos.find((p) => p.id_producto === 122)
  comprobar('catálogo: dato corrupto (textura http) → descartado', p122.prendas_virtuales.length === 0)
  comprobar('catálogo: categoriaCatalogo', catalogo.categoriaCatalogo('Camisetas') === 'camisetas' && catalogo.categoriaCatalogo('Buzos') === 'busos' && catalogo.categoriaCatalogo('') === '')
  const prendaFicha = obtenerPrendaVirtual(p120, 'Azul Rey')
  comprobar('catálogo → ficha: el producto agrupado está DISPONIBLE en MI VESTIDOR', disponibilidadVestidor(p120, 'Azul Rey').disponible && prendaFicha.id === 'panel-7')
  comprobar('catálogo → ficha: Negro sin prenda', !disponibilidadVestidor(p120, 'Negro').disponible)
  const otraVez = await catalogo.refrescarCatalogo()
  comprobar('catálogo refrescado → misma prenda (identidad estable para useCamiseta)', obtenerPrendaVirtual(otraVez.find((p) => p.id_producto === 120), 'Azul Rey') === prendaFicha)
} finally {
  await servidor.close()
  rmSync(carpetaEnv, { recursive: true, force: true })
}

console.log(`\nOmitidas: ${omitidas}`)
if (fallos === 0) {
  console.log('\n=== RESULTADO INTEGRACIÓN MI VESTIDOR: TODO OK ===')
} else {
  console.log(`\n=== RESULTADO INTEGRACIÓN MI VESTIDOR: ${fallos} FALLO(S) ===`)
  process.exitCode = 1
}
