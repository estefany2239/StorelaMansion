// Pruebas del núcleo de prendas virtuales (etapa E1): separación entre
// TIPOS de prenda y PRENDAS concretas. Sin navegador ni cámara.
// Se ejecutan con: node tests/test-tipos-prenda.mjs

import { readFileSync } from 'node:fs'
import { TIPOS_PRENDA, obtenerTipoPrenda, obtenerTipoPorCategoria, leerPuntosAjuste, leerRuta } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { TIPO_CAMISETA, PUNTOS_CAMISETA, GRUPOS_PUNTOS_CAMISETA } from '../src/features/mi-vestidor/tipos/camiseta/definicion.js'
import { PRENDAS_VIRTUALES, crearPrendaVirtual, obtenerPrendaVirtual } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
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
igual('un solo tipo registrado (CONSTITUTION 1.1)', TIPOS_PRENDA.length, 1)
igual('obtenerTipoPrenda("camiseta")', obtenerTipoPrenda('camiseta'), TIPO_CAMISETA)
igual('tipo desconocido → null', obtenerTipoPrenda('buzo'), null)
igual('tipo sin id → null', obtenerTipoPrenda(undefined), null)
igual('categoría camisetas → camiseta', obtenerTipoPorCategoria('camisetas'), TIPO_CAMISETA)
igual('categoría busos → null', obtenerTipoPorCategoria('busos'), null)
comprobar('registro inmutable', Object.isFrozen(TIPOS_PRENDA) && Object.isFrozen(TIPO_CAMISETA) && Object.isFrozen(PUNTOS_CAMISETA[0]))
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

// Los puntos del tipo se leen de los anclajes REALES de las dos camisetas.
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
    igual(`${prenda.id}: curva ${curva.id} con 19 puntos`, leerRuta(json, curva.ruta)?.length, 19)
  }
}
lanza('falta un punto → error', () => leerPuntosAjuste(TIPO_CAMISETA, { cuerpo: {}, mangas: {} }))

// Prendas concretas.
igual('dos prendas locales', PRENDAS_VIRTUALES.length, 2)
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
lanza('tipo no registrado → error', () => crearPrendaVirtual({ ...base, tipo: 'buzo' }))
lanza('sin id → error', () => crearPrendaVirtual({ ...base, id: '' }))
lanza('idProducto no entero → error', () => crearPrendaVirtual({ ...base, idProducto: '49' }))
lanza('sin anclajes → error', () => crearPrendaVirtual({ ...base, anclajes: ' ' }))
lanza('sin color → error', () => crearPrendaVirtual({ ...base, color: undefined }))
lanza('imagenFrente vacía → error', () => crearPrendaVirtual({ ...base, imagenFrente: '' }))
lanza('sin datos → error', () => crearPrendaVirtual(null))

// Compatibilidad del catálogo (mismo resultado que antes de E1).
igual('CATEGORIA_COMPATIBLE sigue siendo "camisetas"', CATEGORIA_COMPATIBLE, 'camisetas')
igual('camisetas compatible', esCompatibleVestidor({ categoryId: 'camisetas' }), true)
for (const otra of ['busos', 'blusas', 'tenis', 'pantalonetas', 'Camisetas', '', undefined]) {
  igual(`${String(otra)} no compatible`, esCompatibleVestidor({ categoryId: otra }), false)
}
igual('null no compatible', esCompatibleVestidor(null), false)

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTodas las pruebas pasaron.')
process.exit(fallos ? 1 : 0)
