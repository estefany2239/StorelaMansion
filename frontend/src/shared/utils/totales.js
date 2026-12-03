// Fórmula de totales para MOSTRAR (checkout y Registrar pedido). Es una copia
// exacta de backend/src/services/calculoTotales.js; el servidor recalcula
// siempre al crear el pedido. backend/tests/test-calculo-totales.mjs compara
// ambas implementaciones: si se cambia una, se cambia la otra.
//
//   total = subtotal - descuento + valorIva + costoEnvio
//   valorIva = round(subtotal * porcentaje / 100) a peso entero
//   (base del IVA: solo productos; el envío no lleva IVA)

export const IVA_PORCENTAJE_POR_DEFECTO = 19;

export const normalizarPorcentajeIva = (valor, respaldo = IVA_PORCENTAJE_POR_DEFECTO) => {
  if (valor === null || valor === undefined || String(valor).trim() === "") return respaldo;
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero < 0 || numero > 100) return respaldo;
  return Math.round(numero * 100) / 100;
};

const aCentavos = (valor) => {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return 0;
  return Math.round(numero * 100);
};

const aPesos = (centavos) => centavos / 100;

const calcularIvaPesos = (subtotalCentavos, porcentaje) => {
  if (subtotalCentavos <= 0 || porcentaje <= 0) return 0;
  const numerador = BigInt(subtotalCentavos) * BigInt(Math.round(porcentaje * 100));
  const divisor = 1000000n;
  return Number((numerador * 2n + divisor) / (2n * divisor));
};

export const calcularTotales = ({
  subtotal,
  costoEnvio = 0,
  ivaPorcentaje = IVA_PORCENTAJE_POR_DEFECTO,
  valorIva,
  descuento = 0,
} = {}) => {
  const subtotalCentavos = Math.max(0, aCentavos(subtotal));
  const descuentoCentavos = Math.max(0, aCentavos(descuento));
  const porcentaje = normalizarPorcentajeIva(ivaPorcentaje);

  const ivaCentavos =
    valorIva !== undefined && valorIva !== null
      ? Math.max(0, aCentavos(valorIva))
      : calcularIvaPesos(subtotalCentavos, porcentaje) * 100;

  const envioPendiente = costoEnvio === null || costoEnvio === undefined;
  const envioCentavos = envioPendiente ? 0 : Math.max(0, aCentavos(costoEnvio));

  const totalCentavos = subtotalCentavos - descuentoCentavos + ivaCentavos + envioCentavos;

  return {
    subtotal: aPesos(subtotalCentavos),
    descuento: aPesos(descuentoCentavos),
    ivaPorcentaje: porcentaje,
    valorIva: aPesos(ivaCentavos),
    costoEnvio: envioPendiente ? null : aPesos(envioCentavos),
    envioPendiente,
    total: aPesos(totalCentavos),
  };
};

export const sumarLineas = (lineas) =>
  aPesos(
    lineas.reduce(
      (acumulado, { precio, cantidad }) => acumulado + aCentavos(precio) * Number(cantidad || 0),
      0
    )
  );

// Desglose de un pedido/venta YA guardado (respuesta de la API): no
// recalcula nada, solo normaliza los campos para mostrarlos. Pedidos y
// ventas antiguos traen valor_iva = 0 y la fila de IVA no se muestra.
export const desgloseGuardado = (registro = {}) => {
  const valorIva = Number(registro.valor_iva ?? registro.iva ?? 0) || 0;
  const envioPendiente = Boolean(registro.costo_envio_pendiente);
  const costo = registro.costo_envio;
  return {
    subtotal: Number(registro.subtotal ?? 0) || 0,
    ivaPorcentaje: Number(registro.iva_porcentaje ?? 0) || 0,
    valorIva,
    mostrarIva: valorIva > 0,
    costoEnvio: envioPendiente || costo === null || costo === undefined ? null : Number(costo) || 0,
    envioPendiente,
    total: Number(registro.total ?? registro.total_pedido ?? 0) || 0,
  };
};

// "19" -> "19", 19.5 -> "19,5" (etiqueta "IVA (19%)").
export const formatearPorcentajeIva = (porcentaje) =>
  new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(Number(porcentaje) || 0);
