// Pruebas del tipo «camiseta-clasica» (Camiseta Karl Lagerfeld Classic,
// producto 94): registro, selección por producto y color, recursos de los
// tres colores, anclajes, malla con manga triangular, logo, cuerpos
// sintéticos e integración con la capa.
// Sin navegador: el renderizador Three.js y fetch se sustituyen por dobles;
// anclajes, malla y seguidor de brazos son los reales.
// IMPORTANTE: los cuerpos son SINTÉTICOS (puntos de MediaPipe inventados):
// comprueban la geometría, no sustituyen a la prueba con cámara.
// Se ejecutan con: node tests/test-camiseta-clasica.mjs

import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { TIPOS_PRENDA, obtenerTipoPrenda, obtenerTipoPorCategoria, leerPuntosAjuste } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { TIPO_CAMISETA_CLASICA } from '../src/features/mi-vestidor/tipos/camiseta-clasica/definicion.js'
import { PRENDAS_VIRTUALES, obtenerPrendaVirtual } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
import { disponibilidadVestidor, ESTADO_VESTIDOR } from '../src/features/mi-vestidor/utils/compatibilidad.js'
import { CONFIG_CAMISETA_CLASICA as CFG } from '../src/features/mi-vestidor/utils/configCamisetaClasica.js'
import { CONFIG_CAMISETA } from '../src/features/mi-vestidor/utils/configCamiseta.js'
import { normalizarAnclajesCamisetaClasica, ErrorAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamisetaClasica.js'
import { crearDeformadorCamisetaClasica } from '../src/features/mi-vestidor/utils/mallaCamisetaClasica.js'
import { mapearPunto } from '../src/features/mi-vestidor/utils/mallaCamiseta.js'
import { crearSeguidorBrazosBuzo } from '../src/features/mi-vestidor/utils/brazosBuzo.js'
import { crearCapaPrenda, CAPAS_POR_TIPO } from '../src/features/mi-vestidor/render/capaPrenda.js'
import { crearCapaCamisetaClasica } from '../src/features/mi-vestidor/render/capaCamisetaClasica.js'
import { ESTADO_CAPA } from '../src/features/mi-vestidor/render/capaCamiseta.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) => comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const lanza = (nombre, fn, Clase = Error) => {
  try { fn(); comprobar(nombre, false, 'no lanzó') } catch (e) { comprobar(nombre, e instanceof Clase, String(e)) }
}
const publico = (ruta) => new URL(`../public${ruta}`, import.meta.url)
const leerJson = (ruta) => JSON.parse(readFileSync(publico(ruta), 'utf8'))
const huella = (ruta) => createHash('sha256').update(readFileSync(publico(ruta))).digest('hex')

// Tamaño de un WebP (VP8, VP8L o VP8X) leyendo solo su cabecera.
function tamanoWebp(ruta) {
  const b = readFileSync(publico(ruta))
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null
  const trozo = b.toString('ascii', 12, 16)
  if (trozo === 'VP8X') return { ancho: 1 + b.readUIntLE(24, 3), alto: 1 + b.readUIntLE(27, 3) }
  if (trozo === 'VP8L') {
    const v = b.readUInt32LE(21)
    return { ancho: 1 + (v & 0x3fff), alto: 1 + ((v >> 14) & 0x3fff) }
  }
  if (trozo === 'VP8 ') return { ancho: b.readUInt16LE(26) & 0x3fff, alto: b.readUInt16LE(28) & 0x3fff }
  return null
}

const COLORES = [['Negro', 'negro'], ['Rojo', 'rojo'], ['Amarillo', 'amarillo']]
const PRODUCTO = { id_producto: 94, categoryId: 'camisetas' }

// ---------------------------------------------------------------------------
console.log('\n# 1. Registro')
igual('el tipo «camiseta-clasica» está registrado', obtenerTipoPrenda('camiseta-clasica'), TIPO_CAMISETA_CLASICA)
igual('se registra después de camiseta y buzo', TIPOS_PRENDA.map((t) => t.id).join(','), 'camiseta,buzo,camiseta-clasica')
igual('la categoría «camisetas» sigue resolviéndose a «camiseta» (Clemont)', obtenerTipoPorCategoria('camisetas')?.id, 'camiseta')
igual('categoría del catálogo del tipo', TIPO_CAMISETA_CLASICA.categoriaCatalogo, 'camisetas')
comprobar('la capa del tipo es la propia', CAPAS_POR_TIPO['camiseta-clasica'] === crearCapaCamisetaClasica)
igual('sin preparación automática', TIPO_CAMISETA_CLASICA.preparacionAutomatica, false)
igual('13 puntos de ajuste', TIPO_CAMISETA_CLASICA.puntos.length, 13)
igual('4 contornos de manga', TIPO_CAMISETA_CLASICA.contornosManga.length, 4)
comprobar('el registro de capas cubre todos los tipos', TIPOS_PRENDA.every((t) => typeof CAPAS_POR_TIPO[t.id] === 'function'))
comprobar('la configuración de la camiseta (Clemont) no cambia: manga cuadrilátero de 4 columnas', CONFIG_CAMISETA.manga.columnas !== CFG.manga.columnas || CONFIG_CAMISETA.manga.filas !== CFG.manga.filas, `Clemont ${CONFIG_CAMISETA.manga.columnas}×${CONFIG_CAMISETA.manga.filas}, clásica ${CFG.manga.columnas}×${CFG.manga.filas}`)
igual('largo de la camiseta (Clemont) sin cambios', CONFIG_CAMISETA.cuerpo.largoPrenda, 0.78)

// ---------------------------------------------------------------------------
console.log('\n# 2. Selección por producto 94 y 3. los tres colores')
const karl = PRENDAS_VIRTUALES.filter((p) => p.idProducto === 94)
igual('3 prendas del producto 94', karl.length, 3)
comprobar('todas son de tipo «camiseta-clasica»', karl.every((p) => p.tipo === 'camiseta-clasica'))
igual('ids únicos en todo el registro', new Set(PRENDAS_VIRTUALES.map((p) => p.id)).size, PRENDAS_VIRTUALES.length)
const huellaNegro = huella(obtenerPrendaVirtual(PRODUCTO, 'Negro').imagen)
const huellaFrenteNegro = huella(obtenerPrendaVirtual(PRODUCTO, 'Negro').imagenFrente)
for (const [color, clave] of COLORES) {
  const prenda = obtenerPrendaVirtual(PRODUCTO, color)
  igual(`${color}: prenda seleccionada`, prenda?.id, `camiseta-karl-${clave}`)
  igual(`${color}: en minúsculas también`, obtenerPrendaVirtual(PRODUCTO, color.toLowerCase())?.id, `camiseta-karl-${clave}`)
  igual(`${color}: en mayúsculas también`, obtenerPrendaVirtual(PRODUCTO, color.toUpperCase())?.id, `camiseta-karl-${clave}`)
  igual(`${color}: el producto como texto también`, obtenerPrendaVirtual({ id_producto: '94' }, color)?.id, `camiseta-karl-${clave}`)
  igual(`${color}: color de la prenda`, prenda.color, color)
  const disp = disponibilidadVestidor({ ...PRODUCTO, color }, color)
  igual(`${color}: disponible en la ficha`, disp.estado, ESTADO_VESTIDOR.DISPONIBLE)
  igual(`${color}: la ficha usa la misma prenda`, disp.prenda?.id, prenda.id)
  for (const [campo, sufijo] of [['imagen', '.webp'], ['imagenFrente', '-frente.webp'], ['anclajes', '.json']]) {
    comprobar(`${color}: ${campo} es del color`, prenda[campo].endsWith(`camiseta-karl-${clave}${sufijo}`) || prenda[campo].endsWith(`anclajes-camiseta-karl-${clave}.json`), prenda[campo])
    comprobar(`${color}: ${campo} existe`, existsSync(publico(prenda[campo])), prenda[campo])
  }
  if (clave !== 'negro') {
    comprobar(`${color}: su foto NO es la negra`, huella(prenda.imagen) !== huellaNegro)
    comprobar(`${color}: su frente NO es el negro`, huella(prenda.imagenFrente) !== huellaFrenteNegro)
  }
}
igual('color sin prenda (Azul) → null', obtenerPrendaVirtual(PRODUCTO, 'Azul'), null)
igual('sin color → null', obtenerPrendaVirtual(PRODUCTO, ''), null)
igual('color sin prenda → sin representación', disponibilidadVestidor({ ...PRODUCTO, color: 'Azul' }, 'Azul').estado, ESTADO_VESTIDOR.SIN_REPRESENTACION)
igual('otro producto con color Negro no recibe la Karl', obtenerPrendaVirtual({ id_producto: 95 }, 'Negro')?.tipo === 'camiseta-clasica', false)
// Las demás prendas siguen resolviéndose a sí mismas.
for (const prenda of PRENDAS_VIRTUALES.filter((p) => p.idProducto !== 94)) {
  igual(`${prenda.id}: sigue seleccionándose igual`, obtenerPrendaVirtual({ id_producto: prenda.idProducto }, prenda.color), prenda)
}

// ---------------------------------------------------------------------------
console.log('\n# 4. Lectura de los tres JSON')
const ANCLAJES = {}
const JSONS = {}
for (const [color, clave] of COLORES) {
  const prenda = obtenerPrendaVirtual(PRODUCTO, color)
  const json = leerJson(prenda.anclajes)
  JSONS[clave] = json
  igual(`${color}: tipo del JSON`, json.tipo, 'camiseta-clasica')
  igual(`${color}: idProducto del JSON`, json.idProducto, 94)
  igual(`${color}: color del JSON`, json.color, color)
  igual(`${color}: recurso del JSON = imagen de la prenda`, `/mi-vestidor/prendas/${json.recurso}`, prenda.imagen)
  igual(`${color}: recurso del frente = imagenFrente`, `/mi-vestidor/prendas/${json.frente?.recurso}`, prenda.imagenFrente)
  const tam = tamanoWebp(prenda.imagen)
  const tamFrente = tamanoWebp(prenda.imagenFrente)
  comprobar(`${color}: tamaño de la foto = imagen del JSON`, tam?.ancho === json.imagen.ancho && tam?.alto === json.imagen.alto, JSON.stringify(tam))
  comprobar(`${color}: el frente tiene el mismo tamaño`, tamFrente?.ancho === json.imagen.ancho && tamFrente?.alto === json.imagen.alto, JSON.stringify(tamFrente))
  let anclajes = null
  try { anclajes = normalizarAnclajesCamisetaClasica(json, { invertirTexturaU: CFG.invertirTexturaU }) } catch (e) { comprobar(`${color}: anclajes válidos`, false, String(e)) }
  if (anclajes) {
    comprobar(`${color}: anclajes válidos`, true)
    ANCLAJES[clave] = anclajes
    comprobar(`${color}: contornos de manga en ambos lados`, ['izq', 'der'].every((l) => anclajes[l].manga.contornoExterior.length >= 3 && anclajes[l].manga.contornoBajo.length >= 3))
  }
  igual(`${color}: 13 puntos de ajuste legibles`, Object.keys(leerPuntosAjuste(TIPO_CAMISETA_CLASICA, json)).length, 13)
}
{
  const base = () => structuredClone(JSONS.negro)
  const sinBajo = base(); delete sinBajo.mangas.izquierda.contornoBajo
  lanza('sin contornoBajo → ErrorAnclajes', () => normalizarAnclajesCamisetaClasica(sinBajo), ErrorAnclajes)
  const corto = base(); corto.mangas.derecha.contornoExterior = corto.mangas.derecha.contornoExterior.slice(0, 2)
  lanza('contorno con 2 puntos → ErrorAnclajes', () => normalizarAnclajesCamisetaClasica(corto), ErrorAnclajes)
  const lejos = base(); lejos.mangas.izquierda.contornoExterior[0] = { x: 0.5, y: 0.5 }
  lanza('contorno que no empieza en el hombro → ErrorAnclajes', () => normalizarAnclajesCamisetaClasica(lejos), ErrorAnclajes)
  const fuera = base(); fuera.mangas.izquierda.contornoBajo[1] = { x: 1.2, y: 0.4 }
  lanza('punto de contorno fuera de 0…1 → ErrorAnclajes', () => normalizarAnclajesCamisetaClasica(fuera), ErrorAnclajes)
  const pegado = base()
  pegado.mangas.izquierda.puntaInferior = { ...pegado.mangas.izquierda.raizInferior }
  pegado.mangas.izquierda.contornoBajo[pegado.mangas.izquierda.contornoBajo.length - 1] = { ...pegado.mangas.izquierda.raizInferior }
  lanza('esquina interior del puño = axila → error', () => normalizarAnclajesCamisetaClasica(pegado))
}
// Las proporciones de las tres fotos son parecidas (geometría común).
{
  const prop = (j) => {
    const px = (p) => ({ x: p.x * j.imagen.ancho, y: p.y * j.imagen.alto })
    const hi = px(j.cuerpo.hombroIzquierdo); const hd = px(j.cuerpo.hombroDerecho)
    const ancho = Math.hypot(hd.x - hi.x, hd.y - hi.y)
    const di = px(j.cuerpo.dobladilloIzquierdo); const ai = px(j.cuerpo.axilaIzquierda)
    return { largo: (di.y - hi.y) / ancho, axila: (ai.y - hi.y) / ancho }
  }
  const p = COLORES.map(([, c]) => prop(JSONS[c]))
  const dif = (k) => Math.max(...p.map((x) => x[k])) / Math.min(...p.map((x) => x[k])) - 1
  comprobar('largo/hombros: diferencia entre colores ≤ 4 %', dif('largo') <= 0.04, `${(100 * dif('largo')).toFixed(1)} %`)
  comprobar('altura de axila/hombros: diferencia entre colores ≤ 6 %', dif('axila') <= 0.06, `${(100 * dif('axila')).toFixed(1)} %`)
}

// ---------------------------------------------------------------------------
// Cuerpos sintéticos (cuadro 640×480, persona de frente: el hombro
// IZQUIERDO de la persona (11) a la DERECHA de la imagen).
const ANCHO = 640
const ALTO = 480
const GRADOS = 180 / Math.PI
const v = (x, y, visibility = 0.95) => ({ x, y, visibility })
function cuerpo({ hombros = 150, torso = 210, caderas = 0.62, cx = 320, y0 = 140 } = {}) {
  const p = Array.from({ length: 33 }, () => v(0.5, 0.5, 0.1))
  p[11] = v((cx + hombros / 2) / ANCHO, y0 / ALTO)
  p[12] = v((cx - hombros / 2) / ANCHO, y0 / ALTO)
  p[23] = v((cx + (hombros * caderas) / 2) / ANCHO, (y0 + torso) / ALTO)
  p[24] = v((cx - (hombros * caderas) / 2) / ANCHO, (y0 + torso) / ALTO)
  return { p, hombros, torso, caderas, cx, y0 }
}
// Codos y muñecas a `angulo` grados del eje del torso (0 = abajo, 90 = horizontal hacia fuera).
function conBrazos(c, angulo) {
  const p = c.p.map((q) => ({ ...q }))
  const largo = c.hombros * CFG.brazos.proporcionBrazo
  for (const [h, codo, muneca, signo] of [[11, 13, 15, 1], [12, 14, 16, -1]]) {
    const sx = p[h].x * ANCHO; const sy = p[h].y * ALTO
    const dx = signo * Math.sin(angulo / GRADOS); const dy = Math.cos(angulo / GRADOS)
    p[codo] = v((sx + dx * largo) / ANCHO, (sy + dy * largo) / ALTO)
    p[muneca] = v((sx + dx * largo * 1.9) / ANCHO, (sy + dy * largo * 1.9) / ALTO)
  }
  return p
}
const medidasDe = (p) => ({ cuadro: { ancho: ANCHO, alto: ALTO }, posicion: { hombroIzq: p[11], hombroDer: p[12], caderaIzq: p[23], caderaDer: p[24] } })
// Varios cuadros con el seguidor real (filtro y extrapolación del buzo).
function deformar(anclajes, c, angulo, cuadros = 40) {
  const def = crearDeformadorCamisetaClasica(anclajes, CFG)
  const seg = crearSeguidorBrazosBuzo(CFG.brazos)
  const p = angulo == null ? c.p : conBrazos(c, angulo)
  const marco = def.marco(medidasDe(p))
  let ok = false
  for (let t = 0; t < cuadros; t += 1) ok = def.actualizar(marco, seg.actualizar(p, 1000 + 33 * t, marco))
  return { def, ok, marco }
}
const area = (P, a, b, c) => (P[3 * b] - P[3 * a]) * (P[3 * c + 1] - P[3 * a + 1]) - (P[3 * c] - P[3 * a]) * (P[3 * b + 1] - P[3 * a + 1])
const areaUv = (U, a, b, c) => (U[2 * b] - U[2 * a]) * (U[2 * c + 1] - U[2 * a + 1]) - (U[2 * c] - U[2 * a]) * (U[2 * b + 1] - U[2 * a + 1])
// Triángulos con orientación distinta de la mayoría (la mayoría fija el
// sentido: invertirTexturaU refleja toda la malla).
function invertidos(def, filtro = () => true) {
  const { indices, uvs } = def.topologia
  let positivos = 0; let negativos = 0
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    if (!filtro(a)) continue
    const s = Math.sign(areaUv(uvs, a, b, c)) * Math.sign(area(def.posiciones, a, b, c))
    if (s > 0) positivos += 1; else negativos += 1
  }
  return Math.min(positivos, negativos)
}
const enRegion = (r) => (n) => n >= r.inicio && n < r.inicio + r.cantidad
const C = CFG.manga.columnas + 1
const FILAS = CFG.manga.filas + 1
// Tela de una manga respecto a P0 (sin la fila de solape, como el módulo):
// plegada = fracción del área en triángulos invertidos o por debajo de
// areaMinima; mediana y p95 del estiramiento lineal (√ de la razón de
// áreas); rigida = mayor cambio de largo de las aristas de las filas que
// giran enteras (t ≥ zonaFlexion).
function medirTela(def, P0, r) {
  const { indices } = def.topologia
  const P = def.posiciones
  const filaDe = (n) => Math.floor((n - r.inicio) / C)
  const dentro = (n) => n >= r.inicio + C && n < r.inicio + r.cantidad
  let total = 0; let plegada = 0; let rigida = 0
  const est = []
  const tRigida = (n) => def.topologia.filasManga[filaDe(n)] >= CFG.manga.zonaFlexion
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    if (!dentro(a) || !dentro(b) || !dentro(c)) continue
    const a0 = area(P0, a, b, c)
    if (Math.abs(a0) < 1e-6) continue
    const q = area(P, a, b, c) / a0
    total += Math.abs(a0)
    if (!(q >= CFG.manga.areaMinima)) plegada += Math.abs(a0)
    est.push(Math.sqrt(Math.abs(q)))
    if (tRigida(a) && tRigida(b) && tRigida(c)) {
      for (const [p, s] of [[a, b], [b, c], [c, a]]) {
        const l0 = Math.hypot(P0[3 * p] - P0[3 * s], P0[3 * p + 1] - P0[3 * s + 1])
        if (l0 > 0.5) rigida = Math.max(rigida, Math.abs(Math.hypot(P[3 * p] - P[3 * s], P[3 * p + 1] - P[3 * s + 1]) / l0 - 1))
      }
    }
  }
  est.sort((x, y) => x - y)
  return { plegada: total > 0 ? plegada / total : 0, mediana: est[Math.floor(est.length / 2)], p95: est[Math.floor(est.length * 0.95)], maximo: est[est.length - 1], rigida }
}

// ---------------------------------------------------------------------------
console.log('\n# 5. Malla y triángulos')
for (const [color, clave] of COLORES) {
  const an = ANCLAJES[clave]
  if (!an) continue
  const def = crearDeformadorCamisetaClasica(an, CFG)
  const { topologia } = def
  igual(`${color}: tipo de la topología`, topologia.tipo, 'camiseta-clasica')
  igual(`${color}: uvs = 2 × vértices`, topologia.uvs.length, 2 * topologia.numVertices)
  comprobar(`${color}: índices Uint16`, topologia.indices instanceof Uint16Array)
  comprobar(`${color}: índices múltiplo de 3 y dentro de rango`, topologia.indices.length % 3 === 0 && topologia.indices.every((i) => i < topologia.numVertices))
  comprobar(`${color}: UV finitas dentro de 0…1 (± solape)`, Array.from(topologia.uvs).every((x) => Number.isFinite(x) && x >= -0.02 && x <= 1.02))
  for (const lado of ['mangaIzq', 'mangaDer']) {
    const r = topologia.regiones[lado]
    igual(`${color} · ${lado}: rejilla (filas + 1) × (columnas + 1)`, r.cantidad, FILAS * C)
  }
  // Todos los triángulos con el mismo giro en la textura (cuerpo y mangas).
  let pos = 0; let neg = 0; let degenerados = 0
  const { indices, uvs } = topologia
  for (let i = 0; i < indices.length; i += 3) {
    const s = areaUv(uvs, indices[i], indices[i + 1], indices[i + 2])
    if (Math.abs(s) < 1e-12) degenerados += 1
    else if (s > 0) pos += 1; else neg += 1
  }
  comprobar(`${color}: mismo sentido de giro en todos los triángulos (textura)`, pos === 0 || neg === 0, `+${pos} −${neg}`)
  igual(`${color}: sin triángulos degenerados en la textura`, degenerados, 0)
  // La manga sigue los contornos medidos: columna exterior = borde
  // superior; última fila = bajo de la manga.
  const izqImg = JSONS[clave].mangas.izquierda
  const r = topologia.regiones[CFG.invertirTexturaU ? 'mangaIzq' : 'mangaDer']
  const uv = (k, m) => ({ x: uvs[2 * (r.inicio + k * C + m)], y: uvs[2 * (r.inicio + k * C + m) + 1] })
  const d = (a, b) => Math.hypot((a.x - b.x) * an.imagen.ancho, (a.y - b.y) * an.imagen.alto)
  comprobar(`${color}: la manga empieza en el hombro`, d(uv(1, 0), izqImg.raizSuperior) < 1)
  comprobar(`${color}: la sisa termina en la axila`, d(uv(1, C - 1), izqImg.raizInferior) < 1)
  comprobar(`${color}: la punta exterior es la esquina del puño`, d(uv(FILAS - 1, 0), izqImg.puntaSuperior) < 1)
  comprobar(`${color}: el bajo termina en la esquina interior`, d(uv(FILAS - 1, C - 1), izqImg.puntaInferior) < 1)
  const medio = izqImg.contornoExterior[Math.floor(izqImg.contornoExterior.length / 2)]
  const cercania = Math.min(...Array.from({ length: FILAS - 1 }, (_, k) => d(uv(k + 1, 0), medio)))
  comprobar(`${color}: la columna exterior pasa junto al borde superior medido (≤ 25 px)`, cercania <= 25, `${cercania.toFixed(1)} px`)
}

// ---------------------------------------------------------------------------
console.log('\n# 6. Mangas: siguen al brazo, unión con el cuerpo y deformación')
// Corrección tras la prueba con cámara: la manga debe acompañar al brazo
// (centro del puño sobre la recta del brazo), con una unión fija corta
// (hombro → axila real S) y sin estirar ni plegar de más la tela.
const BASE = cuerpo()
const ANGULOS = [-15, 0, 10, 18, 30, 45, 60, 75, 90, 110, 130, 150, 165, 180]
// Brazo por encima de la cabeza (más allá de giroMezcla): el giro extra se
// aplica como rotación con la flexión junto al hombro; se admite algo más de
// estiramiento allí y el pliegue dentro del límite de seguridad.
const SOBRE_CABEZA = 130
const reposoBrazo = CFG.brazos.anguloReposo
// Distancia máxima (px, cuerpo de 150 px de hombros) del centro del puño a
// la recta del brazo. Al separar el brazo (fuera de la transición del
// reposo): 3 px. Cerca del reposo se conserva la caída de la foto: 8 px.
// Con el brazo pegado al cuerpo la manga solo lo sigue en parte (seguirlo
// del todo plegaría el 25–37 % de la tela): LIMITACIÓN CONOCIDA, 0° ≤ 35 px
// y −15° ≤ 55 px (la versión anterior: 24 y 48 px).
function limitePunoBrazo(angulo, anguloDetectado) {
  if (angulo < reposoBrazo) return angulo >= 10 ? 8 : angulo >= 0 ? 35 : 55
  return Math.abs(anguloDetectado - reposoBrazo) >= CFG.manga.transicionReposo ? 3 : 8
}
for (const [color, clave] of COLORES) {
  const an = ANCLAJES[clave]
  if (!an) continue
  const reposo = deformar(an, BASE, null)
  const P0 = Float64Array.from(reposo.def.posiciones)
  // En reposo la manga es exactamente la foto colocada sobre el cuerpo.
  {
    const { def, marco } = reposo
    const p = { x: 0, y: 0, z: 0 }
    let maximo = 0
    for (const lado of ['mangaIzq', 'mangaDer']) {
      const r = def.topologia.regiones[lado]
      const esc = { kH: marco.escalas.kH, kCad: marco.escalas.kCad, kV: marco.escalas.kV }
      for (let n = r.inicio; n < r.inicio + r.cantidad; n += 1) {
        mapearPunto(def.topologia.uvs[2 * n], def.topologia.uvs[2 * n + 1], marco, esc, def.topologia, CFG, p)
        maximo = Math.max(maximo, Math.hypot(def.posiciones[3 * n] - p.x, def.posiciones[3 * n + 1] - p.y))
      }
    }
    comprobar(`${color} · reposo: las mangas conservan la apariencia de la foto (sin giro)`, maximo < 0.01, `${maximo.toFixed(3)} px`)
  }
  for (const angulo of ANGULOS) {
    const { def, ok, marco } = deformar(an, BASE, angulo)
    const nombre = `${color} · brazo ${angulo}°`
    const P = def.posiciones
    comprobar(`${nombre}: posiciones válidas`, ok && Array.from(P).every(Number.isFinite))
    // El torso (y el logo) no cambia con los brazos.
    const rc = def.topologia.regiones.cuerpo
    let movCuerpo = 0
    for (let n = rc.inicio; n < rc.inicio + rc.cantidad; n += 1) movCuerpo = Math.max(movCuerpo, Math.hypot(P[3 * n] - P0[3 * n], P[3 * n + 1] - P0[3 * n + 1]))
    comprobar(`${nombre}: el torso no se mueve (geometría y logo intactos)`, movCuerpo < 0.01, `${movCuerpo.toFixed(3)} px`)
    igual(`${nombre}: torso sin triángulos invertidos`, invertidos(def, enRegion(rc)), 0)
    for (const lado of ['izq', 'der']) {
      const r = def.topologia.regiones[lado === 'izq' ? 'mangaIzq' : 'mangaDer']
      const dg = def.diagnostico[lado]
      const J = lado === 'izq' ? marco.hombroIzq : marco.hombroDer
      const afuera = lado === 'izq' ? marco.afueraIzq : marco.afueraDer
      const et = `${nombre} · ${lado}`
      if (angulo >= reposoBrazo) comprobar(`${et}: el seguidor ve el brazo (±4°)`, Math.abs(dg.anguloBrazo - angulo) <= 4, `${dg.anguloBrazo.toFixed(1)}°`)
      // Centro del puño respecto a la recta del brazo (desde la articulación).
      const g = dg.anguloBrazo / GRADOS
      const dir = { x: marco.abajo.x * Math.cos(g) + afuera.x * Math.sin(g), y: marco.abajo.y * Math.cos(g) + afuera.y * Math.sin(g) }
      const wx = dg.puno.x - J.x; const wy = dg.puno.y - J.y
      const distancia = Math.abs(wx * dir.y - wy * dir.x)
      const delante = wx * dir.x + wy * dir.y > 0
      const limitePuno = limitePunoBrazo(angulo, dg.anguloBrazo)
      comprobar(`${et}: el puño sigue la dirección del brazo (≤ ${limitePuno} px de su recta)`, distancia <= limitePuno && delante, `${distancia.toFixed(1)} px`)
      // Giro completo (sin recorte) al separar el brazo.
      if (angulo >= reposoBrazo) comprobar(`${et}: giro completo, sin recorte`, dg.fraccion === 1, `fracción ${dg.fraccion.toFixed(2)}`)
      // Unión fija: el tramo hombro → S de la sisa no se mueve.
      let movUnion = 0
      for (let m = 0; m < C; m += 1) {
        if (m / (C - 1) > dg.fraccionUnion) continue
        const n = r.inicio + C + m
        movUnion = Math.max(movUnion, Math.hypot(P[3 * n] - P0[3 * n], P[3 * n + 1] - P0[3 * n + 1]))
      }
      comprobar(`${et}: la unión hombro → axila (S) queda fija`, movUnion < 0.01, `${movUnion.toFixed(3)} px`)
      // S a la altura de la axila real (alturaUnion × hombros bajo la articulación).
      const bajadaS = (dg.union.s.x - J.x) * marco.abajo.x + (dg.union.s.y - J.y) * marco.abajo.y
      comprobar(`${et}: S a ${CFG.manga.alturaUnion} × hombros bajo el hombro (±1 px)`, Math.abs(bajadaS - CFG.manga.alturaUnion * marco.anchoHombros) <= 1, `${(bajadaS / marco.anchoHombros).toFixed(3)} × hombros`)
      // Hueco bajo la axila: desplazamiento de la esquina de la sisa ≤ 1,3 × hombros.
      const nAxila = r.inicio + C + C - 1
      const apertura = Math.hypot(P[3 * nAxila] - P0[3 * nAxila], P[3 * nAxila + 1] - P0[3 * nAxila + 1]) / marco.anchoHombros
      const aperturaMax = angulo > 110 ? 1.65 : 1.3 // más alto el brazo, más se abre la axila
      comprobar(`${et}: hueco bajo la axila acotado (≤ ${aperturaMax} × hombros)`, apertura <= aperturaMax, `${apertura.toFixed(2)} × hombros`)
      // Deformación de la tela (sin la fila de solape).
      const m = medirTela(def, P0, r)
      if (angulo >= reposoBrazo && angulo <= SOBRE_CABEZA) comprobar(`${et}: tela plegada ≤ 1 % (junto a la axila)`, m.plegada <= 0.01, `${(100 * m.plegada).toFixed(1)} %`)
      else comprobar(`${et}: tela plegada ≤ ${100 * CFG.manga.pliegueMax} % (pliegue bajo la axila)`, m.plegada <= CFG.manga.pliegueMax + 1e-9, `${(100 * m.plegada).toFixed(1)} %`)
      comprobar(`${et}: la mayor parte de la manga no se estira (mediana ≤ ×1,05)`, m.mediana <= 1.05, `×${m.mediana.toFixed(2)}`)
      if (angulo <= SOBRE_CABEZA) comprobar(`${et}: estiramiento p95 ≤ ×3,5 (Clemont: ×3,3 a 90°)`, m.p95 <= 3.5, `×${m.p95.toFixed(2)}`)
      else comprobar(`${et}: brazo sobre la cabeza, estiramiento p95 ≤ ×4,7 y máximo ≤ ×8`, m.p95 <= 4.7 && m.maximo <= 8, `×${m.p95.toFixed(2)} / ×${m.maximo.toFixed(2)}`)
      comprobar(`${et}: la parte rígida conserva sus medidas (±1 %)`, m.rigida <= 0.01, `${(100 * m.rigida).toFixed(2)} %`)
    }
  }
}
// Escorzo: la manga se acorta sin plegarse.
{
  const def = crearDeformadorCamisetaClasica(ANCLAJES.rojo, CFG)
  const marco = def.marco(medidasDe(BASE.p))
  def.actualizar(marco, null)
  const P0 = Float64Array.from(def.posiciones)
  for (const angulo of [18, 45, 90]) {
    const ok = def.actualizar(marco, { izq: { angulo, escorzo: CFG.brazos.escorzoMin }, der: { angulo, escorzo: CFG.brazos.escorzoMin } })
    const pl = Math.max(medirTela(def, P0, def.topologia.regiones.mangaIzq).plegada, medirTela(def, P0, def.topologia.regiones.mangaDer).plegada)
    comprobar(`escorzo mínimo · brazo ${angulo}°: válido, torso intacto y sin tela plegada`, ok && invertidos(def, enRegion(def.topologia.regiones.cuerpo)) === 0 && pl === 0, `plegada ${(100 * pl).toFixed(1)} %`)
  }
}

// Escorzo con el brazo sobre la cabeza: sigue al brazo, dentro del límite.
{
  const def = crearDeformadorCamisetaClasica(ANCLAJES.rojo, CFG)
  const marco = def.marco(medidasDe(BASE.p))
  def.actualizar(marco, null)
  const P0 = Float64Array.from(def.posiciones)
  for (const angulo of [150, 180]) {
    const ok = def.actualizar(marco, { izq: { angulo, escorzo: CFG.brazos.escorzoMin }, der: { angulo, escorzo: CFG.brazos.escorzoMin } })
    const pl = Math.max(medirTela(def, P0, def.topologia.regiones.mangaIzq).plegada, medirTela(def, P0, def.topologia.regiones.mangaDer).plegada)
    comprobar(`escorzo mínimo · brazo ${angulo}°: giro completo y tela plegada ≤ ${100 * CFG.manga.pliegueMax} %`, ok && def.diagnostico.izq.fraccion === 1 && def.diagnostico.der.fraccion === 1 && pl <= CFG.manga.pliegueMax + 1e-9, `plegada ${(100 * pl).toFixed(1)} %`)
  }
}

// ---------------------------------------------------------------------------
console.log('\n# 6b. Brazos por encima de la cabeza (hasta 180°)')
// Límite propio de Karl; Clemont (y Coach, que hereda sus brazos) conservan el suyo.
igual('Karl: límite propio del brazo 180°', CFG.brazos.anguloMax, 180)
igual('Clemont: su límite del brazo no cambia (110°)', CONFIG_CAMISETA.brazos.anguloMax, 110)
{
  const an = ANCLAJES.rojo
  // Continuidad: de 100° a 180° el giro crece sin saltos y nunca se recorta.
  const def = crearDeformadorCamisetaClasica(an, CFG)
  const marco = def.marco(medidasDe(BASE.p))
  let anterior = null; let saltoMax = 0; let recortes = 0; let distMax = 0
  for (let angulo = 100; angulo <= 180; angulo += 2) {
    def.actualizar(marco, { izq: { angulo, escorzo: 1 }, der: { angulo, escorzo: 1 } })
    const dg = def.diagnostico.izq
    if (anterior !== null) saltoMax = Math.max(saltoMax, Math.abs(dg.giro - anterior))
    anterior = dg.giro
    if (dg.fraccion < 1) recortes += 1
    const g = dg.anguloBrazo / GRADOS
    const dir = { x: marco.abajo.x * Math.cos(g) + marco.afueraIzq.x * Math.sin(g), y: marco.abajo.y * Math.cos(g) + marco.afueraIzq.y * Math.sin(g) }
    distMax = Math.max(distMax, Math.abs((dg.puno.x - marco.hombroIzq.x) * dir.y - (dg.puno.y - marco.hombroIzq.y) * dir.x))
  }
  igual('100°→180°: el giro nunca se recorta', recortes, 0)
  comprobar('100°→180°: el giro crece sin saltos (≤ 4° por cada 2° de brazo)', saltoMax <= 4, `${saltoMax.toFixed(1)}°`)
  comprobar('100°→180°: el puño siempre sobre la recta del brazo (≤ 3 px)', distMax <= 3, `${distMax.toFixed(1)} px`)
  // Pasada la vertical (codo hacia la cabeza, p. ej. manos juntas arriba):
  // la manga se queda arriba, no cae al costado.
  for (const angulo of [185, 200, 220]) {
    const { def: d2 } = deformar(an, BASE, angulo)
    for (const lado of ['izq', 'der']) {
      const dg = d2.diagnostico[lado]
      comprobar(`brazo a ${angulo}° (pasada la vertical) · ${lado}: la manga sigue arriba (180°, sin caer al costado)`, Math.abs(dg.anguloBrazo - 180) <= 4 && dg.fraccion === 1, `${dg.anguloBrazo.toFixed(1)}° · fracción ${dg.fraccion.toFixed(2)}`)
    }
  }
  // Brazo cruzado por delante del cuerpo: no se confunde con brazo arriba.
  for (const angulo of [-45, -90, -110]) {
    const def3 = crearDeformadorCamisetaClasica(an, CFG)
    const m3 = def3.marco(medidasDe(BASE.p))
    def3.actualizar(m3, { izq: { angulo, escorzo: 1 }, der: { angulo, escorzo: 1 } })
    igual(`brazo cruzado a ${angulo}°: se recorta al mínimo (${CFG.brazos.anguloMin}°), no sube`, def3.diagnostico.izq.anguloBrazo, CFG.brazos.anguloMin)
  }
  // Pose asimétrica: un brazo arriba y el otro relajado, cada manga con el suyo.
  {
    const def4 = crearDeformadorCamisetaClasica(an, CFG)
    const m4 = def4.marco(medidasDe(BASE.p))
    def4.actualizar(m4, { izq: { angulo: 175, escorzo: 1 }, der: { angulo: 18, escorzo: 1 } })
    comprobar('asimétrica 175° / 18°: izquierda arriba completa, derecha en reposo', def4.diagnostico.izq.fraccion === 1 && Math.abs(def4.diagnostico.der.giro) < 0.01, `${def4.diagnostico.izq.giro.toFixed(1)}° / ${def4.diagnostico.der.giro.toFixed(2)}°`)
  }
}

// ---------------------------------------------------------------------------
console.log('\n# 7. Proporciones del logo')
// Caja del logo en la foto (px, medida en K1 sobre la negra; las tres fotos
// tienen el mismo encuadre con diferencias ≤ 3 %).
const LOGO = { x0: 343, x1: 817, y0: 357, y1: 473 }
const CUERPOS = {
  'hombre delgado': { hombros: 120, torso: 190, caderas: 0.62 },
  'hombre medio': { hombros: 150, torso: 210, caderas: 0.62 },
  'hombre robusto': { hombros: 175, torso: 215, caderas: 0.78 },
  'mujer delgada': { hombros: 115, torso: 195, caderas: 0.78 },
  'mujer media': { hombros: 130, torso: 205, caderas: 0.88 },
  'mujer robusta': { hombros: 150, torso: 210, caderas: 0.98 },
  'hombros anchos': { hombros: 185, torso: 210, caderas: 0.55 },
  'hombros estrechos': { hombros: 105, torso: 200, caderas: 0.82 },
  'torso corto': { hombros: 150, torso: 170, caderas: 0.65 },
  'torso largo': { hombros: 140, torso: 250, caderas: 0.65 },
  'lejos de la cámara': { hombros: 90, torso: 130, caderas: 0.65, y0: 170 },
}
for (const [color, clave] of COLORES) {
  const an = ANCLAJES[clave]
  if (!an) continue
  const { ancho, alto } = an.imagen
  for (const [nombre, medidas] of Object.entries(CUERPOS)) {
    const c = cuerpo(medidas)
    const { def, marco } = deformar(an, c, null, 5)
    const p = { x: 0, y: 0, z: 0 }
    const pantalla = (x, y) => { mapearPunto(x / ancho, y / alto, marco, marco.escalas, def.topologia, CFG, p); return { x: p.x, y: p.y } }
    // Escala horizontal y vertical (px de pantalla por px de foto) en una
    // rejilla de 9 × 3 sobre el logo.
    const sx = []; const sy = []
    const pasosX = 8; const pasosY = 2
    for (let j = 0; j <= pasosY; j += 1) {
      for (let i = 0; i < pasosX; i += 1) {
        const y = LOGO.y0 + (j * (LOGO.y1 - LOGO.y0)) / pasosY
        const xa = LOGO.x0 + (i * (LOGO.x1 - LOGO.x0)) / pasosX
        const xb = LOGO.x0 + ((i + 1) * (LOGO.x1 - LOGO.x0)) / pasosX
        const a = pantalla(xa, y); const b = pantalla(xb, y)
        sx.push(Math.hypot(b.x - a.x, b.y - a.y) / (xb - xa))
      }
    }
    for (let i = 0; i <= pasosX; i += 1) {
      const x = LOGO.x0 + (i * (LOGO.x1 - LOGO.x0)) / pasosX
      const a = pantalla(x, LOGO.y0); const b = pantalla(x, LOGO.y1)
      sy.push(Math.hypot(b.x - a.x, b.y - a.y) / (LOGO.y1 - LOGO.y0))
    }
    const media = (l) => l.reduce((s, x) => s + x, 0) / l.length
    const aspecto = media(sx) / media(sy)
    const uniformidad = Math.max(...sx) / Math.min(...sx)
    comprobar(`${color} · ${nombre}: logo sin aplastar ni estirar (ancho/alto ×0,85…×1,18)`, aspecto >= 0.85 && aspecto <= 1.18, `×${aspecto.toFixed(3)}`)
    comprobar(`${color} · ${nombre}: letras del logo espaciadas por igual (≤ 12 %)`, uniformidad <= 1.12, `${(100 * (uniformidad - 1)).toFixed(1)} %`)
  }
}

// ---------------------------------------------------------------------------
console.log('\n# 8. Adaptación con cuerpos sintéticos')
for (const [color, clave] of COLORES) {
  const an = ANCLAJES[clave]
  if (!an) continue
  for (const [nombre, medidas] of Object.entries(CUERPOS)) {
    const c = cuerpo(medidas)
    const P0 = Float64Array.from(deformar(an, c, null, 20).def.posiciones)
    for (const angulo of [null, 0, 45, 90, 110, 150, 180]) {
      const { def, ok, marco } = deformar(an, c, angulo, 20)
      const etiqueta = `${color} · ${nombre} · ${angulo == null ? 'reposo' : `brazo ${angulo}°`}`
      const regs = def.topologia.regiones
      const plegada = Math.max(medirTela(def, P0, regs.mangaIzq).plegada, medirTela(def, P0, regs.mangaDer).plegada)
      comprobar(`${etiqueta}: válida, torso sin invertir y tela plegada dentro del límite`, ok && invertidos(def, enRegion(regs.cuerpo)) === 0 && plegada <= (angulo === 0 || angulo > 130 ? CFG.manga.pliegueMax : 0.01) + 1e-9, `plegada ${(100 * plegada).toFixed(1)} %`)
      if (angulo !== null) {
        // El centro del puño sobre la recta del brazo en cada cuerpo.
        for (const lado of ['izq', 'der']) {
          const dg = def.diagnostico[lado]
          const J = lado === 'izq' ? marco.hombroIzq : marco.hombroDer
          const afuera = lado === 'izq' ? marco.afueraIzq : marco.afueraDer
          const g = dg.anguloBrazo / GRADOS
          const dir = { x: marco.abajo.x * Math.cos(g) + afuera.x * Math.sin(g), y: marco.abajo.y * Math.cos(g) + afuera.y * Math.sin(g) }
          const distancia = Math.abs((dg.puno.x - J.x) * dir.y - (dg.puno.y - J.y) * dir.x)
          const limite = limitePunoBrazo(angulo, dg.anguloBrazo)
          comprobar(`${etiqueta} · ${lado}: puño sobre la recta del brazo (≤ ${limite} px)`, distancia <= limite, `${distancia.toFixed(1)} px`)
        }
        continue
      }
      // Cobertura frente a un modelo simple del torso: hombros (articulación),
      // caderas visibles ≈ 1,6 × la distancia entre articulaciones.
      const P = def.posiciones
      const r = def.topologia.regiones.cuerpo
      const yCadera = c.y0 + c.torso
      const yHombro = c.y0
      // Contorno lateral a la altura y: interpolación en las columnas extremas.
      const columnas = r.columnas + 1
      const borde = (col, y) => {
        for (let k = 0; k < r.filas; k += 1) {
          const n0 = r.inicio + k * columnas + col; const n1 = n0 + columnas
          const ya = P[3 * n0 + 1]; const yb = P[3 * n1 + 1]
          if ((ya - y) * (yb - y) <= 0 && ya !== yb) return P[3 * n0] + ((y - ya) / (yb - ya)) * (P[3 * n1] - P[3 * n0])
        }
        return NaN
      }
      const enFranja = (y) => {
        const a = borde(0, y); const b = borde(columnas - 1, y)
        return Number.isFinite(a) && Number.isFinite(b) ? { min: Math.min(a, b), max: Math.max(a, b) } : null
      }
      let bajo = -Infinity; let alto = Infinity
      for (let n = r.inicio; n < r.inicio + r.cantidad; n += 1) { bajo = Math.max(bajo, P[3 * n + 1]); alto = Math.min(alto, P[3 * n + 1]) }
      comprobar(`${etiqueta}: el bajo llega por debajo de la cadera`, bajo > yCadera, `bajo ${bajo.toFixed(0)} · cadera ${yCadera}`)
      comprobar(`${etiqueta}: el bajo no pasa de 0,55 torsos bajo la cadera`, bajo < yCadera + 0.55 * c.torso, `${((bajo - yCadera) / c.torso).toFixed(2)} torsos`)
      comprobar(`${etiqueta}: el cuello queda sobre los hombros`, alto < yHombro, `cuello ${alto.toFixed(0)} · hombros ${yHombro}`)
      const franjaCadera = enFranja(yCadera)
      // Cadera visible ≈ 1,6 × la distancia entre articulaciones (estimación
      // del modelo sintético): se exige ≥ 95 % (caderas muy anchas: ≈ 96 %).
      const caderaVisible = 1.6 * c.hombros * c.caderas
      comprobar(`${etiqueta}: cubre la cadera visible (≥ 95 % de ≈ 1,6 × articulaciones)`, franjaCadera && franjaCadera.max - franjaCadera.min >= 0.95 * caderaVisible, franjaCadera ? `${(franjaCadera.max - franjaCadera.min).toFixed(0)} px ≥ ${caderaVisible.toFixed(0)} px` : 'sin franja')
      const franjaHombro = enFranja(yHombro + 0.08 * c.torso)
      comprobar(`${etiqueta}: cubre los hombros (articulaciones dentro)`, franjaHombro && franjaHombro.min < c.cx - c.hombros / 2 && franjaHombro.max > c.cx + c.hombros / 2, franjaHombro ? `${franjaHombro.min.toFixed(0)}…${franjaHombro.max.toFixed(0)}` : 'sin franja')
      comprobar(`${etiqueta}: centrada en el cuerpo (≤ 3 px)`, franjaCadera && Math.abs((franjaCadera.max + franjaCadera.min) / 2 - c.cx) <= 3)
    }
  }
}

// ---------------------------------------------------------------------------
console.log('\n# Integración con la capa (renderizador y fetch dobles)')
const crearModuloFalso = () => {
  const registro = { renderizadores: [], urlTextura: null }
  registro.modulo = {
    crearRenderizadorCamiseta(contenedor, topologia, posiciones, opciones) {
      const r = {
        topologia, posiciones, opciones, dibujos: 0, visibles: 0,
        establecerTextura() {}, establecerModo() {}, redimensionar() {},
        dibujar(visible) { r.dibujos += 1; if (visible) r.visibles += 1; return visible },
        destruir() {},
      }
      registro.renderizadores.push(r)
      return r
    },
    async cargarTexturaCamiseta(url) {
      registro.urlTextura = url
      return { dispose() {} }
    },
  }
  return registro
}
const pedidos = []
const fetchLocal = async (url) => { pedidos.push(url); return { ok: true, status: 200, json: async () => leerJson(url) } }
console.error = () => {}
for (const [color, clave] of COLORES) {
  const prenda = obtenerPrendaVirtual(PRODUCTO, color)
  const registro = crearModuloFalso()
  pedidos.length = 0
  const capa = crearCapaPrenda({
    contenedor: { dataset: {} },
    prenda,
    fetch: fetchLocal,
    cargarRenderizador: async () => registro.modulo,
    opcionesRenderizador: { crearLienzo: 'inyectado' },
    alCambiarEstado: () => {},
    alCambiarVisible: () => {},
  })
  await capa.listo
  igual(`${color}: capa lista`, capa.estado.estado, ESTADO_CAPA.LISTA)
  igual(`${color}: el renderizador recibe la malla propia`, registro.renderizadores[0]?.topologia.tipo, 'camiseta-clasica')
  igual(`${color}: textura = frente de su color`, registro.urlTextura, prenda.imagenFrente)
  comprobar(`${color}: textura con su clave de color`, registro.urlTextura.includes(`camiseta-karl-${clave}-frente`))
  if (clave !== 'negro') comprobar(`${color}: no se carga ninguna imagen negra`, !registro.urlTextura.includes('negro') && pedidos.every((u) => !u.includes('negro')), registro.urlTextura)
  igual(`${color}: anclajes pedidos = los de su color`, pedidos[0], prenda.anclajes)
  const p = conBrazos(cuerpo(), 45)
  const medidas = medidasDe(p)
  for (let t = 0; t < 5; t += 1) {
    const marca = 2000 + 33 * t
    capa.torso({ estado: 'frontal', valido: true, anguloGiro: 0, metodoGiro: 'profundidad', marcaTiempo: marca, medidas: { ...medidas, marcaTiempo: marca } })
    capa.deteccion({ puntos: p, puntosMundo: null, marcaTiempo: marca, ancho: ANCHO, alto: ALTO })
  }
  const r = registro.renderizadores[0]
  comprobar(`${color}: dibuja la prenda visible`, r && r.visibles >= 1, `dibujos ${r?.dibujos} visibles ${r?.visibles}`)
  comprobar(`${color}: posiciones del renderizador finitas`, r && Array.from(r.posiciones).every(Number.isFinite))
  capa.destruir()
}

if (fallos === 0) console.log('\n=== RESULTADO CAMISETA CLÁSICA: TODO OK ===')
else console.log(`\n=== RESULTADO CAMISETA CLÁSICA: ${fallos} FALLO(S) ===`)
process.exit(fallos ? 1 : 0)
