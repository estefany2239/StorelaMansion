// Pruebas de la preparación AUTOMÁTICA de prendas de MI VESTIDOR (etapa 3,
// tareas T1–T3: reglas, geometría, recorte RGBA y worker).
// Se ejecutan con: node tests/test-preparacion-automatica.mjs
//
// 1. Geometría: los anclajes Clemont medidos a mano pasan; anclajes
//    degenerados fallan.
// 2. Reglas puras (contacto, tipo, puntos, collage, contorno, fondo).
// 3. Proceso completo con camisetas SINTÉTICAS sobre fondo blanco: una
//    adecuada (aprobada) y una por cada motivo de rechazo.
// 4. Fotos REALES (Clemont negra y rosada sobre fondo blanco), decodificadas
//    con Python + Pillow como tests/test-propuesta-puntos.mjs. Si no están
//    disponibles, el bloque se informa como OMITIDO.
// 5. Recorte RGBA, worker y lectura del archivo (EXIF, SHA-256).
// Solo leen archivos del proyecto: no escriben nada, sin red.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { prepararPrendaAutomatica, DECISION, VERSION_PREPARACION } from '../src/features/admin/prendas-virtuales/automatico/prepararPrendaAutomatica.js'
import { validarGeometria, POSES_REFERENCIA, COMPLEXIONES_REFERENCIA, UMBRALES_GEOMETRIA, medirCuadros } from '../src/features/admin/prendas-virtuales/automatico/validacionGeometria.js'
import {
  contactoBordes, evaluarContacto, largoMangaRelativo, evaluarTipoGeometrico, evaluarPuntos, senalesCollage,
  evaluarPuntosEnContorno, motivosCoherencia, diagnosticarFondo, espejoMascara, TIPO_CAMISETA_OBLIGATORIOS, UMBRALES_AUTOMATICOS,
} from '../src/features/admin/prendas-virtuales/automatico/reglasAutomaticas.js'
import { aplicarMascara, crearTexturaRGBA, dimensionesTextura, reducirRGBA, ALFA_BORDE } from '../src/features/admin/prendas-virtuales/automatico/recorte.js'
import { atenderPeticion } from '../src/features/admin/prendas-virtuales/automatico/trabajadorPreparacion.js'
import { leerOrientacionExif, huellaSha256, prepararFoto } from '../src/features/admin/prendas-virtuales/automatico/preparacion.js'
import { normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { leerPuntosAjuste } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { TIPO_CAMISETA } from '../src/features/mi-vestidor/tipos/camiseta/definicion.js'
import { proponerPuntosCamiseta } from '../src/features/mi-vestidor/tipos/camiseta/proponerPuntos.js'
import { extraerSilueta } from '../src/features/mi-vestidor/procesado/silueta.js'
import { PRENDAS_VIRTUALES } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
// La preparación automática y su validación geométrica son de CAMISETAS: se
// comprueban con las prendas locales de tipo camiseta (las 2 Clemont).
const CAMISETAS = PRENDAS_VIRTUALES.filter((p) => p.tipo === 'camiseta')

let fallos = 0
let omitidas = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) => comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const codigos = (r) => r.motivos.map((m) => m.codigo)
const tieneMotivo = (r, ...cs) => cs.some((c) => codigos(r).includes(c))
const leerJson = (ruta) => JSON.parse(readFileSync(new URL(`../public${ruta}`, import.meta.url), 'utf8'))

// Toda prenda rechazada: sin anclajes ni textura y con al menos un motivo
// con mensaje para la persona.
const comprobarRechazo = (nombre, r, ...esperados) => {
  igual(`${nombre}: rechazada`, r.decision, DECISION.RECHAZADA)
  comprobar(`${nombre}: sin anclajes ni textura`, r.anclajes === null && r.textura === null)
  comprobar(`${nombre}: informa el motivo`, r.motivos.length > 0 && r.motivos.every((m) => typeof m.mensaje === 'string' && m.mensaje.length > 10))
  if (esperados.length) comprobar(`${nombre}: motivo ${esperados.join(' o ')}`, tieneMotivo(r, ...esperados), codigos(r).join(','))
}

// ===========================================================================
console.log('--- 1. Geometría sobre cuerpos de referencia ---')
// ===========================================================================
{
  igual('5 complexiones de referencia', COMPLEXIONES_REFERENCIA.length, 5)
  igual('4 poses por complexión', POSES_REFERENCIA.length, 4)
  comprobar('brazos de las poses entre 12° y 38° (rango que distingue anclajes; ver validacionGeometria.js)',
    POSES_REFERENCIA.every((p) => [p.anguloIzq, p.anguloDer].every((a) => a >= 12 && a <= 38)))
  comprobar('umbrales del prototipo A1 sin cambios (3 %, ×2,0, ×0,20)',
    UMBRALES_GEOMETRIA.invertidosMax === 0.03 && UMBRALES_GEOMETRIA.estiramientoMax === 2 && UMBRALES_GEOMETRIA.compresionMin === 0.2)

  for (const prenda of CAMISETAS) {
    const anclajes = leerJson(prenda.anclajes)
    const r = validarGeometria(anclajes)
    comprobar(`${prenda.id} (manual): geometría válida en las 20 poses`, r.valida && r.resultados.length === 20, JSON.stringify(r.peor))
    comprobar(`${prenda.id}: dibujada en todas las poses`, r.resultados.every((x) => x.dibujada && x.noFinitos === 0 && x.cuadros > 0))
    comprobar(`${prenda.id}: estiramiento P99 ≤ 1,6 (margen respecto a 2,0)`, r.peor.estiramientoP99 <= 1.6, String(r.peor.estiramientoP99))
    const otra = validarGeometria(anclajes)
    comprobar(`${prenda.id}: resultado determinista`, JSON.stringify(otra) === JSON.stringify(r))
  }

  const base = leerJson(CAMISETAS[0].anclajes)
  const deformar = (f) => {
    const j = structuredClone(base)
    f(j)
    j.mangas.izquierda.raizSuperior = { ...j.cuerpo.hombroIzquierdo }
    j.mangas.izquierda.raizInferior = { ...j.cuerpo.axilaIzquierda }
    j.mangas.derecha.raizSuperior = { ...j.cuerpo.hombroDerecho }
    j.mangas.derecha.raizInferior = { ...j.cuerpo.axilaDerecha }
    return j
  }
  const axilaEnHombro = deformar((j) => { j.cuerpo.axilaIzquierda.y = j.cuerpo.hombroIzquierdo.y + 0.02; j.cuerpo.axilaDerecha.y = j.cuerpo.hombroDerecho.y + 0.02 })
  let aceptaNormalizar = true
  try { normalizarAnclajes(axilaEnHombro) } catch { aceptaNormalizar = false }
  comprobar('anclajes degenerados (axila junto al hombro): normalizarAnclajes los acepta…', aceptaNormalizar)
  const rAxila = validarGeometria(axilaEnHombro)
  comprobar('… pero la geometría los rechaza (malla estirada)', !rAxila.valida && rAxila.motivos.some((m) => m.codigo === 'malla-estirada'), JSON.stringify(rAxila.peor))
  const axilasAbiertas = deformar((j) => { j.cuerpo.axilaIzquierda.x = 0.05; j.cuerpo.axilaDerecha.x = 0.95 })
  const rAbiertas = validarGeometria(axilasAbiertas)
  comprobar('anclajes degenerados (axilas en los extremos): rechazados', !rAbiertas.valida && rAbiertas.motivos.length > 0, rAbiertas.motivos.map((m) => m.codigo).join(','))
  const rRoto = validarGeometria({ version: 1, lados: 'imagen' })
  comprobar('JSON incompleto: no lanza y queda inválido (malla-invalida)', !rRoto.valida && rRoto.motivos[0]?.codigo === 'malla-invalida')

  // medirCuadros: un triángulo volteado se cuenta como invertido.
  const topo = { indices: [0, 1, 2, 1, 3, 2], uvs: [0, 0, 1, 0, 0, 1, 1, 1] }
  const bien = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0])
  const volteado = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, -1, -1, 0])
  igual('medirCuadros: malla sin pliegues → 0 invertidos', medirCuadros(topo, [bien]).invertidos, 0)
  igual('medirCuadros: un triángulo volteado de 2 → 50 %', medirCuadros(topo, [volteado]).invertidos, 0.5)
  igual('medirCuadros: posiciones no finitas se cuentan', medirCuadros(topo, [Float32Array.from([NaN, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0])]).noFinitos, 1)
}

// ===========================================================================
console.log('\n--- 2. Reglas puras ---')
// ===========================================================================
// Máscara rectangular de prueba.
const mascaraRect = (w, h, x0, y0, x1, y1) => {
  const m = new Uint8Array(w * h)
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) m[y * w + x] = 1
  return m
}
{
  const m = mascaraRect(100, 100, 10, 10, 89, 89)
  const c = contactoBordes(m, 100, 100)
  comprobar('contacto: prenda con margen → 0 % en los 4 lados', Object.values(c).every((l) => l.porcentaje === 0))
  const tocando = mascaraRect(100, 100, 0, 10, 89, 89)
  const ct = contactoBordes(tocando, 100, 100)
  igual('contacto: toca todo el borde izquierdo → 100 %', ct.izquierdo.porcentaje, 100)
  const e = evaluarContacto(ct, tocando, 100, 100)
  comprobar('contacto ≥ 3 %: prenda cortada', e.cortada && e.motivos[0].codigo === 'prenda-cortada')
  // Límites exactos (A1.1): 1,5 % aviso; 2 % rechazo (D2); 3 % cortada.
  const lado = (p) => ({ izquierdo: { porcentaje: p, centro: 0.2, pixeles: 1 } })
  const m15 = evaluarContacto(lado(1.5), m, 100, 100)
  comprobar('contacto 1,5 %: solo aviso', !m15.motivos.length && m15.avisos.length === 1)
  const m2 = evaluarContacto(lado(2), m, 100, 100)
  comprobar('contacto 2 %: rechazo (antes «revisión»), sin «cortada»', m2.motivos.length === 1 && !m2.cortada && m2.motivos[0].codigo === 'prenda-tocando-borde')
  comprobar('contacto 3 %: cortada', evaluarContacto(lado(3), m, 100, 100).cortada)
  const superior = evaluarContacto({ superior: { porcentaje: 10, centro: 0.5, pixeles: 9 } }, m, 100, 100)
  comprobar('contacto superior central: nombra el cuello', /cuello/.test(superior.motivos[0].mensaje))
  const inferior = evaluarContacto({ inferior: { porcentaje: 10, centro: 0.5, pixeles: 9 } }, m, 100, 100)
  comprobar('contacto inferior: nombra el bajo', /bajo/.test(inferior.motivos[0].mensaje))
}
{
  const corta = {
    hombroIzquierdo: { x: 0.3, y: 0.2 }, hombroDerecho: { x: 0.7, y: 0.2 },
    punoIzquierdoSuperior: { x: 0.05, y: 0.45 }, punoIzquierdoInferior: { x: 0.15, y: 0.55 },
    punoDerechoSuperior: { x: 0.95, y: 0.45 }, punoDerechoInferior: { x: 0.85, y: 0.55 },
    dobladilloIzquierdo: { x: 0.3, y: 0.95 }, dobladilloDerecho: { x: 0.7, y: 0.95 },
  }
  const lm = largoMangaRelativo(corta)
  comprobar('largo de manga relativo calculado', lm > 0.3 && lm < 0.6, String(lm))
  comprobar('manga corta: sin motivo de tipo', evaluarTipoGeometrico(corta).motivos.length === 0)
  const larga = { ...corta, punoIzquierdoSuperior: { x: 0.05, y: 0.9 }, punoIzquierdoInferior: { x: 0.12, y: 0.95 }, punoDerechoSuperior: { x: 0.95, y: 0.9 }, punoDerechoInferior: { x: 0.88, y: 0.95 } }
  comprobar('manga larga (> 0,75): motivo manga-larga', evaluarTipoGeometrico(larga).motivos[0]?.codigo === 'manga-larga', String(largoMangaRelativo(larga)))
  igual('largo de manga sin puntos → null', largoMangaRelativo({}), null)
}
{
  const p = (confianza, origen = 'silueta') => ({ x: 0.5, y: 0.5, confianza, origen })
  const todos = Object.fromEntries(TIPO_CAMISETA.puntos.map((d) => [d.id, p('alta')]))
  const ok = evaluarPuntos({ puntos: todos })
  comprobar('política de puntos: todos con confianza alta → sin motivos', ok.motivos.length === 0 && ok.faltan.length === 0)
  const espejo = evaluarPuntos({ puntos: { ...todos, axilaDerecha: p('baja', 'simetria') } })
  comprobar('punto copiado en espejo → rechazo (no se inventan puntos)', espejo.motivos.some((m) => m.codigo === 'puntos-copiados'))
  const baja = evaluarPuntos({ puntos: { ...todos, hombroIzquierdo: p('baja') } })
  comprobar('punto con confianza baja → rechazo', baja.motivos.some((m) => m.codigo === 'puntos-dudosos'))
  const falta = evaluarPuntos({ puntos: { ...todos, punoDerechoInferior: null } })
  comprobar('punto no detectado → rechazo', falta.motivos.some((m) => m.codigo === 'puntos-no-detectados') && falta.faltan.includes('punoDerechoInferior'))
  const sinCuello = evaluarPuntos({ puntos: { ...todos, cuelloCentro: null } })
  comprobar('centro del cuello ausente → solo aviso (informativo)', sinCuello.motivos.length === 0 && sinCuello.avisos.length === 1)
  igual('obligatorios: 12 puntos sin cuelloCentro', TIPO_CAMISETA_OBLIGATORIOS.puntos.length, 12)
  comprobar('TIPO_CAMISETA no se modificó (13 puntos)', TIPO_CAMISETA.puntos.length === 13)
}
{
  // Espejo y simetría.
  const m = mascaraRect(10, 4, 1, 0, 3, 3)
  const e = espejoMascara(m, 10, 4, 4.5)
  comprobar('espejoMascara refleja respecto al eje', e[0 * 10 + 8] === 1 && e[0 * 10 + 6] === 1 && e[0 * 10 + 1] === 0)
  const coh = motivosCoherencia({ errores: [{ mensaje: 'x', puntos: [] }], avisos: [
    { mensaje: 'Hombro izquierdo y su pareja no son simétricos (9 %).', puntos: ['hombroIzquierdo', 'hombroDerecho'] },
    { mensaje: 'Axila izquierda y su pareja no son simétricos (7 %).', puntos: ['axilaIzquierda', 'axilaDerecha'] },
    { mensaje: 'Lado izquierdo: la esquina de abajo del puño suele quedar más afuera que la axila.', puntos: [] },
  ] })
  comprobar('coherencia: errores y avisos del editor rechazan; simetría agrupada en un motivo',
    coh.length === 3 && coh.filter((m) => m.codigo === 'puntos-asimetricos').length === 1, coh.map((m) => m.codigo).join(','))
}
{
  // Fondo.
  const w = 60, h = 40
  const liso = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(250) }
  comprobar('diagnóstico: fondo liso → fracción de fondo 1', diagnosticarFondo(liso).fraccionFondo === 1)
  const abajo = { width: w, height: h, data: new Uint8ClampedArray(liso.data) }
  for (let x = 10; x < 50; x += 1) for (const y of [h - 1]) { const i = (y * w + x) * 4; abajo.data[i] = 20; abajo.data[i + 1] = 20; abajo.data[i + 2] = 20 }
  const d = diagnosticarFondo(abajo)
  comprobar('diagnóstico: algo en el borde inferior → lo nombra', /inferior/.test(d.mensaje) && d.lados.inferior > 0.5, d.mensaje)
  let s = 3
  const ruido = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : (s = (s * 16807) % 2147483647) % 256)) }
  comprobar('diagnóstico: fondo con ruido → «el fondo no es liso»', /no es liso/.test(diagnosticarFondo(ruido).mensaje))
}

// ===========================================================================
console.log('\n--- 3. Proceso completo con camisetas sintéticas sobre fondo blanco ---')
// ===========================================================================
// Camiseta de referencia en 1024 × 787 (como en test-propuesta-puntos):
// manga corta, cuello en U oscuro, tela gris.
const REF = {
  cuelloIzq: [399, 38], cuelloDer: [627, 38],
  hombroIzq: [183, 162], puntaIzq: [9 + 40, 400], punoBajoIzq: [171, 514], axilaIzq: [222, 400], bajoIzq: [246, 721],
  centroBajo: [512, 745],
}
const espejoX = ([x, y]) => [1024 - x, y]
const contorno = ({ ref = REF } = {}) => {
  const izq = [ref.cuelloIzq, ref.hombroIzq, ref.puntaIzq, ref.punoBajoIzq, ref.axilaIzq, ref.bajoIzq]
  const der = [ref.bajoIzq, ref.axilaIzq, ref.punoBajoIzq, ref.puntaIzq, ref.hombroIzq, ref.cuelloIzq].map(espejoX)
  return [...izq, ref.centroBajo, ...der]
}
const dentro = (x, y, pol) => {
  let si = false
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i], [xj, yj] = pol[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) si = !si
  }
  return si
}
const girar = (pol, grados, [cx, cy] = [512, 400]) => {
  const a = (grados * Math.PI) / 180
  return pol.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)])
}
const mover = (pol, dx, dy) => pol.map(([x, y]) => [x + dx, y + dy])
/**
 * Dibuja una foto: fondo blanco liso, prenda gris con cuello oscuro.
 * extras: [{ poligono, color }] dibujados ANTES de la prenda.
 */
function dibujar({ poligono = contorno(), escala = 1, ancho = 1024, alto = 787, fondo = [250, 250, 250], tela = [120, 122, 128], extras = [], ruido = false } = {}) {
  const width = Math.round(ancho * escala), height = Math.round(alto * escala)
  const data = new Uint8ClampedArray(width * height * 4)
  const cuello = Array.from({ length: 25 }, (_, i) => { const t = -1 + i / 12; return [512 + 92 * t, 40 + 85 * (1 - t * t)] })
  let s = 7
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const rx = (x + 0.5) / escala, ry = (y + 0.5) / escala
      const i = (y * width + x) * 4
      let c = ruido ? [(s = (s * 16807) % 2147483647) % 256, (s = (s * 16807) % 2147483647) % 256, (s = (s * 16807) % 2147483647) % 256] : fondo
      for (const e of extras) if (dentro(rx, ry, e.poligono)) c = e.color
      if (dentro(rx, ry, poligono)) c = dentro(rx, ry, cuello) ? [35, 35, 38] : tela
      data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255
    }
  }
  return { width, height, data }
}
const preparar = (imagen, categoria = 'camisetas', opciones) => prepararPrendaAutomatica({ imagen, categoria }, opciones)

const fotoBuena = dibujar()
const buena = preparar(fotoBuena)
{
  igual('camiseta sintética sobre blanco: APROBADA', buena.decision, DECISION.APROBADA)
  comprobar('aprobada: sin motivos', buena.motivos.length === 0, JSON.stringify(buena.motivos))
  igual('versión del proceso', buena.version, VERSION_PREPARACION)
  igual('tipo camiseta', buena.tipo, 'camiseta')
  let normal = null
  try { normal = normalizarAnclajes(buena.anclajes) } catch (e) { comprobar('anclajes válidos para el render', false, e.message) }
  if (normal) comprobar('anclajes válidos para el render (normalizarAnclajes)', true)
  // Ningún punto inventado: los anclajes son exactamente los puntos de E2.
  const e2 = proponerPuntosCamiseta(fotoBuena)
  const leidos = leerPuntosAjuste(TIPO_CAMISETA_OBLIGATORIOS, buena.anclajes)
  comprobar('anclajes = coordenadas medidas por E2 (ningún punto inventado ni movido)',
    Object.entries(leidos).every(([id, p]) => p.x === e2.puntos[id].x && p.y === e2.puntos[id].y))
  comprobar('ningún punto obligatorio de E2 con origen «simetria» o confianza baja',
    TIPO_CAMISETA_OBLIGATORIOS.puntos.every((d) => e2.puntos[d.id] && e2.puntos[d.id].origen !== 'simetria' && e2.puntos[d.id].confianza !== 'baja'))
  comprobar('anclajes.imagen = tamaño de la textura', buena.anclajes.imagen.ancho === buena.textura.width && buena.anclajes.imagen.alto === buena.textura.height)
  comprobar('textura de 1024 px de ancho máximo', buena.textura.width <= 1024)
  igual('bloque «preparacion» con la versión', buena.anclajes.preparacion.version, VERSION_PREPARACION)
  comprobar('informe con la geometría medida en 20 poses', buena.informe.pasos.geometria.valida && buena.informe.pasos.geometria.poses === 20)
  comprobar('procesado en menos de 5 s', buena.informe.ms < 5000, `${buena.informe.ms} ms`)
}
{
  const sinTextura = preparar(fotoBuena, 'camisetas', { generarTextura: false })
  comprobar('generarTextura=false: aprobada sin textura', sinTextura.decision === DECISION.APROBADA && sinTextura.textura === null)
  const geoFalla = preparar(fotoBuena, 'camisetas', { validarGeometria: () => ({ valida: false, motivos: [{ codigo: 'malla-plegada', mensaje: 'La tela se pliega sobre sí misma.' }], resultados: [], peor: null }) })
  comprobarRechazo('si la geometría falla, la prenda NO se aprueba', geoFalla, 'malla-plegada')
}

comprobarRechazo('categoría sin tipo (tenis)', preparar(fotoBuena, 'tenis'), 'categoria-no-compatible')
comprobarRechazo('categoría busos: tipo buzo sin preparación automática', preparar(fotoBuena, 'busos'), 'tipo-sin-deteccion')
comprobarRechazo('sin categoría', preparar(fotoBuena, null), 'categoria-no-compatible')
comprobarRechazo('imagen mal formada', preparar({ width: 10, height: 10, data: new Uint8ClampedArray(3) }), 'imagen-invalida')
comprobarRechazo('resolución insuficiente (280 px)', preparar(dibujar({ escala: 0.27 })), 'resolucion-insuficiente')
{
  const r = preparar(dibujar({ ruido: true }))
  comprobarRechazo('fondo no liso (ruido)', r, 'fondo-no-uniforme')
  comprobar('fondo no liso: el mensaje pide fondo blanco liso', /fondo blanco liso/.test(r.motivos[0].mensaje))
}
{
  const r = preparar(dibujar({ poligono: mover(contorno(), 0, 120) }))
  comprobarRechazo('prenda cortada por abajo', r, 'prenda-cortada', 'fondo-no-uniforme')
  comprobar('cortada por abajo: el mensaje habla del borde inferior o del bajo', r.motivos.some((m) => /inferior|bajo/.test(m.mensaje)), r.motivos.map((m) => m.mensaje).join(' | '))
}
comprobarRechazo('prenda cortada por un lado (manga fuera)', preparar(dibujar({ poligono: mover(contorno(), -70, 0) })), 'prenda-cortada', 'prenda-tocando-borde', 'fondo-no-uniforme')
comprobarRechazo('foto inclinada 8°', preparar(dibujar({ poligono: girar(contorno(), 8) })), 'foto-inclinada', 'puntos-asimetricos', 'puntos-dudosos')
{
  // Collage: otra prenda de otro color pegada a un costado.
  const otra = [[760, 380], [960, 380], [960, 700], [760, 700]]
  comprobarRechazo('collage: otra prenda superpuesta', preparar(dibujar({ extras: [{ poligono: otra, color: [150, 40, 40] }] })),
    'collage-asimetrico', 'collage-fuera-silueta', 'collage-otro-color')
  // Dos prendas separadas.
  const ancha = dibujar({ ancho: 1600, extras: [{ poligono: [[1150, 200], [1500, 200], [1500, 600], [1150, 600]], color: [60, 60, 160] }] })
  comprobarRechazo('dos objetos separados', preparar(ancha), 'varias-piezas', 'collage-asimetrico')
}
{
  // Manga larga: los puños bajan hasta la cadera.
  const larga = { ...REF, puntaIzq: [40, 690], punoBajoIzq: [130, 740], axilaIzq: [222, 330] }
  comprobarRechazo('manga larga en «Camisetas»', preparar(dibujar({ poligono: contorno({ ref: larga }) })), 'manga-larga')
  // Sin mangas.
  const sinMangas = [[399, 38], [300, 120], [260, 400], [246, 721], [512, 745], [778, 721], [764, 400], [724, 120], [627, 38]]
  comprobarRechazo('prenda sin mangas', preparar(dibujar({ poligono: sinMangas })), 'sin-mangas')
}
{
  // Prenda blanca sobre fondo blanco: no se puede separar.
  const r = preparar(dibujar({ tela: [246, 246, 246] }))
  comprobarRechazo('prenda blanca sobre fondo blanco', r)
}

// ===========================================================================
console.log('\n--- 4. Fotos reales (Clemont negra y rosada sobre fondo blanco) ---')
// ===========================================================================
const decodificar = (ruta) => {
  const codigo = "import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGBA');sys.stdout.buffer.write(im.size[0].to_bytes(4,'little')+im.size[1].to_bytes(4,'little')+im.tobytes())"
  const buf = execFileSync('python', ['-c', codigo, ruta], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })
  const width = buf.readUInt32LE(0), height = buf.readUInt32LE(4)
  return { width, height, data: new Uint8ClampedArray(buf.buffer, buf.byteOffset + 8, width * height * 4) }
}
// Las texturas Clemont tienen el fondo transparente: se ponen sobre blanco
// para simular la foto de producto con fondo blanco.
const sobreBlanco = (im) => {
  const d = new Uint8ClampedArray(im.data.length)
  for (let i = 0; i < d.length; i += 4) {
    const a = im.data[i + 3] / 255
    for (let c = 0; c < 3; c += 1) d[i + c] = Math.round(im.data[i + c] * a + 255 * (1 - a))
    d[i + 3] = 255
  }
  return { width: im.width, height: im.height, data: d }
}
const rutaPublica = (r) => new URL(`../public${r}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replaceAll('%20', ' ')
for (const prenda of CAMISETAS) {
  let foto
  try {
    foto = sobreBlanco(decodificar(rutaPublica(prenda.imagen)))
  } catch {
    console.log(`OMITIDA - ${prenda.id}: no se pudo decodificar la foto (requiere Python 3 + Pillow)`)
    omitidas += 1
    continue
  }
  const r = preparar(foto)
  igual(`${prenda.id} (foto real): APROBADA`, r.decision, DECISION.APROBADA)
  if (r.decision !== DECISION.APROBADA) {
    console.log(`        motivos: ${r.motivos.map((m) => m.mensaje).join(' | ')}`)
    continue
  }
  comprobar(`${prenda.id}: geometría válida`, r.informe.pasos.geometria.valida, JSON.stringify(r.informe.pasos.geometria.peor))
  // Comparación con la referencia manual de ESA MISMA foto (no es una
  // medición de precisión general: son solo 2 fotos de un producto).
  const manual = leerPuntosAjuste(TIPO_CAMISETA, leerJson(prenda.anclajes))
  const auto = leerPuntosAjuste(TIPO_CAMISETA_OBLIGATORIOS, r.anclajes)
  const c = r.anclajes.cuerpo, m = r.anclajes.mangas
  const anchoPrenda = m.derecha.puntaSuperior.x - m.izquierda.puntaSuperior.x
  const altoPrenda = c.limiteInferior - c.limiteSuperior
  const errores = Object.fromEntries(Object.entries(auto).map(([id, p]) => [id, Math.max(Math.abs(p.x - manual[id].x) / anchoPrenda, Math.abs(p.y - manual[id].y) / altoPrenda)]))
  console.log(`        error frente a la referencia manual (% de la prenda): ${Object.entries(errores).map(([id, e]) => `${id} ${(e * 100).toFixed(1)}`).join(', ')}`)
  // Límite: el criterio «aceptable» propuesto en A1.3 (4 %), salvo las
  // axilas de la NEGRA: su anotación manual es aproximada (A1, sección 5:
  // la axila manual tiene la misma altura que el puño).
  const excepciones = prenda.id === 'camiseta-negra-clemont' ? ['axilaIzquierda', 'axilaDerecha'] : []
  comprobar(`${prenda.id}: puntos a ≤ 4 % de la referencia manual${excepciones.length ? ' (salvo axilas, referencia aproximada)' : ''}`,
    Object.entries(errores).every(([id, e]) => excepciones.includes(id) || e <= 0.04))
  // Textura: alfa 0 fuera de la prenda y opaco dentro.
  const t = r.textura
  const esquina = t.data[3]
  const centro = t.data[(Math.floor(t.height / 2) * t.width + Math.floor(t.width / 2)) * 4 + 3]
  comprobar(`${prenda.id}: textura transparente fuera de la prenda y opaca en el centro`, esquina === 0 && centro === 255, `esquina=${esquina} centro=${centro}`)
  const proporcion = Math.abs(t.width / t.height / (foto.width / foto.height) - 1)
  comprobar(`${prenda.id}: textura con la proporción de la foto (±1 %, la tolerancia del renderizador)`, proporcion <= 0.01, proporcion.toFixed(5))
}

// ===========================================================================
console.log('\n--- 5. Recorte RGBA ---')
// ===========================================================================
{
  const w = 20, h = 10
  const imagen = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }
  for (let i = 0; i < w * h; i += 1) { imagen.data[4 * i] = 250; imagen.data[4 * i + 1] = 250; imagen.data[4 * i + 2] = 250; imagen.data[4 * i + 3] = 255 }
  const mascara = mascaraRect(w, h, 5, 2, 14, 7)
  for (let y = 2; y <= 7; y += 1) for (let x = 5; x <= 14; x += 1) { const i = 4 * (y * w + x); imagen.data[i] = 200; imagen.data[i + 1] = 10; imagen.data[i + 2] = 10 }
  // El borde de la máscara simula el halo del fondo blanco.
  for (let x = 5; x <= 14; x += 1) { const i = 4 * (2 * w + x); imagen.data[i] = 240; imagen.data[i + 1] = 200; imagen.data[i + 2] = 200 }
  const r = aplicarMascara(imagen, mascara)
  igual('recorte: fuera de la máscara alfa 0', r.data[3], 0)
  igual('recorte: interior alfa 255', r.data[4 * (4 * w + 9) + 3], 255)
  igual('recorte: borde con alfa intermedio', r.data[4 * (2 * w + 9) + 3], ALFA_BORDE)
  comprobar('recorte: el borde toma el color de la tela, no el del fondo (sin halo)', r.data[4 * (2 * w + 9)] === 200 && r.data[4 * (2 * w + 9) + 1] === 10)
  comprobar('recorte: la foto original no se modifica', imagen.data[4 * (2 * w + 9)] === 240)
  let lanza = false
  try { aplicarMascara(imagen, new Uint8Array(3)) } catch { lanza = true }
  comprobar('recorte: máscara de otro tamaño → error', lanza)

  const d = dimensionesTextura(1482, 1061)
  comprobar('dimensiones: 1482×1061 → 1024 de ancho, proporción conservada', d.ancho === 1024 && Math.abs(d.ancho / d.alto - 1482 / 1061) / (1482 / 1061) < 0.002)
  const ds = dimensionesTextura(800, 600)
  comprobar('dimensiones: una foto más pequeña no se agranda', ds.ancho === 800 && ds.alto === 600)
  const red = reducirRGBA(r, 10, 5)
  comprobar('reducción: tamaño pedido', red.width === 10 && red.height === 5 && red.data.length === 200)
  igual('reducción: zona transparente sigue transparente', red.data[3], 0)
  comprobar('reducción: alfa premultiplicado (el rojo no se oscurece con el fondo transparente)', red.data[4 * (2 * 10 + 4)] >= 195, String(red.data[4 * (2 * 10 + 4)]))
  // La textura de la camiseta buena coincide con su máscara (a escala).
  const sil = extraerSilueta(fotoBuena)
  const tex = crearTexturaRGBA(fotoBuena, sil.mascara)
  comprobar('textura de la prenda sintética: mismo resultado que en el proceso', tex.width === buena.textura.width && tex.data.every((v, i) => v === buena.textura.data[i]))
}

// ===========================================================================
console.log('\n--- 6. Worker y archivo ---')
// ===========================================================================
{
  const datos = { id: 7, categoria: 'camisetas', width: fotoBuena.width, height: fotoBuena.height, buffer: fotoBuena.data.slice().buffer, codificar: false }
  const { mensaje, transferir } = await atenderPeticion(datos)
  igual('worker: responde con el mismo id', mensaje.id, 7)
  igual('worker: misma decisión que el proceso directo', mensaje.resultado.decision, DECISION.APROBADA)
  comprobar('worker: textura sin codificar como buffer transferible', mensaje.resultado.textura.buffer instanceof ArrayBuffer && transferir[0] === mensaje.resultado.textura.buffer)
  const blobFalso = { type: 'image/webp', size: 123 }
  const conBlob = await atenderPeticion({ ...datos, buffer: fotoBuena.data.slice().buffer, codificar: true }, { codificar: async () => blobFalso })
  comprobar('worker: textura codificada (Blob) cuando el navegador puede', conBlob.mensaje.resultado.textura.blob === blobFalso && conBlob.transferir.length === 0)
  const sinCodificador = await atenderPeticion({ ...datos, buffer: fotoBuena.data.slice().buffer, codificar: true }, { codificar: async () => null })
  comprobar('worker: si no se puede codificar, devuelve el buffer', sinCodificador.mensaje.resultado.textura.buffer instanceof ArrayBuffer)
  const mala = await atenderPeticion({ id: 8, categoria: 'camisetas', width: 10, height: 10, buffer: new ArrayBuffer(4) })
  comprobar('worker: imagen mal formada → rechazada con motivo (no se cae)', mala.mensaje.id === 8 && mala.mensaje.resultado?.decision === DECISION.RECHAZADA)
  const rechazada = await atenderPeticion({ id: 9, categoria: 'busos', width: fotoBuena.width, height: fotoBuena.height, buffer: fotoBuena.data.slice().buffer })
  comprobar('worker: rechazada sin textura', rechazada.mensaje.resultado.textura === null && rechazada.transferir.length === 0)
}
{
  // JPEG mínimo con APP1/EXIF y orientación.
  const jpegConOrientacion = (valor, le = true) => {
    const tiff = []
    const u16 = (v) => (le ? [v & 255, v >> 8] : [v >> 8, v & 255])
    const u32 = (v) => (le ? [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24] : [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255])
    tiff.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8), ...u16(1), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(valor), 0, 0, ...u32(0))
    const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]
    const largo = app1.length + 2
    return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, largo >> 8, largo & 255, ...app1, 0xff, 0xda, 0, 2]).buffer
  }
  igual('EXIF: orientación 6 (little endian)', leerOrientacionExif(jpegConOrientacion(6)), 6)
  igual('EXIF: orientación 3 (big endian)', leerOrientacionExif(jpegConOrientacion(3, false)), 3)
  igual('EXIF: orientación 1', leerOrientacionExif(jpegConOrientacion(1)), 1)
  igual('EXIF: JPEG sin EXIF → null', leerOrientacionExif(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]).buffer), null)
  igual('EXIF: PNG → null', leerOrientacionExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer), null)
  igual('EXIF: datos truncados → null', leerOrientacionExif(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 40]).buffer), null)
  igual('SHA-256 de «abc»', await huellaSha256(new TextEncoder().encode('abc').buffer), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')

  const girada = new File([jpegConOrientacion(6)], 'girada.jpg', { type: 'image/jpeg' })
  const rGirada = await prepararFoto(girada, { categoria: 'camisetas' })
  comprobarRechazo('archivo con marca de giro EXIF', rGirada, 'foto-girada')
  comprobar('archivo girado: informa el SHA-256 de la foto', /^[0-9a-f]{64}$/.test(rGirada.archivo.sha256))
  const gif = new File([new Uint8Array([71, 73, 70])], 'a.gif', { type: 'image/gif' })
  comprobarRechazo('archivo de formato no admitido', await prepararFoto(gif, { categoria: 'camisetas' }), 'archivo-invalido')
  const control = new AbortController()
  control.abort()
  let cancelado = false
  try { await prepararFoto(girada, { categoria: 'camisetas', signal: control.signal }) } catch (e) { cancelado = e.name === 'AbortError' }
  comprobar('preparación cancelada → AbortError', cancelado)
}

// ===========================================================================
console.log('\n--- 7. Protección ---')
// ===========================================================================
igual('las prendas locales Clemont (tipo camiseta) siguen siendo 2', CAMISETAS.map((p) => p.id).join(), 'camiseta-negra-clemont,camiseta-rosada-clemont')
comprobar('umbrales automáticos del prototipo sin cambios', UMBRALES_AUTOMATICOS.contactoCorte === 3 && UMBRALES_AUTOMATICOS.contactoTangencial === 1.5 && UMBRALES_AUTOMATICOS.simetriaMin === 0.9 && UMBRALES_AUTOMATICOS.largoMangaMaxCorta === 0.75)

console.log(`\nOmitidas: ${omitidas}`)
if (fallos === 0) {
  console.log('\n=== RESULTADO PREPARACIÓN AUTOMÁTICA: TODO OK ===')
} else {
  console.log(`\n=== RESULTADO PREPARACIÓN AUTOMÁTICA: ${fallos} FALLO(S) ===`)
  process.exitCode = 1
}
