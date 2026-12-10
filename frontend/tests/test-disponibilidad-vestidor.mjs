// Pruebas de DISPONIBILIDAD de MI VESTIDOR (etapa 2): el botón «Probar en
// MI VESTIDOR» solo abre la cámara si el producto, en el color elegido,
// tiene una prenda virtual completa. Compatible (categoría) ≠ disponible.
//
// Parte A: lógica pura (disponibilidadVestidor). Parte B: render real de
// ProductDetailPage con Vite en modo SSR (sin navegador, sin red, sin .env:
// envDir apunta a una carpeta temporal vacía y la caché va a la carpeta
// temporal del sistema; no se escribe nada en el proyecto).
// Se ejecutan con: node tests/test-disponibilidad-vestidor.mjs

import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ESTADO_VESTIDOR,
  disponibilidadVestidor,
  esCompatibleVestidor,
  prendaVirtualCompleta,
} from '../src/features/mi-vestidor/utils/compatibilidad.js'
import { PRENDAS_VIRTUALES, PRENDAS_VIRTUALES_ADICIONALES, TODAS_LAS_PRENDAS_VIRTUALES, obtenerPrendaVirtual } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
import { obtenerTipoPrenda } from '../src/features/mi-vestidor/tipos/registroTipos.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) =>
  comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)

const { DISPONIBLE, SIN_REPRESENTACION, NO_COMPATIBLE } = ESTADO_VESTIDOR

// Variantes como las entrega useCatalogo.adaptarVariante.
let siguienteId = 900
const variante = (idProducto, color, { categoryId = 'camisetas', talla = 'M', name = 'Camiseta Clemont' } = {}) => ({
  id: siguienteId,
  id_variante: siguienteId++,
  grupoId: idProducto,
  id_producto: idProducto,
  name,
  categoryId,
  size: talla,
  color,
  stock: 5,
  price: '$80.000',
  precio: 80000,
  imagenes: [],
  imagenes_por_color: {},
})

// ===========================================================================
console.log('\n--- A1. Clemont negra y rosada disponibles ---')
// ===========================================================================
const negra = PRENDAS_VIRTUALES.find((p) => p.id === 'camiseta-negra-clemont')
const rosada = PRENDAS_VIRTUALES.find((p) => p.id === 'camiseta-rosada-clemont')

for (const [color, prendaEsperada] of [['Negro', negra], ['Rosado', rosada]]) {
  const d = disponibilidadVestidor(variante(49, color), color)
  igual(`49 · ${color}: estado disponible`, d.estado, DISPONIBLE)
  comprobar(`49 · ${color}: compatible y disponible`, d.compatible === true && d.disponible === true)
  igual(`49 · ${color}: prenda de su color (${prendaEsperada.id})`, d.prenda, prendaEsperada)
  comprobar(`49 · ${color}: la prenda es la misma que usa MiVestidor`, d.prenda === obtenerPrendaVirtual(variante(49, color), color))
  comprobar(`49 · ${color}: resultado inmutable`, Object.isFrozen(d))
  for (const escrito of [color.toLowerCase(), ` ${color.toUpperCase()} `]) {
    igual(`49 · «${escrito}»: disponible con su prenda`, disponibilidadVestidor(variante(49, color), escrito).prenda, prendaEsperada)
  }
}

// ===========================================================================
console.log('\n--- A2. Ninguna mezcla entre colores ---')
// ===========================================================================
igual('variante Rosado + color elegido Negro → negra', disponibilidadVestidor(variante(49, 'Rosado'), 'Negro').prenda, negra)
igual('variante Negro + color elegido Rosado → rosada', disponibilidadVestidor(variante(49, 'Negro'), 'Rosado').prenda, rosada)
for (const otro of ['Blanco', 'Rosa', 'Negra', 'Gris', 'Negro Rosado']) {
  const d = disponibilidadVestidor(variante(49, otro), otro)
  igual(`49 · «${otro}»: sin representación (no se sustituye por otro color)`, d.estado, SIN_REPRESENTACION)
  igual(`49 · «${otro}»: sin prenda`, d.prenda, null)
}
// Aunque la búsqueda devolviera la prenda de OTRO color, no se acepta.
igual('búsqueda que devuelve la rosada para «Negro» → rechazada',
  disponibilidadVestidor(variante(49, 'Negro'), 'Negro', { buscarPrenda: () => rosada }).estado, SIN_REPRESENTACION)
igual('búsqueda que devuelve la negra para «Blanco» → rechazada',
  disponibilidadVestidor(variante(49, 'Blanco'), 'Blanco', { buscarPrenda: () => negra }).estado, SIN_REPRESENTACION)

// ===========================================================================
console.log('\n--- A3. Camiseta sin representación: no abre la cámara ---')
// ===========================================================================
for (const [id, color] of [[50, 'Negro'], [28, 'Rosado'], [12, 'Blanco']]) {
  const d = disponibilidadVestidor(variante(id, color, { name: 'Camiseta Básica' }), color)
  igual(`camiseta ${id} · ${color}: sin representación`, d.estado, SIN_REPRESENTACION)
  comprobar(`camiseta ${id} · ${color}: compatible pero NO disponible`, d.compatible === true && d.disponible === false && d.prenda === null)
}
igual('sin color: sin representación', disponibilidadVestidor(variante(49, ''), '').estado, SIN_REPRESENTACION)
igual('sin id_producto: sin representación', disponibilidadVestidor({ categoryId: 'camisetas', color: 'Negro' }, 'Negro').estado, SIN_REPRESENTACION)

// ===========================================================================
console.log('\n--- A4. Cambiar de color actualiza la disponibilidad ---')
// ===========================================================================
const producto49 = variante(49, 'Negro')
const secuencia = [['Negro', DISPONIBLE, negra], ['Blanco', SIN_REPRESENTACION, null], ['Rosado', DISPONIBLE, rosada],
  ['Rosa', SIN_REPRESENTACION, null], ['Negro', DISPONIBLE, negra], ['Rosado', DISPONIBLE, rosada]]
for (const [i, [color, estado, prenda]] of secuencia.entries()) {
  const d = disponibilidadVestidor(producto49, color)
  comprobar(`paso ${i + 1}: «${color}» → ${estado}`, d.estado === estado && d.prenda === prenda, `estado=${d.estado} prenda=${d.prenda?.id ?? null}`)
}

// ===========================================================================
console.log('\n--- A5. Producto incompatible: la tienda sigue igual ---')
// ===========================================================================
// «busos» dejó de estar en esta lista: desde el tipo «buzo» es compatible
// (ver A5b). «vestidos» tampoco: desde el tipo «vestido» (K2) es compatible
// (ver A5c). «blusas» tampoco: desde el tipo «pantalon-jogger» es compatible
// (ver A5d). Las demás categorías sin tipo siguen exactamente igual.
for (const categoryId of ['pantalonetas', 'tenis', 'gorras', 'relojes', 'perfumes', 'Buzos', '', undefined]) {
  const d = disponibilidadVestidor({ ...variante(49, 'Negro'), categoryId }, 'Negro')
  igual(`categoría «${String(categoryId)}»: no compatible`, d.estado, NO_COMPATIBLE)
  comprobar(`categoría «${String(categoryId)}»: ni compatible ni disponible`, d.compatible === false && d.disponible === false && d.prenda === null)
}
igual('producto null: no compatible', disponibilidadVestidor(null, 'Negro').estado, NO_COMPATIBLE)
igual('esCompatibleVestidor no cambia: camisetas', esCompatibleVestidor({ categoryId: 'camisetas' }), true)
igual('esCompatibleVestidor no cambia: tenis', esCompatibleVestidor({ categoryId: 'tenis' }), false)

// ===========================================================================
console.log('\n--- A5b. Buzos (tipo «buzo»): Buzo Estampado Coach, producto 83 ---')
// ===========================================================================
igual('esCompatibleVestidor: busos (tipo buzo)', esCompatibleVestidor({ categoryId: 'busos' }), true)
const buzo = (color) => variante(83, color, { categoryId: 'busos', name: 'Buzo Estampado Coach' })
for (const [color, id] of [['Negro', 'buzo-negro-coach'], ['Azul Oscuro', 'buzo-azul-oscuro-coach'], ['Blanco', 'buzo-blanco-coach']]) {
  const d = disponibilidadVestidor(buzo(color), color)
  comprobar(`83 · ${color}: disponible con ${id}`, d.estado === DISPONIBLE && d.prenda?.id === id && d.prenda.tipo === 'buzo', `estado=${d.estado} prenda=${d.prenda?.id}`)
}
for (const otro of ['Rosado', 'Azul', 'Azul Marino', 'Gris', '']) {
  igual(`83 · «${otro}»: sin representación (nunca otro color)`, disponibilidadVestidor(buzo(otro), otro).estado, SIN_REPRESENTACION)
}
igual('otro buzo (74) sin prenda: compatible pero sin representación', disponibilidadVestidor(variante(74, 'Negro', { categoryId: 'busos' }), 'Negro').estado, SIN_REPRESENTACION)
igual('buzo 83 en categoría camisetas (dato erróneo): sin representación', disponibilidadVestidor(variante(83, 'Negro'), 'Negro').estado, SIN_REPRESENTACION)
igual('camiseta Clemont (49) en categoría busos: sin representación', disponibilidadVestidor(variante(49, 'Negro', { categoryId: 'busos' }), 'Negro').estado, SIN_REPRESENTACION)

// ===========================================================================
console.log('\n--- A5c. Vestidos (tipo «vestido», K2): Vestido casual, producto 236 ---')
// ===========================================================================
igual('esCompatibleVestidor: vestidos (tipo vestido)', esCompatibleVestidor({ categoryId: 'vestidos' }), true)
igual('otro vestido (70) sin prenda: compatible pero sin representación', disponibilidadVestidor(variante(70, 'Negro', { categoryId: 'vestidos', name: 'Vestido' }), 'Negro').estado, SIN_REPRESENTACION)
igual('camiseta Clemont (49) en categoría vestidos: sin representación', disponibilidadVestidor(variante(49, 'Negro', { categoryId: 'vestidos' }), 'Negro').estado, SIN_REPRESENTACION)
// El Vestido casual (236) en sus tres colores (prendas ADICIONALES).
const vestido = (color, opciones = {}) => variante(236, color, { categoryId: 'vestidos', name: 'Vestido casual', ...opciones })
for (const [color, id] of [['Cafe', 'vestido-casual-cafe'], ['Negro', 'vestido-casual-negro'], ['Gris', 'vestido-casual-gris']]) {
  const d = disponibilidadVestidor(vestido(color), color)
  comprobar(`236 · ${color}: disponible con ${id}`, d.estado === DISPONIBLE && d.compatible && d.disponible && d.prenda?.id === id && d.prenda.tipo === 'vestido', `estado=${d.estado} prenda=${d.prenda?.id}`)
  comprobar(`236 · ${color}: prenda completa`, prendaVirtualCompleta(d.prenda, vestido(color), color))
}
igual('236 · «Café» (con tilde): disponible con el café', disponibilidadVestidor(vestido('Café'), 'Café').prenda?.id, 'vestido-casual-cafe')
for (const otro of ['Rojo', 'Rosado', 'Azul Oscuro', 'Blanco', 'Marrón', '']) {
  igual(`236 · «${otro}»: sin representación (nunca otro color)`, disponibilidadVestidor(vestido(otro), otro).estado, SIN_REPRESENTACION)
}
igual('236 en categoría camisetas (dato erróneo): sin representación', disponibilidadVestidor(vestido('Negro', { categoryId: 'camisetas' }), 'Negro').estado, SIN_REPRESENTACION)
comprobar('vestido negro en producto de categoría camisetas: no completa', !prendaVirtualCompleta(obtenerPrendaVirtual({ id_producto: 236 }, 'Negro'), vestido('Negro', { categoryId: 'camisetas' }), 'Negro'))
// La variante id 236 (Cafe XL) coincide con el id_producto: se busca por
// id_producto, nunca por id_variante.
igual('variante con id 236 de OTRO producto (94): no recibe el vestido', disponibilidadVestidor({ ...variante(94, 'Negro'), id: 236, id_variante: 236 }, 'Negro').prenda?.id, 'camiseta-karl-negro')
igual('Karl (94) Negro sigue con su camiseta', disponibilidadVestidor(variante(94, 'Negro'), 'Negro').prenda?.id, 'camiseta-karl-negro')
igual('Coach (83) Negro sigue con su buzo', disponibilidadVestidor(variante(83, 'Negro', { categoryId: 'busos' }), 'Negro').prenda?.id, 'buzo-negro-coach')
igual('Clemont (49) Negro sigue con su camiseta', disponibilidadVestidor(variante(49, 'Negro'), 'Negro').prenda?.id, 'camiseta-negra-clemont')

// ===========================================================================
console.log('\n--- A5d. Sudaderas (tipo «pantalon-jogger»): Sudadera Clasicas, producto 237 ---')
// ===========================================================================
// «Sudaderas» llega como categoryId "blusas" (useCatalogo.js).
igual('esCompatibleVestidor: blusas (tipo pantalon-jogger)', esCompatibleVestidor({ categoryId: 'blusas' }), true)
igual('otra prenda de blusas (70) sin prenda: compatible pero sin representación', disponibilidadVestidor(variante(70, 'Negro', { categoryId: 'blusas', name: 'Prenda' }), 'Negro').estado, SIN_REPRESENTACION)
const jogger = (color, opciones = {}) => variante(237, color, { categoryId: 'blusas', name: 'Sudadera Clasicas', ...opciones })
for (const [color, id] of [['Cafe', 'pantalon-jogger-cafe'], ['Gris', 'pantalon-jogger-gris'], ['Blanco', 'pantalon-jogger-blanco']]) {
  const d = disponibilidadVestidor(jogger(color), color)
  comprobar(`237 · ${color}: disponible con ${id}`, d.estado === DISPONIBLE && d.compatible && d.disponible && d.prenda?.id === id && d.prenda.tipo === 'pantalon-jogger', `estado=${d.estado} prenda=${d.prenda?.id}`)
  comprobar(`237 · ${color}: prenda completa`, prendaVirtualCompleta(d.prenda, jogger(color), color))
}
igual('237 · «Café» (con tilde): disponible con el café', disponibilidadVestidor(jogger('Café'), 'Café').prenda?.id, 'pantalon-jogger-cafe')
for (const otro of ['Negro', 'Rojo', 'Beige', 'Marrón', '']) {
  igual(`237 · «${otro}»: sin representación (nunca otro color)`, disponibilidadVestidor(jogger(otro), otro).estado, SIN_REPRESENTACION)
}
igual('237 en categoría vestidos (dato erróneo): sin representación', disponibilidadVestidor(jogger('Gris', { categoryId: 'vestidos' }), 'Gris').estado, SIN_REPRESENTACION)
igual('Vestido (236) Gris sigue con su vestido', disponibilidadVestidor(variante(236, 'Gris', { categoryId: 'vestidos' }), 'Gris').prenda?.id, 'vestido-casual-gris')

// ===========================================================================
console.log('\n--- A6. Representación inexistente o incompleta: nunca disponible ---')
// ===========================================================================
const base = { ...negra }
const incompletas = [
  ['inexistente (null)', null],
  ['no es objeto', 'camiseta-negra-clemont'],
  ['sin anclajes', { ...base, anclajes: undefined }],
  ['anclajes vacíos', { ...base, anclajes: '  ' }],
  ['sin imagen', { ...base, imagen: undefined }],
  ['imagen vacía', { ...base, imagen: '' }],
  ['imagenFrente vacía', { ...base, imagenFrente: '' }],
  ['imagenFrente no textual', { ...base, imagenFrente: 42 }],
  ['tipo no registrado', { ...base, tipo: 'pantalon' }],
  ['tipo de otra categoría (buzo)', { ...base, tipo: 'buzo' }],
  ['sin tipo', { ...base, tipo: undefined }],
  ['otro producto', { ...base, idProducto: 50 }],
  ['idProducto como texto', { ...base, idProducto: '49' }],
  ['sin color', { ...base, color: '' }],
  ['otro color', { ...base, color: 'Rosado' }],
]
for (const [nombre, prenda] of incompletas) {
  igual(`${nombre}: no disponible`, disponibilidadVestidor(variante(49, 'Negro'), 'Negro', { buscarPrenda: () => prenda }).estado, SIN_REPRESENTACION)
}
comprobar('imagenFrente ausente (null) se admite: la capa usa la imagen original', prendaVirtualCompleta({ ...base, imagenFrente: null }, variante(49, 'Negro'), 'Negro'))
comprobar('prenda de tipo camiseta en producto de categoría no compatible: no completa',
  !prendaVirtualCompleta(negra, variante(49, 'Negro', { categoryId: 'busos' }), 'Negro'))

// Toda prenda registrada (originales y adicionales) está disponible para SU
// producto y color, y sus recursos existen en public/.
igual('lista completa = 8 originales + 3 adicionales', TODAS_LAS_PRENDAS_VIRTUALES.length, PRENDAS_VIRTUALES.length + PRENDAS_VIRTUALES_ADICIONALES.length)
for (const prenda of TODAS_LAS_PRENDAS_VIRTUALES) {
  const categoryId = obtenerTipoPrenda(prenda.tipo).categoriaCatalogo
  const d = disponibilidadVestidor(variante(prenda.idProducto, prenda.color, { categoryId }), prenda.color)
  igual(`${prenda.id}: disponible para su producto y color`, d.prenda, prenda)
  for (const campo of ['imagen', 'imagenFrente', 'anclajes']) {
    if (prenda[campo] == null) continue
    comprobar(`${prenda.id}: recurso ${campo} existe`, existsSync(new URL(`../public${prenda[campo]}`, import.meta.url)), prenda[campo])
  }
}

// ===========================================================================
console.log('\n--- B. Render real de la ficha (Vite SSR) ---')
// ===========================================================================
const RAIZ = fileURLToPath(new URL('../', import.meta.url))
const temporal = mkdtempSync(join(tmpdir(), 'mv-disponibilidad-'))
let servidor = null
try {
  const { createServer } = await import('vite')
  const { default: react } = await import('@vitejs/plugin-react')
  servidor = await createServer({
    configFile: false,
    root: RAIZ,
    envDir: join(temporal, 'env-vacio'), // nunca lee los .env del proyecto
    cacheDir: join(temporal, 'cache'),
    logLevel: 'error',
    plugins: [react()],
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  const { default: ProductDetailPage } = await servidor.ssrLoadModule('/src/features/product/ProductDetailPage.jsx')
  // react queda externo en SSR: la ficha usa esta misma instancia.
  const { createElement } = await import('react')
  const { renderToString } = await import('react-dom/server')

  // Contextos reales de la tienda con valores inertes: sin sesión, sin
  // favoritos y sin peticiones a la API (los proveedores reales las harían).
  const { FavoritosContext } = await servidor.ssrLoadModule('/src/shared/hooks/FavoritosContext.js')
  const { NotifyContext } = await servidor.ssrLoadModule('/src/shared/components/notifications/notifyContext.js')
  const favoritosInertes = { user: null, ids: [], cargando: false, esFavorito: () => false, alternar: async () => {} }
  const renderFicha = (product, catalogo) =>
    renderToString(
      createElement(NotifyContext.Provider, { value: { notify: () => {} } },
        createElement(FavoritosContext.Provider, { value: favoritosInertes },
          createElement(ProductDetailPage, { product, catalogoCompleto: catalogo, addToCart: () => {}, onBack: () => {} }))),
    )
  const TEXTO_BOTON = 'Probar en MI VESTIDOR'
  const estado = (html) => ({
    boton: html.includes(TEXTO_BOTON) && html.includes('pdp-vestidor-btn'),
    aviso: html.includes('pdp-vestidor-aviso'),
    probador: html.includes('mv-fondo'),
  })

  // Producto 49 con tres colores: Negro y Rosado con prenda, Blanco sin ella.
  const v49 = { Negro: variante(49, 'Negro'), Rosado: variante(49, 'Rosado'), Blanco: variante(49, 'Blanco') }
  const catalogo49 = Object.values(v49)
  for (const color of ['Negro', 'Rosado']) {
    const e = estado(renderFicha(v49[color], catalogo49))
    comprobar(`ficha 49 · ${color}: botón activo, sin aviso, probador cerrado`, e.boton && !e.aviso && !e.probador, JSON.stringify(e))
  }
  const htmlBlanco = renderFicha(v49.Blanco, catalogo49)
  const eBlanco = estado(htmlBlanco)
  comprobar('ficha 49 · Blanco: sin botón, con aviso', !eBlanco.boton && eBlanco.aviso && !eBlanco.probador, JSON.stringify(eBlanco))
  comprobar('ficha 49 · Blanco: el aviso ofrece los colores disponibles', htmlBlanco.includes('Puedes probarla en Negro o Rosado'))
  comprobar('ficha 49 · Blanco: el aviso es role="status" (se anuncia al cambiar de color)', /class="pdp-vestidor-aviso" role="status"/.test(htmlBlanco))

  const camisetaSinPrenda = variante(50, 'Negro', { name: 'Camiseta Básica' })
  const htmlSin = renderFicha(camisetaSinPrenda, [camisetaSinPrenda])
  const eSin = estado(htmlSin)
  comprobar('camiseta sin representación: sin botón, con aviso, probador cerrado', !eSin.boton && eSin.aviso && !eSin.probador, JSON.stringify(eSin))
  comprobar('camiseta sin representación: mensaje general', htmlSin.includes('Esta prenda aún no está disponible para probar en MI VESTIDOR.'))

  // Buzo Coach (83): sus tres colores muestran el botón.
  const v83 = ['Negro', 'Azul Oscuro', 'Blanco'].map((c) => variante(83, c, { categoryId: 'busos', name: 'Buzo Estampado Coach' }))
  for (const v of v83) {
    const e = estado(renderFicha(v, v83))
    comprobar(`ficha 83 · ${v.color}: botón activo, sin aviso, probador cerrado`, e.boton && !e.aviso && !e.probador, JSON.stringify(e))
  }
  // Vestido casual (236): sus tres colores muestran el botón; otro color, el aviso.
  const v236 = ['Cafe', 'Negro', 'Gris'].map((c) => variante(236, c, { categoryId: 'vestidos', name: 'Vestido casual' }))
  for (const v of v236) {
    const e = estado(renderFicha(v, v236))
    comprobar(`ficha 236 · ${v.color}: botón activo, sin aviso, probador cerrado`, e.boton && !e.aviso && !e.probador, JSON.stringify(e))
  }
  const vRojo = variante(236, 'Rojo', { categoryId: 'vestidos', name: 'Vestido casual' })
  const eRojo = estado(renderFicha(vRojo, [...v236, vRojo]))
  comprobar('ficha 236 · Rojo (sin prenda): sin botón, con aviso', !eRojo.boton && eRojo.aviso && !eRojo.probador, JSON.stringify(eRojo))
  // Sudadera Clasicas (237, pantalón jogger): sus tres colores muestran el botón; otro color, el aviso.
  const v237 = ['Cafe', 'Gris', 'Blanco'].map((c) => variante(237, c, { categoryId: 'blusas', name: 'Sudadera Clasicas' }))
  for (const v of v237) {
    const e = estado(renderFicha(v, v237))
    comprobar(`ficha 237 · ${v.color}: botón activo, sin aviso, probador cerrado`, e.boton && !e.aviso && !e.probador, JSON.stringify(e))
  }
  const vNegro237 = variante(237, 'Negro', { categoryId: 'blusas', name: 'Sudadera Clasicas' })
  const eNegro237 = estado(renderFicha(vNegro237, [...v237, vNegro237]))
  comprobar('ficha 237 · Negro (sin prenda): sin botón, con aviso', !eNegro237.boton && eNegro237.aviso && !eNegro237.probador, JSON.stringify(eNegro237))
  const otroVestido = variante(70, 'Negro', { categoryId: 'vestidos', name: 'Vestido' })
  const eOtroVestido = estado(renderFicha(otroVestido, [otroVestido]))
  comprobar('otro vestido sin prenda (70): sin botón, con aviso general', !eOtroVestido.boton && eOtroVestido.aviso && !eOtroVestido.probador, JSON.stringify(eOtroVestido))
  const otroBuzo = variante(74, 'Negro', { categoryId: 'busos', name: 'Buzo' })
  const eOtro = estado(renderFicha(otroBuzo, [otroBuzo]))
  comprobar('otro buzo sin prenda (74): sin botón, con aviso general', !eOtro.boton && eOtro.aviso && !eOtro.probador, JSON.stringify(eOtro))

  // «vestidos» (K2) y «blusas» (pantalón jogger) tienen tipo: se comprueban aparte.
  for (const categoryId of ['pantalonetas', 'tenis']) {
    const p = variante(70, 'Negro', { categoryId, name: 'Prenda' })
    const html = renderFicha(p, [p])
    const e = estado(html)
    comprobar(`categoría ${categoryId}: ni botón ni aviso (tienda igual)`, !e.boton && !e.aviso && !e.probador, JSON.stringify(e))
    comprobar(`categoría ${categoryId}: la ficha conserva «Agregar al carrito»`, html.includes('Agregar al carrito'))
  }
} catch (error) {
  comprobar('render SSR de ProductDetailPage', false, error?.stack ?? String(error))
} finally {
  await servidor?.close()
  rmSync(temporal, { recursive: true, force: true })
}

// ===========================================================================
if (fallos === 0) {
  console.log('\n=== RESULTADO DISPONIBILIDAD MI VESTIDOR: TODO OK ===')
} else {
  console.log(`\n=== RESULTADO DISPONIBILIDAD MI VESTIDOR: ${fallos} FALLO(S) ===`)
  process.exitCode = 1
}
