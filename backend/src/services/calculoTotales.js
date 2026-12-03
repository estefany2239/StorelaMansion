// Cálculo de totales de pedidos y ventas: ÚNICA fuente de la fórmula.
//
// Regla de negocio:
//   - El IVA se SUMA encima del valor de los productos.
//   - La base del IVA es SOLO el subtotal de productos; el envío no lleva IVA.
//   - total = subtotal - descuento + valorIva + costoEnvio
//     (descuento siempre es 0 en pedidos nuevos; se conserva por compatibilidad
//     con la fórmula histórica de domicilios).
//   - valorIva se redondea a peso entero (mitad hacia arriba).
//
// Función pura: sin base de datos ni red. La usan el checkout, el pedido del
// panel, la venta adicional, la venta de mostrador y la cotización del envío
// en domicilios. El frontend tiene una copia exacta en
// frontend/src/shared/utils/totales.js (backend/tests/test-calculo-totales.mjs
// verifica que ambas den lo mismo).

export const IVA_PORCENTAJE_POR_DEFECTO = 19

// Porcentaje válido entre 0 y 100 con hasta 2 decimales; cualquier otro valor
// (null, texto, fuera de rango) cae al valor por defecto.
export const normalizarPorcentajeIva = (valor, respaldo = IVA_PORCENTAJE_POR_DEFECTO) => {
  if (valor === null || valor === undefined || String(valor).trim() === '') return respaldo
  const numero = Number(valor)
  if (!Number.isFinite(numero) || numero < 0 || numero > 100) return respaldo
  return Math.round(numero * 100) / 100
}

// Pesos (hasta 2 decimales) -> centavos enteros.
const aCentavos = (valor) => {
  const numero = Number(valor)
  if (!Number.isFinite(numero)) return 0
  return Math.round(numero * 100)
}

const aPesos = (centavos) => centavos / 100

// IVA en pesos enteros = round(subtotal * porcentaje / 100), todo en enteros:
// subtotal en centavos x porcentaje en centésimas / 1.000.000, con BigInt para
// no perder precisión ni depender de flotantes.
const calcularIvaPesos = (subtotalCentavos, porcentaje) => {
  if (subtotalCentavos <= 0 || porcentaje <= 0) return 0
  const numerador = BigInt(subtotalCentavos) * BigInt(Math.round(porcentaje * 100))
  const divisor = 1000000n
  return Number((numerador * 2n + divisor) / (2n * divisor))
}

/**
 * @param {object} datos
 * @param {number} datos.subtotal       Subtotal de productos (sin IVA).
 * @param {number|null} [datos.costoEnvio] Costo de envío; null = pendiente
 *                                       (no suma al total).
 * @param {number} [datos.ivaPorcentaje] Porcentaje de IVA (0-100).
 * @param {number} [datos.valorIva]      IVA ya guardado (pedidos existentes):
 *                                       se respeta y NO se recalcula.
 * @param {number} [datos.descuento]     Descuento histórico (0 en pedidos nuevos).
 * @returns {{subtotal:number, descuento:number, ivaPorcentaje:number,
 *            valorIva:number, costoEnvio:number|null, envioPendiente:boolean,
 *            total:number}}
 */
export const calcularTotales = ({
  subtotal,
  costoEnvio = 0,
  ivaPorcentaje = IVA_PORCENTAJE_POR_DEFECTO,
  valorIva,
  descuento = 0,
} = {}) => {
  const subtotalCentavos = Math.max(0, aCentavos(subtotal))
  const descuentoCentavos = Math.max(0, aCentavos(descuento))
  const porcentaje = normalizarPorcentajeIva(ivaPorcentaje)

  const ivaCentavos =
    valorIva !== undefined && valorIva !== null
      ? Math.max(0, aCentavos(valorIva))
      : calcularIvaPesos(subtotalCentavos, porcentaje) * 100

  const envioPendiente = costoEnvio === null || costoEnvio === undefined
  const envioCentavos = envioPendiente ? 0 : Math.max(0, aCentavos(costoEnvio))

  const totalCentavos = subtotalCentavos - descuentoCentavos + ivaCentavos + envioCentavos

  return {
    subtotal: aPesos(subtotalCentavos),
    descuento: aPesos(descuentoCentavos),
    ivaPorcentaje: porcentaje,
    valorIva: aPesos(ivaCentavos),
    costoEnvio: envioPendiente ? null : aPesos(envioCentavos),
    envioPendiente,
    total: aPesos(totalCentavos),
  }
}

// Subtotal de productos a partir de líneas { precio, cantidad } en centavos
// enteros (evita sumar flotantes línea a línea).
export const sumarLineas = (lineas) =>
  aPesos(
    lineas.reduce(
      (acumulado, { precio, cantidad }) => acumulado + aCentavos(precio) * Number(cantidad || 0),
      0
    )
  )
