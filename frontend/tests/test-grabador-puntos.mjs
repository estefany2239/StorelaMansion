// Pruebas del grabador de puntos de MI VESTIDOR (herramienta de desarrollo)
// y de su reproducción sin cámara (scripts/mi-vestidor/reproducir-registro.mjs).
// Ejecutar: node tests/test-grabador-puntos.mjs

import { readFileSync } from 'node:fs'
import { valorFormaAbdomen } from '../src/features/mi-vestidor/utils/configCamiseta.js'
import {
  crearGrabadorPuntos,
  DURACION_MAXIMA_MS,
  ErrorRegistro,
  ESTADO_GRABADOR,
  expandirCuadro,
  EXTENSION_REGISTRO,
  FORMATO_REGISTRO,
  nombreArchivoRegistro,
  normalizarEscenario,
  serializarRegistro,
  validarRegistro,
} from '../src/features/mi-vestidor/desarrollo/grabadorPuntos.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} ${nombre}${detalle ? ' — ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) =>
  comprobar(nombre, Object.is(actual, esperado), `actual ${JSON.stringify(actual)}, esperado ${JSON.stringify(esperado)}`)
const cerca = (nombre, actual, esperado, tol) =>
  comprobar(nombre, Math.abs(actual - esperado) <= tol, `actual ${actual?.toFixed?.(4)}, esperado ${esperado} ± ${tol}`)
const lanza = (nombre, fn, patron) => {
  try {
    fn()
    comprobar(nombre, false, 'no lanzó')
  } catch (error) {
    comprobar(nombre, error instanceof ErrorRegistro && (!patron || patron.test(error.message)), error.message)
  }
}

// ----------------------------------------------------------- cuerpo sintético
const W = 640
const H = 480
// S = hombros, Hc = caderas, L = torso (px). Rostro y brazos caídos.
const crearResultado = ({ S = 165, Hc = 120, L = 200, t = 0, vis = 0.98, dx = 0 }) => {
  const cx = 320 + dx
  const y0 = 150
  const p = Array.from({ length: 33 }, () => ({ x: cx / W, y: 0.2, z: 0, visibility: vis }))
  const fijar = (i, x, y) => (p[i] = { x: x / W, y: y / H, z: -0.1, visibility: vis })
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) fijar(i, cx + (i % 2 ? 8 : -8), y0 - 70)
  fijar(11, cx + S / 2, y0)
  fijar(12, cx - S / 2, y0)
  fijar(13, cx + S / 2 + 8, y0 + 110)
  fijar(14, cx - S / 2 - 8, y0 + 110)
  fijar(15, cx + S / 2 + 12, y0 + 200)
  fijar(16, cx - S / 2 - 12, y0 + 200)
  for (const i of [17, 19, 21]) fijar(i, cx + S / 2 + 12, y0 + 215)
  for (const i of [18, 20, 22]) fijar(i, cx - S / 2 - 12, y0 + 215)
  fijar(23, cx + Hc / 2, y0 + L)
  fijar(24, cx - Hc / 2, y0 + L)
  for (const [i, sx, dy] of [[25, 1, 140], [26, -1, 140], [27, 1, 260], [28, -1, 260], [29, 1, 270], [30, -1, 270], [31, 1, 280], [32, -1, 280]]) {
    fijar(i, cx + (sx * Hc) / 2, y0 + L + dy)
  }
  const m = p.map((q) => ({ x: (q.x - 0.5) * 0.8, y: (q.y - 0.5) * 0.8, z: 0, visibility: q.visibility }))
  return { puntos: p, puntosMundo: m, marcaTiempo: 1000 + t, ancho: W, alto: H }
}
const ESCENARIO = { codigo: 'P01', complexion: 'media', ropa: 'ajustada', notas: '  prueba   sintética ' }

// ------------------------------------------------------------- 1. escenario
console.log('\n— Escenario y consentimiento')
lanza('sin consentimiento no graba', () => crearGrabadorPuntos().iniciar({ escenario: ESCENARIO }), /consentimiento/)
lanza('consentimiento debe ser true literal', () => crearGrabadorPuntos().iniciar({ consentimiento: 'sí', escenario: ESCENARIO }), /consentimiento/)
lanza('código con espacios (posible nombre) rechazado', () => normalizarEscenario({ ...ESCENARIO, codigo: 'Ana Pérez' }), /anónimo/)
lanza('código vacío rechazado', () => normalizarEscenario({ ...ESCENARIO, codigo: '' }), /anónimo/)
lanza('complexión desconocida rechazada', () => normalizarEscenario({ ...ESCENARIO, complexion: 'gorda' }), /Complexión/)
lanza('ropa desconocida rechazada', () => normalizarEscenario({ ...ESCENARIO, ropa: 'pijama' }), /ropa/)
igual('notas normalizadas', normalizarEscenario(ESCENARIO).notas, 'prueba sintética')
igual('notas limitadas a 200', normalizarEscenario({ ...ESCENARIO, notas: 'x'.repeat(500) }).notas.length, 200)

// ----------------------------------------------------- 2. grabación y formato
console.log('\n— Grabación')
const g = crearGrabadorPuntos()
igual('empieza inactivo', g.estado, ESTADO_GRABADOR.INACTIVO)
igual('inactivo ignora cuadros', g.agregar(crearResultado({})), 'ignorado')
igual('inactivo no exporta', g.exportar(), null)
g.iniciar({ consentimiento: true, escenario: ESCENARIO, entorno: { modelo: 'pose_landmarker_lite.task', versionMediapipe: '1.2.3', delegado: 'GPU' } })
igual('grabando', g.estado, ESTADO_GRABADOR.GRABANDO)
igual('marca antes del primer cuadro rechazada', g.marcar('x'), false)

const original = crearResultado({ t: 0 })
// Campos ajenos que NUNCA deben copiarse (imagen, máscara, video).
original.imagen = 'data:image/png;base64,AAAA'
original.segmentationMasks = [{ datos: [1, 2, 3] }]
original.video = { srcObject: 'stream' }
original.puntos[11].extra = 'secreto'
const copiaAntes = JSON.stringify(original)
igual('cuadro grabado', g.agregar(original), 'grabado')
igual('el resultado original no se modifica', JSON.stringify(original), copiaAntes)
igual('cuadro sin dimensiones ignorado', g.agregar({ ...crearResultado({ t: 5 }), ancho: 0 }), 'ignorado')
igual('cuadro sin persona (puntos null) se graba', g.agregar({ ...crearResultado({ t: 33 }), puntos: null, puntosMundo: null }), 'grabado')
igual('cuadro fuera de orden ignorado', g.agregar(crearResultado({ t: 10 })), 'ignorado')
for (let k = 2; k <= 60; k += 1) g.agregar(crearResultado({ t: k * 33 }))
igual('marca durante la grabación', g.marcar('  bajo   corto '), true)
igual('marca vacía rechazada', g.marcar('   '), false)
comprobar('marca limitada a 80 caracteres', g.marcar('y'.repeat(300)))
igual('no exporta mientras graba', g.exportar(), null)
g.detener()
igual('detenido', g.estado, ESTADO_GRABADOR.DETENIDO)
igual('detenido ignora cuadros', g.agregar(crearResultado({ t: 99999 })), 'ignorado')
igual('detenido no admite marcas', g.marcar('tarde'), false)

const registro = g.exportar()
igual('formato', registro.formato, FORMATO_REGISTRO)
igual('cuadros grabados', registro.cuadros.length, 61)
igual('primer tiempo 0', registro.cuadros[0].t, 0)
igual('duración', registro.duracionMs, 60 * 33)
igual('motivo de fin manual', registro.motivoFin, 'manual')
igual('marca normalizada', registro.marcas[0].texto, 'bajo corto')
igual('marca recortada', registro.marcas[1].texto.length, 80)
igual('resolución en el entorno', registro.entorno.resolucion.ancho, 640)
igual('delegado en el entorno', registro.entorno.delegado, 'GPU')
igual('fecha sin hora', /^\d{4}-\d{2}-\d{2}$/.test(registro.fecha), true)
igual('33 puntos por cuadro', registro.cuadros[0].p.length, 33)
igual('4 valores por punto', registro.cuadros[0].p[11].length, 4)
cerca('x del hombro izquierdo conservada', registro.cuadros[0].p[11][0], original.puntos[11].x, 1e-5)
igual('5 decimales', String(registro.cuadros[0].p[11][0]).split('.')[1].length <= 5, true)
igual('cuadro sin persona → p null', registro.cuadros[1].p, null)

const texto = serializarRegistro(registro)
for (const prohibido of ['imagen', 'base64', 'segmentation', 'srcObject', 'video', 'secreto', 'extra', 'data:']) {
  comprobar(`el archivo no contiene «${prohibido}»`, !texto.includes(prohibido))
}
comprobar('claves de cuadro solo t,w,h,p,m', registro.cuadros.every((c) => Object.keys(c).sort().join() === 'h,m,p,t,w'))
const releido = JSON.parse(texto)
comprobar('serialización → JSON idéntico', JSON.stringify(releido) === JSON.stringify(registro))
comprobar('el registro releído es válido', validarRegistro(releido) === releido)
igual('nombre de archivo', nombreArchivoRegistro(registro), `mi-vestidor-P01-media-ajustada-${registro.fecha}${EXTENSION_REGISTRO}`)

const cuadro = expandirCuadro(releido.cuadros[0])
igual('cuadro expandido: 33 puntos', cuadro.puntos.length, 33)
igual('cuadro expandido: marcaTiempo > 0', cuadro.marcaTiempo, 1)
cerca('cuadro expandido: visibilidad', cuadro.puntos[11].visibility, 0.98, 1e-9)

// --------------------------------------------------------- 3. descartar
console.log('\n— Descartar')
g.descartar()
igual('descartar → inactivo', g.estado, ESTADO_GRABADOR.INACTIVO)
igual('descartar → sin cuadros', g.resumen().cuadros, 0)
igual('descartar → sin marcas', g.resumen().marcas, 0)
igual('descartar → nada que exportar', g.exportar(), null)

// ---------------------------------------------------------- 4. límites
console.log('\n— Límites')
igual('duración máxima 90 s', DURACION_MAXIMA_MS, 90000)
const gt = crearGrabadorPuntos()
gt.iniciar({ consentimiento: true, escenario: ESCENARIO })
let ultimo = null
for (let t = 0; t <= 95000; t += 100) {
  ultimo = gt.agregar(crearResultado({ t }))
  if (ultimo !== 'grabado') break
}
igual('se detiene sola al pasar 90 s', ultimo, 'limite')
igual('estado detenido por tiempo', gt.estado, ESTADO_GRABADOR.DETENIDO)
igual('motivo límite de tiempo', gt.resumen().motivoFin, 'limite-tiempo')
comprobar('ningún cuadro pasa de 90 s', gt.exportar().cuadros.every((c) => c.t <= 90000))
igual('restante 0 al final', gt.resumen().restanteMs, 0)
const gc = crearGrabadorPuntos({ maxCuadros: 10 })
gc.iniciar({ consentimiento: true, escenario: ESCENARIO })
const salidas = Array.from({ length: 12 }, (_, k) => gc.agregar(crearResultado({ t: k })))
igual('tope de cuadros', gc.resumen().cuadros, 10)
igual('motivo límite de cuadros', gc.resumen().motivoFin, 'limite-cuadros')
igual('después del tope, ignorado', salidas[11], 'ignorado')
const gm = crearGrabadorPuntos()
gm.iniciar({ consentimiento: true, escenario: ESCENARIO })
gm.agregar(crearResultado({ t: 0 }))
let marcasOk = 0
for (let k = 0; k < 250; k += 1) marcasOk += gm.marcar(`m${k}`) ? 1 : 0
igual('tope de 200 marcas', marcasOk, 200)
const gr = crearGrabadorPuntos()
gr.iniciar({ consentimiento: true, escenario: ESCENARIO })
gr.agregar(crearResultado({ t: 0 }))
gr.iniciar({ consentimiento: true, escenario: { ...ESCENARIO, codigo: 'P02' } })
igual('grabar de nuevo empieza vacío', gr.resumen().cuadros, 0)

// --------------------------------------------------------- 5. validación
console.log('\n— Validación de archivos')
const base = () => JSON.parse(texto)
lanza('formato ajeno', () => validarRegistro({ ...base(), formato: 'otro' }), /No es un registro/)
lanza('versión desconocida', () => validarRegistro({ ...base(), version: 9 }), /Versión/)
lanza('sin cuadros', () => validarRegistro({ ...base(), cuadros: [] }), /no tiene cuadros/)
lanza('campo de imagen en un cuadro', () => {
  const r = base()
  r.cuadros[0].imagen = 'data:image/png;base64,AAAA'
  validarRegistro(r)
}, /campos inesperados/)
lanza('punto mal formado', () => {
  const r = base()
  r.cuadros[0].p[3] = [1, 2]
  validarRegistro(r)
}, /mal formado/)
lanza('tiempos desordenados', () => {
  const r = base()
  r.cuadros[2].t = 1
  validarRegistro(r)
}, /tiempo/)
lanza('más de 90 s', () => {
  const r = base()
  r.cuadros[r.cuadros.length - 1].t = 90001
  validarRegistro(r)
}, /90 segundos/)
lanza('código con nombre propio', () => validarRegistro({ ...base(), escenario: { ...ESCENARIO, codigo: 'María José' } }), /anónimo/)

// --------------------------------- 6. producción: el panel no entra en el build
console.log('\n— Aislamiento de producción (estático)')
const fuente = readFileSync(new URL('../src/features/mi-vestidor/MiVestidor.jsx', import.meta.url), 'utf8')
comprobar('MiVestidor solo importa el panel de forma diferida bajo DEV',
  /import\.meta\.env\.DEV \? lazy\(\(\) => import\("\.\/desarrollo\/PanelGrabacion\.jsx"\)\) : null/.test(fuente))
comprobar('sin import estático de la carpeta desarrollo', !/^import .*desarrollo\//m.test(fuente))
comprobar('el panel exige ?mv-registro', /has\("mv-registro"\)/.test(fuente))
for (const archivo of ['grabadorPuntos.js', 'PanelGrabacion.jsx']) {
  const codigo = readFileSync(new URL(`../src/features/mi-vestidor/desarrollo/${archivo}`, import.meta.url), 'utf8')
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  for (const prohibido of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'getContext', 'toDataURL', 'drawImage', 'captureStream', 'MediaRecorder', 'videoRef']) {
    comprobar(`${archivo} no usa ${prohibido}`, !sinComentarios.includes(prohibido))
  }
}

// ------------------------------------ 7. reproducción de punta a punta (Node)
console.log('\n— Reproducción sin cámara')
const { reproducirRegistro, dimensionesImagen, svgCuadro } = await import('../../scripts/mi-vestidor/reproducir-registro.mjs')
const grabarCuerpo = (escenario, medidas, segundos = 3) => {
  const gg = crearGrabadorPuntos()
  gg.iniciar({ consentimiento: true, escenario })
  for (let t = 0; t <= segundos * 1000; t += 33) gg.agregar(crearResultado({ ...medidas, t }))
  gg.detener()
  return JSON.parse(serializarRegistro(gg.exportar()))
}
const dimNegra = dimensionesImagen(readFileSync(new URL('../public/mi-vestidor/prendas/camiseta-negra-clemont-frente.webp', import.meta.url)))
comprobar('lee dimensiones de WebP desde la cabecera', dimNegra && dimNegra.width > 0 && dimNegra.height > 0, JSON.stringify(dimNegra))

// Valores de referencia: diagnóstico de escenarios con el código real.
const casos = [
  ['media', { S: 165, Hc: 120, L: 200 }, { negra: [1.0, 0.81, false, false], rosada: [0.97, 0.78, false, false] }],
  // Etapa 2, paso 1: el largo ya no depende de los hombros (antes 95 % / 92 % con límite de largo activo).
  ['hombros-anchos', { S: 200, Hc: 125, L: 200 }, { negra: [0.97, 0.81, true, false], rosada: [0.91, 0.78, true, false] }],
  // Etapa 2, paso 2: límite superior de caderas progresivo (antes 1,13 / 1,06
  // con el límite del 15 % activo en las dos). La negra (r ≈ 1,19) ya no se
  // limita; la rosada (r ≈ 1,27) se limita al 25,8 % en lugar del 15 %.
  ['caderas-anchas', { S: 150, Hc: 145, L: 200 }, { negra: [1.155, 0.81, false, false], rosada: [1.114, 0.78, true, false] }],
]
const resumenes = {}
for (const [complexion, medidas, esperado] of casos) {
  const reg = grabarCuerpo({ ...ESCENARIO, complexion }, medidas)
  const salida = await reproducirRegistro(reg)
  const res = salida.resumen
  resumenes[complexion] = res
  igual(`${complexion}: cuadros reproducidos`, res.cuadros, reg.cuadros.length)
  comprobar(`${complexion}: casi todo frontal`, res.deteccion.frontalPct > 90, `${res.deteccion.frontalPct?.toFixed(1)} %`)
  cerca(`${complexion}: caderas/hombros`, res.proporciones.caderasSobreHombros.mediana, medidas.Hc / medidas.S, 0.01)
  for (const prenda of ['negra', 'rosada']) {
    const q = res.prendas[prenda]
    const [bajoS, altura, limCad, limLargo] = esperado[prenda]
    comprobar(`${complexion} · ${prenda}: visible`, q.visiblePct > 90, `${q.visiblePct?.toFixed(1)} %`)
    cerca(`${complexion} · ${prenda}: hombro 1,30·S`, q.hombroSobreS.mediana, 1.3, 0.015)
    cerca(`${complexion} · ${prenda}: bajo/S`, q.bajoSobreS.mediana, bajoS, 0.015)
    cerca(`${complexion} · ${prenda}: altura del bajo`, q.alturaBajoSobreTorso.mediana, altura, 0.015)
    igual(`${complexion} · ${prenda}: límite de caderas`, q.limiteCaderasPct > 50, limCad)
    igual(`${complexion} · ${prenda}: límite de largo`, q.limiteLargoPct > 50, limLargo)
  }
}

// Forma del abdomen (etapa 2, paso 3): la reproducción acepta la forma
// elegida (0 … 1). Recta = resultado anterior; las curvas ensanchan el bajo
// un poco y lo suben ligeramente; los hombros (1,30·S) no cambian.
// La forma NO se guarda en el registro: es una opción de la reproducción.
{
  const reg = grabarCuerpo({ ...ESCENARIO, complexion: 'abdomen-prominente' }, { S: 165, Hc: 120, L: 200 })
  comprobar('el registro no contiene la forma del abdomen', !/abdomen"?\s*:\s*[\d.]/.test(serializarRegistro(reg)))
  const esperado = {
    negra: { recta: [1.0, 0.81], 'ligeramente-curva': [1.031, 0.8], curva: [1.063, 0.79] },
    rosada: { recta: [0.97, 0.78], 'ligeramente-curva': [0.996, 0.772], curva: [1.025, 0.763] },
  }
  const porForma = {}
  for (const forma of ['recta', 'ligeramente-curva', 'curva']) {
    porForma[forma] = (await reproducirRegistro(reg, { abdomen: valorFormaAbdomen(forma) })).resumen
    for (const prenda of ['negra', 'rosada']) {
      const q = porForma[forma].prendas[prenda]
      const [bajoS, altura] = esperado[prenda][forma]
      cerca(`abdomen ${forma} · ${prenda}: hombro 1,30·S`, q.hombroSobreS.mediana, 1.3, 0.015)
      cerca(`abdomen ${forma} · ${prenda}: bajo/S`, q.bajoSobreS.mediana, bajoS, 0.01)
      cerca(`abdomen ${forma} · ${prenda}: altura del bajo`, q.alturaBajoSobreTorso.mediana, altura, 0.01)
    }
  }
  comprobar('abdomen recta = complexión media (comportamiento anterior)',
    JSON.stringify(porForma.recta.prendas) === JSON.stringify(resumenes.media.prendas))
}

// Determinismo: la misma grabación da exactamente el mismo resultado.
const regDet = grabarCuerpo(ESCENARIO, { S: 165, Hc: 120, L: 200 }, 2)
const a = await reproducirRegistro(regDet)
const b = await reproducirRegistro(regDet)
const huella = (s) => JSON.stringify(s.prendas.negra.map((f) => (f.posiciones ? Array.from(f.posiciones) : null)))
comprobar('reproducción determinista', huella(a) === huella(b))
comprobar('reproducir no modifica el registro', JSON.stringify(regDet) === JSON.stringify(grabarCuerpo(ESCENARIO, { S: 165, Hc: 120, L: 200 }, 2)))

// Oculta la prenda si la persona sale del cuadro (puntos null).
const gSale = crearGrabadorPuntos()
gSale.iniciar({ consentimiento: true, escenario: ESCENARIO })
for (let t = 0; t <= 1000; t += 33) gSale.agregar(crearResultado({ t }))
for (let t = 1033; t <= 2000; t += 33) gSale.agregar({ ...crearResultado({ t }), puntos: null, puntosMundo: null })
gSale.detener()
const sale = await reproducirRegistro(JSON.parse(serializarRegistro(gSale.exportar())), { prendas: ['negra'] })
igual('sin persona al final → prenda oculta', sale.prendas.negra.at(-1).visible, false)
comprobar('sin persona registrado en la detección', sale.resumen.deteccion.sinPersonaPct > 40)

const svg = svgCuadro(regDet.cuadros[30], a.prendas.negra[30].posiciones, a.topologias.negra, { titulo: 'P01 <prueba>' })
comprobar('SVG generado con malla y esqueleto', svg.startsWith('<svg') && svg.includes('<polygon') && svg.includes('<line'))
comprobar('SVG sin imágenes incrustadas', !/<image|data:|href=/.test(svg))

console.log(`\n=== RESULTADO GRABADOR DE PUNTOS: ${fallos === 0 ? 'TODO OK' : fallos + ' FALLO(S)'} ===`)
if (fallos) process.exit(1)
