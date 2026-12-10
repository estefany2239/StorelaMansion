// Pruebas del núcleo de prendas virtuales (etapa E1): separación entre
// TIPOS de prenda y PRENDAS concretas. Sin navegador ni cámara.
// Se ejecutan con: node tests/test-tipos-prenda.mjs

import { readFileSync } from 'node:fs'
import { TIPOS_PRENDA, TIPOS_PRENDA_ADICIONALES, TODOS_LOS_TIPOS_PRENDA, obtenerTipoPrenda, obtenerTipoPorCategoria, leerPuntosAjuste, leerRuta } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { TIPO_CAMISETA, PUNTOS_CAMISETA, GRUPOS_PUNTOS_CAMISETA } from '../src/features/mi-vestidor/tipos/camiseta/definicion.js'
import { TIPO_BUZO, PUNTOS_BUZO } from '../src/features/mi-vestidor/tipos/buzo/definicion.js'
import { TIPO_VESTIDO, PUNTOS_VESTIDO } from '../src/features/mi-vestidor/tipos/vestido/definicion.js'
import { PRENDAS_VIRTUALES, PRENDAS_VIRTUALES_ADICIONALES, TODAS_LAS_PRENDAS_VIRTUALES, crearPrendaVirtual, obtenerPrendaVirtual } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
import * as config from '../src/features/mi-vestidor/utils/configCamiseta.js'
import { CATEGORIA_COMPATIBLE, esCompatibleVestidor } from '../src/features/mi-vestidor/utils/compatibilidad.js'
import { normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) => comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const lanza = (nombre, fn) => {
  try { fn(); comprobar(nombre, false, 'no lanzó') } catch { comprobar(nombre, true) }
}

// Registro de tipos.
// Registro en dos listas (K2): TIPOS_PRENDA = los tres tipos originales
// (camiseta Clemont, buzo Coach, camiseta clásica Karl), que fijan sus
// pruebas protegidas; TIPOS_PRENDA_ADICIONALES = vestido (K2) y pantalón
// jogger; TODOS_LOS_TIPOS_PRENDA = los cinco, originales primero. Las
// búsquedas usan la lista completa.
igual('tipos originales: camiseta, buzo y camiseta clásica', TIPOS_PRENDA.map((t) => t.id).join(','), 'camiseta,buzo,camiseta-clasica')
igual('tipos adicionales: vestido y pantalón jogger', TIPOS_PRENDA_ADICIONALES.map((t) => t.id).join(','), 'vestido,pantalon-jogger')
igual('cinco tipos en el registro completo, originales primero', TODOS_LOS_TIPOS_PRENDA.map((t) => t.id).join(','), 'camiseta,buzo,camiseta-clasica,vestido,pantalon-jogger')
comprobar('las tres listas son inmutables', Object.isFrozen(TIPOS_PRENDA) && Object.isFrozen(TIPOS_PRENDA_ADICIONALES) && Object.isFrozen(TODOS_LOS_TIPOS_PRENDA))
comprobar('el registro completo reúne las dos listas sin copiar los tipos', TODOS_LOS_TIPOS_PRENDA.every((t, i) => t === [...TIPOS_PRENDA, ...TIPOS_PRENDA_ADICIONALES][i]))
igual('ids únicos en el registro completo', new Set(TODOS_LOS_TIPOS_PRENDA.map((t) => t.id)).size, TODOS_LOS_TIPOS_PRENDA.length)
igual('el vestido no está entre los originales', TIPOS_PRENDA.includes(TIPO_VESTIDO), false)
comprobar('cada tipo del registro completo se encuentra por su id', TODOS_LOS_TIPOS_PRENDA.every((t) => obtenerTipoPrenda(t.id) === t))
igual('obtenerTipoPrenda("camiseta-clasica")', obtenerTipoPrenda('camiseta-clasica')?.id, 'camiseta-clasica')
igual('obtenerTipoPrenda("vestido")', obtenerTipoPrenda('vestido'), TIPO_VESTIDO)
igual('categoría vestidos → vestido', obtenerTipoPorCategoria('vestidos'), TIPO_VESTIDO)
comprobar('vestido inmutable y sin preparación automática', Object.isFrozen(TIPO_VESTIDO) && Object.isFrozen(PUNTOS_VESTIDO[0]) && TIPO_VESTIDO.preparacionAutomatica === false)
igual('vestido sin contornos de manga', TIPO_VESTIDO.contornosManga.length, 0)
igual('vestidos compatible (tipo vestido)', esCompatibleVestidor({ categoryId: 'vestidos' }), true)
igual('obtenerTipoPrenda("buzo")', obtenerTipoPrenda('buzo'), TIPO_BUZO)
igual('obtenerTipoPrenda("camiseta")', obtenerTipoPrenda('camiseta'), TIPO_CAMISETA)
igual('tipo desconocido → null', obtenerTipoPrenda('pantalon'), null)
igual('tipo sin id → null', obtenerTipoPrenda(undefined), null)
igual('categoría camisetas → camiseta', obtenerTipoPorCategoria('camisetas'), TIPO_CAMISETA)
igual('categoría busos → buzo', obtenerTipoPorCategoria('busos'), TIPO_BUZO)
igual('categoría sin tipo (tenis) → null', obtenerTipoPorCategoria('tenis'), null)
comprobar('registro inmutable', Object.isFrozen(TIPOS_PRENDA) && Object.isFrozen(TIPO_CAMISETA) && Object.isFrozen(PUNTOS_CAMISETA[0]) && Object.isFrozen(TIPO_BUZO) && Object.isFrozen(PUNTOS_BUZO[0]))
igual('el buzo usa los mismos ids de puntos que la camiseta (formato v1)', PUNTOS_BUZO.map((p) => p.id).join(), PUNTOS_CAMISETA.map((p) => p.id).join())
comprobar('el tipo usa la validación de anclajes existente', TIPO_CAMISETA.normalizarAnclajes === normalizarAnclajes)
igual('formato de anclajes v1', TIPO_CAMISETA.versionAnclajes, 1)

// Definición de la camiseta.
igual('13 puntos de ajuste', PUNTOS_CAMISETA.length, 13)
const ids = PUNTOS_CAMISETA.map((p) => p.id)
igual('ids de puntos únicos', new Set(ids).size, ids.length)
comprobar('cada punto pertenece a un grupo conocido', PUNTOS_CAMISETA.every((p) => GRUPOS_PUNTOS_CAMISETA.includes(p.grupo)))
comprobar('cada grupo tiene puntos', GRUPOS_PUNTOS_CAMISETA.every((g) => PUNTOS_CAMISETA.some((p) => p.grupo === g)))
for (const p of PUNTOS_CAMISETA) {
  if (p.pareja) {
    const pareja = PUNTOS_CAMISETA.find((q) => q.id === p.pareja)
    comprobar(`pareja recíproca: ${p.id} ↔ ${p.pareja}`, pareja?.pareja === p.id && pareja.grupo === p.grupo)
  } else {
    igual(`sin pareja ⇒ movimiento vertical: ${p.id}`, p.movimiento, 'vertical')
  }
}
igual('puntos con formato "altura"', PUNTOS_CAMISETA.filter((p) => p.formato === 'altura').map((p) => p.id).join(','), 'limiteSuperior,limiteInferior')

// Los puntos del tipo se leen de los anclajes REALES de cada prenda local
// (las dos camisetas Clemont y los tres colores del buzo Coach).
for (const prenda of PRENDAS_VIRTUALES) {
  const archivo = new URL(`../public${prenda.anclajes}`, import.meta.url)
  const json = JSON.parse(readFileSync(archivo, 'utf8'))
  const tipo = obtenerTipoPrenda(prenda.tipo)
  comprobar(`${prenda.id}: anclajes válidos según su tipo`, (() => { try { tipo.normalizarAnclajes(json); return true } catch { return false } })())
  const puntos = leerPuntosAjuste(tipo, json)
  igual(`${prenda.id}: se leen los 13 puntos`, Object.keys(puntos).length, 13)
  comprobar(`${prenda.id}: todos en 0..1`, Object.values(puntos).every((q) => q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1))
  for (const p of tipo.puntos) {
    for (const copia of p.copias) {
      const valor = leerRuta(json, copia)
      comprobar(`${prenda.id}: ${copia.join('.')} = ${p.id}`, Math.abs(valor.x - puntos[p.id].x) <= 0.005 && Math.abs(valor.y - puntos[p.id].y) <= 0.005)
    }
  }
  igual(`${prenda.id}: centro del cuello en x = 0,5`, puntos.cuelloCentro.x, 0.5)
  for (const curva of tipo.curvasFrente) {
    // Las Clemont tienen 19 puntos por curva; el buzo, su propio trazado.
    if (prenda.tipo === 'camiseta') igual(`${prenda.id}: curva ${curva.id} con 19 puntos`, leerRuta(json, curva.ruta)?.length, 19)
    else comprobar(`${prenda.id}: curva ${curva.id} con ≥ 3 puntos`, leerRuta(json, curva.ruta)?.length >= 3)
  }
}
lanza('falta un punto → error', () => leerPuntosAjuste(TIPO_CAMISETA, { cuerpo: {}, mangas: {} }))

// Prendas concretas.
igual('ocho prendas locales: 2 Clemont + 3 colores del buzo Coach + 3 de la camiseta Karl', PRENDAS_VIRTUALES.map((p) => p.id).join(),
  'camiseta-negra-clemont,camiseta-rosada-clemont,buzo-negro-coach,buzo-azul-oscuro-coach,buzo-blanco-coach,camiseta-karl-negro,camiseta-karl-rojo,camiseta-karl-amarillo')
igual('dos prendas locales de tipo camiseta (Clemont, producto 49)', PRENDAS_VIRTUALES.filter((p) => p.tipo === 'camiseta' && p.idProducto === 49).length, 2)
comprobar('cada prenda tiene un tipo registrado', PRENDAS_VIRTUALES.every((p) => obtenerTipoPrenda(p.tipo) !== null))
comprobar('prendas inmutables', Object.isFrozen(PRENDAS_VIRTUALES) && PRENDAS_VIRTUALES.every(Object.isFrozen))
comprobar('origen local', PRENDAS_VIRTUALES.every((p) => p.origen === 'local'))
const negra = obtenerPrendaVirtual({ id_producto: 49 }, 'Negro')
const rosada = obtenerPrendaVirtual({ id_producto: 49 }, 'Rosado')
// Mismos datos que antes de E1 (comparados campo a campo).
const ANTES = {
  'camiseta-negra-clemont': ['Camiseta Negra Clemont', 49, 'Negro', '/mi-vestidor/prendas/camiseta-negra-clemont.webp', '/mi-vestidor/prendas/camiseta-negra-clemont-frente.webp', '/mi-vestidor/prendas/anclajes-camiseta-negra-clemont.json'],
  'camiseta-rosada-clemont': ['Camiseta Rosada Clemont', 49, 'Rosado', '/mi-vestidor/prendas/camiseta-rosada-clemont.webp', '/mi-vestidor/prendas/camiseta-rosada-clemont-frente.webp', '/mi-vestidor/prendas/anclajes-camiseta-rosada-clemont.json'],
}
for (const prenda of [negra, rosada]) {
  const actual = [prenda.nombre, prenda.idProducto, prenda.color, prenda.imagen, prenda.imagenFrente, prenda.anclajes]
  igual(`${prenda.id}: datos iguales a los anteriores`, JSON.stringify(actual), JSON.stringify(ANTES[prenda.id]))
}
igual('misma identidad en cada búsqueda (useCamiseta no recrea la capa)', obtenerPrendaVirtual({ id_producto: '49' }, ' negro '), negra)
igual('color con tilde se normaliza', obtenerPrendaVirtual({ id_producto: 49 }, 'Négro'), negra)
igual('configCamiseta reexporta PRENDAS_VIRTUALES', config.PRENDAS_VIRTUALES, PRENDAS_VIRTUALES)
comprobar('configCamiseta reexporta obtenerPrendaVirtual', config.obtenerPrendaVirtual === obtenerPrendaVirtual)

const base = { id: 'x', nombre: 'X', tipo: 'camiseta', idProducto: 1, color: 'Azul', imagen: '/a.webp', anclajes: '/a.json' }
igual('crearPrendaVirtual válida', crearPrendaVirtual(base).tipo, 'camiseta')
igual('imagenFrente opcional → null', crearPrendaVirtual(base).imagenFrente, null)
lanza('tipo no registrado → error', () => crearPrendaVirtual({ ...base, tipo: 'pantalon' }))
igual('crearPrendaVirtual acepta el tipo buzo', crearPrendaVirtual({ ...base, tipo: 'buzo' }).tipo, 'buzo')
lanza('sin id → error', () => crearPrendaVirtual({ ...base, id: '' }))
lanza('idProducto no entero → error', () => crearPrendaVirtual({ ...base, idProducto: '49' }))
lanza('sin anclajes → error', () => crearPrendaVirtual({ ...base, anclajes: ' ' }))
lanza('sin color → error', () => crearPrendaVirtual({ ...base, color: undefined }))
lanza('imagenFrente vacía → error', () => crearPrendaVirtual({ ...base, imagenFrente: '' }))
lanza('sin datos → error', () => crearPrendaVirtual(null))

// Compatibilidad del catálogo (mismo resultado que antes de E1).
igual('CATEGORIA_COMPATIBLE sigue siendo "camisetas"', CATEGORIA_COMPATIBLE, 'camisetas')
igual('camisetas compatible', esCompatibleVestidor({ categoryId: 'camisetas' }), true)
igual('busos compatible (tipo buzo)', esCompatibleVestidor({ categoryId: 'busos' }), true)
// «blusas» (así llega «Sudaderas») es compatible desde el pantalón jogger (237).
igual('blusas compatible (tipo pantalon-jogger)', esCompatibleVestidor({ categoryId: 'blusas' }), true)
for (const otra of ['tenis', 'pantalonetas', 'gorras', 'Camisetas', 'Buzos', 'Blusas', '', undefined]) {
  igual(`${String(otra)} no compatible`, esCompatibleVestidor({ categoryId: otra }), false)
}
igual('null no compatible', esCompatibleVestidor(null), false)

// ---------------------------------------------------------------------------
// Prendas ADICIONALES (K2): el Vestido casual, producto 236, en sus tres
// colores. PRENDAS_VIRTUALES conserva las 8 originales (lo fijan las pruebas
// de Karl, Coach y Clemont); la búsqueda usa la lista completa.
console.log('\n--- Prendas adicionales: Vestido casual (236) ---')
igual('adicionales: los tres colores del vestido y los tres del pantalón jogger', PRENDAS_VIRTUALES_ADICIONALES.map((p) => p.id).join(),
  'vestido-casual-cafe,vestido-casual-negro,vestido-casual-gris,pantalon-jogger-cafe,pantalon-jogger-gris,pantalon-jogger-blanco')
igual('lista completa: 8 originales + 3 del vestido + 3 del pantalón', TODAS_LAS_PRENDAS_VIRTUALES.length, 14)
comprobar('lista completa = originales primero y después las adicionales (mismos objetos)',
  TODAS_LAS_PRENDAS_VIRTUALES.every((p, i) => p === (i < PRENDAS_VIRTUALES.length ? PRENDAS_VIRTUALES[i] : PRENDAS_VIRTUALES_ADICIONALES[i - PRENDAS_VIRTUALES.length])))
comprobar('listas inmutables', Object.isFrozen(PRENDAS_VIRTUALES_ADICIONALES) && Object.isFrozen(TODAS_LAS_PRENDAS_VIRTUALES) && PRENDAS_VIRTUALES_ADICIONALES.every(Object.isFrozen))
igual('ids únicos en la lista completa', new Set(TODAS_LAS_PRENDAS_VIRTUALES.map((p) => p.id)).size, TODAS_LAS_PRENDAS_VIRTUALES.length)
comprobar('ningún vestido en la lista original', PRENDAS_VIRTUALES.every((p) => p.tipo !== 'vestido' && p.idProducto !== 236))
const VESTIDOS = [['vestido-casual-cafe', 'Cafe', 'cafe'], ['vestido-casual-negro', 'Negro', 'negro'], ['vestido-casual-gris', 'Gris', 'gris']]
for (const [id, color, clave] of VESTIDOS) {
  const prenda = PRENDAS_VIRTUALES_ADICIONALES.find((p) => p.id === id)
  comprobar(`${id}: datos (tipo vestido, producto 236, color «${color}», origen local)`, prenda?.tipo === 'vestido' && prenda.idProducto === 236 && prenda.color === color && prenda.origen === 'local' && prenda.nombre === `Vestido casual ${color}`)
  igual(`${id}: imagen`, prenda.imagen, `/mi-vestidor/prendas/vestido-casual-${clave}.webp`)
  igual(`${id}: imagen frontal`, prenda.imagenFrente, `/mi-vestidor/prendas/vestido-casual-${clave}-frente.webp`)
  igual(`${id}: anclajes`, prenda.anclajes, `/mi-vestidor/prendas/anclajes-vestido-casual-${clave}.json`)
  const json = JSON.parse(readFileSync(new URL(`../public${prenda.anclajes}`, import.meta.url), 'utf8'))
  comprobar(`${id}: el JSON es de su producto, color y tipo`, json.idProducto === 236 && json.color === color && json.tipo === 'vestido')
  comprobar(`${id}: recursos del JSON = imágenes de la prenda`, prenda.imagen.endsWith(`/${json.recurso}`) && prenda.imagenFrente.endsWith(`/${json.frente?.recurso}`))
  const tipo = obtenerTipoPrenda(prenda.tipo)
  comprobar(`${id}: anclajes válidos según su tipo`, (() => { try { tipo.normalizarAnclajes(json); return true } catch { return false } })())
  const puntos = leerPuntosAjuste(tipo, json)
  igual(`${id}: se leen los 13 puntos del vestido`, Object.keys(puntos).length, 13)
  comprobar(`${id}: todos en 0..1`, Object.values(puntos).every((q) => q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1))
  // Centro del cuello MEDIDO en cada foto (no fijado en 0,5 como en las
  // camisetas): Café y Negro ≈ 0,499; el Gris es otra toma (≈ 0,496).
  comprobar(`${id}: centro del cuello en x ≈ 0,5 (± 0,005)`, Math.abs(puntos.cuelloCentro.x - 0.5) <= 0.005, `${puntos.cuelloCentro.x}`)
  // Frente: el cuello recorta la tela trasera (≥ 3 puntos); el bajo no quita
  // nada (K1: sin bajo trasero visible): 2 puntos sobre el borde inferior.
  comprobar(`${id}: curva cuello con ≥ 3 puntos`, leerRuta(json, ['frente', 'cuello'])?.length >= 3)
  igual(`${id}: curva bajo = borde inferior (no recorta)`, JSON.stringify(leerRuta(json, ['frente', 'bajo'])), JSON.stringify([{ x: 0, y: 1 }, { x: 1, y: 1 }]))
  igual(`${id}: el tipo declara las curvas cuello y bajo`, tipo.curvasFrente.map((c) => c.id).join(), 'cuello,bajo')
  igual(`${id}: se encuentra por producto y color`, obtenerPrendaVirtual({ id_producto: 236 }, color), prenda)
}
const cafe = obtenerPrendaVirtual({ id_producto: 236 }, 'Cafe')
igual('«Café» (con tilde) → vestido café', obtenerPrendaVirtual({ id_producto: 236 }, 'Café'), cafe)
igual('« cafe » (espacios y minúsculas) → vestido café', obtenerPrendaVirtual({ id_producto: '236' }, ' cafe '), cafe)
igual('236 en otro color (Rojo) → sin prenda', obtenerPrendaVirtual({ id_producto: 236 }, 'Rojo'), null)
igual('236 en «Marrón» (nombre de la foto, no del color) → sin prenda', obtenerPrendaVirtual({ id_producto: 236 }, 'Marrón'), null)
igual('Negro del 49 sigue siendo Clemont', obtenerPrendaVirtual({ id_producto: 49 }, 'Negro')?.id, 'camiseta-negra-clemont')
igual('Negro del 83 sigue siendo Coach', obtenerPrendaVirtual({ id_producto: 83 }, 'Negro')?.id, 'buzo-negro-coach')
igual('Negro del 94 sigue siendo Karl', obtenerPrendaVirtual({ id_producto: 94 }, 'Negro')?.id, 'camiseta-karl-negro')
igual('Negro del 236 es el vestido', obtenerPrendaVirtual({ id_producto: 236 }, 'Negro')?.id, 'vestido-casual-negro')
igual('Gris de otro producto (70) → sin prenda', obtenerPrendaVirtual({ id_producto: 70 }, 'Gris'), null)
comprobar('las 8 originales se siguen encontrando a sí mismas', PRENDAS_VIRTUALES.every((p) => obtenerPrendaVirtual({ id_producto: p.idProducto }, p.color) === p))
// La prenda local del 236 tiene prioridad sobre un dato del panel.
const conPanel = { id_producto: 236, prendas_virtuales: [{ idPrendaVirtual: 5, version: 1, tipo: 'camiseta', color: 'Cafe', imagen: '/x.webp', anclajes: '/x.json' }] }
igual('236: la local tiene prioridad sobre el catálogo', obtenerPrendaVirtual(conPanel, 'Cafe'), cafe)

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTodas las pruebas pasaron.')
process.exit(fallos ? 1 : 0)
