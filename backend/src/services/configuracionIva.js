import { pool } from '../config/db.js'
import {
  IVA_PORCENTAJE_POR_DEFECTO,
  normalizarPorcentajeIva,
} from './calculoTotales.js'

// IVA configurable (sql/2026-12-01_iva.sql) con respaldo seguro: si el SQL
// aún no se ejecutó, el sistema sigue funcionando con el 19 % por defecto y
// sin escribir columnas que todavía no existen.
//
// Columnas que añade el SQL:
//   configuracion_negocio.iva_porcentaje  porcentaje vigente (defecto 19)
//   pedido.iva_porcentaje                 porcentaje usado en el pedido
//   venta.iva_porcentaje / venta.valor_iva IVA de la venta (adicional,
//                                          mostrador o copia de la principal)
// El VALOR del IVA del pedido vive en la columna existente pedido.iva.

const TTL_ESQUEMA_MS = 60 * 1000

let esquemaCache = null
let esquemaLeidoEn = 0

// Qué columnas de IVA existen. Usa information_schema (nunca lanza error por
// columna inexistente, así que es seguro dentro de una transacción). Se
// guarda en memoria; si falta algo se vuelve a consultar cada minuto.
export const columnasIva = async (db = pool) => {
  if (esquemaCache && (esquemaCache.completo || Date.now() - esquemaLeidoEn < TTL_ESQUEMA_MS)) {
    return esquemaCache
  }

  const { rows } = await db.query(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema = ANY (current_schemas(false))
        AND (
          (table_name = 'configuracion_negocio' AND column_name = 'iva_porcentaje')
          OR (table_name IN ('pedido', 'venta') AND column_name IN ('iva_porcentaje', 'valor_iva'))
        )`
  )
  const existe = (tabla, columna) =>
    rows.some((fila) => fila.table_name === tabla && fila.column_name === columna)

  const esquema = {
    configuracion: existe('configuracion_negocio', 'iva_porcentaje'),
    pedidoPorcentaje: existe('pedido', 'iva_porcentaje'),
    ventaPorcentaje: existe('venta', 'iva_porcentaje'),
    ventaValor: existe('venta', 'valor_iva'),
  }
  esquema.completo =
    esquema.configuracion && esquema.pedidoPorcentaje && esquema.ventaPorcentaje && esquema.ventaValor

  esquemaCache = esquema
  esquemaLeidoEn = Date.now()
  return esquema
}

// Porcentaje vigente de configuracion_negocio. Respaldo: 19 si no existe la
// columna, la fila o el valor.
export const obtenerIvaPorcentaje = async (db = pool) => {
  const esquema = await columnasIva(db)
  if (!esquema.configuracion) return IVA_PORCENTAJE_POR_DEFECTO

  const { rows } = await db.query(
    'SELECT iva_porcentaje::float8 AS iva_porcentaje FROM configuracion_negocio WHERE id_configuracion = 1'
  )
  return normalizarPorcentajeIva(rows[0]?.iva_porcentaje)
}

// Columnas opcionales de IVA para un INSERT en venta (adicional o mostrador).
// primerIndice = número del primer parámetro ($n) que usarán. Si las
// columnas aún no existen no se escribe nada (el total ya incluye el IVA).
export const columnasIvaVenta = async (db, totales, primerIndice) => {
  const esquema = await columnasIva(db)
  const columnas = []
  const parametros = []
  if (esquema.ventaValor) {
    columnas.push('valor_iva')
    parametros.push(totales.valorIva)
  }
  if (esquema.ventaPorcentaje) {
    columnas.push('iva_porcentaje')
    parametros.push(totales.ivaPorcentaje)
  }
  return {
    columnasSql: columnas.map((columna) => `, ${columna}`).join(''),
    valoresSql: parametros.map((_, i) => `, $${primerIndice + i}`).join(''),
    parametros,
  }
}

// ---------------------------------------------------------------------------
// Fragmentos SQL de lectura. Usan to_jsonb(fila) ->> 'columna', que devuelve
// NULL cuando la columna no existe: así la misma consulta funciona antes y
// después de ejecutar el SQL.
// ---------------------------------------------------------------------------

// Porcentaje del pedido (alias de la tabla pedido). Sin la columna se deriva
// del IVA guardado (pedidos antiguos: iva = 0 -> 0 %).
export const sqlIvaPorcentajePedido = (alias = 'p') => `
  COALESCE(
    (to_jsonb(${alias}) ->> 'iva_porcentaje')::numeric,
    CASE WHEN ${alias}.iva > 0 AND ${alias}.subtotal > 0
         THEN ROUND(${alias}.iva * 100 / ${alias}.subtotal, 2)
         ELSE 0 END
  )::float8`

// Suma de las líneas de una venta (subtotal de productos sin IVA).
const sqlSumaDetalleVenta = (alias) =>
  `(SELECT COALESCE(SUM(dvi.cantidad * dvi.precio_unitario), 0)
      FROM detalle_venta dvi WHERE dvi.id_venta = ${alias}.id_venta)`

// IVA propio de una venta adicional o de mostrador (no lleva envío): columna
// valor_iva o, si aún no existe, total - suma de líneas (ventas antiguas: 0).
export const sqlValorIvaVenta = (alias = 'v') => `
  COALESCE(
    (to_jsonb(${alias}) ->> 'valor_iva')::numeric,
    GREATEST(${alias}.total - ${sqlSumaDetalleVenta(alias)}, 0)
  )`

export const sqlIvaPorcentajeVenta = (alias = 'v') => `
  COALESCE(
    (to_jsonb(${alias}) ->> 'iva_porcentaje')::numeric,
    CASE WHEN ${sqlSumaDetalleVenta(alias)} > 0
         THEN ROUND(GREATEST(${alias}.total - ${sqlSumaDetalleVenta(alias)}, 0) * 100
                    / ${sqlSumaDetalleVenta(alias)}, 2)
         ELSE 0 END
  )`
