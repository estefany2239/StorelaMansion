// Pruebas de la propuesta automática de puntos de ajuste (etapa E2).
// Se ejecutan con: node tests/test-propuesta-puntos.mjs
//
// 1. Camisetas SINTÉTICAS dibujadas aquí, con la posición exacta de cada
//    punto conocida de antemano: fotos adecuadas e inadecuadas.
// 2. Las fotos REALES de las camisetas negra y rosada, comparadas con sus
//    anclajes medidos a mano. Se decodifican con Python + Pillow (lo mismo
//    que usa scripts/mi-vestidor/generar-frente-prendas.py); si no están
//    disponibles, ese bloque se informa como OMITIDO.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { proponerPuntosCamiseta, CONFIANZA } from '../src/features/mi-vestidor/tipos/camiseta/proponerPuntos.js'
import { proponerPuntosPrenda, tiposConDeteccion } from '../src/features/mi-vestidor/procesado/proponerPuntos.js'
import { extraerSilueta, validarImagenRGBA } from '../src/features/mi-vestidor/procesado/silueta.js'
import { TIPO_CAMISETA } from '../src/features/mi-vestidor/tipos/camiseta/definicion.js'
import { escribirPuntosAjuste, leerPuntosAjuste } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { PRENDAS_VIRTUALES } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'

let fallos = 0
let omitidas = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) => comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const distancia = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
const IDS = TIPO_CAMISETA.puntos.map((p) => p.id)

// ------------------------------------------------------------ dibujo sintético
// Camiseta de referencia en una foto de 1024 × 787 (lados de la IMAGEN). Las
// esquinas del polígono son exactamente los puntos de ajuste esperados.
const REF = {
  cuelloIzq: [399, 38], cuelloDer: [627, 38],
  hombroIzq: [183, 162], puntaIzq: [9, 400], punoBajoIzq: [171, 514], axilaIzq: [222, 400], bajoIzq: [246, 721],
  centroBajo: [512, 745], cuelloFrente: 125,
}
const espejo = ([x, y]) => [1024 - x, y]
function contornoCamiseta({ sinHuecoIzq = false, sinHuecoDer = false, puntaDer = null } = {}) {
  const izq = sinHuecoIzq
    ? [REF.cuelloIzq, REF.hombroIzq, REF.puntaIzq, REF.punoBajoIzq, REF.bajoIzq]
    : [REF.cuelloIzq, REF.hombroIzq, REF.puntaIzq, REF.punoBajoIzq, REF.axilaIzq, REF.bajoIzq]
  const derBase = sinHuecoDer
    ? [REF.bajoIzq, REF.punoBajoIzq, REF.puntaIzq, REF.hombroIzq, REF.cuelloIzq]
    : [REF.bajoIzq, REF.axilaIzq, REF.punoBajoIzq, REF.puntaIzq, REF.hombroIzq, REF.cuelloIzq]
  const der = derBase.map(espejo)
  if (puntaDer) der[derBase.indexOf(REF.puntaIzq)] = puntaDer
  return [...izq, REF.centroBajo, ...der]
}
const dentro = (x, y, poligono) => {
  let si = false
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [xi, yi] = poligono[i], [xj, yj] = poligono[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si
  }
  return si
}
/**
 * Dibuja una foto sintética.
 * fondo: "transparente" | "liso" | "ruido"; escala: tamaño respecto a 1024 × 787;
 * desplazar: [dx, dy] en px de referencia; cuello: dibuja el interior oscuro del cuello.
 */
function dibujar({ fondo = 'transparente', escala = 1, desplazar = [0, 0], cuello = true, poligono = contornoCamiseta(), extra = null } = {}) {
  const width = Math.round(1024 * escala), height = Math.round(787 * escala)
  const data = new Uint8ClampedArray(width * height * 4)
  let semilla = 7
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647
  // Interior del cuello en U (parábola), como un cuello real.
  const interiorCuello = Array.from({ length: 25 }, (_, i) => {
    const t = -1 + i / 12
    return [512 + 92 * t, 40 + (REF.cuelloFrente - 40) * (1 - t * t)]
  })
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const rx = (x + 0.5) / escala - desplazar[0], ry = (y + 0.5) / escala - desplazar[1]
      const i = (y * width + x) * 4
      let color = null
      if (dentro(rx, ry, poligono)) color = cuello && dentro(rx, ry, interiorCuello) ? [35, 35, 38] : [120, 122, 128]
      else if (extra && dentro(rx, ry, extra)) color = [90, 60, 60]
      if (color) { data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2]; data[i + 3] = 255 }
      else if (fondo === 'liso') { data[i] = 245; data[i + 1] = 244; data[i + 2] = 240; data[i + 3] = 255 }
      else if (fondo === 'ruido') { data[i] = azar() * 255; data[i + 1] = azar() * 255; data[i + 2] = azar() * 255; data[i + 3] = 255 }
    }
  }
  return { width, height, data }
}
const uv = ([x, y], desplazar = [0, 0]) => ({ x: (x + desplazar[0]) / 1024, y: (y + desplazar[1]) / 787 })
const ESPERADOS = {
  limiteSuperior: { x: 0.5, y: 38 / 787 },
  cuelloCentro: { x: 0.5, y: REF.cuelloFrente / 787 },
  hombroIzquierdo: uv(REF.hombroIzq), hombroDerecho: uv(espejo(REF.hombroIzq)),
  axilaIzquierda: uv(REF.axilaIzq), axilaDerecha: uv(espejo(REF.axilaIzq)),
  punoIzquierdoSuperior: uv(REF.puntaIzq), punoDerechoSuperior: uv(espejo(REF.puntaIzq)),
  punoIzquierdoInferior: uv(REF.punoBajoIzq), punoDerechoInferior: uv(espejo(REF.punoBajoIzq)),
  dobladilloIzquierdo: uv(REF.bajoIzq), dobladilloDerecho: uv(espejo(REF.bajoIzq)),
  limiteInferior: { x: 0.5, y: REF.centroBajo[1] / 787 },
}
const comprobarPuntos = (nombre, r, tolerancia, ids = IDS) => {
  for (const id of ids) {
    const p = r.puntos[id]
    comprobar(`${nombre}: ${id} a menos de ${(tolerancia * 100).toFixed(1)} %`, p && distancia(p, ESPERADOS[id]) <= tolerancia,
      p ? `(${p.x}, ${p.y}) esperado (${ESPERADOS[id].x.toFixed(4)}, ${ESPERADOS[id].y.toFixed(4)})` : 'null')
  }
}
const comprobarFormato = (nombre, r) => {
  for (const id of IDS) {
    const p = r.puntos[id]
    if (!p) continue
    comprobar(`${nombre}: ${id} en UV 0..1 con 4 decimales`, p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && Math.abs(p.x * 1e4 - Math.round(p.x * 1e4)) < 1e-6 && Math.abs(p.y * 1e4 - Math.round(p.y * 1e4)) < 1e-6)
    comprobar(`${nombre}: ${id} con confianza y motivo`, Object.values(CONFIANZA).includes(p.confianza) && typeof p.motivo === 'string' && p.motivo.length > 0)
  }
  igual(`${nombre}: siempre requiere revisión humana`, r.requiereRevisionHumana, true)
  comprobar(`${nombre}: cada punto que falta tiene motivo`, r.noDetectados.every((id) => typeof r.motivos[id] === 'string'))
}
const codigos = (r) => r.calidad.problemas.map((p) => p.codigo)

// ------------------------------------------------------------ fotos adecuadas
{
  const r = proponerPuntosCamiseta(dibujar())
  comprobarFormato('ideal', r)
  comprobarPuntos('ideal', r, 0.006)
  comprobar('ideal: no es «no apta»', r.calidad.nivel !== 'no-apta', r.calidad.nivel)
  igual('ideal: sin puntos por revisar', r.revisar.length, 0)
  igual('ideal: sin puntos sin detectar', r.noDetectados.length, 0)
  igual('ideal: hombro con confianza alta', r.puntos.hombroIzquierdo.confianza, 'alta')
  igual('ideal: axila con confianza alta', r.puntos.axilaIzquierda.confianza, 'alta')
  igual('ideal: centro del cuello como máximo «media»', r.puntos.cuelloCentro.confianza, 'media')
  comprobar('ideal: anclajes v1 válidos para MI VESTIDOR', r.anclajes !== null && (() => { try { normalizarAnclajes(r.anclajes); return true } catch { return false } })())
  igual('ideal: anclajes sin bloque «frente» (no es parte de E2)', r.anclajes.frente, undefined)
  const puntosLeidos = leerPuntosAjuste(TIPO_CAMISETA, r.anclajes)
  comprobar('ideal: los anclajes contienen los mismos puntos', IDS.every((id) => distancia(puntosLeidos[id], r.puntos[id]) < 1e-9))
  comprobar('ideal: raíz de manga = hombro y axila', r.anclajes.mangas.izquierda.raizSuperior.x === r.puntos.hombroIzquierdo.x && r.anclajes.mangas.derecha.raizInferior.y === r.puntos.axilaDerecha.y)
  igual('dispatcher: mismo resultado por tipo', JSON.stringify(proponerPuntosPrenda('camiseta', dibujar())), JSON.stringify(r))
}
{
  const r = proponerPuntosCamiseta(dibujar({ fondo: 'liso' }))
  igual('fondo liso: se analiza por color', extraerSilueta(dibujar({ fondo: 'liso' })).modo, 'color')
  comprobarPuntos('fondo liso', r, 0.006)
  comprobar('fondo liso: anclajes válidos', r.anclajes !== null)
}
{
  const r = proponerPuntosCamiseta(dibujar({ escala: 0.4 }))
  comprobarPuntos('foto pequeña (410 px)', r, 0.012)
  comprobar('foto pequeña: aviso de resolución', codigos(r).includes('resolucion-baja'))
  comprobar('foto pequeña: aún utilizable', r.calidad.nivel !== 'no-apta')
}
{
  const r = proponerPuntosCamiseta(dibujar({ escala: 1.5 }))
  comprobarPuntos('foto grande (1536 px)', r, 0.006)
}
{
  const desplazar = [40, 10]
  const r = proponerPuntosCamiseta(dibujar({ desplazar, poligono: contornoCamiseta() }))
  comprobar('prenda descentrada: hombro izquierdo se mueve con ella', distancia(r.puntos.hombroIzquierdo, uv(REF.hombroIzq, desplazar)) <= 0.006)
  igual('prenda descentrada: puntos centrales siguen en x = 0,5 (formato v1)', r.puntos.cuelloCentro.x, 0.5)
}

// ---------------------------------------------------------- fotos inadecuadas
{
  const r = proponerPuntosCamiseta(dibujar({ escala: 0.25 }))
  igual('demasiado pequeña: no apta', r.calidad.nivel, 'no-apta')
  comprobar('demasiado pequeña: motivo', codigos(r).includes('resolucion-insuficiente'))
  igual('demasiado pequeña: ningún punto inventado', r.noDetectados.length, 13)
  igual('demasiado pequeña: sin anclajes', r.anclajes, null)
  comprobarFormato('demasiado pequeña', r)
}
{
  const r = proponerPuntosCamiseta(dibujar({ fondo: 'ruido' }))
  igual('fondo con ruido: no apta', r.calidad.nivel, 'no-apta')
  comprobar('fondo con ruido: motivo', codigos(r).includes('fondo-no-uniforme'))
  igual('fondo con ruido: ningún punto inventado', Object.values(r.puntos).filter(Boolean).length, 0)
}
{
  const r = proponerPuntosCamiseta(dibujar({ desplazar: [-40, 0] }))
  igual('manga cortada por el borde: no apta', r.calidad.nivel, 'no-apta')
  comprobar('manga cortada: motivo', codigos(r).includes('prenda-cortada'))
  igual('manga cortada: sin anclajes', r.anclajes, null)
}
{
  const vacia = { width: 600, height: 460, data: new Uint8ClampedArray(600 * 460 * 4) }
  const r = proponerPuntosCamiseta(vacia)
  igual('foto vacía: no apta', r.calidad.nivel, 'no-apta')
  comprobar('foto vacía: sin prenda', codigos(r).includes('sin-prenda'))
}
{
  const rectangulo = [[300, 100], [724, 100], [724, 700], [300, 700]]
  const r = proponerPuntosCamiseta(dibujar({ poligono: rectangulo, cuello: false }))
  igual('rectángulo (sin mangas): no apto', r.calidad.nivel, 'no-apta')
  comprobar('rectángulo: motivo «sin mangas»', codigos(r).includes('sin-mangas'))
  igual('rectángulo: sin anclajes', r.anclajes, null)
}
{
  const r = proponerPuntosCamiseta(dibujar({ poligono: contornoCamiseta({ sinHuecoIzq: true, sinHuecoDer: true }) }))
  for (const id of ['axilaIzquierda', 'axilaDerecha', 'punoIzquierdoInferior', 'punoDerechoInferior']) {
    igual(`mangas pegadas al cuerpo: ${id} no se inventa`, r.puntos[id], null)
    comprobar(`mangas pegadas: ${id} en «revisar»`, r.revisar.includes(id))
  }
  comprobar('mangas pegadas: motivo de la axila', /no se separa/.test(r.motivos.axilaIzquierda))
  igual('mangas pegadas: sin anclajes (faltan puntos)', r.anclajes, null)
  comprobarPuntos('mangas pegadas: hombros y límites siguen', r, 0.006, ['hombroIzquierdo', 'hombroDerecho', 'limiteSuperior', 'limiteInferior'])
  comprobarFormato('mangas pegadas', r)
}
{
  const r = proponerPuntosCamiseta(dibujar({ poligono: contornoCamiseta({ sinHuecoDer: true }) }))
  const p = r.puntos.axilaDerecha
  comprobar('una manga pegada: axila derecha en espejo de la izquierda', p && p.origen === 'simetria' && p.confianza === 'baja' && Math.abs(p.x - (1 - r.puntos.axilaIzquierda.x)) < 0.002)
  comprobar('una manga pegada: axila derecha en «revisar»', r.revisar.includes('axilaDerecha'))
  igual('una manga pegada: la izquierda sigue siendo medida', r.puntos.axilaIzquierda.origen, 'silueta')
}
{
  const r = proponerPuntosCamiseta(dibujar({ cuello: false }))
  igual('cuello sin contraste: centro del cuello no se inventa', r.puntos.cuelloCentro, null)
  comprobar('cuello sin contraste: motivo', /contraste/.test(r.motivos.cuelloCentro))
  comprobarPuntos('cuello sin contraste: el resto sigue', r, 0.006, IDS.filter((id) => id !== 'cuelloCentro'))
  igual('cuello sin contraste: sin anclajes completos', r.anclajes, null)
}
{
  const r = proponerPuntosCamiseta(dibujar({ poligono: contornoCamiseta({ puntaDer: [1024 - 9, 470] }) }))
  igual('manga derecha caída: la confianza de la punta izquierda baja un nivel (alta → media)', r.puntos.punoIzquierdoSuperior.confianza, 'media')
  comprobar('manga derecha caída: el motivo menciona la diferencia entre lados', /no coinciden/.test(r.puntos.punoDerechoSuperior.motivo))
}
{
  const r = proponerPuntosCamiseta(dibujar({ extra: [[860, 560], [1015, 560], [1015, 780], [860, 780]] }))
  comprobar('segundo objeto en la foto: aviso', codigos(r).includes('varias-piezas'))
}
{
  let lanzo = false
  try { validarImagenRGBA({ width: 10, height: 10, data: new Uint8ClampedArray(12) }) } catch (e) { lanzo = e instanceof TypeError }
  comprobar('datos RGBA mal formados: TypeError', lanzo)
  lanzo = false
  try { proponerPuntosPrenda('buzo', dibujar()) } catch { lanzo = true }
  comprobar('tipo sin registrar: error', lanzo)
  igual('tipos con detección', tiposConDeteccion().join(','), 'camiseta')
}

// ------------------------------------------- formato: ida y vuelta con los reales
for (const prenda of PRENDAS_VIRTUALES) {
  const original = JSON.parse(readFileSync(new URL(`../public${prenda.anclajes}`, import.meta.url), 'utf8'))
  const reescrito = escribirPuntosAjuste(TIPO_CAMISETA, leerPuntosAjuste(TIPO_CAMISETA, original), original)
  igual(`${prenda.id}: leer y volver a escribir los puntos no cambia el JSON`, JSON.stringify(reescrito), JSON.stringify(original))
}

// ----------------------------------------------------------- fotos reales
// Diferencia máxima con los anclajes medidos a mano (UV). Son límites de
// REGRESIÓN, no una afirmación de exactitud: los anclajes manuales siguen
// criterios propios (ver el informe de E2). Axila negra: la manual está a
// la altura del puño (aproximada), la detectada en el hueco visible.
const LIMITES = {
  negra: { limiteSuperior: 0.005, limiteInferior: 0.005, hombroIzquierdo: 0.02, hombroDerecho: 0.02, punoIzquierdoSuperior: 0.02, punoDerechoSuperior: 0.02, punoIzquierdoInferior: 0.04, punoDerechoInferior: 0.04, dobladilloIzquierdo: 0.04, dobladilloDerecho: 0.04, axilaIzquierda: 0.11, axilaDerecha: 0.11, cuelloCentro: 0.04 },
  rosada: { limiteSuperior: 0.005, limiteInferior: 0.005, hombroIzquierdo: 0.025, hombroDerecho: 0.025, punoIzquierdoSuperior: 0.04, punoDerechoSuperior: 0.04, punoIzquierdoInferior: 0.01, punoDerechoInferior: 0.01, dobladilloIzquierdo: 0.005, dobladilloDerecho: 0.005, axilaIzquierda: 0.005, axilaDerecha: 0.005, cuelloCentro: 0.045 },
}
const decodificar = (ruta) => {
  const codigo = "import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGBA');sys.stdout.buffer.write(im.size[0].to_bytes(4,'little')+im.size[1].to_bytes(4,'little')+im.tobytes())"
  const buf = execFileSync('python', ['-c', codigo, ruta], { maxBuffer: 1 << 27, stdio: ['ignore', 'pipe', 'ignore'] })
  const width = buf.readUInt32LE(0), height = buf.readUInt32LE(4)
  return { width, height, data: new Uint8ClampedArray(buf.buffer, buf.byteOffset + 8, width * height * 4) }
}
for (const [clave, prenda] of [['negra', PRENDAS_VIRTUALES[0]], ['rosada', PRENDAS_VIRTUALES[1]]]) {
  let imagen
  try {
    imagen = decodificar(new URL(`../public${prenda.imagen}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replaceAll('%20', ' '))
  } catch {
    console.log(`OMITIDA - ${clave}: no se pudo decodificar la foto WebP (requiere Python 3 + Pillow)`)
    omitidas += 1
    continue
  }
  const manual = leerPuntosAjuste(TIPO_CAMISETA, JSON.parse(readFileSync(new URL(`../public${prenda.anclajes}`, import.meta.url), 'utf8')))
  const r = proponerPuntosCamiseta(imagen)
  comprobarFormato(`foto real ${clave}`, r)
  igual(`foto real ${clave}: 13 puntos propuestos`, r.noDetectados.length, 0)
  comprobar(`foto real ${clave}: apta`, r.calidad.nivel !== 'no-apta', codigos(r).join(','))
  comprobar(`foto real ${clave}: anclajes válidos`, r.anclajes !== null && (() => { try { normalizarAnclajes(r.anclajes); return true } catch { return false } })())
  igual(`foto real ${clave}: mismas dimensiones que sus anclajes`, `${r.imagen.ancho}x${r.imagen.alto}`, clave === 'negra' ? '1024x787' : '1482x1061')
  for (const id of IDS) {
    const d = distancia(r.puntos[id], manual[id])
    comprobar(`foto real ${clave}: ${id} dentro de ${(LIMITES[clave][id] * 100).toFixed(1)} % de la medida manual`, d <= LIMITES[clave][id], `${(d * 100).toFixed(2)} %`)
  }
}

console.log(fallos ? `\n${fallos} FALLO(S)` : `\nTodas las pruebas pasaron${omitidas ? ` (${omitidas} omitida(s))` : ''}.`)
process.exit(fallos ? 1 : 0)
