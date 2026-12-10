// Pruebas de las métricas de rendimiento de MI VESTIDOR (etapa 0).
// Sin navegador: el reloj y PerformanceObserver se inyectan; el renderizador
// usa un renderer WebGL falso (como test-renderizador-camiseta.mjs).
// Se ejecutan con: node tests/test-metricas-rendimiento.mjs

import { readFileSync } from 'node:fs'
import {
  activarMetricas,
  crearColectorMetricas,
  crearContadorFps,
  crearMuestras,
  desactivarMetricas,
  metricasActivas,
  PRESUPUESTO_CUADRO_MS,
} from '../src/features/mi-vestidor/desarrollo/metricasRendimiento.js'
import { normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { crearDeformadorCamiseta } from '../src/features/mi-vestidor/utils/mallaCamiseta.js'
import { crearRenderizadorCamiseta } from '../src/features/mi-vestidor/render/renderizadorThree.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) =>
  comprobar(nombre, actual === esperado, `actual=${actual} esperado=${esperado}`)
const cerca = (nombre, actual, esperado, tol = 1e-6) =>
  comprobar(nombre, Math.abs(actual - esperado) <= tol, `actual=${actual} esperado=${esperado}`)

// Reloj manual.
const crearReloj = (t = 1000) => {
  const reloj = () => t
  reloj.avanzar = (ms) => { t += ms }
  reloj.fijar = (v) => { t = v }
  return reloj
}

// --- Búfer de muestras ---
{
  const m = crearMuestras(5)
  igual('sin datos: media null', m.estadisticas().media, null)
  for (const v of [1, 2, 3, 4, 5]) m.agregar(v)
  const e = m.estadisticas()
  cerca('media', e.media, 3)
  cerca('p95 interpolado', e.p95, 4.8)
  igual('máx', e.max, 5)
  m.agregar(100) // sobrescribe el 1
  m.agregar(NaN) // se ignora
  const e2 = m.estadisticas()
  igual('capacidad fija (n=5)', e2.n, 5)
  igual('total registradas', e2.total, 6)
  cerca('media tras rotar', e2.media, (2 + 3 + 4 + 5 + 100) / 5)
  cerca('fracción sobre 4', m.fraccionSobre(4), 2 / 5)
  m.reiniciar()
  igual('reiniciar', m.estadisticas().n, 0)
}

// --- FPS del último segundo ---
{
  const c = crearContadorFps(64)
  for (let i = 0; i < 45; i += 1) c.registrar(i * (1000 / 30)) // 1,5 s a 30 FPS
  const ahora = 44 * (1000 / 30)
  cerca('30 FPS medidos en ventana de 1 s', c.fps(ahora), 31, 1) // 30 intervalos → 31 marcas en [t-1000, t]
  igual('total', c.total, 45)
}

// --- Colector: detección, render, latencias, cuadros perdidos ---
{
  const reloj = crearReloj(1000)
  const col = crearColectorMetricas({ ahora: reloj, PerformanceObserver: undefined })
  // 30 cuadros: inferencia 20 ms (cada 10.º, 40 ms), suscriptores 5 ms,
  // render 2 ms dentro de los suscriptores. presentedFrames salta de 2 en 2
  // a partir del cuadro 20 (un cuadro de video sin analizar cada vez).
  let presentados = 100
  for (let i = 0; i < 30; i += 1) {
    reloj.fijar(1000 + i * 33.3)
    const captura = reloj() - 10 // la cámara capturó 10 ms antes del callback
    const presentacion = reloj() - 4
    const t0 = col.inicioCuadro()
    reloj.avanzar(i % 10 === 9 ? 40 : 20)
    presentados += i >= 20 ? 2 : 1
    col.cuadroDetectado(t0, { presentedFrames: presentados, captureTime: captura, presentationTime: presentacion, expectedDisplayTime: captura + 50 })
    const r0 = col.inicioRender()
    reloj.avanzar(2)
    col.prendaDibujada(r0, i % 2 === 0)
    reloj.avanzar(3)
    col.finCuadro(t0)
  }
  const s = col.instantanea()
  cerca('inferencia media', s.mediapipe.inferenciaMs.media, (27 * 20 + 3 * 40) / 30)
  igual('inferencia máx', s.mediapipe.inferenciaMs.max, 40)
  cerca('sobre presupuesto (40 > 33,3 ms)', s.mediapipe.sobrePresupuestoPct, 10)
  comprobar('presupuesto = 1 cuadro a 30 FPS', Math.abs(PRESUPUESTO_CUADRO_MS - 33.333) < 0.01)
  cerca('cuadro completo medio (inferencia + 5 ms)', s.mediapipe.cuadroCompletoMs.media, (27 * 20 + 3 * 40) / 30 + 5)
  cerca('render medio 2 ms', s.three.renderMs.media, 2)
  igual('dibujos totales', s.three.dibujos, 30)
  igual('dibujos con prenda', s.three.dibujosVisibles, 15)
  igual('cuadros sin analizar (10 saltos dobles)', s.video.perdidos, 10)
  igual('cuadros de video presentados', s.video.presentados, 1 + 19 + 20)
  cerca('captura → detección (10 + inferencia)', s.latencia.capturaDeteccionMs.media, 10 + (27 * 20 + 3 * 40) / 30)
  comprobar('captura → prenda solo en cuadros con prenda', s.latencia.capturaPrendaMs.n === 15)
  cerca('captura → video en pantalla (dato del navegador)', s.latencia.capturaPantallaVideoMs.media, 50)
  comprobar('captureTime disponible', s.latencia.captureTimeDisponible)
  igual('sin PerformanceObserver: tareas largas no disponibles', s.tareasLargas.disponible, false)
  igual('sin PerformanceObserver: cantidad null', s.tareasLargas.cantidad, null)

  col.cuadroRepetido()
  igual('cuadros repetidos', col.instantanea().mediapipe.repetidos, 1)
  col.reiniciar()
  const r = col.instantanea()
  igual('reiniciar borra inferencias', r.mediapipe.inferenciaMs.n, 0)
  igual('reiniciar borra perdidos', r.video.perdidos, null)
}

// --- Sin metadatos (navegador sin requestVideoFrameCallback) ---
{
  const reloj = crearReloj()
  const col = crearColectorMetricas({ ahora: reloj, PerformanceObserver: undefined })
  const t0 = col.inicioCuadro()
  reloj.avanzar(15)
  col.cuadroDetectado(t0, null)
  const r0 = col.inicioRender()
  col.prendaDibujada(r0, true)
  col.finCuadro(t0)
  const s = col.instantanea()
  igual('sin metadatos: perdidos no disponible', s.video.perdidos, null)
  igual('sin metadatos: captureTime no disponible', s.latencia.captureTimeDisponible, false)
  igual('sin metadatos: sin latencia captura → prenda', s.latencia.capturaPrendaMs.n, 0)
  cerca('sin metadatos: inferencia igual se mide', s.mediapipe.inferenciaMs.media, 15)
}

// --- Latencias incoherentes se descartan ---
{
  const reloj = crearReloj(1000)
  const col = crearColectorMetricas({ ahora: reloj, PerformanceObserver: undefined })
  const t0 = col.inicioCuadro()
  col.cuadroDetectado(t0, { presentedFrames: 1, captureTime: 5000, expectedDisplayTime: 5016 }) // captura en el futuro
  igual('captura posterior al cuadro: descartada', col.instantanea().latencia.capturaDeteccionMs.n, 0)
}

// --- Tareas largas con PerformanceObserver ---
{
  let observado = null
  let desconectado = false
  class ObservadorFalso {
    static supportedEntryTypes = ['longtask', 'mark']
    constructor(fn) { this.fn = fn }
    observe(op) { observado = op; ObservadorFalso.ultimo = this }
    disconnect() { desconectado = true }
  }
  const reloj = crearReloj(0)
  const col = crearColectorMetricas({ ahora: reloj, PerformanceObserver: ObservadorFalso })
  igual('observa «longtask»', observado?.type, 'longtask')
  ObservadorFalso.ultimo.fn({ getEntries: () => [{ duration: 60 }, { duration: 120 }] })
  reloj.avanzar(60000)
  const s = col.instantanea()
  igual('tareas largas: disponible', s.tareasLargas.disponible, true)
  igual('tareas largas: cantidad', s.tareasLargas.cantidad, 2)
  igual('tareas largas: total ms', s.tareasLargas.totalMs, 180)
  cerca('tareas largas: por minuto', s.tareasLargas.porMinuto, 2)
  igual('tareas largas: máx', s.tareasLargas.duracionMs.max, 120)
  col.destruir()
  comprobar('destruir desconecta el observador', desconectado)

  class SinLongtask { static supportedEntryTypes = ['mark']; observe() { throw new Error('no') } disconnect() {} }
  const col2 = crearColectorMetricas({ ahora: reloj, PerformanceObserver: SinLongtask })
  igual('navegador sin «longtask»: no disponible', col2.instantanea().tareasLargas.disponible, false)
}

// --- Activación global ---
{
  igual('apagadas por defecto', metricasActivas(), null)
  igual('fuera de desarrollo no se activan', activarMetricas(), null)
  igual('siguen apagadas', metricasActivas(), null)
  const col = activarMetricas({ forzar: true, PerformanceObserver: undefined })
  comprobar('con forzar (pruebas) se activan', col !== null && metricasActivas() === col)
  igual('activar dos veces devuelve el mismo colector', activarMetricas({ forzar: true }), col)
  desactivarMetricas()
  igual('desactivar', metricasActivas(), null)
}

// --- Renderizador: mismo resultado con y sin métricas ---
{
  const JSON_REAL = JSON.parse(
    readFileSync(new URL('../public/mi-vestidor/prendas/anclajes-camiseta-negra-clemont.json', import.meta.url), 'utf8'),
  )
  const deformador = crearDeformadorCamiseta(normalizarAnclajes(JSON_REAL))
  const lienzo = () => ({ className: '', setAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {} })
  const crearRendererFalso = () => {
    const r = {
      renders: [],
      setPixelRatio() {}, setClearColor() {}, setSize() {}, dispose() {}, forceContextLoss() {},
      render(escena) {
        const visibles = []
        escena.traverseVisible((o) => { if (o.isMesh) visibles.push(o.material.wireframe ? 'alambre' : 'malla') })
        r.renders.push(visibles.join(','))
      },
    }
    return r
  }
  const ejecutar = () => {
    const renderer = crearRendererFalso()
    const rend = crearRenderizadorCamiseta({ appendChild() {} }, deformador.topologia, deformador.posiciones, {
      crearLienzo: lienzo,
      crearRenderer: () => renderer,
    })
    const salidas = [rend.dibujar(true), rend.dibujar(false), rend.dibujar(true)]
    rend.destruir()
    return { salidas: salidas.join(','), renders: renderer.renders.join('|') }
  }
  const sin = ejecutar()
  igual('sin métricas: nada que medir', metricasActivas(), null)
  const col = activarMetricas({ forzar: true, PerformanceObserver: undefined })
  const con = ejecutar()
  igual('mismo resultado de dibujar() con métricas', con.salidas, sin.salidas)
  igual('mismas escenas dibujadas con métricas', con.renders, sin.renders)
  const s = col.instantanea()
  igual('render medido 3 veces', s.three.dibujos, 3)
  igual('2 de ellas con prenda', s.three.dibujosVisibles, 2)
  desactivarMetricas()
}

console.log(`\n=== RESULTADO MÉTRICAS DE RENDIMIENTO: ${fallos === 0 ? 'TODO OK' : fallos + ' FALLO(S)'} ===`)
if (fallos) process.exit(1)
