import { pool } from '../config/db.js'

export const MAX_BYTES_COMPROBANTE = 2 * 1024 * 1024
export const MAX_INTENTOS_COMPROBANTE = 3
// Tope absoluto del número de intento (CHECK comprobante_pago_intento_check).
// Los comprobantes 'Parcial' no consumen los 3 intentos, pero sí numeran.
export const MAX_NUMERO_INTENTO = 10

export const detectarTipoComprobante = (contenido) => {
  if (!Buffer.isBuffer(contenido) || contenido.length === 0) return null

  if (
    contenido.length >= 3 &&
    contenido[0] === 0xff &&
    contenido[1] === 0xd8 &&
    contenido[2] === 0xff
  ) {
    return 'image/jpeg'
  }

  if (
    contenido.length >= 8 &&
    contenido[0] === 0x89 &&
    contenido[1] === 0x50 &&
    contenido[2] === 0x4e &&
    contenido[3] === 0x47 &&
    contenido[4] === 0x0d &&
    contenido[5] === 0x0a &&
    contenido[6] === 0x1a &&
    contenido[7] === 0x0a
  ) {
    return 'image/png'
  }

  if (
    contenido.length >= 12 &&
    contenido.subarray(0, 4).toString('ascii') === 'RIFF' &&
    contenido.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }

  if (
    contenido.length >= 5 &&
    contenido.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return 'application/pdf'
  }

  return null
}

const sanearNombre = (nombre) => {
  const base = String(nombre ?? '').split(/[\\/]/).pop() || 'comprobante'
  const limpio = base
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[^A-Za-z0-9 ._()\-]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .trim()

  return (limpio || 'comprobante').slice(0, 255)
}

const COLUMNAS_HISTORIAL = `
  c.id_comprobante AS id,
  c.id_pedido,
  c.id_venta,
  c.subido_por,
  c.tipo_mime,
  c.tamano_bytes,
  c.nombre_original,
  c.estado,
  c.motivo_rechazo,
  c.monto_aprobado::float8 AS monto_aprobado,
  c.nota_revision,
  c.intento,
  c.creado_en AS fecha_carga,
  c.revisado_por AS revisor_id,
  COALESCE(TRIM(r.nombres || ' ' || r.apellidos), NULL) AS revisor,
  c.revisado_en AS fecha_revision,
  c.ubicacion_almacenamiento,
  c.referencia_externa
`

// idVenta (opcional): el comprobante pertenece a una venta adicional del
// pedido; se guarda con id_pedido Y id_venta. Sin idVenta es del pedido.
export async function guardar(
  {
    idPedido,
    idVenta = null,
    subidoPor,
    contenido,
    tipoMime,
    nombreOriginal,
    intento,
  },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO comprobante_pago
       (id_pedido, subido_por, contenido, tipo_mime, tamano_bytes,
        nombre_original, estado, intento, ubicacion_almacenamiento,
        referencia_externa, id_venta)
     VALUES ($1, $2, $3, $4, $5, $6, 'Pendiente', $7, 'neon', NULL, $8)
     RETURNING id_comprobante AS id, id_pedido, id_venta, subido_por, tipo_mime,
               tamano_bytes, nombre_original, estado, motivo_rechazo,
               revisado_por AS revisor_id, revisado_en AS fecha_revision,
               creado_en AS fecha_carga, intento,
               ubicacion_almacenamiento, referencia_externa`,
    [
      idPedido,
      subidoPor,
      contenido,
      tipoMime,
      contenido.length,
      sanearNombre(nombreOriginal),
      intento,
      idVenta,
    ]
  )

  return rows[0]
}

// Con idComprobante devuelve ese comprobante del pedido (sea del pedido o de
// una de sus ventas adicionales). Sin idComprobante lista el historial: del
// pedido (id_venta IS NULL) o, con idVenta, el de esa venta adicional.
export async function leer(
  idPedido,
  { idComprobante = null, incluirContenido = false, idVenta = null } = {},
  db = pool
) {
  const contenido = incluirContenido ? ', c.contenido' : ''
  const base = `
    SELECT ${COLUMNAS_HISTORIAL}${contenido}
      FROM comprobante_pago c
      LEFT JOIN usuario r ON r.id_usuario = c.revisado_por
     WHERE c.id_pedido = $1
  `

  if (idComprobante !== null && idComprobante !== undefined) {
    const { rows } = await db.query(
      `${base} AND c.id_comprobante = $2 LIMIT 1`,
      [idPedido, idComprobante]
    )
    return rows[0] || null
  }

  if (idVenta !== null && idVenta !== undefined) {
    const { rows } = await db.query(
      `${base} AND c.id_venta = $2 ORDER BY c.creado_en DESC, c.id_comprobante DESC`,
      [idPedido, idVenta]
    )
    return rows
  }

  const { rows } = await db.query(
    `${base} AND c.id_venta IS NULL ORDER BY c.creado_en DESC, c.id_comprobante DESC`,
    [idPedido]
  )
  return rows
}

// Intentos / pendiente / aprobado: del pedido (id_venta IS NULL) o, con
// idVenta, solo de esa venta adicional.
export async function resumen(idPedido, db = pool, { idVenta = null } = {}) {
  const porVenta = idVenta !== null && idVenta !== undefined
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS intentos,
            COUNT(*) FILTER (WHERE estado NOT IN ('Parcial', 'Corrección solicitada'))::int AS intentos_contables,
            COALESCE(MAX(intento), 0)::int AS intento_maximo,
            COALESCE(BOOL_OR(estado = 'Pendiente'), FALSE) AS pendiente,
            COALESCE(BOOL_OR(estado = 'Aprobado'), FALSE) AS aprobado,
            (ARRAY_AGG(estado ORDER BY creado_en DESC, id_comprobante DESC))[1] AS ultimo_estado
       FROM comprobante_pago
      WHERE ${porVenta ? 'id_venta = $1' : 'id_pedido = $1 AND id_venta IS NULL'}`,
    [porVenta ? idVenta : idPedido]
  )

  const fila = rows[0]
  return {
    intentos: fila.intentos,
    // Intentos que cuentan para el máximo de 3: un 'Parcial' fue un pago
    // válido (incompleto) y una 'Corrección solicitada' pide expresamente un
    // comprobante nuevo; ninguno es un intento fallido. El tope absoluto
    // sigue siendo MAX_NUMERO_INTENTO.
    intentos_contables: fila.intentos_contables,
    intento_maximo: fila.intento_maximo,
    siguiente_intento: fila.intento_maximo + 1,
    pendiente: fila.pendiente,
    aprobado: fila.aprobado,
    ultimo_estado: fila.ultimo_estado || null,
  }
}

// Lee un comprobante del pedido bloqueándolo para revisión. La fila queda
// bloqueada hasta que la transacción termine, así dos revisiones simultáneas
// no pueden decidir sobre el mismo comprobante.
export async function leerParaRevision(idPedido, idComprobante, db = pool) {
  const { rows } = await db.query(
    `SELECT c.id_comprobante AS id,
            c.id_pedido,
            c.id_venta,
            c.estado,
            c.motivo_rechazo,
            c.intento,
            c.creado_en AS fecha_carga
       FROM comprobante_pago c
      WHERE c.id_pedido = $1 AND c.id_comprobante = $2
      FOR UPDATE`,
    [idPedido, idComprobante]
  )
  return rows[0] || null
}

export async function marcarAprobado(idPedido, idComprobante, revisadoPor, db = pool) {
  const { rows } = await db.query(
    `UPDATE comprobante_pago
        SET estado = 'Aprobado',
            motivo_rechazo = NULL,
            revisado_por = $3,
            revisado_en = now()
      WHERE id_pedido = $1
        AND id_comprobante = $2
        AND estado = 'Pendiente'
      RETURNING id_comprobante AS id, id_pedido, id_venta, estado,
                revisado_por AS revisor_id, revisado_en AS fecha_revision`,
    [idPedido, idComprobante, revisadoPor]
  )
  return rows[0] || null
}

export async function marcarRechazado(
  idPedido,
  idComprobante,
  revisadoPor,
  motivo,
  db = pool
) {
  const { rows } = await db.query(
    `UPDATE comprobante_pago
        SET estado = 'Rechazado',
            motivo_rechazo = $4,
            revisado_por = $3,
            revisado_en = now()
      WHERE id_pedido = $1
        AND id_comprobante = $2
        AND estado = 'Pendiente'
      RETURNING id_comprobante AS id, id_pedido, id_venta, estado, motivo_rechazo,
                revisado_por AS revisor_id, revisado_en AS fecha_revision`,
    [idPedido, idComprobante, revisadoPor, motivo]
  )
  return rows[0] || null
}

// Aprobación parcial: el pago recibido es válido pero no cubre lo requerido.
// Guarda el monto aceptado y la nota del revisor; no es un rechazo.
export async function marcarParcial(
  idPedido,
  idComprobante,
  revisadoPor,
  montoAprobado,
  nota,
  db = pool
) {
  const { rows } = await db.query(
    `UPDATE comprobante_pago
        SET estado = 'Parcial',
            motivo_rechazo = NULL,
            monto_aprobado = $4,
            nota_revision = $5,
            revisado_por = $3,
            revisado_en = now()
      WHERE id_pedido = $1
        AND id_comprobante = $2
        AND estado = 'Pendiente'
        AND id_venta IS NULL
      RETURNING id_comprobante AS id, id_pedido, id_venta, estado,
                monto_aprobado::float8 AS monto_aprobado, nota_revision,
                revisado_por AS revisor_id, revisado_en AS fecha_revision`,
    [idPedido, idComprobante, revisadoPor, montoAprobado, nota]
  )
  return rows[0] || null
}

// Corrección solicitada: el comprobante no se pudo validar y el cliente debe
// subir uno nuevo. No es un rechazo: el motivo va en nota_revision y, si se
// registró un abono con lo recibido, su valor queda en monto_aprobado.
export const ESTADO_CORRECCION = 'Corrección solicitada'

export async function marcarCorreccion(
  idPedido,
  idComprobante,
  revisadoPor,
  motivo,
  montoAbonado,
  db = pool
) {
  const { rows } = await db.query(
    `UPDATE comprobante_pago
        SET estado = $6,
            motivo_rechazo = NULL,
            monto_aprobado = $5,
            nota_revision = $4,
            revisado_por = $3,
            revisado_en = now()
      WHERE id_pedido = $1
        AND id_comprobante = $2
        AND estado = 'Pendiente'
        AND id_venta IS NULL
      RETURNING id_comprobante AS id, id_pedido, id_venta, estado,
                monto_aprobado::float8 AS monto_aprobado, nota_revision,
                revisado_por AS revisor_id, revisado_en AS fecha_revision`,
    [idPedido, idComprobante, revisadoPor, motivo, montoAbonado, ESTADO_CORRECCION]
  )
  return rows[0] || null
}

export async function borrar(idComprobante, db = pool) {
  const { rowCount } = await db.query(
    'DELETE FROM comprobante_pago WHERE id_comprobante = $1',
    [idComprobante]
  )
  return rowCount > 0
}
