// Prueba de services/reglaComprobantePedido.js (sin red ni base de datos).
// Ejecutar: node tests/test-regla-comprobante.mjs   (desde backend/)
//
// También comprueba que la copia del frontend
// (frontend/src/shared/utils/reglaComprobantePedido.js) da el mismo resultado.

import {
  puedeAvanzarEstado,
  pedidoRequiereComprobante,
  MENSAJE_COMPROBANTE_REQUERIDO,
} from '../src/services/reglaComprobantePedido.js'
import * as frontend from '../../frontend/src/shared/utils/reglaComprobantePedido.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}

const tienda = {
  estado: 'Registrado',
  estado_pago: 'Pendiente de verificación',
  metodo_pago: 'Transferencia - QR',
}
const contraEntregaTienda = {
  ...tienda,
  metodo_pago: 'Contra entrega - Abono 50% - QR',
}

const casos = [
  ['sin comprobantes -> bloquea', tienda, [], false],
  ['uno Pendiente -> bloquea (con aviso de pendiente)', tienda, ['Pendiente'], false],
  ['uno Rechazado -> bloquea', { ...tienda, estado_pago: 'Pago rechazado' }, ['Rechazado'], false],
  ['Corrección solicitada -> bloquea', tienda, ['Corrección solicitada'], false],
  ['uno Aprobado -> permite', { ...tienda, estado_pago: 'Pago confirmado' }, ['Aprobado'], true],
  ['uno Parcial -> permite', tienda, ['Parcial'], true],
  ['Rechazado + Aprobado -> permite', tienda, [{ estado: 'Rechazado' }, { estado: 'Aprobado' }], true],
  ['contra entrega (tienda) sin comprobante -> bloquea', contraEntregaTienda, [], false],
  ['contra entrega (tienda) con Parcial -> permite', contraEntregaTienda, ['Parcial'], true],
  ['exento: pedido del panel (No aplica)', { estado: 'Registrado', estado_pago: 'No aplica', metodo_pago: 'Contra entrega' }, [], true],
  ['exento: panel con abono en efectivo', { estado: 'Registrado', estado_pago: 'No aplica', metodo_pago: 'Pago anticipado - Efectivo' }, [], true],
  ['exento: estado_pago nulo (histórico)', { estado: 'Registrado', estado_pago: null, metodo_pago: 'Transferencia' }, [], true],
  ['exento: sin método de pago', { estado: 'Registrado', estado_pago: 'Pendiente de verificación', metodo_pago: null }, [], true],
  ['pago confirmado a mano sin comprobante -> permite', { ...tienda, estado_pago: 'Pago confirmado' }, [], true],
  ['ya avanzado (En preparación) sin comprobante -> no retroactivo', { ...tienda, estado: 'En preparación' }, [], true],
]

for (const [nombre, pedido, comprobantes, esperado] of casos) {
  const r = puedeAvanzarEstado(pedido, comprobantes, 'En preparación')
  comprobar(nombre, r.permitido === esperado, JSON.stringify(r))
  const f = frontend.puedeAvanzarEstado(pedido, comprobantes, 'En preparación')
  comprobar(`  frontend igual: ${nombre}`, JSON.stringify(f) === JSON.stringify(r))
}

const pendiente = puedeAvanzarEstado(tienda, ['Pendiente'])
comprobar('hayPendiente con uno Pendiente', pendiente.hayPendiente === true)
comprobar('mensaje del bloqueo', pendiente.motivo === MENSAJE_COMPROBANTE_REQUERIDO)
comprobar('cancelar siempre se permite', puedeAvanzarEstado(tienda, [], 'Cancelado').permitido === true)
comprobar('requiere comprobante: tienda', pedidoRequiereComprobante(tienda) === true)
comprobar('no requiere: panel', pedidoRequiereComprobante({ estado_pago: 'No aplica', metodo_pago: 'Contra entrega' }) === false)

console.log(fallos === 0 ? '\nTodas las pruebas pasaron.' : `\n${fallos} prueba(s) fallaron.`)
process.exit(fallos === 0 ? 0 : 1)
