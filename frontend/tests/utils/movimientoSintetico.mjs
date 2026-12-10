// Trayectorias SINTÉTICAS de brazos para medir la respuesta temporal de la
// manga del buzo (pruebas en Node y en el navegador). Sin dependencias.
//
// Cada escenario es una función t (s) → { ci, cd, mi, md } en coordenadas
// normalizadas del cuadro (sin espejo), con hombros y caderas fijos.
// Se añade ruido gaussiano determinista (semilla fija) como el temblor de
// MediaPipe Pose: ~1,5 px en un cuadro de 640 px (σ = 0,0023).

export const TORSO = { hi: [0.6, 0.3], hd: [0.4, 0.3], ci: [0.57, 0.72], cd: [0.43, 0.72] }
export const FPS = 30

const PI = Math.PI
const mezclar = (a, b, t) => a + (b - a) * t
// Brazo con ángulos (radianes, 0 = hacia abajo, + hacia fuera) y flexión.
function brazo(lado, abduccion, flexion, largoBrazo = 0.2, largoAntebrazo = 0.18, aspecto = 4 / 3) {
  const h = lado === 'izq' ? TORSO.hi : TORSO.hd
  const s = lado === 'izq' ? 1 : -1
  const dir = (a) => [s * Math.sin(a) / aspecto, Math.cos(a)]
  const d1 = dir(abduccion)
  const codo = [h[0] + d1[0] * largoBrazo, h[1] + d1[1] * largoBrazo]
  const d2 = dir(abduccion - flexion)
  const muneca = [codo[0] + d2[0] * largoAntebrazo, codo[1] + d2[1] * largoAntebrazo]
  return { codo, muneca }
}
const pose = (abdI, flexI, abdD = abdI, flexD = flexI) => {
  const i = brazo('izq', abdI, flexI)
  const d = brazo('der', abdD, flexD)
  return { ci: i.codo, mi: i.muneca, cd: d.codo, md: d.muneca }
}
const rad = (g) => (g * PI) / 180

// Escenarios pedidos: lado a lado, subir/bajar, doblar/estirar, cambio
// brusco, de quieto a rápido, detenerse tras un movimiento rápido.
export const ESCENARIOS = {
  // Manos de un lado a otro (antebrazos barren ±55° a 1,5 Hz).
  ladoALado: { duracion: 3, pose: (t) => pose(rad(20), rad(90 + 55 * Math.sin(2 * PI * 1.5 * t))) },
  // Subir y bajar los brazos rápido (abducción 15° ↔ 150°, 1 Hz).
  subirBajar: { duracion: 3, pose: (t) => pose(rad(mezclar(15, 150, (1 - Math.cos(2 * PI * 1 * t)) / 2)), rad(10)) },
  // Doblar y estirar los codos (0° ↔ 130°, 1,2 Hz).
  doblarEstirar: { duracion: 3, pose: (t) => pose(rad(15), rad(mezclar(0, 130, (1 - Math.cos(2 * PI * 1.2 * t)) / 2))) },
  // Cambio brusco de dirección: velocidad constante que se invierte cada 0,5 s.
  cambioBrusco: { duracion: 3, pose: (t) => { const f = (t % 1) < 0.5 ? (t % 1) / 0.5 : 1 - ((t % 1) - 0.5) / 0.5; return pose(rad(mezclar(20, 100, f)), rad(20)) } },
  // Quieto 1 s y de golpe rápido (abducción 15° → 120° en 0,25 s) y quieto.
  arranque: { duracion: 2.5, pose: (t) => { const f = Math.min(1, Math.max(0, (t - 1) / 0.25)); return pose(rad(mezclar(15, 120, f)), rad(mezclar(10, 80, f))) } },
  // Movimiento rápido y parada en seco (para ver si se pasa o tiembla).
  parada: { duracion: 2.5, pose: (t) => { const f = Math.min(1, t / 0.4); return pose(rad(mezclar(100, 20, f)), rad(mezclar(120, 10, f))) } },
  // Quieto (temblor en reposo).
  quieto: { duracion: 3, pose: () => pose(rad(20), rad(30)) },
}

// Normal estándar con semilla (mulberry32 + Box-Muller): determinista.
export function crearRuido(semilla = 1234, sigma = 0.0023) {
  let s = semilla >>> 0
  const uniforme = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return () => {
    const u = Math.max(1e-12, uniforme())
    return sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * uniforme())
  }
}

/** Cuadros del escenario: [{ tMs, verdad: {ci,...}, puntos (33, con ruido) }]. */
export function cuadrosEscenario(nombre, { ruido = true, semilla = 1234 } = {}) {
  const esc = ESCENARIOS[nombre]
  const r = crearRuido(semilla)
  const n = Math.round(esc.duracion * FPS)
  const cuadros = []
  for (let i = 0; i < n; i += 1) {
    const t = i / FPS
    const verdad = esc.pose(t)
    const v = ([x, y]) => ({ x: x + (ruido ? r() : 0), y: y + (ruido ? r() : 0), z: 0, visibility: 0.95 })
    const puntos = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }))
    puntos[11] = { x: TORSO.hi[0], y: TORSO.hi[1], z: 0, visibility: 0.99 }
    puntos[12] = { x: TORSO.hd[0], y: TORSO.hd[1], z: 0, visibility: 0.99 }
    puntos[23] = { x: TORSO.ci[0], y: TORSO.ci[1], z: 0, visibility: 0.99 }
    puntos[24] = { x: TORSO.cd[0], y: TORSO.cd[1], z: 0, visibility: 0.99 }
    puntos[13] = v(verdad.ci); puntos[14] = v(verdad.cd); puntos[15] = v(verdad.mi); puntos[16] = v(verdad.md)
    cuadros.push({ tMs: 1000 + Math.round((1000 * i) / FPS), verdad, puntos })
  }
  return cuadros
}

/**
 * Métricas de seguimiento a partir de pares (verdad, salida) en px:
 * - errorMedio / errorP95 (px) durante el escenario;
 * - retrasoMs: desfase que mejor alinea la salida con la verdad (0 … 300 ms);
 * - temblor: desplazamiento RMS cuadro a cuadro (px) de la salida.
 */
export function metricas(verdad, salida, fps = FPS) {
  const n = verdad.length
  const err = verdad.map((v, i) => Math.hypot(salida[i][0] - v[0], salida[i][1] - v[1])).sort((a, b) => a - b)
  let mejor = { k: 0, e: Infinity }
  for (let k = 0; k <= Math.round(0.3 * fps); k += 1) {
    let e = 0
    for (let i = k; i < n; i += 1) e += Math.hypot(salida[i][0] - verdad[i - k][0], salida[i][1] - verdad[i - k][1]) ** 2
    e /= n - k
    if (e < mejor.e) mejor = { k, e }
  }
  let tr = 0
  for (let i = 1; i < n; i += 1) tr += Math.hypot(salida[i][0] - salida[i - 1][0], salida[i][1] - salida[i - 1][1]) ** 2
  return {
    errorMedio: err.reduce((a, b) => a + b, 0) / n,
    errorP95: err[Math.floor(0.95 * (n - 1))],
    retrasoMs: Math.round((mejor.k * 1000) / fps),
    temblor: Math.sqrt(tr / (n - 1)),
  }
}
