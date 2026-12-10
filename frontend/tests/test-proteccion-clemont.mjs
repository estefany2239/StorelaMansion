// Pruebas de PROTECCIÓN de las prendas virtuales Clemont (etapa 1 del plan
// de MI VESTIDOR). Fijan el comportamiento actual del producto 49 en sus
// colores Negro y Rosado para que ninguna etapa posterior lo rompa.
// Solo leen: no modifican código, datos ni archivos. Sin navegador ni red.
// Se ejecutan con: node tests/test-proteccion-clemont.mjs

import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { esCompatibleVestidor } from '../src/features/mi-vestidor/utils/compatibilidad.js'
import { obtenerTipoPorCategoria, obtenerTipoPrenda, leerPuntosAjuste } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { PRENDAS_VIRTUALES, obtenerPrendaVirtual } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
import * as configCamiseta from '../src/features/mi-vestidor/utils/configCamiseta.js'

const { dimensionesImagen } = await import('../../scripts/mi-vestidor/reproducir-registro.mjs')

let fallos = 0
let avisos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) =>
  comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const avisar = (nombre, detalle) => {
  console.log(`AVISO - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  avisos += 1
}

const RAIZ_FRONTEND = new URL('../', import.meta.url)
const leerFuente = (ruta) => readFileSync(new URL(ruta, RAIZ_FRONTEND), 'utf8')
const archivoPublico = (rutaWeb) => new URL(`public${rutaWeb}`, RAIZ_FRONTEND)

// ---------------------------------------------------------------------------
// Línea base (7-dic-2026). Si un cambio en estos archivos es INTENCIONAL,
// actualiza aquí el hash después de comprobar las Clemont en el navegador.
// ---------------------------------------------------------------------------
const CLEMONT = Object.freeze({
  negro: {
    id: 'camiseta-negra-clemont',
    color: 'Negro',
    archivos: {
      imagen: ['/mi-vestidor/prendas/camiseta-negra-clemont.webp', '524f7855b3a35f0c934b7c1f991b41e90a74f728dc0cc3c923a3f785de89c57f'],
      imagenFrente: ['/mi-vestidor/prendas/camiseta-negra-clemont-frente.webp', '3264595a7b04a398f92c848aa6414dac2274702c2090aeece7f53ae99e789b8e'],
      anclajes: ['/mi-vestidor/prendas/anclajes-camiseta-negra-clemont.json', '17667aed4dd9310ee0f62dadc32f37961683ba058a6c080fb52ea1f9f4f6d982'],
    },
  },
  rosado: {
    id: 'camiseta-rosada-clemont',
    color: 'Rosado',
    archivos: {
      imagen: ['/mi-vestidor/prendas/camiseta-rosada-clemont.webp', '71128e9158aba3fa3520939d2c7b4e2df831e177eda7136a26f748151bd0377d'],
      imagenFrente: ['/mi-vestidor/prendas/camiseta-rosada-clemont-frente.webp', 'a81593fdf3f024fe4f900bfe6fdc6cac39605adaa9f1816eed4de29374d3dd67'],
      anclajes: ['/mi-vestidor/prendas/anclajes-camiseta-rosada-clemont.json', 'ed0ad297d911ee0994eb414707dec0d17092dcb7744ee864b11d03fe04fafd00'],
    },
  },
})
const ID_PRODUCTO = 49

// Variantes como las entrega useCatalogo.adaptarVariante: una por talla y
// color, con id = id_variante y el id_producto real del grupo.
const variante = (idVariante, color, talla = 'M') => ({
  id: idVariante,
  id_variante: idVariante,
  grupoId: ID_PRODUCTO,
  id_producto: ID_PRODUCTO,
  name: 'Camiseta Clemont',
  categoryId: 'camisetas',
  size: talla,
  color,
})

// ===========================================================================
console.log('\n--- 1. Compatibilidad del producto 49 ---')
// ===========================================================================

// categoryId se deriva en useCatalogo.js (no exportado y dependiente de
// import.meta.env): se reproduce su regla leyendo la fuente real.
const fuenteCatalogo = leerFuente('src/shared/hooks/useCatalogo.js')
const bloqueMapa = fuenteCatalogo.match(/const ID_CATEGORIA = \{([\s\S]*?)\}/)?.[1] ?? ''
const ID_CATEGORIA = Object.fromEntries(
  [...bloqueMapa.matchAll(/(\w+)\s*:\s*'([^']*)'/g)].map(([, nombre, id]) => [nombre, id]),
)
igual('useCatalogo: ID_CATEGORIA["camisetas"]', ID_CATEGORIA.camisetas, 'camisetas')
comprobar(
  'useCatalogo: categoryId = ID_CATEGORIA[categoría sin tildes] || categoría',
  /categoryId:\s*ID_CATEGORIA\[categoria\]\s*\|\|\s*categoria/.test(fuenteCatalogo) &&
    /const categoria = sinTildes\(p\.categoria \|\| ''\)/.test(fuenteCatalogo),
)
const sinTildes = (texto) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const categoryIdDe = (nombreApi) => {
  const c = sinTildes(nombreApi || '')
  return ID_CATEGORIA[c] || c
}
igual('categoría de la API «Camisetas» → categoryId "camisetas"', categoryIdDe('Camisetas'), 'camisetas')
comprobar('el tipo camiseta está registrado para "camisetas"', obtenerTipoPorCategoria('camisetas')?.id === 'camiseta')

for (const [clave, datos] of Object.entries(CLEMONT)) {
  for (const [idVariante, talla] of [[215, 'M'], [216, 'S'], [217, 'L']]) {
    comprobar(`49 · ${datos.color} · talla ${talla}: compatible con MI VESTIDOR`, esCompatibleVestidor(variante(idVariante, datos.color, talla)) === true, clave)
  }
}
comprobar('producto con categoría «Camisetas» desde la API: compatible',
  esCompatibleVestidor({ id_producto: ID_PRODUCTO, categoryId: categoryIdDe('Camisetas'), color: 'Negro' }))
comprobar('sin categoryId: no compatible', esCompatibleVestidor({ id_producto: ID_PRODUCTO, color: 'Negro' }) === false)

// ===========================================================================
console.log('\n--- 2. Cada color encuentra SU representación ---')
// ===========================================================================

// Desde el buzo Coach (tipo «buzo», producto 83) hay más prendas locales; las
// del producto 49 siguen siendo exactamente las 2 camisetas Clemont.
const prendas49 = PRENDAS_VIRTUALES.filter((p) => p.idProducto === ID_PRODUCTO)
igual('exactamente 2 prendas virtuales del producto 49', prendas49.length, 2)
igual('las 2 del producto 49 son las Clemont negra y rosada, de tipo camiseta',
  prendas49.map((p) => `${p.id}:${p.tipo}`).join(), 'camiseta-negra-clemont:camiseta,camiseta-rosada-clemont:camiseta')
igual('las Clemont siguen primeras en PRENDAS_VIRTUALES (prioridad intacta)',
  PRENDAS_VIRTUALES.slice(0, 2).map((p) => p.id).join(), 'camiseta-negra-clemont,camiseta-rosada-clemont')
comprobar('ninguna otra prenda local usa el producto 49 ni archivos Clemont',
  PRENDAS_VIRTUALES.slice(2).every((p) => p.idProducto !== ID_PRODUCTO && ![p.imagen, p.imagenFrente, p.anclajes].some((r) => /clemont/i.test(r))))
comprobar('configCamiseta reexporta las mismas prendas', configCamiseta.PRENDAS_VIRTUALES === PRENDAS_VIRTUALES && configCamiseta.obtenerPrendaVirtual === obtenerPrendaVirtual)

for (const [clave, datos] of Object.entries(CLEMONT)) {
  const prenda = obtenerPrendaVirtual(variante(215, datos.color), datos.color)
  igual(`49 + ${datos.color} → ${datos.id}`, prenda?.id, datos.id)
  igual(`${datos.id}: tipo camiseta`, prenda?.tipo, 'camiseta')
  igual(`${datos.id}: idProducto 49`, prenda?.idProducto, ID_PRODUCTO)
  igual(`${datos.id}: color ${datos.color}`, prenda?.color, datos.color)
  igual(`${datos.id}: origen local`, prenda?.origen, 'local')
  comprobar(`${datos.id}: inmutable`, Object.isFrozen(prenda))
  for (const campo of ['imagen', 'imagenFrente', 'anclajes']) {
    igual(`${datos.id}: ruta de ${campo}`, prenda?.[campo], datos.archivos[campo][0])
  }
  for (const escrito of [datos.color.toLowerCase(), ` ${datos.color.toUpperCase()} `]) {
    igual(`${datos.id}: color escrito «${escrito}»`, obtenerPrendaVirtual(variante(215, escrito), escrito)?.id, datos.id)
  }
  igual(`${datos.id}: id_producto como texto "49"`, obtenerPrendaVirtual({ id_producto: '49' }, datos.color)?.id, datos.id)
  comprobar(`${datos.id}: todas las tallas comparten la MISMA prenda (identidad estable)`,
    [215, 216, 217, 300].every((idV) => obtenerPrendaVirtual(variante(idV, datos.color), datos.color) === prenda))
  igual(`${datos.id}: no se identifica por id de variante`, obtenerPrendaVirtual({ id: ID_PRODUCTO, id_producto: 12 }, datos.color), null)
}

// ===========================================================================
console.log('\n--- 3. La selección de color no mezcla representaciones ---')
// ===========================================================================

const negra = obtenerPrendaVirtual({ id_producto: ID_PRODUCTO }, 'Negro')
const rosada = obtenerPrendaVirtual({ id_producto: ID_PRODUCTO }, 'Rosado')
comprobar('negra y rosada son prendas distintas', negra && rosada && negra !== rosada && negra.id !== rosada.id)
const rutasNegra = new Set([negra.imagen, negra.imagenFrente, negra.anclajes])
comprobar('no comparten ningún archivo', [rosada.imagen, rosada.imagenFrente, rosada.anclajes].every((r) => !rutasNegra.has(r)))
comprobar('cada ruta nombra su propio color', [...rutasNegra].every((r) => r.includes('negra')) && [rosada.imagen, rosada.imagenFrente, rosada.anclajes].every((r) => r.includes('rosada')))

// MiVestidor.jsx elige la prenda con: colorSeleccionado || product?.color.
const fuenteVestidor = leerFuente('src/features/mi-vestidor/MiVestidor.jsx')
comprobar('MiVestidor usa obtenerPrendaVirtual(product, colorSeleccionado || product?.color)',
  fuenteVestidor.includes('obtenerPrendaVirtual(product, colorSeleccionado || product?.color)'))
const prendaComoVestidor = (product, colorSeleccionado) => obtenerPrendaVirtual(product, colorSeleccionado || product?.color)
igual('variante Rosado abierta + color elegido Negro → negra', prendaComoVestidor(variante(215, 'Rosado'), 'Negro')?.id, CLEMONT.negro.id)
igual('variante Negro abierta + color elegido Rosado → rosada', prendaComoVestidor(variante(215, 'Negro'), 'Rosado')?.id, CLEMONT.rosado.id)
igual('sin color elegido → color de la variante abierta (Rosado)', prendaComoVestidor(variante(215, 'Rosado'), '')?.id, CLEMONT.rosado.id)
igual('sin color elegido → color de la variante abierta (Negro)', prendaComoVestidor(variante(215, 'Negro'), undefined)?.id, CLEMONT.negro.id)
let alterna = true
for (let i = 0; i < 6; i += 1) {
  const color = alterna ? 'Negro' : 'Rosado'
  if (prendaComoVestidor(variante(215, 'Negro'), color)?.color !== color) alterna = null
  if (alterna !== null) alterna = !alterna
}
comprobar('cambios repetidos Negro ↔ Rosado devuelven siempre la prenda de ese color', alterna !== null)
for (const otro of ['Rosa', 'Blanco', 'Negro Rosado', 'Gris', 'Negra']) {
  igual(`49 + «${otro}» → sin representación (nunca otra camiseta)`, obtenerPrendaVirtual({ id_producto: ID_PRODUCTO }, otro), null)
}
igual('otro producto en Negro → null', obtenerPrendaVirtual({ id_producto: 50 }, 'Negro'), null)
igual('otro producto en Rosado → null', obtenerPrendaVirtual({ id_producto: 28 }, 'Rosado'), null)

// La ficha muestra el botón por categoría y pasa el color elegido al probador.
const fuenteFicha = leerFuente('src/features/product/ProductDetailPage.jsx')
// Etapa 2: el botón depende de la DISPONIBILIDAD (producto + color elegido),
// calculada con el mismo color que recibe MiVestidor.
comprobar('ProductDetailPage: disponibilidad con el color que recibe el probador',
  /const colorVestidor = colorSeleccionado \|\| product\?\.color;/.test(fuenteFicha) &&
    /disponibilidadVestidor\(product, colorVestidor\)/.test(fuenteFicha))
comprobar('ProductDetailPage: el botón depende de vestidor.disponible', /\{vestidor\.disponible && \(\s*<button/.test(fuenteFicha))
comprobar('ProductDetailPage: el probador solo se monta si está disponible', /\{vestidorAbierto && vestidor\.disponible && \(/.test(fuenteFicha))
comprobar('ProductDetailPage: texto «Probar en MI VESTIDOR»', fuenteFicha.includes('Probar en MI VESTIDOR'))
comprobar('ProductDetailPage: pasa colorSeleccionado a MiVestidor', /<MiVestidor[\s\S]*?colorSeleccionado=\{colorSeleccionado\}/.test(fuenteFicha))
comprobar('ProductDetailPage: MiVestidor dentro de ErrorBoundaryMiVestidor', /<ErrorBoundaryMiVestidor[\s\S]*<MiVestidor[\s\S]*<\/ErrorBoundaryMiVestidor>/.test(fuenteFicha))

// ===========================================================================
console.log('\n--- 4. Archivos de las representaciones ---')
// ===========================================================================

const sha256 = (url) => createHash('sha256').update(readFileSync(url)).digest('hex')
const esWebp = (buffer) => buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'

let rastreados = null
try {
  rastreados = new Set(
    execFileSync('git', ['ls-files', '--', 'public/mi-vestidor/prendas'], { cwd: fileURLToPath(RAIZ_FRONTEND), encoding: 'utf8' })
      .split('\n').map((l) => l.trim()).filter(Boolean),
  )
} catch {
  avisar('git no disponible', 'no se comprueba si los archivos están versionados')
}

for (const datos of Object.values(CLEMONT)) {
  for (const [campo, [ruta, hashEsperado]] of Object.entries(datos.archivos)) {
    const url = archivoPublico(ruta)
    const existe = existsSync(url)
    comprobar(`${datos.id}: existe ${campo} (public${ruta})`, existe)
    if (!existe) continue
    igual(`${datos.id}: ${campo} sin cambios (SHA-256 de la línea base)`, sha256(url), hashEsperado)
    if (rastreados && !rastreados.has(`public${ruta}`)) {
      avisar(`${datos.id}: ${campo} NO está versionado en git`, `public${ruta}: un clon limpio o un despliegue desde git no lo tendría`)
    }
  }
}

// ===========================================================================
console.log('\n--- 5. Anclajes y dimensiones ---')
// ===========================================================================

for (const datos of Object.values(CLEMONT)) {
  const prenda = obtenerPrendaVirtual({ id_producto: ID_PRODUCTO }, datos.color)
  const tipo = obtenerTipoPrenda(prenda.tipo)
  const json = JSON.parse(readFileSync(archivoPublico(prenda.anclajes), 'utf8'))

  igual(`${datos.id}: versión de anclajes`, json.version, tipo.versionAnclajes)
  igual(`${datos.id}: «recurso» = archivo de la imagen original`, json.recurso, prenda.imagen.split('/').pop())

  let normalizado = null
  try { normalizado = tipo.normalizarAnclajes(json) } catch (error) { comprobar(`${datos.id}: anclajes válidos`, false, error.message) }
  if (normalizado) comprobar(`${datos.id}: anclajes válidos (normalizarAnclajes del tipo)`, true)

  let puntos = null
  try { puntos = leerPuntosAjuste(tipo, json) } catch (error) { comprobar(`${datos.id}: puntos de ajuste completos`, false, error.message) }
  if (puntos) {
    igual(`${datos.id}: ${tipo.puntos.length} puntos de ajuste`, Object.keys(puntos).length, tipo.puntos.length)
    comprobar(`${datos.id}: puntos dentro de la imagen (0..1)`, Object.values(puntos).every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1))
  }

  const c = json.cuerpo
  comprobar(`${datos.id}: hombro izquierdo a la izquierda del derecho`, c.hombroIzquierdo.x < c.hombroDerecho.x)
  comprobar(`${datos.id}: axila izquierda a la izquierda de la derecha`, c.axilaIzquierda.x < c.axilaDerecha.x)
  comprobar(`${datos.id}: orden vertical límite sup. < cuello < hombros < axilas < bajo ≤ límite inf.`,
    c.limiteSuperior < c.cuelloCentro.y &&
      c.cuelloCentro.y < Math.min(c.hombroIzquierdo.y, c.hombroDerecho.y) &&
      Math.max(c.hombroIzquierdo.y, c.hombroDerecho.y) < Math.min(c.axilaIzquierda.y, c.axilaDerecha.y) &&
      Math.max(c.axilaIzquierda.y, c.axilaDerecha.y) < Math.min(c.dobladilloIzquierdo.y, c.dobladilloDerecho.y) &&
      Math.max(c.dobladilloIzquierdo.y, c.dobladilloDerecho.y) <= c.limiteInferior)

  for (const campo of ['imagen', 'imagenFrente']) {
    const buffer = readFileSync(archivoPublico(prenda[campo]))
    comprobar(`${datos.id}: ${campo} es WebP`, esWebp(buffer))
    const dim = dimensionesImagen(buffer)
    comprobar(`${datos.id}: ${campo} mide lo que declaran los anclajes (${json.imagen.ancho}×${json.imagen.alto})`,
      dim?.width === json.imagen.ancho && dim?.height === json.imagen.alto, JSON.stringify(dim))
  }
}

// ===========================================================================
console.log(`\nAvisos: ${avisos}`)
if (fallos === 0) {
  console.log('\n=== RESULTADO PROTECCIÓN CLEMONT: TODO OK ===')
} else {
  console.log(`\n=== RESULTADO PROTECCIÓN CLEMONT: ${fallos} FALLO(S) ===`)
  process.exitCode = 1
}
