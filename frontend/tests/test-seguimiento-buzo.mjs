// Respuesta TEMPORAL de las mangas del buzo: retraso, error y temblor del
// puño frente a la muñeca verdadera en movimientos lentos y rápidos.
// Lógica real (seguidor de brazos + malla del buzo), sin navegador.
// Trayectorias y ruido: tests/utils/movimientoSintetico.mjs (30 FPS, 640 px).
// Se ejecutan con: node tests/test-seguimiento-buzo.mjs

import { readFileSync } from 'node:fs'
import { normalizarAnclajesBuzo } from '../src/features/mi-vestidor/utils/anclajesBuzo.js'
import { crearDeformadorBuzo, parametrosFilasManga } from '../src/features/mi-vestidor/utils/mallaBuzo.js'
import { crearSeguidorBrazosBuzo, crearFiltroBrazo } from '../src/features/mi-vestidor/utils/brazosBuzo.js'
import { CONFIG_BUZO } from '../src/features/mi-vestidor/utils/configBuzo.js'
import { CONFIG_CAMISETA } from '../src/features/mi-vestidor/utils/configCamiseta.js'
import { OPCIONES_SUAVIZADO, crearFiltroUnEuro } from '../src/features/mi-vestidor/utils/suavizado.js'
import { ESCENARIOS, cuadrosEscenario, crearRuido, metricas } from './utils/movimientoSintetico.mjs'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const ANCHO = 640
const ALTO = 480
const MOVIMIENTOS = ['ladoALado', 'subirBajar', 'doblarEstirar', 'cambioBrusco', 'arranque', 'parada']
const COLUMNAS = CONFIG_BUZO.manga.columnas + 1
const ULTIMA = parametrosFilasManga(CONFIG_BUZO.manga).length - 1
const f1 = (x) => x.toFixed(1)

function recorrer(color, cuadros) {
  const a = normalizarAnclajesBuzo(JSON.parse(readFileSync(new URL(`../public/mi-vestidor/prendas/anclajes-buzo-${color}-coach.json`, import.meta.url), 'utf8')), { invertirTexturaU: true })
  const def = crearDeformadorBuzo(a, CONFIG_BUZO)
  const seg = crearSeguidorBrazosBuzo(CONFIG_BUZO.brazos)
  const res = { izq: { verdad: [], puno: [] }, der: { verdad: [], puno: [] }, finitas: true }
  for (const c of cuadros) {
    const p = c.puntos
    const marco = def.marco({ cuadro: { ancho: ANCHO, alto: ALTO }, posicion: { hombroIzq: p[11], hombroDer: p[12], caderaIzq: p[23], caderaDer: p[24] } })
    if (!def.actualizar(marco, seg.actualizar(p, c.tMs, marco))) res.finitas = false
    for (const [lado, region, clave] of [['izq', 'mangaIzq', 'mi'], ['der', 'mangaDer', 'md']]) {
      const n = def.topologia.regiones[region].inicio + ULTIMA * COLUMNAS + Math.floor(COLUMNAS / 2)
      res[lado].verdad.push([c.verdad[clave][0] * ANCHO, c.verdad[clave][1] * ALTO])
      res[lado].puno.push([def.posiciones[3 * n], def.posiciones[3 * n + 1]])
    }
  }
  return res
}

// ===========================================================================
console.log('\n--- 1. El puño acompaña a la muñeca durante TODO el recorrido ---')
// ===========================================================================
// Umbrales: a 30 FPS la muñeca avanza hasta ~26 px por cuadro en estos
// movimientos. Antes de esta ronda (suavizado general) el P95 era ~27 px.
for (const color of ['negro', 'azul-oscuro', 'blanco']) {
  for (const nombre of MOVIMIENTOS) {
    const r = recorrer(color, cuadrosEscenario(nombre))
    comprobar(`${color} · ${nombre}: posiciones finitas`, r.finitas)
    for (const lado of ['izq', 'der']) {
      const m = metricas(r[lado].verdad, r[lado].puno)
      comprobar(`${color} · ${nombre} · ${lado}: retraso ≤ 1 cuadro (33 ms)`, m.retrasoMs <= 33, `${m.retrasoMs} ms`)
      comprobar(`${color} · ${nombre} · ${lado}: error P95 del puño ≤ 8 px`, m.errorP95 <= 8, `${f1(m.errorP95)} px (medio ${f1(m.errorMedio)})`)
    }
  }
}

// ===========================================================================
console.log('\n--- 2. Estable con la persona quieta ---')
// ===========================================================================
for (const sigma of [0.0023, 0.005]) {
  const cuadros = cuadrosEscenario('quieto', { ruido: false })
  const r = crearRuido(7, sigma)
  for (const c of cuadros) for (const i of [13, 14, 15, 16]) { c.puntos[i].x += r(); c.puntos[i].y += r() }
  const sal = recorrer('negro', cuadros)
  const crudo = cuadros.map((c) => [c.puntos[15].x * ANCHO, c.puntos[15].y * ALTO])
  const m = metricas(sal.izq.verdad, sal.izq.puno.slice())
  const mc = metricas(sal.izq.verdad, crudo)
  const ruidoPx = sigma * ANCHO
  comprobar(`quieto (ruido ${f1(ruidoPx)} px): temblor del puño ≤ 25 % del de MediaPipe`, m.temblor <= 0.25 * mc.temblor, `puño ${m.temblor.toFixed(2)} px · MediaPipe ${mc.temblor.toFixed(2)} px`)
}

// ===========================================================================
console.log('\n--- 3. Suavizado adaptativo frente al general ---')
// ===========================================================================
{
  // El filtro de los brazos del buzo mejora al general en movimiento Y en
  // reposo (mismos datos). El general (torso, camiseta) no se modifica.
  const comparar = (nombre) => {
    const cs = cuadrosEscenario(nombre)
    const v = cs.map((c) => [c.verdad.mi[0] * ANCHO, c.verdad.mi[1] * ALTO])
    const fb = crearFiltroBrazo(CONFIG_BUZO.brazos.suavizado)
    const fx = crearFiltroUnEuro()
    const fy = crearFiltroUnEuro()
    const nuevo = cs.map((c) => { const q = fb.filtrar(c.puntos[15].x * ANCHO, c.puntos[15].y * ALTO, c.tMs, ANCHO); return [q.x, q.y] })
    const general = cs.map((c) => [fx.filtrar(c.puntos[15].x * ANCHO, c.tMs), fy.filtrar(c.puntos[15].y * ALTO, c.tMs)])
    return { nuevo: metricas(v, nuevo), general: metricas(v, general) }
  }
  for (const nombre of ['ladoALado', 'cambioBrusco', 'arranque']) {
    const { nuevo, general } = comparar(nombre)
    comprobar(`${nombre}: el error P95 baja al menos a la mitad`, nuevo.errorP95 <= 0.5 * general.errorP95, `${f1(general.errorP95)} → ${f1(nuevo.errorP95)} px`)
  }
  const q = comparar('quieto')
  comprobar('quieto: el temblor no aumenta', q.nuevo.temblor <= q.general.temblor, `${q.general.temblor.toFixed(2)} → ${q.nuevo.temblor.toFixed(2)} px`)
  comprobar('el suavizado general sigue igual (torso y camiseta)', OPCIONES_SUAVIZADO.minCorte === 1.2 && OPCIONES_SUAVIZADO.beta === 0.02 && OPCIONES_SUAVIZADO.corteDerivada === 1)
  comprobar('la camiseta no usa el suavizado del buzo', CONFIG_CAMISETA.brazos.suavizado === undefined)
  // Escala con la resolución: mismo comportamiento en un cuadro de 1280 px.
  const cs = cuadrosEscenario('ladoALado')
  const v = cs.map((c) => [c.verdad.mi[0] * 1280, c.verdad.mi[1] * 960])
  const fb = crearFiltroBrazo(CONFIG_BUZO.brazos.suavizado)
  const s = cs.map((c) => { const p = fb.filtrar(c.puntos[15].x * 1280, c.puntos[15].y * 960, c.tMs, 1280); return [p.x / 2, p.y / 2] })
  const m = metricas(v.map(([x, y]) => [x / 2, y / 2]), s)
  comprobar('cuadro de 1280 px: misma respuesta (P95 ≤ 8 px a escala 640)', m.errorP95 <= 8, `${f1(m.errorP95)} px`)
}

// ===========================================================================
console.log('\n--- 4. Pérdida breve de la muñeca en pleno movimiento ---')
// ===========================================================================
{
  // MediaPipe baja la visibilidad de la muñeca al moverla rápido (desenfoque):
  // 2 cuadros invisibles de cada 15. La manga no se congela.
  const cuadros = cuadrosEscenario('ladoALado')
  cuadros.forEach((c, i) => { if (i % 15 >= 13) { c.puntos[15].visibility = 0.2; c.puntos[16].visibility = 0.2 } })
  const r = recorrer('negro', cuadros)
  const perdidos = cuadros.map((_, i) => i).filter((i) => i % 15 >= 13 && i > 15)
  const error = perdidos.map((i) => Math.hypot(r.izq.puno[i][0] - r.izq.verdad[i][0], r.izq.puno[i][1] - r.izq.verdad[i][1]))
  const congelado = perdidos.map((i) => Math.hypot(r.izq.verdad[i - (i % 15 - 12)][0] - r.izq.verdad[i][0], r.izq.verdad[i - (i % 15 - 12)][1] - r.izq.verdad[i][1]))
  const medio = (a) => a.reduce((x, y) => x + y, 0) / a.length
  comprobar('durante la pérdida el puño sigue más cerca de la muñeca que si se congelara', medio(error) < 0.75 * medio(congelado), `${f1(medio(error))} px frente a ${f1(medio(congelado))} px congelado`)
  comprobar('posiciones finitas con pérdidas', r.finitas)

  // Caso desfavorable: la muñeca se pierde justo cuando la mano se detiene
  // (parada en t = 0,4 s, cuadro 12). La extrapolación se apaga: el puño no
  // se pasa más de lo que avanzaba la mano en ~1 cuadro.
  const parada = cuadrosEscenario('parada')
  parada.forEach((c, i) => { if (i >= 11 && i <= 13) { c.puntos[15].visibility = 0.2; c.puntos[16].visibility = 0.2 } })
  const rp = recorrer('negro', parada)
  const pasado = Math.max(...[11, 12, 13, 14, 15, 16, 17, 18].map((i) => Math.hypot(rp.izq.puno[i][0] - rp.izq.verdad[i][0], rp.izq.puno[i][1] - rp.izq.verdad[i][1])))
  const paso = Math.hypot(rp.izq.verdad[11][0] - rp.izq.verdad[10][0], rp.izq.verdad[11][1] - rp.izq.verdad[10][1])
  comprobar('pérdida justo al detenerse: el puño no se pasa de largo', pasado <= 1.5 * paso + 3, `máx ${f1(pasado)} px (la mano avanzaba ${f1(paso)} px/cuadro)`)
  const final = rp.izq.puno.at(-1)
  comprobar('tras detenerse vuelve a la muñeca (≤ 2 px)', Math.hypot(final[0] - rp.izq.verdad.at(-1)[0], final[1] - rp.izq.verdad.at(-1)[1]) <= 2)
}

if (fallos === 0) console.log('\n=== RESULTADO SEGUIMIENTO BUZO: TODO OK ===')
else console.log(`\n=== RESULTADO SEGUIMIENTO BUZO: ${fallos} FALLO(S) ===`)
process.exit(fallos ? 1 : 0)
