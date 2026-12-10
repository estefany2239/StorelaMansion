// Pruebas de la etapa 3 de MI VESTIDOR: orientación frontal y medidas del
// torso (lógica pura, sin navegador ni cámara).
// Se ejecutan con: node tests/test-medidas-torso.mjs

import {
  calcularMedidas,
  clasificarTorso,
  CONFIG_TORSO,
  crearEvaluadorOrientacion,
  crearProcesadorTorso,
  ESTADO_TORSO,
  estimarGiro,
} from '../src/features/mi-vestidor/utils/medidasTorso.js'
import { crearFiltroUnEuro } from '../src/features/mi-vestidor/utils/suavizado.js'
import { PUNTO } from '../src/features/mi-vestidor/utils/puntosCorporales.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) =>
  comprobar(nombre, actual === esperado, `actual=${actual} esperado=${esperado}`)
const cerca = (nombre, actual, esperado, tol = 1e-6) =>
  comprobar(nombre, Math.abs(actual - esperado) <= tol, `actual=${actual} esperado=${esperado}`)

const ANCHO = 640
const ALTO = 480
const RAD = Math.PI / 180

/**
 * Cuerpo sintético. Coordenadas de imagen SIN espejo: de frente, el hombro
 * izquierdo (11) queda a la derecha (x mayor).
 * - giro: grados de rotación del cuerpo (0 = de frente, 180 = de espaldas).
 * - escala / dx / dy: tamaño y desplazamiento del torso en la imagen.
 * - visCadera: visibilidad de las caderas.
 * - mundo: false para omitir puntosMundo.
 */
const crearResultado = ({ giro = 0, escala = 1, dx = 0, dy = 0, visCadera = 0.95, mundo = true, t = 0 } = {}) => {
  const c = Math.cos(giro * RAD)
  const puntos = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }))
  const puntosMundo = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.9 }))
  // Medio ancho en píxeles: hombros 100 px, caderas 70 px; torso 200 px.
  const set = (i, mx, y, vis) => {
    puntos[i] = { x: (320 + dx + mx * c * escala) / ANCHO, y: (y * escala + dy) / ALTO, z: 0, visibility: vis }
  }
  set(PUNTO.HOMBRO_IZQ, 100, 140, 0.95)
  set(PUNTO.HOMBRO_DER, -100, 140, 0.95)
  set(PUNTO.CADERA_IZQ, 70, 340, visCadera)
  set(PUNTO.CADERA_DER, -70, 340, visCadera)
  const w = (i, mx, y) => {
    puntosMundo[i] = { x: mx * Math.cos(giro * RAD), y, z: mx * Math.sin(giro * RAD), visibility: 0.9 }
  }
  w(PUNTO.HOMBRO_IZQ, 0.18, -0.5)
  w(PUNTO.HOMBRO_DER, -0.18, -0.5)
  w(PUNTO.CADERA_IZQ, 0.12, 0)
  w(PUNTO.CADERA_DER, -0.12, 0)
  return { puntos, puntosMundo: mundo ? puntosMundo : null, marcaTiempo: t, ancho: ANCHO, alto: ALTO }
}

console.log('\n--- Clasificación del torso ---')
igual('sin puntos → sin-persona', clasificarTorso(null), ESTADO_TORSO.SIN_PERSONA)
igual('arreglo incompleto → sin-persona', clasificarTorso([{ x: 0, y: 0 }]), ESTADO_TORSO.SIN_PERSONA)
igual('torso completo → null (se evalúa el giro)', clasificarTorso(crearResultado().puntos), null)
igual('caderas poco visibles → torso-incompleto',
  clasificarTorso(crearResultado({ visCadera: 0.3 }).puntos), ESTADO_TORSO.INCOMPLETO)
igual('caderas en 0,55 (< 0,6) → torso-incompleto',
  clasificarTorso(crearResultado({ visCadera: 0.55 }).puntos), ESTADO_TORSO.INCOMPLETO)
{
  const r = crearResultado()
  r.puntos[PUNTO.HOMBRO_DER] = { ...r.puntos[PUNTO.HOMBRO_DER], visibility: 0.2 }
  igual('hombro no visible → sin-persona', clasificarTorso(r.puntos), ESTADO_TORSO.SIN_PERSONA)
}

console.log('\n--- Giro (yaw) ---')
{
  const g0 = estimarGiro(crearResultado().puntos, crearResultado().puntosMundo, ANCHO, ALTO)
  cerca('de frente → 0° (3d)', g0.angulo, 0)
  igual('de frente usa método 3d', g0.metodo, '3d')
  const r45 = crearResultado({ giro: 45 })
  cerca('girado 45° → 45°', estimarGiro(r45.puntos, r45.puntosMundo, ANCHO, ALTO).angulo, 45, 1e-6)
  // De espaldas: la imagen invierte izquierda/derecha.
  const espalda = crearResultado({ giro: 180 })
  const ge = estimarGiro(espalda.puntos, espalda.puntosMundo, ANCHO, ALTO)
  igual('de espaldas: orden izquierda/derecha invertido', ge.ordenCorrecto, false)
  comprobar('de espaldas → ángulo cercano a 180°', ge.angulo > 170, `angulo=${ge.angulo}`)
  const sinMundo = crearResultado({ mundo: false })
  const g2d = estimarGiro(sinMundo.puntos, null, ANCHO, ALTO)
  igual('sin puntosMundo usa respaldo 2d', g2d.metodo, '2d')
  comprobar('respaldo 2d de frente → ángulo bajo', g2d.angulo < CONFIG_TORSO.anguloEntrada, `angulo=${g2d.angulo}`)
  const r60 = crearResultado({ giro: 60, mundo: false })
  comprobar('respaldo 2d girado 60° → ángulo alto', estimarGiro(r60.puntos, null, ANCHO, ALTO).angulo > CONFIG_TORSO.anguloSalida)
}

console.log('\n--- Histéresis y confirmación ---')
{
  const ev = crearEvaluadorOrientacion()
  let s
  for (let i = 0; i < 4; i += 1) s = ev.evaluar(null, 10)
  igual('4 cuadros de frente no bastan', s.estado, ESTADO_TORSO.SIN_PERSONA)
  s = ev.evaluar(null, 10)
  igual('al 5.º cuadro se confirma frontal', s.estado, ESTADO_TORSO.FRONTAL)
  for (let i = 0; i < 10; i += 1) s = ev.evaluar(null, 30)
  igual('30° estando frontal → se mantiene (salida en 35°)', s.estado, ESTADO_TORSO.FRONTAL)
  s = ev.evaluar(null, 50)
  igual('un solo cuadro girado no cambia el estado', s.estado, ESTADO_TORSO.FRONTAL)
  s = ev.evaluar(null, 10)
  for (let i = 0; i < 5; i += 1) s = ev.evaluar(null, 40)
  igual('5 cuadros a 40° → no-frontal', s.estado, ESTADO_TORSO.NO_FRONTAL)
  for (let i = 0; i < 10; i += 1) s = ev.evaluar(null, 30)
  igual('30° estando no-frontal → se mantiene (entrada en 25°)', s.estado, ESTADO_TORSO.NO_FRONTAL)
  for (let i = 0; i < 5; i += 1) s = ev.evaluar(ESTADO_TORSO.INCOMPLETO, null)
  igual('5 cuadros sin caderas → torso-incompleto', s.estado, ESTADO_TORSO.INCOMPLETO)
}

console.log('\n--- Medidas ---')
{
  const px = {
    hombroIzq: { x: 420, y: 140 }, hombroDer: { x: 220, y: 140 },
    caderaIzq: { x: 390, y: 340 }, caderaDer: { x: 250, y: 340 },
  }
  const m = calcularMedidas(px, ANCHO, ALTO)
  cerca('ancho de hombros = 200/480', m.dimensiones.anchoHombros, 200 / 480)
  cerca('ancho de caderas = 140/480', m.dimensiones.anchoCaderas, 140 / 480)
  cerca('largo del torso = 200/480', m.dimensiones.largoTorso, 200 / 480)
  cerca('proporción hombros/torso = 1', m.dimensiones.proporcionHombrosTorso, 1)
  cerca('proporción caderas/torso = 0,7', m.dimensiones.proporcionCaderasTorso, 0.7)
  cerca('centro de hombros x normalizado', m.posicion.centroHombros.x, 0.5)
  cerca('centro de hombros y normalizado', m.posicion.centroHombros.y, 140 / 480)
  cerca('centro del torso y normalizado', m.posicion.centroTorso.y, 240 / 480)
  cerca('hombros nivelados → inclinación 0°', m.inclinacion.hombros, 0)
  cerca('torso erguido → inclinación 0°', m.inclinacion.torso, 0)

  // Corrección de aspecto: una distancia diagonal se mide en píxeles, no
  // en coordenadas 0–1 (640 ≠ 480).
  const diag = calcularMedidas({
    hombroIzq: { x: 400, y: 300 }, hombroDer: { x: 100, y: 0 },
    caderaIzq: { x: 400, y: 300 }, caderaDer: { x: 100, y: 0 },
  }, ANCHO, ALTO)
  cerca('distancia diagonal en píxeles (300√2 / 480)', diag.dimensiones.anchoHombros, (300 * Math.SQRT2) / 480)
  cerca('línea a 45° → inclinación 45°', diag.inclinacion.hombros, 45)

  const inclinado = calcularMedidas({
    hombroIzq: { x: 420, y: 160 }, hombroDer: { x: 220, y: 140 },
    caderaIzq: { x: 390, y: 340 }, caderaDer: { x: 250, y: 340 },
  }, ANCHO, ALTO)
  cerca('hombro izquierdo más bajo → inclinación positiva', inclinado.inclinacion.hombros, Math.atan2(20, 200) / RAD)

  const grande = calcularMedidas({
    hombroIzq: { x: 520, y: 40 }, hombroDer: { x: 120, y: 40 },
    caderaIzq: { x: 460, y: 440 }, caderaDer: { x: 180, y: 440 },
  }, ANCHO, ALTO)
  cerca('proporciones invariantes a la escala (cuerpo al doble)',
    grande.dimensiones.proporcionHombrosTorso, m.dimensiones.proporcionHombrosTorso)
  cerca('dimensión normalizada se duplica al doble de escala',
    grande.dimensiones.anchoHombros, 2 * m.dimensiones.anchoHombros)
}

console.log('\n--- Suavizado (One Euro) ---')
{
  const f = crearFiltroUnEuro()
  let v
  for (let i = 0; i < 30; i += 1) v = f.filtrar(100, i * 33)
  cerca('entrada constante → salida constante', v, 100)
  v = f.filtrar(200, 30 * 33)
  comprobar('un salto no se refleja completo en un cuadro', v > 100 && v < 200, `v=${v}`)
  for (let i = 31; i < 60; i += 1) v = f.filtrar(200, i * 33)
  comprobar('converge al valor nuevo en ~1 s', Math.abs(v - 200) < 1, `v=${v}`)
  const repetido = f.filtrar(200, 59 * 33)
  comprobar('marca de tiempo repetida no produce NaN', Number.isFinite(repetido), `v=${repetido}`)
  f.reiniciar()
  igual('tras reiniciar, el primer valor pasa tal cual', f.filtrar(500, 0), 500)

  // Ruido en reposo: la salida tiembla menos que la entrada.
  const g = crearFiltroUnEuro()
  let maxEntrada = 0
  let maxSalida = 0
  for (let i = 0; i < 300; i += 1) {
    const ruido = (i % 2 === 0 ? 1 : -1) * 3
    const s = g.filtrar(300 + ruido, i * 33)
    if (i > 30) {
      maxEntrada = Math.max(maxEntrada, Math.abs(ruido))
      maxSalida = Math.max(maxSalida, Math.abs(s - 300))
    }
  }
  comprobar('reduce el temblor en reposo', maxSalida < maxEntrada / 2, `entrada ±${maxEntrada}, salida ±${maxSalida.toFixed(2)}`)
}

console.log('\n--- Procesador completo (por cuadro) ---')
{
  const p = crearProcesadorTorso()
  let t = 0
  let s
  const cuadro = (op = {}) => {
    t += 33
    return p.procesar(crearResultado({ ...op, t }))
  }
  s = cuadro()
  igual('primer cuadro: aún sin confirmar', s.estado, ESTADO_TORSO.SIN_PERSONA)
  igual('sin confirmar → medidas null', s.medidas, null)
  for (let i = 0; i < 4; i += 1) s = cuadro()
  igual('5 cuadros de frente → frontal', s.estado, ESTADO_TORSO.FRONTAL)
  igual('frontal → válido', s.valido, true)
  comprobar('incluye posición, dimensiones, inclinación y orientación',
    Boolean(s.medidas?.posicion && s.medidas?.dimensiones && s.medidas?.inclinacion && s.medidas?.orientacion))
  igual('orientación dentro de las medidas', s.medidas.orientacion.estado, ESTADO_TORSO.FRONTAL)
  cerca('medida correcta en el primer cuadro frontal', s.medidas.dimensiones.anchoHombros, 200 / 480)

  // Movimiento: el torso se desplaza 100 px a la derecha; las medidas lo siguen suavizadas.
  const antes = s.medidas.posicion.centroHombros.x
  s = cuadro({ dx: 100 })
  const despues1 = s.medidas.posicion.centroHombros.x
  for (let i = 0; i < 40; i += 1) s = cuadro({ dx: 100 })
  const final = s.medidas.posicion.centroHombros.x
  comprobar('tras el movimiento, el primer cuadro se mueve parcialmente',
    despues1 > antes && despues1 < (320 + 100) / ANCHO, `antes=${antes} despues=${despues1}`)
  cerca('las medidas siguen el movimiento (convergen)', final, (320 + 100) / ANCHO, 0.002)

  // Sin caderas por 1–4 cuadros: se conservan las últimas medidas.
  s = cuadro({ dx: 100, visCadera: 0.2 })
  igual('1 cuadro sin caderas: sigue frontal', s.estado, ESTADO_TORSO.FRONTAL)
  comprobar('1 cuadro sin caderas: conserva medidas', s.medidas !== null)
  for (let i = 0; i < 4; i += 1) s = cuadro({ dx: 100, visCadera: 0.2 })
  igual('5 cuadros sin caderas → torso-incompleto', s.estado, ESTADO_TORSO.INCOMPLETO)
  igual('torso incompleto invalida las medidas', s.medidas, null)
  igual('torso incompleto → no válido', s.valido, false)

  // Vuelve de frente en otra posición: el suavizado se reinició, no arrastra.
  for (let i = 0; i < 5; i += 1) s = cuadro({ dx: -100 })
  igual('vuelve a frontal', s.estado, ESTADO_TORSO.FRONTAL)
  cerca('al volver no arrastra la posición vieja', s.medidas.posicion.centroHombros.x, (320 - 100) / ANCHO, 1e-9)

  // Se gira 60°.
  for (let i = 0; i < 5; i += 1) s = cuadro({ giro: 60 })
  igual('girada 60° → no-frontal', s.estado, ESTADO_TORSO.NO_FRONTAL)
  igual('no-frontal invalida las medidas', s.medidas, null)
  comprobar('no-frontal informa el ángulo del cuadro', Math.abs(s.anguloGiro - 60) < 1e-6, `angulo=${s.anguloGiro}`)

  // De espaldas.
  for (let i = 0; i < 5; i += 1) s = cuadro({ giro: 180 })
  igual('de espaldas → no-frontal', s.estado, ESTADO_TORSO.NO_FRONTAL)

  // Sin persona.
  for (let i = 0; i < 5; i += 1) { t += 33; s = p.procesar({ puntos: null, puntosMundo: null, marcaTiempo: t, ancho: ANCHO, alto: ALTO }) }
  igual('sin persona → sin-persona', s.estado, ESTADO_TORSO.SIN_PERSONA)
  igual('resultado nulo no rompe', p.procesar(null).estado, ESTADO_TORSO.SIN_PERSONA)

  p.reiniciar()
  igual('reiniciar vuelve a sin-persona', cuadro().estado, ESTADO_TORSO.SIN_PERSONA)
}

console.log('\n--- Landmarks intactos ---')
{
  const p = crearProcesadorTorso()
  const r = crearResultado({ t: 0 })
  const copia = JSON.stringify(r)
  for (let i = 0; i < 10; i += 1) p.procesar({ ...r, marcaTiempo: i * 33 })
  igual('siguen siendo 33 landmarks', r.puntos.length, 33)
  igual('los landmarks y puntosMundo no se modifican', JSON.stringify({ ...r, marcaTiempo: 0 }), copia)
}

console.log('\n--- Rendimiento ---')
{
  const p = crearProcesadorTorso()
  const cuadros = Array.from({ length: 100 }, (_, i) => crearResultado({ giro: i % 2 ? 5 : 10, dx: i % 7 }))
  const inicio = performance.now()
  for (let i = 0; i < 10000; i += 1) p.procesar({ ...cuadros[i % 100], marcaTiempo: i * 33 })
  const ms = performance.now() - inicio
  const porCuadro = ms / 10000
  comprobar('10 000 cuadros: < 0,1 ms por cuadro', porCuadro < 0.1, `${ms.toFixed(1)} ms en total, ${(porCuadro * 1000).toFixed(1)} µs/cuadro`)
}

console.log(`\n=== RESULTADO MEDIDAS DEL TORSO: ${fallos === 0 ? 'TODO OK' : fallos + ' FALLO(S)'} ===`)
if (fallos) process.exit(1)
