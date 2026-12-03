// Regla: un pedido que requiere comprobante de pago no puede pasar de
// "Registrado" a "En preparación" (ni, por lo tanto, a ningún estado
// posterior) sin un comprobante del pedido aprobado por el administrador.
// Cancelar siempre se permite (lo decide services/estadosPedido.js).
//
// Función pura, sin red ni base de datos: la usan services/estadosPedido.js
// (validación real, HTTP 409) y esta copia del frontend
// (frontend/src/shared/utils/reglaComprobantePedido.js), que deshabilita
// los botones. Debe coincidir con backend/src/services/reglaComprobantePedido.js
// (lo comprueba backend/tests/test-regla-comprobante.mjs).

export const MENSAJE_COMPROBANTE_REQUERIDO =
  'Aprueba el comprobante de pago antes de avanzar el estado del pedido.'

// "Comprobante aprobado": dinero verificado por el admin.
export const ESTADOS_COMPROBANTE_APROBADO = ['Aprobado', 'Parcial']

const ESTADO_REGISTRADO = 'Registrado'
const ESTADO_CANCELADO = 'Cancelado'
const ESTADO_PAGO_NO_APLICA = 'No aplica'
const ESTADO_PAGO_CONFIRMADO = 'Pago confirmado'

const estadoDe = (comprobante) =>
  typeof comprobante === 'string' ? comprobante : comprobante?.estado

// Requiere comprobante todo pedido cuyo pago se verifica con comprobante:
// los del checkout (Transferencia o Contra entrega con abono del 50 % por
// QR), que nacen con estado_pago 'Pendiente de verificación'. Quedan
// exentos los que tienen estado_pago 'No aplica' (pedidos registrados desde
// el panel, con o sin abono en efectivo/Nequi, y pedidos históricos) y los
// que no tienen método de pago.
export const pedidoRequiereComprobante = (pedido) => {
  const estadoPago = String(pedido?.estado_pago || ESTADO_PAGO_NO_APLICA).trim()
  const metodo = String(pedido?.metodo_pago || '').trim()
  return estadoPago !== ESTADO_PAGO_NO_APLICA && metodo !== ''
}

// Devuelve { permitido, motivo, hayPendiente }.
// - `pedido`: { estado, estado_pago, metodo_pago }.
// - `comprobantes`: estados (texto) u objetos { estado } de los
//   comprobantes del pedido (sin los de ventas adicionales).
// - `destino` (opcional): estado al que se quiere pasar.
export const puedeAvanzarEstado = (pedido, comprobantes = [], destino = null) => {
  const lista = (Array.isArray(comprobantes) ? comprobantes : []).map(estadoDe)
  const hayPendiente = lista.includes('Pendiente')
  const permitir = { permitido: true, motivo: '', hayPendiente }

  if (destino === ESTADO_CANCELADO) return permitir
  // Solo se valida al salir de "Registrado": los pedidos que ya avanzaron
  // (datos existentes) no se bloquean de forma retroactiva.
  if (String(pedido?.estado || '') !== ESTADO_REGISTRADO) return permitir
  if (!pedidoRequiereComprobante(pedido)) return permitir
  if (lista.some((estado) => ESTADOS_COMPROBANTE_APROBADO.includes(estado))) return permitir
  // Pago confirmado manualmente por el admin (POST /:id/pago/confirmar):
  // el dinero ya está verificado aunque no haya comprobante aprobado.
  if (String(pedido?.estado_pago || '') === ESTADO_PAGO_CONFIRMADO) return permitir

  return { permitido: false, motivo: MENSAJE_COMPROBANTE_REQUERIDO, hayPendiente }
}
