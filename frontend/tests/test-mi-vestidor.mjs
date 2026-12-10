// Pruebas de la lógica pura de MI VESTIDOR (sin navegador ni cámara).
// Se ejecutan con: node tests/test-mi-vestidor.mjs

import { esCompatibleVestidor } from '../src/features/mi-vestidor/utils/compatibilidad.js'
import {
  comprobarSoporteCamara,
  ERROR_CAMARA_DESCONECTADA,
  traducirErrorCamara,
  traducirErrorDetector,
} from '../src/features/mi-vestidor/utils/erroresCamara.js'
import {
  OPCIONES_DETECTOR,
  RESTRICCIONES_CAMARA,
  RUTA_MODELO,
  RUTA_WASM,
  siguienteMarcaTiempo,
  VERSION_MEDIAPIPE,
} from '../src/features/mi-vestidor/utils/configMediapipe.js'
import { esVisible, hayPersona, NOMBRES_PUNTOS, PUNTO } from '../src/features/mi-vestidor/utils/puntosCorporales.js'
import { dibujarEsqueleto } from '../src/features/mi-vestidor/utils/dibujarPuntos.js'
import { readFileSync } from 'node:fs'

let fallos = 0

const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}

const igual = (nombre, actual, esperado) => {
  comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
}

// Compatibilidad (F1).
igual('camisetas es compatible', esCompatibleVestidor({ categoryId: 'camisetas' }), true)
igual('busos es compatible (tipo buzo)', esCompatibleVestidor({ categoryId: 'busos' }), true)
igual('tenis no es compatible', esCompatibleVestidor({ categoryId: 'tenis' }), false)
igual('null no es compatible', esCompatibleVestidor(null), false)

// Soporte de cámara.
const getUserMedia = () => {}
igual('sin HTTPS -> contexto-inseguro',
  comprobarSoporteCamara({ isSecureContext: false, navigator: { mediaDevices: { getUserMedia } } })?.codigo, 'contexto-inseguro')
igual('sin mediaDevices -> no-soportado',
  comprobarSoporteCamara({ isSecureContext: true, navigator: {} })?.codigo, 'no-soportado')
igual('entorno correcto -> null',
  comprobarSoporteCamara({ isSecureContext: true, navigator: { mediaDevices: { getUserMedia } } }), null)

// Traducción de errores de getUserMedia.
const codigo = (name) => traducirErrorCamara({ name }).codigo
igual('NotAllowedError -> permiso-denegado', codigo('NotAllowedError'), 'permiso-denegado')
igual('SecurityError -> permiso-denegado', codigo('SecurityError'), 'permiso-denegado')
igual('NotFoundError -> sin-camara', codigo('NotFoundError'), 'sin-camara')
igual('OverconstrainedError -> sin-camara', codigo('OverconstrainedError'), 'sin-camara')
igual('NotReadableError -> camara-ocupada', codigo('NotReadableError'), 'camara-ocupada')
igual('AbortError -> camara-ocupada', codigo('AbortError'), 'camara-ocupada')
igual('error desconocido -> error-camara', codigo('Raro'), 'error-camara')
igual('error nulo -> error-camara', traducirErrorCamara(null).codigo, 'error-camara')
igual('sin cámara no es reintentable', traducirErrorCamara({ name: 'NotFoundError' }).reintentable, false)
igual('permiso denegado es reintentable', traducirErrorCamara({ name: 'NotAllowedError' }).reintentable, true)
igual('cámara desconectada es reintentable', ERROR_CAMARA_DESCONECTADA.reintentable, true)
comprobar('el error del detector informa que la cámara se detuvo', /cámara se detuvo/.test(traducirErrorDetector(new Error('x')).mensaje))
comprobar('todos los mensajes están en español y no vacíos',
  ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'X'].every((n) => traducirErrorCamara({ name: n }).mensaje.length > 20))

// Configuración.
igual('rutas locales del WASM', RUTA_WASM, '/mediapipe/wasm')
igual('ruta local del modelo', RUTA_MODELO, '/mediapipe/modelos/pose_landmarker_lite.task')
igual('modo VIDEO', OPCIONES_DETECTOR.runningMode, 'VIDEO')
igual('una sola persona', OPCIONES_DETECTOR.numPoses, 1)
igual('sin audio', RESTRICCIONES_CAMARA.audio, false)
igual('cámara frontal', RESTRICCIONES_CAMARA.video.facingMode, 'user')
const paquete = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
igual('versión de MediaPipe coincide con package.json (exacta)', paquete.dependencies['@mediapipe/tasks-vision'], VERSION_MEDIAPIPE)

// Marcas de tiempo estrictamente crecientes.
igual('marca normal avanza', siguienteMarcaTiempo(1000, 900), 1000)
igual('marca repetida suma 1', siguienteMarcaTiempo(1000, 1000), 1001)
igual('marca menor que la última suma 1', siguienteMarcaTiempo(995, 1000), 1001)
let ultima = -1
let creciente = true
for (const t of [5, 5, 5, 4.2, 6, 6.4, 6.6, 10]) {
  const m = siguienteMarcaTiempo(t, ultima)
  if (m <= ultima) creciente = false
  ultima = m
}
comprobar('secuencia con tiempos repetidos queda estrictamente creciente', creciente)

// Puntos corporales.
igual('son 33 puntos', NOMBRES_PUNTOS.length, 33)
igual('índice 11 = hombro izquierdo', NOMBRES_PUNTOS[PUNTO.HOMBRO_IZQ], 'hombro izquierdo')
igual('índice 24 = cadera derecha', NOMBRES_PUNTOS[PUNTO.CADERA_DER], 'cadera derecha')
const cuerpo = (visHombros = 0.9) =>
  Array.from({ length: 33 }, (_, i) => ({ x: 0.5, y: 0.5, z: 0, visibility: [11, 12].includes(i) ? visHombros : 0.9 }))
igual('persona con hombros visibles', hayPersona(cuerpo(0.9)), true)
igual('persona con hombros poco visibles', hayPersona(cuerpo(0.2)), false)
igual('sin puntos no hay persona', hayPersona(null), false)
igual('arreglo incompleto no es persona', hayPersona([{ x: 0, y: 0, visibility: 1 }]), false)
igual('punto sin visibility se considera visible', esVisible({ x: 0, y: 0 }), true)

// Dibujo del esqueleto con un contexto simulado.
const crearCtx = () => {
  const reg = { clear: 0, moveTo: [], lineTo: [], arc: [], fill: 0 }
  return {
    reg,
    clearRect: () => { reg.clear += 1 },
    beginPath() {}, stroke() {},
    fill: () => { reg.fill += 1 },
    moveTo: (x, y) => reg.moveTo.push([x, y]),
    lineTo: (x, y) => reg.lineTo.push([x, y]),
    arc: (x, y) => reg.arc.push([x, y]),
  }
}
const ctx = crearCtx()
const puntos = cuerpo(0.9)
puntos[0] = { x: 0.25, y: 0.75, z: 0, visibility: 0.9 }
puntos[5] = { x: 0.1, y: 0.1, z: 0, visibility: 0.1 } // no visible
const conexiones = [{ start: 0, end: 11 }, { start: 11, end: 12 }, { start: 5, end: 6 }]
const copiaPuntos = JSON.parse(JSON.stringify(puntos))
const r = dibujarEsqueleto(ctx, puntos, conexiones, { ancho: 640, alto: 480 })
igual('dibuja solo conexiones con ambos extremos visibles', r.lineas, 2)
igual('no dibuja círculos en las articulaciones', ctx.reg.arc.length, 0)
igual('no rellena puntos', ctx.reg.fill, 0)
igual('informa 0 puntos dibujados', r.puntos, 0)
comprobar('convierte coordenadas normalizadas a píxeles (línea)',
  ctx.reg.moveTo.some(([x, y]) => x === 160 && y === 360), JSON.stringify(ctx.reg.moveTo[0]))
igual('conserva los 33 landmarks', puntos.length, 33)
igual('no modifica los datos de los landmarks', JSON.stringify(puntos), JSON.stringify(copiaPuntos))
// Las líneas siguen el movimiento: si el punto 0 se mueve, la línea se mueve.
const ctxMov = crearCtx()
const movidos = puntos.map((p) => ({ ...p }))
movidos[0] = { ...movidos[0], x: 0.5, y: 0.5 }
dibujarEsqueleto(ctxMov, movidos, conexiones, { ancho: 640, alto: 480 })
comprobar('la línea sigue al landmark cuando se mueve',
  ctxMov.reg.moveTo.some(([x, y]) => x === 320 && y === 240) &&
  !ctxMov.reg.moveTo.some(([x, y]) => x === 160 && y === 360), JSON.stringify(ctxMov.reg.moveTo))
igual('limpia el lienzo antes de dibujar', ctx.reg.clear, 1)
const ctx2 = crearCtx()
const vacio = dibujarEsqueleto(ctx2, null, conexiones, { ancho: 640, alto: 480 })
igual('sin persona: limpia y no dibuja', vacio.puntos + vacio.lineas, 0)
igual('sin persona: el lienzo queda limpio', ctx2.reg.clear, 1)

console.log(`\n=== RESULTADO MI VESTIDOR: ${fallos === 0 ? 'TODO OK' : fallos + ' FALLO(S)'} ===`)
if (fallos) process.exit(1)
