// Pruebas del editor de prendas virtuales (etapa E3), sin navegador:
// estado, deshacer/rehacer, validación, guardado con escribirPuntosAjuste,
// reapertura, foto, almacén y vista previa con la capa REAL de MI VESTIDOR
// (el renderizador WebGL se sustituye por un doble, como en las demás pruebas).
// Se ejecutan con: node tests/test-editor-prenda.mjs

import { readFileSync } from 'node:fs'
import { TIPO_CAMISETA } from '../src/features/mi-vestidor/tipos/camiseta/definicion.js'
import { leerPuntosAjuste } from '../src/features/mi-vestidor/tipos/registroTipos.js'
import { normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import { PRENDAS_VIRTUALES } from '../src/features/mi-vestidor/prendas/prendasVirtuales.js'
import { crearCapaCamiseta, ESTADO_CAPA } from '../src/features/mi-vestidor/render/capaCamiseta.js'
import { crearGrabadorPuntos, serializarRegistro } from '../src/features/mi-vestidor/desarrollo/grabadorPuntos.js'
import {
  alternarEspejo, colocarPunto, construirAnclajes, crearEstadoEditor, desplazarPunto, deshacer, estadoPunto, hayCambios,
  marcarRevisado, MAX_HISTORIAL, moverPunto, necesitaRevision, posicionSugerida, puedeDeshacer, puedeRehacer, rehacer,
  restaurarOriginal, seleccionar, validarEditor,
} from '../src/features/admin/prendas-virtuales/logica/estadoEditor.js'
import { proporcionCoincide, validarArchivoFoto } from '../src/features/admin/prendas-virtuales/logica/archivoFoto.js'
import { crearRegistroConfiguracion } from '../src/features/admin/prendas-virtuales/logica/almacenConfiguraciones.js'
import {
  crearFuenteVistaPrevia, crearReproductor, leerRegistroReferencia, URL_ANCLAJES_VISTA, URL_FOTO_VISTA,
} from '../src/features/admin/prendas-virtuales/logica/fuenteVistaPrevia.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) => comprobar(nombre, Object.is(actual, esperado), `actual=${String(actual)} esperado=${String(esperado)}`)
const cerca = (nombre, actual, esperado, tol = 1e-9) => comprobar(nombre, Math.abs(actual - esperado) <= tol, `actual=${actual} esperado=${esperado}`)
const lanza = async (nombre, fn, patron) => {
  try { await fn(); comprobar(nombre, false, 'no lanzó') } catch (e) { comprobar(nombre, !patron || patron.test(e.message), e.message) }
}
console.error = () => {} // la capa informa sus errores esperados por consola

const leerJSON = (prenda) => JSON.parse(readFileSync(new URL(`../public${prenda.anclajes}`, import.meta.url), 'utf8'))
// El editor es de camisetas: sus pruebas usan las prendas de tipo camiseta
// (las 2 Clemont). El buzo Coach tiene su propio tipo y no pasa por aquí.
const CAMISETAS = PRENDAS_VIRTUALES.filter((p) => p.tipo === 'camiseta')
if (CAMISETAS.map((p) => p.id).join() !== 'camiseta-negra-clemont,camiseta-rosada-clemont') throw new Error('Las prendas de tipo camiseta deben ser las 2 Clemont.')
const [NEGRA, ROSADA] = CAMISETAS
const JSON_NEGRA = leerJSON(NEGRA)
const IDS = TIPO_CAMISETA.puntos.map((p) => p.id)
const desdeJSON = (json, origen = 'guardado') => crearEstadoEditor({
  tipo: TIPO_CAMISETA, imagen: json.imagen, base: json, origen,
  puntos: Object.fromEntries(Object.entries(leerPuntosAjuste(TIPO_CAMISETA, json)).map(([k, p]) => [k, { ...p, origen: 'guardado' }])),
})
// Puntos «detectados» (como los entrega E2) a partir de la negra.
const detectados = () => Object.fromEntries(Object.entries(leerPuntosAjuste(TIPO_CAMISETA, JSON_NEGRA)).map(([k, p]) => [k, { ...p, confianza: 'alta', origen: 'silueta', motivo: 'prueba' }]))
const nuevo = (cambios = {}) => crearEstadoEditor({ tipo: TIPO_CAMISETA, imagen: { ancho: 1024, alto: 787 }, puntos: { ...detectados(), ...cambios } })

// ------------------------------------------------- reabrir y guardar sin cambios
console.log('\n— Reabrir configuraciones existentes')
for (const prenda of CAMISETAS) {
  const original = leerJSON(prenda)
  const e = desdeJSON(original)
  const v = validarEditor(e)
  comprobar(`${prenda.id}: válida en el editor`, v.valido, v.errores.map((x) => x.mensaje).join(' | '))
  igual(`${prenda.id}: guardar sin cambios produce el mismo JSON (incluido «frente»)`, JSON.stringify(v.anclajes), JSON.stringify(original))
  igual(`${prenda.id}: sin cambios al abrir`, hayCambios(e), false)
  igual(`${prenda.id}: estado de los puntos «guardado»`, estadoPunto(e, 'hombroIzquierdo'), 'guardado')
}

// ------------------------------------------------------------ mover y deshacer
console.log('\n— Mover, deshacer, rehacer y restaurar')
{
  let e = nuevo()
  igual('selección inicial: primer punto', e.seleccionado, 'limiteSuperior')
  e = moverPunto(e, 'hombroIzquierdo', 0.2, 0.25)
  cerca('mueve x', e.puntos.hombroIzquierdo.x, 0.2)
  cerca('mueve y', e.puntos.hombroIzquierdo.y, 0.25)
  igual('queda revisado', estadoPunto(e, 'hombroIzquierdo'), 'revisado')
  igual('queda seleccionado', e.seleccionado, 'hombroIzquierdo')
  igual('un paso para deshacer', e.atras.length, 1)
  igual('la pareja no cambia sin espejo', e.puntos.hombroDerecho.x, JSON_NEGRA.cuerpo.hombroDerecho.x)
  e = moverPunto(e, 'hombroIzquierdo', -3, 9)
  comprobar('limita a 0..1', e.puntos.hombroIzquierdo.x === 0 && e.puntos.hombroIzquierdo.y === 1)
  e = moverPunto(e, 'cuelloCentro', 0.3, 0.14)
  igual('punto central solo se mueve en vertical', e.puntos.cuelloCentro.x, 0.5)
  cerca('punto central sí cambia la altura', e.puntos.cuelloCentro.y, 0.14)
  e = moverPunto(e, 'hombroIzquierdo', 0.123456789, 0.2)
  igual('redondea a 4 decimales (formato de los anclajes)', e.puntos.hombroIzquierdo.x, 0.1235)
  igual('ignora coordenadas no numéricas', moverPunto(e, 'hombroIzquierdo', NaN, 0.2), e)
  igual('ignora puntos desconocidos', moverPunto(e, 'rodilla', 0.2, 0.2), e)

  let d = deshacer(e)
  cerca('deshacer vuelve al paso anterior', d.puntos.hombroIzquierdo.x, 0)
  comprobar('se puede rehacer', puedeRehacer(d))
  d = rehacer(d)
  igual('rehacer recupera el cambio', d.puntos.hombroIzquierdo.x, 0.1235)
  let todo = e
  while (puedeDeshacer(todo)) todo = deshacer(todo)
  igual('deshacer todo vuelve a la detección', todo.puntos.hombroIzquierdo.x, JSON_NEGRA.cuerpo.hombroIzquierdo.x)
  igual('deshacer también quita «revisado»', estadoPunto(todo, 'hombroIzquierdo'), 'alta')
  const nuevoCambio = moverPunto(deshacer(e), 'axilaIzquierda', 0.2, 0.5)
  igual('un cambio nuevo borra lo que se podía rehacer', puedeRehacer(nuevoCambio), false)

  // Arrastre: el primer movimiento guarda el paso; los demás no.
  let a = nuevo()
  a = moverPunto(a, 'axilaDerecha', 0.70, 0.50, { registrar: true })
  for (let i = 1; i <= 20; i += 1) a = moverPunto(a, 'axilaDerecha', 0.70 + i * 0.001, 0.50, { registrar: false })
  igual('un arrastre completo = un paso para deshacer', a.atras.length, 1)
  igual('deshacer el arrastre vuelve al inicio', deshacer(a).puntos.axilaDerecha.x, JSON_NEGRA.cuerpo.axilaDerecha.x)

  let t = desplazarPunto(nuevo(), 'dobladilloIzquierdo', 1 / 1024, -10 / 787)
  cerca('flechas: desplaza 1 px en x', t.puntos.dobladilloIzquierdo.x, Math.round((JSON_NEGRA.cuerpo.dobladilloIzquierdo.x + 1 / 1024) * 1e4) / 1e4)
  cerca('flechas: desplaza 10 px en y', t.puntos.dobladilloIzquierdo.y, Math.round((JSON_NEGRA.cuerpo.dobladilloIzquierdo.y - 10 / 787) * 1e4) / 1e4)
  t = desplazarPunto(t, 'dobladilloIzquierdo', 0.001, 0, { registrar: false })
  igual('tecla mantenida: no suma pasos', t.atras.length, 1)

  let r = moverPunto(moverPunto(nuevo(), 'hombroIzquierdo', 0.1, 0.2), 'axilaIzquierda', 0.2, 0.55)
  comprobar('hay cambios tras mover', hayCambios(r))
  r = restaurarOriginal(r)
  igual('restaurar vuelve a la detección', r.puntos.hombroIzquierdo.x, JSON_NEGRA.cuerpo.hombroIzquierdo.x)
  igual('restaurar quita los «revisado»', Object.keys(r.revisados).length, 0)
  igual('restaurar se puede deshacer', deshacer(r).puntos.axilaIzquierda.x, 0.2)
  igual('restaurar no modifica la copia original', r.original.hombroIzquierdo.x, JSON_NEGRA.cuerpo.hombroIzquierdo.x)

  let h = nuevo()
  for (let i = 0; i < MAX_HISTORIAL + 30; i += 1) h = moverPunto(h, 'hombroIzquierdo', 0.1 + i * 0.0001, 0.2)
  igual(`historial limitado a ${MAX_HISTORIAL} pasos`, h.atras.length, MAX_HISTORIAL)
  igual('seleccionar no crea pasos', seleccionar(nuevo(), 'axilaIzquierda').atras.length, 0)
  igual('seleccionar punto desconocido no hace nada', seleccionar(nuevo(), 'x').seleccionado, 'limiteSuperior')
}

// ------------------------------------------------------------------ espejo
console.log('\n— Mover en espejo')
{
  let e = alternarEspejo(nuevo())
  igual('espejo activado', e.espejo, true)
  const eje = (e.puntos.hombroIzquierdo.x + e.puntos.hombroDerecho.x) / 2
  e = moverPunto(e, 'axilaIzquierda', 0.25, 0.55)
  cerca('la pareja se refleja respecto al eje de los hombros', e.puntos.axilaDerecha.x, Math.round((2 * eje - 0.25) * 1e4) / 1e4)
  cerca('la pareja toma la misma altura', e.puntos.axilaDerecha.y, 0.55)
  igual('la pareja reflejada pide revisión', estadoPunto(e, 'axilaDerecha'), 'baja')
  igual('el punto arrastrado queda revisado', estadoPunto(e, 'axilaIzquierda'), 'revisado')
  igual('un solo paso para deshacer los dos', deshacer(e).puntos.axilaDerecha.x, JSON_NEGRA.cuerpo.axilaDerecha.x)
  const c = moverPunto(e, 'cuelloCentro', 0.5, 0.14)
  igual('los puntos centrales no tienen pareja', c.puntos.cuelloCentro.x, 0.5)
}

// ---------------------------------------------------- puntos que faltan
console.log('\n— Completar puntos no detectados')
{
  const conFaltas = crearEstadoEditor({
    tipo: TIPO_CAMISETA, imagen: { ancho: 1024, alto: 787 },
    puntos: { ...detectados(), axilaDerecha: null, cuelloCentro: null, punoDerechoInferior: { ...detectados().punoDerechoInferior, confianza: 'baja' } },
  })
  igual('selecciona primero un punto pendiente', conFaltas.seleccionado, 'cuelloCentro')
  igual('falta → estado «falta»', estadoPunto(conFaltas, 'axilaDerecha'), 'falta')
  comprobar('confianza baja necesita revisión', necesitaRevision(conFaltas, 'punoDerechoInferior'))
  const v = validarEditor(conFaltas)
  igual('incompleto: no válido', v.valido, false)
  igual('incompleto: sin anclajes', v.anclajes, null)
  igual('incompleto: lista los que faltan', v.faltan.join(','), 'cuelloCentro,axilaDerecha')
  comprobar('incompleto: mensaje claro', /Faltan 2 puntos/.test(v.errores[0].mensaje), v.errores[0].mensaje)

  const sug = posicionSugerida(conFaltas, 'axilaDerecha')
  cerca('posición sugerida = espejo de la pareja (x)', sug.x, 2 * ((JSON_NEGRA.cuerpo.hombroIzquierdo.x + JSON_NEGRA.cuerpo.hombroDerecho.x) / 2) - JSON_NEGRA.cuerpo.axilaIzquierda.x)
  cerca('posición sugerida = espejo de la pareja (y)', sug.y, JSON_NEGRA.cuerpo.axilaIzquierda.y)
  igual('punto central sin pareja: x = 0,5', posicionSugerida(conFaltas, 'cuelloCentro').x, 0.5)

  let e = colocarPunto(conFaltas, 'axilaDerecha')
  igual('colocar: queda colocado y revisado', estadoPunto(e, 'axilaDerecha'), 'revisado')
  igual('colocar: origen manual', e.puntos.axilaDerecha.origen, 'manual')
  e = colocarPunto(e, 'cuelloCentro', { x: 0.4, y: 0.13 })
  igual('colocar con clic en la foto (punto central queda en x = 0,5)', e.puntos.cuelloCentro.x, 0.5)
  igual('colocar se puede deshacer', deshacer(e).puntos.cuelloCentro, null)
  const v2 = validarEditor(e)
  igual('completo: válido', v2.valido, true)
  comprobar('completo: avisa del punto con confianza baja sin revisar', v2.avisos.some((a) => a.puntos.includes('punoDerechoInferior')))
  const confirmado = marcarRevisado(e, 'punoDerechoInferior')
  igual('confirmar posición: queda revisado sin moverse', estadoPunto(confirmado, 'punoDerechoInferior'), 'revisado')
  comprobar('confirmar posición: desaparece el aviso', !validarEditor(confirmado).avisos.some((a) => a.puntos.includes('punoDerechoInferior')))
  igual('confirmar dos veces no suma pasos', marcarRevisado(confirmado, 'punoDerechoInferior').atras.length, confirmado.atras.length)
}

// --------------------------------------------------------------- validación
console.log('\n— Coherencia de los puntos')
{
  const errores = (e) => validarEditor(e).errores.map((x) => x.mensaje).join(' | ')
  comprobar('detección coherente: válida', validarEditor(nuevo()).valido)
  comprobar('hombros invertidos', /hombros están invertidos/.test(errores(moverPunto(nuevo(), 'hombroIzquierdo', 0.9, 0.2063))))
  comprobar('axila por encima del hombro', /Lado izquierdo: de arriba abajo/.test(errores(moverPunto(nuevo(), 'axilaIzquierda', 0.2172, 0.1))))
  comprobar('esquina inferior por debajo del bajo', /Lado derecho: de arriba abajo/.test(errores(moverPunto(nuevo(), 'dobladilloDerecho', 0.76, 0.99))))
  comprobar('cuello por debajo de los hombros', /centro del cuello/.test(errores(moverPunto(nuevo(), 'cuelloCentro', 0.5, 0.3))))
  comprobar('puño más adentro que el hombro', /borde de la manga/.test(errores(moverPunto(nuevo(), 'punoDerechoSuperior', 0.7, 0.5))))
  comprobar('puño: esquina de arriba por debajo de la de abajo', /en el puño/.test(errores(moverPunto(nuevo(), 'punoIzquierdoSuperior', 0.01, 0.7))))
  const asimetrico = validarEditor(moverPunto(nuevo(), 'hombroIzquierdo', 0.13, 0.2063))
  comprobar('asimetría: solo aviso', asimetrico.valido && asimetrico.avisos.some((a) => /no son simétricos/.test(a.mensaje)))
  comprobar('cada error indica sus puntos (para seleccionarlos)', validarEditor(moverPunto(nuevo(), 'hombroIzquierdo', 0.9, 0.2063)).errores.every((x) => Array.isArray(x.puntos)))

  const v = validarEditor(nuevo())
  comprobar('configuración nueva: anclajes v1 válidos para MI VESTIDOR', (() => { try { normalizarAnclajes(v.anclajes); return true } catch { return false } })())
  igual('configuración nueva: versión 1 y lados de la imagen', `${v.anclajes.version} ${v.anclajes.lados}`, '1 imagen')
  igual('configuración nueva: dimensiones de la foto original', `${v.anclajes.imagen.ancho}x${v.anclajes.imagen.alto}`, '1024x787')
  igual('configuración nueva: sin bloque «frente» (etapa posterior)', v.anclajes.frente, undefined)
  igual('raíz de manga = hombro (escribirPuntosAjuste)', v.anclajes.mangas.izquierda.raizSuperior.x, v.anclajes.cuerpo.hombroIzquierdo.x)
  const editada = construirAnclajes(moverPunto(desdeJSON(JSON_NEGRA), 'axilaIzquierda', 0.215, 0.6))
  igual('editar una existente conserva «frente»', JSON.stringify(editada.frente), JSON.stringify(JSON_NEGRA.frente))
  igual('editar una existente cambia el punto', editada.cuerpo.axilaIzquierda.y, 0.6)
  igual('editar una existente actualiza la raíz de la manga', editada.mangas.izquierda.raizInferior.y, 0.6)
  const reabierta = desdeJSON(editada)
  igual('reabrir lo guardado recupera el punto editado', reabierta.puntos.axilaIzquierda.y, 0.6)
}

// --------------------------------------------------------- foto y almacén
console.log('\n— Fotografía y configuraciones guardadas')
{
  igual('foto WebP válida', validarArchivoFoto({ type: 'image/webp', size: 500_000 }).valido, true)
  igual('foto sin aviso por debajo de 3 MB', validarArchivoFoto({ type: 'image/png', size: 2_000_000 }).aviso, null)
  comprobar('aviso por encima de 3 MB', /3 MB/.test(validarArchivoFoto({ type: 'image/jpeg', size: 5_000_000 }).aviso))
  igual('formato no admitido', validarArchivoFoto({ type: 'image/gif', size: 1000 }).valido, false)
  igual('demasiado pesada', validarArchivoFoto({ type: 'image/png', size: 20 * 1024 * 1024 }).valido, false)
  igual('vacía', validarArchivoFoto({ type: 'image/png', size: 0 }).valido, false)
  igual('sin archivo', validarArchivoFoto(null).valido, false)
  igual('proporción igual (otra escala)', proporcionCoincide({ ancho: 1024, alto: 787 }, 2048, 1574), true)
  igual('proporción distinta', proporcionCoincide({ ancho: 1024, alto: 787 }, 1482, 1061), false)
  igual('proporción sin datos', proporcionCoincide(null, 10, 10), false)

  const foto = new Blob(['x'], { type: 'image/webp' })
  const anclajes = validarEditor(nuevo()).anclajes
  const ahora = new Date('2026-12-06T15:00:00Z')
  const r = crearRegistroConfiguracion({ nombre: '  Camiseta azul  ', tipo: 'camiseta', anclajes, foto, nombreFoto: 'azul.webp' }, ahora)
  igual('registro: nombre limpio', r.nombre, 'Camiseta azul')
  comprobar('registro: id generado', /^cfg-/.test(r.id))
  igual('registro: fechas', `${r.creada} ${r.actualizada}`, '2026-12-06T15:00:00.000Z 2026-12-06T15:00:00.000Z')
  comprobar('registro: copia de los anclajes', r.anclajes !== anclajes && JSON.stringify(r.anclajes) === JSON.stringify(anclajes))
  const r2 = crearRegistroConfiguracion({ ...r, nombre: 'Otra' }, new Date('2026-12-07T10:00:00Z'))
  igual('volver a guardar conserva id y creación', `${r2.id === r.id} ${r2.creada}`, 'true 2026-12-06T15:00:00.000Z')
  igual('volver a guardar actualiza la fecha', r2.actualizada, '2026-12-07T10:00:00.000Z')
  await lanza('registro sin nombre', () => crearRegistroConfiguracion({ nombre: ' ', tipo: 'camiseta', anclajes, foto }), /nombre/)
  await lanza('registro sin foto', () => crearRegistroConfiguracion({ nombre: 'a', tipo: 'camiseta', anclajes }), /fotografía/)
  await lanza('registro sin anclajes', () => crearRegistroConfiguracion({ nombre: 'a', tipo: 'camiseta', foto }), /puntos/)
}

// ------------------------------------------------- vista previa (capa real)
console.log('\n— Vista previa con la capa real de MI VESTIDOR')
const W = 640, H = 480
const resultadoSintetico = (t) => {
  const S = 165, Hc = 120, L = 200, cx = 320, y0 = 150, vis = 0.98
  const p = Array.from({ length: 33 }, () => ({ x: cx / W, y: 0.2, z: 0, visibility: vis }))
  const fijar = (i, x, y) => (p[i] = { x: x / W, y: y / H, z: -0.1, visibility: vis })
  for (let i = 0; i <= 10; i += 1) fijar(i, cx + (i % 2 ? 8 : -8), y0 - 70)
  fijar(11, cx + S / 2, y0); fijar(12, cx - S / 2, y0)
  fijar(13, cx + S / 2 + 8, y0 + 110); fijar(14, cx - S / 2 - 8, y0 + 110)
  fijar(15, cx + S / 2 + 12, y0 + 200); fijar(16, cx - S / 2 - 12, y0 + 200)
  for (const i of [17, 19, 21]) fijar(i, cx + S / 2 + 12, y0 + 215)
  for (const i of [18, 20, 22]) fijar(i, cx - S / 2 - 12, y0 + 215)
  fijar(23, cx + Hc / 2, y0 + L); fijar(24, cx - Hc / 2, y0 + L)
  for (const [i, sx, dy] of [[25, 1, 140], [26, -1, 140], [27, 1, 260], [28, -1, 260], [29, 1, 270], [30, -1, 270], [31, 1, 280], [32, -1, 280]]) fijar(i, cx + (sx * Hc) / 2, y0 + L + dy)
  const m = p.map((q) => ({ x: (q.x - 0.5) * 0.8, y: (q.y - 0.5) * 0.8, z: 0, visibility: q.visibility }))
  return { puntos: p, puntosMundo: m, marcaTiempo: 1000 + t, ancho: W, alto: H }
}
const grabador = crearGrabadorPuntos()
grabador.iniciar({ consentimiento: true, escenario: { codigo: 'S02', complexion: 'media', ropa: 'ajustada' } })
for (let t = 0; t <= 2000; t += 33) grabador.agregar(resultadoSintetico(t))
grabador.detener()
const TEXTO_REGISTRO = serializarRegistro(grabador.exportar())
{
  const registro = leerRegistroReferencia(TEXTO_REGISTRO, 'S02.mvreg.json')
  igual('registro: nombre a partir del escenario', registro.nombre, 'S02 · media')
  igual('registro: tamaño del cuadro', `${registro.ancho}x${registro.alto}`, '640x480')
  comprobar('registro: cuadros', registro.cuadros.length > 50)
  await lanza('registro que no es JSON', () => leerRegistroReferencia('{', 'malo.json'), /no es un JSON/)
  await lanza('JSON que no es un registro', () => leerRegistroReferencia('{"a":1}', 'otro.json'), /no es un registro/)

  const anclajes = validarEditor(nuevo()).anclajes
  const foto = new Blob([readFileSync(new URL('../public/mi-vestidor/prendas/camiseta-negra-clemont.webp', import.meta.url))], { type: 'image/webp' })
  const { prenda, fetch } = crearFuenteVistaPrevia({ anclajes, foto })
  igual('fuente: anclajes servidos', JSON.stringify(await (await fetch(URL_ANCLAJES_VISTA)).json()), JSON.stringify(anclajes))
  igual('fuente: foto servida', (await (await fetch(URL_FOTO_VISTA)).blob()).size, foto.size)
  igual('fuente: otras direcciones → 404 (sin red)', (await fetch('https://ejemplo.com/x')).status, 404)
  const control = new AbortController(); control.abort()
  await lanza('fuente: respeta la cancelación', () => fetch(URL_ANCLAJES_VISTA, { signal: control.signal }))

  // Renderizador doble (sin WebGL); la capa, la malla y los brazos son los reales.
  const dibujos = []
  const modulo = {
    crearRenderizadorCamiseta: (contenedor, topologia, posiciones) => ({
      establecerTextura() {}, establecerModo() {}, redimensionar() {}, destruir() {},
      dibujar(visible) { dibujos.push(visible ? Float32Array.from(posiciones) : null); return visible },
    }),
    async cargarTexturaCamiseta(url, { fetch: descargar, esperado }) {
      const blob = await (await descargar(url)).blob()
      return { url, bytes: blob.size, esperado, dispose() {} }
    },
  }
  const contenedor = { dataset: {} }
  const capa = crearCapaCamiseta({ contenedor, prenda, fetch, cargarRenderizador: async () => modulo })
  await capa.listo
  igual('la capa real acepta los anclajes del editor', capa.estado.estado, ESTADO_CAPA.LISTA)
  const reproductor = crearReproductor(registro, capa)
  reproductor.avanzar(10_000)
  reproductor.avanzar(10_500)
  comprobar('reproductor: entrega los cuadros hasta el instante pedido', reproductor.indice > 10 && reproductor.indice < registro.cuadros.length, `${reproductor.indice}`)
  reproductor.pausar()
  const tras = reproductor.indice
  reproductor.avanzar(50_000)
  comprobar('tras una pausa continúa sin saltar cuadros', reproductor.indice === tras || reproductor.indice === tras + 1, `${tras} → ${reproductor.indice}`)
  reproductor.avanzar(50_000 + registro.duracion + 400)
  igual('al terminar vuelve a empezar (bucle)', reproductor.indice, 0)
  comprobar('la camiseta se dibujó sobre el cuerpo', dibujos.some(Boolean))
  const ultimo = dibujos.filter(Boolean).at(-1)
  comprobar('posiciones finitas', ultimo.every(Number.isFinite))
  capa.destruir()
  igual('la capa se libera', capa.estado.estado, ESTADO_CAPA.DESTRUIDA)

  const malos = { ...anclajes, cuerpo: { ...anclajes.cuerpo, axilaIzquierda: { x: 0.2, y: 0.1 } } }
  const fuenteMala = crearFuenteVistaPrevia({ anclajes: malos, foto })
  const capaMala = crearCapaCamiseta({ contenedor: { dataset: {} }, ...fuenteMala, cargarRenderizador: async () => modulo })
  await capaMala.listo
  igual('anclajes incoherentes: la capa informa el error sin romperse', capaMala.estado.estado, ESTADO_CAPA.ERROR)
}

console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTodas las pruebas pasaron.')
process.exit(fallos ? 1 : 0)
