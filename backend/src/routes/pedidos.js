import { Router } from 'express'
import { pool } from '../config/db.js'
import { leerParametrosPaginacion, armarRespuestaPaginada } from '../utils/paginacion.js'
import {
  buscarProductosVenta,
  tallasProductoVenta,
  coloresProductoVenta,
  varianteProductoVenta,
} from '../services/catalogoVentas.js'
import {
  verificarToken,
  soloRoles,
  bloquearCambioPendiente,
  requierePrivilegio,
  requierePrivilegioAlguno,
} from '../middlewares/auth.js'
import {
  esContraEntrega,
  saldoPendiente,
  recalcularVenta,
  montoMinimo,
  montoRequerido,
  registrar,
  abonoPorClave,
  traducirEstadoMonto,
} from '../services/abonos.js'
import {
  ESTADOS,
  ESTADO_INICIAL,
  ESTADO_EN_PREPARACION,
  ESTADO_DESPACHADO,
  ESTADO_CANCELADO,
  ESTADO_ENTREGADO,
  cambiarEstadoPedido,
  ErrorHttp,
} from '../services/estadosPedido.js'
import {
  validarNombreCompleto,
  validarTelefonoEntrega,
  validarBarrio,
  validarDireccion,
} from '../utils/ubicaciones.js'
import {
  METODOS_ENVIO,
  metodosEnvioPermitidos,
  validarUbicacionCodigos,
} from '../utils/envios.js'
import { costoEnvioPedido } from '../services/tarifasEnvio.js'
import { calcularTotales, sumarLineas } from '../services/calculoTotales.js'
import {
  columnasIva,
  columnasIvaVenta,
  obtenerIvaPorcentaje,
  sqlIvaPorcentajePedido,
  sqlValorIvaVenta,
  sqlIvaPorcentajeVenta,
} from '../services/configuracionIva.js'
import multer from 'multer'
import {
  guardar as guardarComprobante,
  leer as leerComprobantes,
  leerParaRevision,
  marcarAprobado,
  marcarRechazado,
  marcarParcial,
  marcarCorreccion,
  ESTADO_CORRECCION,
  resumen as resumenComprobantes,
  detectarTipoComprobante,
  MAX_BYTES_COMPROBANTE,
  MAX_INTENTOS_COMPROBANTE,
  MAX_NUMERO_INTENTO,
} from '../services/comprobantes.js'
import {
  enviarCorreo,
  plantillaPagoAprobado,
  plantillaPagoRechazado,
  plantillaPagoParcial,
  plantillaPagoCorreccion,
  describirErrorCorreo,
} from '../services/correos.js'

const router = Router()

// Todos los endpoints exigen token y que no haya un cambio de contraseña pendiente
router.use(verificarToken, bloquearCambioPendiente)

// Efectivo ya no se acepta en pedidos nuevos (las ventas de mostrador no
// cambian: su lista vive en routes/ventas.js y su CHECK de la tabla venta se
// mantiene intacto). Crédito también se retiró del checkout: la lista de
// abajo es solo para pedidos NUEVOS; los pagos históricos con "Crédito" en
// la tabla pago siguen consultándose sin problema (esa columna no tiene CHECK).
const METODOS = ['Transferencia', 'Contra entrega']
const BANCOS = ['Nequi', 'Bancolombia', 'QR']

const ESTADO_PAGO_PENDIENTE = 'Pendiente de verificación'
const ESTADO_PAGO_CONFIRMADO = 'Pago confirmado'
const ESTADO_PAGO_RECHAZADO = 'Pago rechazado'
const ESTADO_PAGO_NO_APLICA = 'No aplica'

// Envía el correo de la decisión DESPUÉS del COMMIT y deja constancia en
// notificacion_correo. La fila se reserva antes del envío con el UNIQUE
// (id_comprobante, tipo): si ya existe, no se vuelve a enviar. Un fallo de
// Brevo se guarda como Fallido con su error y NUNCA revierte la decisión.
const notificarDecisionComprobante = async ({
  tipo,
  idPedido,
  idComprobante,
  motivo = null,
  montoRecibido = null,
  falta = null,
  nota = null,
  montoAbonado = null,
}) => {
  const { rows } = await pool.query(
    `SELECT p.id_pedido, u.correo,
            TRIM(u.nombres || ' ' || u.apellidos) AS nombre,
            p.subtotal::float8 AS subtotal,
            p.iva::float8 AS valor_iva,
            ${sqlIvaPorcentajePedido('p')} AS iva_porcentaje,
            p.costo_envio::float8 AS costo_envio,
            p.costo_envio_pendiente,
            p.total::float8 AS total
       FROM pedido p
       JOIN usuario u ON u.id_usuario = p.id_usuario
   LEFT JOIN pedido_abonos pa ON pa.id_pedido = p.id_pedido
      WHERE p.id_pedido = $1`,
    [idPedido]
  )
  const datos = rows[0]
  if (!datos?.correo) return false

  // Desglose guardado del pedido (no se recalcula): Subtotal, IVA, Envío, Total.
  const totales = {
    subtotal: datos.subtotal,
    ivaPorcentaje: datos.iva_porcentaje,
    valorIva: datos.valor_iva,
    costoEnvio: datos.costo_envio_pendiente ? null : datos.costo_envio,
    envioPendiente: Boolean(datos.costo_envio_pendiente),
    total: datos.total,
  }

  const plantilla =
    tipo === 'pago_aprobado'
      ? plantillaPagoAprobado({
          nombre: datos.nombre,
          numeroPedido: datos.id_pedido,
        })
      : tipo === 'pago_parcial'
        ? plantillaPagoParcial({
            nombre: datos.nombre,
            numeroPedido: datos.id_pedido,
            montoRecibido,
            falta,
            nota,
            totales,
          })
        : tipo === 'pago_correccion'
          ? plantillaPagoCorreccion({
              nombre: datos.nombre,
              numeroPedido: datos.id_pedido,
              motivo,
              montoAbonado,
              totales,
            })
          : plantillaPagoRechazado({
          nombre: datos.nombre,
          numeroPedido: datos.id_pedido,
          motivo,
        })

  const reserva = await pool.query(
    `INSERT INTO notificacion_correo
       (id_pedido, id_comprobante, tipo, destinatario, estado, error)
     VALUES ($1, $2, $3, $4, 'Fallido', 'Envío no completado')
     ON CONFLICT (id_comprobante, tipo) DO NOTHING
     RETURNING id`,
    [idPedido, idComprobante, tipo, datos.correo]
  )

  if (reserva.rows.length === 0) return false
  const idNotificacion = reserva.rows[0].id

  try {
    await enviarCorreo({
      para: datos.correo,
      asunto: plantilla.asunto,
      html: plantilla.html,
      texto: plantilla.texto,
    })
    await pool.query(
      `UPDATE notificacion_correo
          SET estado = 'Enviado', error = NULL, enviado_en = now()
        WHERE id = $1`,
      [idNotificacion]
    )
    return true
  } catch (error) {
    console.error(
      `[comprobantes] No se pudo enviar el correo "${tipo}" del pedido ${idPedido}:`,
      describirErrorCorreo(error)
    )
    await pool
      .query(
        `UPDATE notificacion_correo SET estado = 'Fallido', error = $2 WHERE id = $1`,
        [idNotificacion, String(error.message || 'Error al enviar el correo').slice(0, 2000)]
      )
      .catch(() => {})
    return false
  }
}

// id_venta opcional (body o query) para operar sobre los comprobantes de una
// venta adicional. undefined = no vino (modo pedido); lanza 400 si es inválido.
const leerIdVentaOpcional = (req) => {
  const crudo = req.body?.id_venta ?? req.query?.id_venta
  if (crudo === undefined || crudo === null || String(crudo).trim() === '') return undefined
  const idVenta = Number(String(crudo).trim())
  if (!Number.isInteger(idVenta) || idVenta <= 0) {
    throw new ErrorHttp(400, 'El id_venta no es válido', 'id_venta')
  }
  return idVenta
}

// Bloquea (FOR UPDATE) una venta adicional y valida que pertenezca al pedido
// y no esté anulada. Devuelve la fila de la venta.
const bloquearVentaAdicional = async (client, idPedido, idVenta) => {
  const { rows } = await client.query(
    `SELECT id_venta, id_pedido, es_adicional, estado, estado_pago,
            total::float8 AS total
       FROM venta
      WHERE id_venta = $1
      FOR UPDATE`,
    [idVenta]
  )
  const venta = rows[0]
  if (!venta || !venta.es_adicional || venta.id_pedido !== idPedido) {
    throw new ErrorHttp(404, 'Venta adicional no encontrada para este pedido')
  }
  if (venta.estado === 'Anulada') {
    throw new ErrorHttp(409, 'La venta adicional está anulada')
  }
  return venta
}

const subidaComprobante = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES_COMPROBANTE, files: 1 },
})

const recibirComprobante = (req, res, next) => {
  subidaComprobante.single('comprobante')(req, res, (error) => {
    if (!error) return next()

    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: 'El comprobante supera el tamaño máximo de 2 MB',
        })
      }
      if (error.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          error: 'Campo de archivo inesperado. Envía el comprobante en el campo "comprobante"',
        })
      }
      return res.status(400).json({
        error: 'No se pudo procesar el comprobante adjunto',
      })
    }

    console.error('Error al recibir el comprobante:', error.message)
    res.status(400).json({ error: 'No se pudo procesar el comprobante adjunto' })
  })
}

const autorizarConsultaComprobantes = async (req, res, next) => {
  const id = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Identificador inválido' })
  }

  try {
    const { rows } = await pool.query(
      'SELECT id_usuario FROM pedido WHERE id_pedido = $1',
      [id]
    )
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Pedido no encontrado' })
    }

    if (req.usuario?.rol === 'Cliente') {
      if (rows[0].id_usuario !== req.usuario.id) {
        return res.status(403).json({ error: 'No tienes permisos para acceder a este recurso' })
      }
      return next()
    }

    return requierePrivilegio('Pedidos', 'Consultar')(req, res, next)
  } catch (error) {
    console.error('Error al autorizar comprobantes:', error.message)
    res.status(500).json({ error: 'No se pudieron verificar los permisos' })
  }
}

// Historial de abonos de un pedido: el Cliente solo ve los suyos; el personal
// basta con Abonos:Consultar o Pedidos:Consultar.
const autorizarAbonosPedido = async (req, res, next) => {
  const id = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Identificador inválido' })
  }

  try {
    if (req.usuario?.rol !== 'Cliente') {
      return requierePrivilegioAlguno('Abonos:Consultar', 'Pedidos:Consultar')(req, res, next)
    }

    const { rows } = await pool.query(
      'SELECT id_usuario FROM pedido WHERE id_pedido = $1',
      [id]
    )
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Pedido no encontrado' })
    }
    if (rows[0].id_usuario !== req.usuario.id) {
      return res.status(403).json({ error: 'No tienes permisos para acceder a este recurso' })
    }
    return next()
  } catch (error) {
    console.error('Error al autorizar abonos:', error.message)
    res.status(500).json({ error: 'No se pudieron verificar los permisos' })
  }
}

const SELECT_PEDIDO = `
  SELECT p.id_pedido AS id,
         p.id_usuario,
         TO_CHAR(p.fecha, 'YYYY-MM-DD') AS fecha,
         p.subtotal::float8 AS subtotal,
         p.descuento::float8 AS descuento,
         p.iva::float8 AS iva,
         -- valor_iva = pedido.iva; pedidos antiguos: 0 (sin IVA).
         p.iva::float8 AS valor_iva,
         ${sqlIvaPorcentajePedido('p')} AS iva_porcentaje,
         p.total::float8 AS total,
         p.costo_envio::float8 AS costo_envio,
         p.costo_envio_pendiente,
         p.estado,
         TRIM(u.nombres || ' ' || u.apellidos) AS cliente,
         u.correo AS cliente_correo,
         u.tipo_documento,
         u.documento,
         u.telefono,
         COALESCE(
           p.metodo_pago,
           (SELECT metodo FROM pago WHERE id_pedido = p.id_pedido AND id_venta IS NULL ORDER BY id_pago LIMIT 1)
         ) AS metodo_pago,
         COALESCE(p.estado_pago, 'No aplica') AS estado_pago,
         -- Misma regla que montoRequerido() de services/abonos.js.
         (CASE
            WHEN BTRIM(COALESCE(
                   p.metodo_pago,
                   (SELECT metodo FROM pago WHERE id_pedido = p.id_pedido AND id_venta IS NULL ORDER BY id_pago LIMIT 1),
                   ''
                 )) LIKE 'Contra entrega%'
              THEN ROUND(p.total * 0.5)
            ELSE p.total
          END)::float8 AS monto_requerido,
         (SELECT COALESCE(SUM(monto), 0)::float8 FROM pago WHERE id_pedido = p.id_pedido AND id_venta IS NULL) AS monto_pagado,
         (p.total - (SELECT COALESCE(SUM(monto), 0) FROM pago WHERE id_pedido = p.id_pedido AND id_venta IS NULL))::float8 AS saldo,
         (SELECT direccion_entrega FROM domicilio WHERE id_pedido = p.id_pedido ORDER BY id_domicilio LIMIT 1) AS direccion,
         (SELECT metodo_envio FROM domicilio WHERE id_pedido = p.id_pedido ORDER BY id_domicilio LIMIT 1) AS metodo_envio,
         (SELECT departamento FROM domicilio WHERE id_pedido = p.id_pedido ORDER BY id_domicilio LIMIT 1) AS departamento,
         (SELECT municipio FROM domicilio WHERE id_pedido = p.id_pedido ORDER BY id_domicilio LIMIT 1) AS municipio,
         (SELECT barrio FROM domicilio WHERE id_pedido = p.id_pedido ORDER BY id_domicilio LIMIT 1) AS barrio,
         (SELECT nombre_destinatario FROM domicilio WHERE id_pedido = p.id_pedido ORDER BY id_domicilio LIMIT 1) AS nombre_destinatario,
         (SELECT telefono_destinatario FROM domicilio WHERE id_pedido = p.id_pedido ORDER BY id_domicilio LIMIT 1) AS telefono_destinatario,
         COALESCE(pa.total_abonado, 0)::float8 AS total_abonado,
         COALESCE(pa.saldo_pendiente, 0)::float8 AS saldo_pendiente,
         COALESCE(pa.porcentaje_pagado, 0) AS porcentaje_pagado,
         pa.estado_monto,
         COALESCE(pa.es_contra_entrega, FALSE) AS es_contra_entrega,
         -- Estados de los comprobantes del pedido (sin ventas adicionales):
         -- el panel decide con ellos si puede avanzar de "Registrado"
         -- (services/reglaComprobantePedido.js).
         ARRAY(SELECT cpe.estado FROM comprobante_pago cpe
                WHERE cpe.id_pedido = p.id_pedido AND cpe.id_venta IS NULL
                ORDER BY cpe.id_comprobante) AS estados_comprobante
  FROM pedido p
  JOIN usuario u ON u.id_usuario = p.id_usuario
  LEFT JOIN pedido_abonos pa ON pa.id_pedido = p.id_pedido
`

const SELECT_PAGOS = `
  SELECT id_pedido, id_pago, metodo, monto::float8 AS monto,
         TO_CHAR(fecha, 'YYYY-MM-DD') AS fecha, url
  FROM pago
`

// El banco viaja dentro del texto del método ("Transferencia - Nequi",
// "Contra entrega - Abono 50% - Nequi"); aquí se separa para mostrarlo
// como campo propio.
const bancoDeMetodo = (metodo) => {
  const texto = String(metodo || '')
  if (texto.includes('Nequi')) return 'Nequi'
  if (texto.includes('Bancolombia')) return 'Bancolombia'
  if (texto.includes('QR')) return 'QR'
  return null
}

const SELECT_DETALLE = `
  SELECT dp.id_pedido,
         dp.id_variante,
         p.nombre,
         t.nombre AS talla,
         c.nombre AS color,
         dp.cantidad,
         dp.precio_unitario::float8 AS precio_unitario
  FROM detalle_pedido dp
  JOIN producto_variante pv ON pv.id_variante = dp.id_variante
  JOIN producto p ON p.id_producto = pv.id_producto
  LEFT JOIN talla t ON t.id_talla = pv.id_talla
  LEFT JOIN color c ON c.id_color = pv.id_color
`

// Agrega la lista de productos a cada pedido (una sola consulta).
const adjuntarItems = async (pedidos) => {
  if (pedidos.length === 0) return pedidos

  const ids = pedidos.map((p) => p.id)
  const { rows } = await pool.query(
    `${SELECT_DETALLE} WHERE dp.id_pedido = ANY($1::int[]) ORDER BY dp.id_detalle`,
    [ids]
  )

  const porPedido = new Map()
  for (const fila of rows) {
    if (!porPedido.has(fila.id_pedido)) porPedido.set(fila.id_pedido, [])
    porPedido.get(fila.id_pedido).push({
      id_variante: fila.id_variante,
      nombre: fila.nombre,
      talla: fila.talla,
      color: fila.color,
      cantidad: fila.cantidad,
      precio_unitario: fila.precio_unitario,
    })
  }

  return pedidos.map((p) => ({ ...p, items: porPedido.get(p.id) || [] }))
}

// Agrega el historial completo de pagos a cada pedido (una sola consulta).
const adjuntarPagos = async (pedidos) => {
  if (pedidos.length === 0) return pedidos

  const ids = pedidos.map((p) => p.id)
  const { rows } = await pool.query(
    `${SELECT_PAGOS} WHERE id_pedido = ANY($1::int[]) AND id_venta IS NULL ORDER BY id_pago`,
    [ids]
  )

  const porPedido = new Map()
  for (const fila of rows) {
    if (!porPedido.has(fila.id_pedido)) porPedido.set(fila.id_pedido, [])
    porPedido.get(fila.id_pedido).push({
      id: fila.id_pago,
      fecha: fila.fecha,
      metodo: fila.metodo,
      banco: bancoDeMetodo(fila.metodo),
      monto: fila.monto,
      url: fila.url,
    })
  }

  return pedidos.map((p) => ({ ...p, pagos: porPedido.get(p.id) || [] }))
}

// Agrega a cada pedido sus ventas adicionales con sus líneas, y
// total_general = pedido.total + totales de las adicionales no anuladas.
// Dos consultas para toda la lista (nunca una por pedido). No cambia
// items, total, saldo ni estado de pago del pedido.
const adjuntarVentasAdicionales = async (pedidos) => {
  if (pedidos.length === 0) return pedidos

  const ids = pedidos.map((p) => p.id)
  const { rows: ventas } = await pool.query(
    `SELECT v.id_pedido,
            v.id_venta,
            ('V-' || LPAD(v.id_venta::text, 5, '0')) AS codigo,
            v.total::float8 AS total,
            ${sqlValorIvaVenta('v')}::float8 AS valor_iva,
            -- La venta adicional no tiene envío: subtotal = total - IVA.
            (v.total - ${sqlValorIvaVenta('v')})::float8 AS subtotal,
            ${sqlIvaPorcentajeVenta('v')}::float8 AS iva_porcentaje,
            v.estado,
            v.estado_pago,
            EXISTS (
              SELECT 1 FROM comprobante_pago c
               WHERE c.id_venta = v.id_venta AND c.estado = 'Pendiente'
            ) AS tiene_comprobante_pendiente
       FROM venta v
      WHERE v.id_pedido = ANY($1::int[])
        AND v.es_adicional = TRUE
      ORDER BY v.id_venta`,
    [ids]
  )

  const lineasPorVenta = new Map()
  if (ventas.length > 0) {
    const { rows: lineas } = await pool.query(
      `SELECT dv.id_venta,
              dv.id_variante,
              p.nombre,
              t.nombre AS talla,
              c.nombre AS color,
              dv.cantidad,
              dv.precio_unitario::float8 AS precio_unitario
         FROM detalle_venta dv
         JOIN producto_variante pv ON pv.id_variante = dv.id_variante
         JOIN producto p ON p.id_producto = pv.id_producto
         LEFT JOIN talla t ON t.id_talla = pv.id_talla
         LEFT JOIN color c ON c.id_color = pv.id_color
        WHERE dv.id_venta = ANY($1::int[])
        ORDER BY dv.id_venta, dv.id_detalle`,
      [ventas.map((v) => v.id_venta)]
    )
    for (const fila of lineas) {
      if (!lineasPorVenta.has(fila.id_venta)) lineasPorVenta.set(fila.id_venta, [])
      lineasPorVenta.get(fila.id_venta).push({
        id_variante: fila.id_variante,
        nombre: fila.nombre,
        talla: fila.talla,
        color: fila.color,
        cantidad: fila.cantidad,
        precio_unitario: fila.precio_unitario,
      })
    }
  }

  const porPedido = new Map()
  for (const venta of ventas) {
    if (!porPedido.has(venta.id_pedido)) porPedido.set(venta.id_pedido, [])
    porPedido.get(venta.id_pedido).push({
      id_venta: venta.id_venta,
      codigo: venta.codigo,
      subtotal: venta.subtotal,
      iva_porcentaje: venta.iva_porcentaje,
      valor_iva: venta.valor_iva,
      costo_envio: null,
      total: venta.total,
      estado: venta.estado,
      estado_pago: venta.estado_pago,
      tiene_comprobante_pendiente: venta.tiene_comprobante_pendiente,
      items: lineasPorVenta.get(venta.id_venta) || [],
    })
  }

  return pedidos.map((p) => {
    const adicionales = porPedido.get(p.id) || []
    const totalAdicionales = adicionales
      .filter((v) => v.estado !== 'Anulada')
      .reduce((acumulado, v) => acumulado + Number(v.total || 0), 0)
    return {
      ...p,
      ventas_adicionales: adicionales,
      total_general: Math.round((Number(p.total || 0) + totalAdicionales) * 100) / 100,
    }
  })
}

// Quita los datos personales de documento/teléfono: solo se entregan a quien
// tenga el privilegio Pedidos:Consultar (el Cliente nunca lo tiene).
const sinDatosDocumento = (pedido) => {
  const { tipo_documento, documento, telefono, ...resto } = pedido
  return resto
}

const obtenerPedidoPorId = async (id) => {
  const { rows } = await pool.query(`${SELECT_PEDIDO} WHERE p.id_pedido = $1`, [id])
  if (rows.length === 0) return null
  const conItems = await adjuntarItems(rows)
  const conPagos = await adjuntarPagos(conItems)
  const conAdicionales = await adjuntarVentasAdicionales(conPagos)
  return conAdicionales[0]
}

const normalizarItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new ErrorHttp(400, 'El pedido debe incluir al menos un producto')
  }

  const cantidades = new Map()
  for (const item of items) {
    const idVariante = Number(item?.id_variante)
    const cantidad = Number(item?.cantidad)

    if (!Number.isInteger(idVariante) || idVariante <= 0) {
      throw new ErrorHttp(400, 'Cada item debe tener un id_variante válido')
    }
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      throw new ErrorHttp(400, 'La cantidad de cada producto debe ser un entero positivo')
    }

    cantidades.set(idVariante, (cantidades.get(idVariante) || 0) + cantidad)
  }

  return cantidades
}

const bloquearVariantesPedido = async (client, cantidades) => {
  const ids = [...cantidades.keys()].sort((a, b) => a - b)
  const { rows } = await client.query(
    `SELECT pv.id_variante, pv.stock, p.precio::float8 AS precio,
            p.estado AS activo, p.nombre
       FROM producto_variante pv
       JOIN producto p ON p.id_producto = pv.id_producto
      WHERE pv.id_variante = ANY($1::int[])
      FOR UPDATE OF pv`,
    [ids]
  )
  const variantes = new Map(rows.map((fila) => [fila.id_variante, fila]))
  for (const id of ids) {
    const variante = variantes.get(id)
    if (!variante) throw new ErrorHttp(400, `La variante ${id} no existe`)
    if (!variante.activo) throw new ErrorHttp(409, `El producto "${variante.nombre}" no está disponible`)
    if (cantidades.get(id) > variante.stock) {
      throw new ErrorHttp(409, `Stock insuficiente para "${variante.nombre}" (disponible: ${variante.stock})`)
    }
  }
  return { ids, variantes }
}

const guardarItemsYDescontarStock = async (client, idPedido, cantidades, ids, variantes) => {
  for (const id of ids) {
    const variante = variantes.get(id)
    const cantidad = cantidades.get(id)
    const { rows: existentes } = await client.query(
      `SELECT id_detalle FROM detalle_pedido
        WHERE id_pedido = $1 AND id_variante = $2
        FOR UPDATE`,
      [idPedido, id]
    )
    if (existentes.length > 0) {
      await client.query(
        `UPDATE detalle_pedido
            SET cantidad = cantidad + $1, precio_unitario = $2
          WHERE id_detalle = $3`,
        [cantidad, variante.precio, existentes[0].id_detalle]
      )
    } else {
      await client.query(
        `INSERT INTO detalle_pedido (id_pedido, id_variante, cantidad, precio_unitario)
         VALUES ($1, $2, $3, $4)`,
        [idPedido, id, cantidad, variante.precio]
      )
    }
    const actualizado = await client.query(
      `UPDATE producto_variante
          SET stock = stock - $1
        WHERE id_variante = $2 AND stock >= $1`,
      [cantidad, id]
    )
    if (actualizado.rowCount === 0) {
      throw new ErrorHttp(409, `Stock insuficiente para "${variante.nombre}"`)
    }
  }
}

const normalizarPago = (body) => {
  const metodo = String(body.metodo_pago || '').trim()

  // Crédito se retiró del checkout: se rechaza con mensaje propio para que
  // no se pueda crear un pedido nuevo con ese valor (ni siquiera manipulando
  // la petición). Los pedidos históricos solo se leen, nunca se validan aquí.
  if (metodo === 'Crédito') {
    throw new ErrorHttp(400, 'Este método de pago ya no está disponible')
  }

  if (!METODOS.includes(metodo)) {
    throw new ErrorHttp(400, 'Método de pago inválido. Usa: Transferencia o Contra entrega')
  }

  if (metodo === 'Transferencia') {
    const banco = String(body.banco || body.transferencia_banco || '').trim()
    if (!BANCOS.includes(banco)) {
      throw new ErrorHttp(400, 'Para transferencia indica el medio de pago: QR')
    }
    return { metodo_pago: metodo, metodo_guardado: `Transferencia - ${banco}` }
  }

  // Contra entrega cobra el abono del 50 % por transferencia, con las mismas
  // instrucciones y el mismo banco que una transferencia normal.
  if (metodo === 'Contra entrega') {
    const banco = String(body.banco || body.transferencia_banco || '').trim()
    if (!BANCOS.includes(banco)) {
      throw new ErrorHttp(400, 'Para contra entrega indica el medio del abono: QR')
    }
    return { metodo_pago: metodo, metodo_guardado: `Contra entrega - Abono 50% - ${banco}` }
  }

  return { metodo_pago: metodo, metodo_guardado: metodo }
}

const normalizarEnvio = (body) => {
  const metodo = String(body.metodo_envio || 'Domicilio').trim()

  if (!METODOS_ENVIO.includes(metodo)) {
    throw new ErrorHttp(400, `Método de envío inválido. Usa: ${METODOS_ENVIO.join(' o ')}`)
  }

  return metodo
}

// Valida todos los datos de entrega y devuelve lo que se persiste.
// La zona se decide SOLO por el código DANE del municipio: dentro del Valle
// de Aburrá se permite Domicilio o Recoger en tienda; fuera, solo
// Transportadora. Nunca se acepta la combinación enviada por el frontend sin
// volver a comprobarla aquí.
const validarEntrega = (body, metodoEnvio) => {
  const nombre = String(body.nombre_entrega || '').trim()
  const telefono = String(body.telefono_entrega || '').trim()

  const errorNombre = validarNombreCompleto(nombre)
  if (errorNombre) throw new ErrorHttp(400, errorNombre, 'nombre_entrega')

  const errorTelefono = validarTelefonoEntrega(telefono)
  if (errorTelefono) throw new ErrorHttp(400, errorTelefono, 'telefono_entrega')

  const ubicacion = validarUbicacionCodigos(
    body.departamento_codigo,
    body.municipio_codigo
  )
  if (ubicacion.error) {
    throw new ErrorHttp(400, ubicacion.error, ubicacion.campo)
  }

  const permitidos = metodosEnvioPermitidos(ubicacion.codigoMunicipio)
  if (!permitidos.includes(metodoEnvio)) {
    const mensaje = permitidos.includes('Transportadora')
      ? 'Para municipios fuera del Valle de Aburrá el envío solo está disponible por Transportadora.'
      : 'Transportadora solo aplica fuera del Valle de Aburrá. Dentro del Valle elige Domicilio o Recoger en tienda.'
    throw new ErrorHttp(400, mensaje, 'metodo_envio')
  }

  const entrega = {
    nombreDestinatario: nombre,
    telefonoDestinatario: telefono,
    departamento: ubicacion.departamento,
    municipio: ubicacion.municipio,
  }

  if (metodoEnvio === 'Recoger en tienda') {
    // Se conserva la ubicación para validar la zona, pero no se pide
    // dirección ni barrio de entrega.
    return {
      ...entrega,
      direccion: 'Recoger en tienda',
      barrio: null,
    }
  }

  const direccion = String(body.direccion || '').trim()
  const errorDireccion = validarDireccion(direccion)
  if (errorDireccion) throw new ErrorHttp(400, errorDireccion, 'direccion')

  // Domicilio local exige barrio. En Transportadora el barrio es opcional
  // (la dirección nacional puede no incluirlo).
  let barrio = null
  if (metodoEnvio === 'Domicilio') {
    const errorBarrio = validarBarrio(body.barrio)
    if (errorBarrio) throw new ErrorHttp(400, errorBarrio, 'barrio')
    barrio = String(body.barrio).trim()
  }

  return {
    ...entrega,
    direccion,
    barrio,
  }
}

// Helper compartido: crea pedido + items + stock + venta + domicilio en la
// transacción del llamador (client). Devuelve id_pedido. No hace COMMIT.
const crearPedidoTransaccion = async (client, {
  idUsuario,
  cantidades,
  metodoGuardado,
  metodoEnvio,
  entrega,
  fecha = null,
  estadoInicial = ESTADO_INICIAL,
  estadoPago = ESTADO_PAGO_PENDIENTE,
  origen = 'Tienda virtual',
}) => {
  const { ids, variantes: mapa } = await bloquearVariantesPedido(client, cantidades)

  const subtotal = sumarLineas(
    ids.map((id) => ({ precio: mapa.get(id).precio, cantidad: cantidades.get(id) }))
  )
  // El envío se recalcula aquí, en la misma transacción, con el subtotal
  // real SIN IVA (regla de envío gratis); nunca se usa un valor enviado por
  // el cliente. Transportadora queda pendiente (no suma al total) hasta que
  // el admin la cotice.
  const { costo: costoEnvio, pendiente: costoEnvioPendiente } =
    await costoEnvioPedido(client, {
      metodoEnvio,
      departamento: entrega.departamento,
      municipio: entrega.municipio,
      subtotal,
    })
  // IVA solo sobre productos; total = subtotal + IVA + envío (services/calculoTotales.js).
  const esquemaIva = await columnasIva(client)
  const totales = calcularTotales({
    subtotal,
    costoEnvio: costoEnvioPendiente ? null : costoEnvio,
    ivaPorcentaje: await obtenerIvaPorcentaje(client),
  })

  const columnasPedido = esquemaIva.pedidoPorcentaje ? ', iva_porcentaje' : ''
  const valorPorcentajePedido = esquemaIva.pedidoPorcentaje ? ', $11' : ''
  const { rows: pedidoRows } = await client.query(
    `INSERT INTO pedido (id_usuario, fecha, subtotal, descuento, iva, total,
                          costo_envio, costo_envio_pendiente, estado,
                          metodo_pago, estado_pago${columnasPedido})
     VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, 0, $4, $5, $6, $7, $8, $9, $10${valorPorcentajePedido})
     RETURNING id_pedido`,
    [
      idUsuario,
      fecha,
      totales.subtotal,
      totales.valorIva,
      totales.total,
      totales.costoEnvio,
      costoEnvioPendiente,
      estadoInicial,
      metodoGuardado,
      estadoPago,
      ...(esquemaIva.pedidoPorcentaje ? [totales.ivaPorcentaje] : []),
    ]
  )
  const idPedido = pedidoRows[0].id_pedido

  await guardarItemsYDescontarStock(client, idPedido, cantidades, ids, mapa)

  // La venta principal copia el total del pedido (y su IVA si la tabla venta
  // ya tiene las columnas).
  const columnasVentaIva = [
    esquemaIva.ventaValor ? 'valor_iva' : null,
    esquemaIva.ventaPorcentaje ? 'iva_porcentaje' : null,
  ].filter(Boolean)
  const valoresVentaIva = [
    esquemaIva.ventaValor ? 'p.iva' : null,
    esquemaIva.ventaPorcentaje ? '$3' : null,
  ].filter(Boolean)
  const { rows: ventaRows } = await client.query(
    `INSERT INTO venta (id_pedido, id_cliente, nombre_cliente, id_vendedor,
                         fecha, metodo_pago, estado, total, origen,
                         estado_pago, fecha_pago${columnasVentaIva.map((c) => `, ${c}`).join('')})
     SELECT p.id_pedido,
            p.id_usuario,
            TRIM(u.nombres || ' ' || u.apellidos),
            NULL,
            p.fecha,
            p.metodo_pago,
            'Completada',
            p.total,
            $2,
            'Pendiente',
            NULL${valoresVentaIva.map((v) => `, ${v}`).join('')}
       FROM pedido p
       JOIN usuario u ON u.id_usuario = p.id_usuario
      WHERE p.id_pedido = $1
     ON CONFLICT (id_pedido) WHERE es_adicional = FALSE DO NOTHING
     RETURNING id_venta`,
    [idPedido, origen, ...(esquemaIva.ventaPorcentaje ? [totales.ivaPorcentaje] : [])]
  )

  if (ventaRows.length > 0) {
    await client.query(
      `INSERT INTO detalle_venta (id_venta, id_variante, cantidad, precio_unitario)
       SELECT $1, id_variante, cantidad, precio_unitario
         FROM detalle_pedido
        WHERE id_pedido = $2`,
      [ventaRows[0].id_venta, idPedido]
    )
  }

  await client.query(
    `INSERT INTO domicilio (id_pedido, direccion_entrega, metodo_envio, estado,
                             departamento, municipio, barrio,
                             nombre_destinatario, telefono_destinatario)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      idPedido,
      entrega.direccion,
      metodoEnvio,
      'Pendiente',
      entrega.departamento,
      entrega.municipio,
      entrega.barrio,
      entrega.nombreDestinatario,
      entrega.telefonoDestinatario,
    ]
  )

  return idPedido
}

// Métodos aceptados para un pago registrado por el personal (mismos que
// POST /:id/abonos).
const METODOS_PAGO_PERSONAL = ['Efectivo', 'Transferencia', 'Nequi', 'Bancolombia', 'QR']

// Crea una VENTA ADICIONAL enlazada a un pedido (pedido ya bloqueado FOR
// UPDATE y variantes ya bloqueadas por bloquearVariantesPedido) en la
// transacción del llamador. El pedido original no cambia: ni total, ni
// saldo, ni pagos, ni detalle_pedido. origen y metodo_pago se copian de la
// venta principal del pedido (la que creó crearPedidoTransaccion); si no
// existiera, se usa el mismo valor por defecto que crearPedidoTransaccion
// ('Tienda virtual') y el metodo_pago del pedido. No hace COMMIT.
const crearVentaAdicionalTransaccion = async (client, {
  pedido,
  cantidades,
  ids,
  variantes,
  idVendedor,
}) => {
  const { rows: principalRows } = await client.query(
    `SELECT origen, metodo_pago
       FROM venta
      WHERE id_pedido = $1 AND es_adicional = FALSE
      LIMIT 1`,
    [pedido.id_pedido]
  )
  const origen = principalRows[0]?.origen || 'Tienda virtual'
  const metodoPago = principalRows[0]?.metodo_pago ?? pedido.metodo_pago

  // El precio sale SIEMPRE de la variante bloqueada, nunca del body. La venta
  // adicional lleva IVA sobre sus productos y no tiene envío.
  const totales = calcularTotales({
    subtotal: sumarLineas(
      ids.map((id) => ({ precio: variantes.get(id).precio, cantidad: cantidades.get(id) }))
    ),
    costoEnvio: 0,
    ivaPorcentaje: await obtenerIvaPorcentaje(client),
  })
  const ivaVenta = await columnasIvaVenta(client, totales, 8)

  const { rows: ventaRows } = await client.query(
    `INSERT INTO venta (id_pedido, id_cliente, nombre_cliente, id_vendedor,
                         fecha, metodo_pago, estado, total, origen,
                         estado_pago, fecha_pago, es_adicional${ivaVenta.columnasSql})
     VALUES ($1, $2, $3, $4, CURRENT_DATE, $5, 'Completada', $6, $7,
             'Pendiente', NULL, TRUE${ivaVenta.valoresSql})
     RETURNING id_venta, total::float8 AS total`,
    [
      pedido.id_pedido,
      pedido.id_usuario,
      pedido.nombre_cliente,
      idVendedor,
      metodoPago,
      totales.total,
      origen,
      ...ivaVenta.parametros,
    ]
  )
  const idVenta = ventaRows[0].id_venta

  // Líneas + descuento de stock UNA sola vez por variante (igual que
  // POST /api/ventas): la condición stock >= cantidad protege la carrera.
  for (const id of ids) {
    const variante = variantes.get(id)
    const cantidad = cantidades.get(id)

    await client.query(
      `INSERT INTO detalle_venta (id_venta, id_variante, cantidad, precio_unitario)
       VALUES ($1, $2, $3, $4)`,
      [idVenta, id, cantidad, variante.precio]
    )

    const actualizado = await client.query(
      `UPDATE producto_variante
          SET stock = stock - $1
        WHERE id_variante = $2 AND stock >= $1`,
      [cantidad, id]
    )
    if (actualizado.rowCount === 0) {
      throw new ErrorHttp(409, `Stock insuficiente para "${variante.nombre}"`)
    }
  }

  return {
    id_venta: idVenta,
    subtotal: totales.subtotal,
    iva_porcentaje: totales.ivaPorcentaje,
    valor_iva: totales.valorIva,
    total: ventaRows[0].total,
  }
}


// POST / -> crea un pedido (solo Cliente). El precio lo calcula el backend.
router.post('/', soloRoles('Cliente'), async (req, res) => {
  const client = await pool.connect()

  try {
    const cantidades = normalizarItems(req.body.items)
    const { metodo_guardado } = normalizarPago(req.body)
    const metodoEnvio = normalizarEnvio(req.body)
    const entrega = validarEntrega(req.body, metodoEnvio)

    await client.query('BEGIN')

    const idPedido = await crearPedidoTransaccion(client, {
      idUsuario: req.usuario.id,
      cantidades,
      metodoGuardado: metodo_guardado,
      metodoEnvio,
      entrega,
      estadoPago: ESTADO_PAGO_PENDIENTE,
      origen: 'Tienda virtual',
    })

    await client.query('COMMIT')

    const pedido = await obtenerPedidoPorId(idPedido)
    res.status(201).json(pedido)
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if (error.status) {
      // Incluye `campo` cuando existe para que el frontend muestre el
      // mensaje bajo el input correcto (mismo patrón que auth.js).
      const detalle = error.campo ? { error: error.message, campo: error.campo } : { error: error.message }
      return res.status(error.status).json(detalle)
    }
    console.error('Error en POST /api/pedidos:', error.message)
    res.status(500).json({ error: 'No se pudo crear el pedido' })
  } finally {
    client.release()
  }
})

// POST /:id/pago/confirmar -> registra el pago y confirma la verificación.
// El monto depende del método guardado al crear el pedido: total para
// Transferencia y abono del 50 % para Contra entrega.
router.post('/:id/pago/confirmar', requierePrivilegio('Pedidos', 'Cambiar estado'), async (req, res) => {
  const id = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Identificador inválido' })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const { rows } = await client.query(
      `SELECT id_pedido, estado, total, metodo_pago, estado_pago
         FROM pedido
        WHERE id_pedido = $1
        FOR UPDATE`,
      [id]
    )
    const pedido = rows[0]

    if (!pedido) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Pedido no encontrado' })
    }
    if (pedido.estado === ESTADO_CANCELADO) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'El pedido está cancelado' })
    }

    const estadoPago = pedido.estado_pago || ESTADO_PAGO_NO_APLICA
    if (estadoPago === ESTADO_PAGO_CONFIRMADO) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'El pago ya está confirmado' })
    }
    if (estadoPago !== ESTADO_PAGO_PENDIENTE && estadoPago !== ESTADO_PAGO_RECHAZADO) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'El pedido no tiene un pago pendiente de verificación' })
    }
    if (!pedido.metodo_pago) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'El pedido no tiene un método de pago registrado' })
    }

    const { rows: pagosRows } = await client.query(
      'SELECT 1 FROM pago WHERE id_pedido = $1 AND id_venta IS NULL LIMIT 1',
      [id]
    )
    if (pagosRows.length > 0) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'El pedido ya tiene pagos registrados' })
    }

    // Misma regla de services/abonos.js: 50 % del total (con IVA en pedidos
    // nuevos) para Contra entrega; el total para los demás.
    const monto = montoRequerido(pedido.metodo_pago, pedido.total)

    // Toda escritura de abonos pasa por services/abonos.js: inserta el pago y
    // recalcula venta.estado_pago en la misma transacción (pedido ya
    // bloqueado con FOR UPDATE arriba).
    await registrar(client, {
      idPedido: id,
      registradoPor: req.usuario?.id || null,
      monto,
      metodo: pedido.metodo_pago,
    })
    await client.query(
      'UPDATE pedido SET estado_pago = $1 WHERE id_pedido = $2',
      [ESTADO_PAGO_CONFIRMADO, id]
    )

    await client.query('COMMIT')

    const actualizado = await obtenerPedidoPorId(id)
    res.json(actualizado)
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if (error.status) {
      return res.status(error.status).json({ error: error.message })
    }
    console.error('Error en POST /api/pedidos/:id/pago/confirmar:', error.message)
    res.status(500).json({ error: 'No se pudo confirmar el pago' })
  } finally {
    client.release()
  }
})

// POST /:id/pago/rechazar -> deja constancia del rechazo sin registrar pago.
router.post('/:id/pago/rechazar', requierePrivilegio('Pedidos', 'Cambiar estado'), async (req, res) => {
  const id = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Identificador inválido' })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const { rows } = await client.query(
      `SELECT id_pedido, estado, estado_pago
         FROM pedido
        WHERE id_pedido = $1
        FOR UPDATE`,
      [id]
    )
    const pedido = rows[0]

    if (!pedido) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Pedido no encontrado' })
    }
    if (pedido.estado === ESTADO_CANCELADO) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'El pedido está cancelado' })
    }

    const estadoPago = pedido.estado_pago || ESTADO_PAGO_NO_APLICA
    if (estadoPago !== ESTADO_PAGO_PENDIENTE) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'El pago no está pendiente de verificación' })
    }

    await client.query(
      'UPDATE pedido SET estado_pago = $1 WHERE id_pedido = $2',
      [ESTADO_PAGO_RECHAZADO, id]
    )

    await client.query('COMMIT')

    const actualizado = await obtenerPedidoPorId(id)
    res.json(actualizado)
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if (error.status) {
      return res.status(error.status).json({ error: error.message })
    }
    console.error('Error en POST /api/pedidos/:id/pago/rechazar:', error.message)
    res.status(500).json({ error: 'No se pudo rechazar el pago' })
  } finally {
    client.release()
  }
})

// Subida de comprobantes: el Cliente sube los de su pedido (y los de sus
// ventas adicionales). El personal solo puede subir el de una venta adicional
// (con id_venta) y necesita Pedidos:Actualizar. Va después de multer porque
// id_venta puede llegar en el cuerpo multipart.
const autorizarSubidaComprobante = (req, res, next) => {
  if (req.usuario?.rol === 'Cliente') return next()

  let idVenta
  try {
    idVenta = leerIdVentaOpcional(req)
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message, campo: error.campo })
  }
  if (idVenta === undefined) {
    return res.status(403).json({ error: 'No tienes permisos para acceder a este recurso' })
  }
  return requierePrivilegio('Pedidos', 'Actualizar')(req, res, next)
}

router.post(
  '/:id/comprobantes',
  recibirComprobante,
  autorizarSubidaComprobante,
  async (req, res) => {
    const id = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Identificador inválido' })
    }

    const client = await pool.connect()
    try {
      await client.query('BEGIN')

      const { rows } = await client.query(
        `SELECT id_pedido, id_usuario, estado
           FROM pedido
          WHERE id_pedido = $1
          FOR UPDATE`,
        [id]
      )
      const pedido = rows[0]

      if (!pedido) {
        throw new ErrorHttp(404, 'Pedido no encontrado')
      }
      // El personal ya pasó por autorizarSubidaComprobante (solo con id_venta).
      if (req.usuario.rol === 'Cliente' && pedido.id_usuario !== req.usuario.id) {
        throw new ErrorHttp(403, 'No tienes permisos para acceder a este recurso')
      }
      if (pedido.estado === ESTADO_CANCELADO) {
        throw new ErrorHttp(409, 'El pedido está cancelado')
      }

      // Con id_venta el comprobante es de una venta adicional del pedido:
      // intento, pendiente y aprobado se calculan solo para esa venta.
      const idVenta = leerIdVentaOpcional(req)
      let resumen
      if (idVenta !== undefined) {
        const venta = await bloquearVentaAdicional(client, id, idVenta)
        if (venta.estado_pago === 'Pagada') {
          throw new ErrorHttp(409, 'Esta venta adicional ya está pagada')
        }
        resumen = await resumenComprobantes(id, client, { idVenta })
        if (resumen.pendiente) {
          throw new ErrorHttp(409, 'Ya existe un comprobante pendiente de revisión para esta venta adicional')
        }
        if (resumen.aprobado) {
          throw new ErrorHttp(409, 'El pago de esta venta adicional ya fue aprobado')
        }
        if (resumen.intentos >= MAX_INTENTOS_COMPROBANTE) {
          throw new ErrorHttp(409, 'Se alcanzó el máximo de 3 intentos para esta venta adicional')
        }
      } else {
        resumen = await resumenComprobantes(id, client)

        // Tras una aprobación PARCIAL el cliente sube el complemento aunque
        // el pedido ya haya avanzado (sin estar Entregado ni Cancelado). Lo
        // mismo tras una CORRECCIÓN SOLICITADA: sube el comprobante corregido.
        const esComplemento =
          ['Parcial', ESTADO_CORRECCION].includes(resumen.ultimo_estado) &&
          [ESTADO_INICIAL, ESTADO_EN_PREPARACION, ESTADO_DESPACHADO].includes(pedido.estado)

        if (pedido.estado !== ESTADO_INICIAL && !esComplemento) {
          throw new ErrorHttp(409, 'Solo se puede subir el comprobante a un pedido Registrado')
        }
        if (resumen.pendiente) {
          throw new ErrorHttp(409, 'Ya existe un comprobante pendiente de revisión para este pedido')
        }
        if (resumen.aprobado) {
          throw new ErrorHttp(409, 'El pago de este pedido ya fue aprobado')
        }
        // Los comprobantes 'Parcial' no cuentan para el máximo de 3 intentos.
        if (resumen.intentos_contables >= MAX_INTENTOS_COMPROBANTE) {
          throw new ErrorHttp(409, 'Se alcanzó el máximo de 3 intentos para este pedido')
        }
        if (resumen.siguiente_intento > MAX_NUMERO_INTENTO) {
          throw new ErrorHttp(409, 'Este pedido ya no admite más comprobantes')
        }
      }

      if (!req.file) {
        throw new ErrorHttp(400, 'Adjunta el comprobante en el campo "comprobante"')
      }
      if (!req.file.size) {
        throw new ErrorHttp(400, 'El archivo está vacío')
      }
      if (req.file.size > MAX_BYTES_COMPROBANTE) {
        throw new ErrorHttp(413, 'El comprobante supera el tamaño máximo de 2 MB')
      }

      const tipoMime = detectarTipoComprobante(req.file.buffer)
      if (!tipoMime) {
        throw new ErrorHttp(
          400,
          'El comprobante debe ser una imagen JPEG, PNG o WEBP, o un PDF válido'
        )
      }

      const comprobante = await guardarComprobante(
        {
          idPedido: id,
          idVenta: idVenta ?? null,
          subidoPor: req.usuario.id,
          contenido: req.file.buffer,
          tipoMime,
          nombreOriginal: req.file.originalname,
          intento: resumen.siguiente_intento,
        },
        client
      )

      // El estado de pago del pedido solo cambia con comprobantes del pedido.
      if (idVenta === undefined) {
        await client.query(
          'UPDATE pedido SET estado_pago = $1 WHERE id_pedido = $2',
          [ESTADO_PAGO_PENDIENTE, id]
        )
      }

      await client.query('COMMIT')
      res.status(201).json(comprobante)
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      if (error.status) {
        const detalle = error.campo ? { error: error.message, campo: error.campo } : { error: error.message }
        return res.status(error.status).json(detalle)
      }
      if (error.code === '23505') {
        return res.status(409).json({
          error: 'Ya existe un comprobante pendiente o aprobado para este pedido',
        })
      }
      console.error('Error en POST /api/pedidos/:id/comprobantes:', error.message)
      res.status(500).json({ error: 'No se pudo guardar el comprobante' })
    } finally {
      client.release()
    }
  }
)

// POST /:id/comprobantes/:idc/aprobar -> confirma el pago sin cambiar el
// estado logístico del pedido.
router.post(
  '/:id/comprobantes/:idc/aprobar',
  requierePrivilegio('Pedidos', 'Actualizar'),
  async (req, res) => {
    const id = Number.parseInt(req.params.id, 10)
    const idc = Number.parseInt(req.params.idc, 10)
    if (Number.isNaN(id) || Number.isNaN(idc)) {
      return res.status(400).json({ error: 'Identificador inválido' })
    }

    const client = await pool.connect()
    let comprobanteRevisado = null
    let esComprobanteDeVenta = false
    try {
      await client.query('BEGIN')

      const { rows } = await client.query(
        `SELECT id_pedido, estado, total, estado_pago, metodo_pago
           FROM pedido
          WHERE id_pedido = $1
          FOR UPDATE`,
        [id]
      )
      const pedido = rows[0]

      if (!pedido) {
        throw new ErrorHttp(404, 'Pedido no encontrado')
      }
      if (pedido.estado === ESTADO_CANCELADO) {
        throw new ErrorHttp(409, 'El pedido está cancelado')
      }

      const comprobante = await leerParaRevision(id, idc, client)
      if (!comprobante) {
        throw new ErrorHttp(404, 'Comprobante no encontrado')
      }
      if (comprobante.estado !== 'Pendiente') {
        throw new ErrorHttp(409, 'El comprobante ya fue revisado')
      }

      // Comprobante de una VENTA ADICIONAL: registra el pago con id_venta
      // por el total de esa venta y marca SOLO esa venta como Pagada. No
      // toca estado ni estado_pago del pedido, su saldo, sus pagos ni la
      // venta principal.
      if (comprobante.id_venta) {
        esComprobanteDeVenta = true
        const venta = await bloquearVentaAdicional(client, id, comprobante.id_venta)
        if (venta.estado_pago === 'Pagada') {
          throw new ErrorHttp(409, 'Esta venta adicional ya está pagada')
        }

        comprobanteRevisado = await marcarAprobado(id, idc, req.usuario.id, client)
        if (!comprobanteRevisado) {
          throw new ErrorHttp(409, 'El comprobante ya fue revisado')
        }

        // El comprobante es de una transferencia: el pago se guarda con ese
        // método (uno de los aceptados para pagos del personal).
        await registrar(client, {
          idPedido: id,
          idVenta: venta.id_venta,
          registradoPor: req.usuario.id,
          monto: venta.total,
          metodo: 'Transferencia',
          observacion: 'Pago de venta adicional confirmado por comprobante',
          idComprobante: idc,
          claveIdempotencia: `comprobante:${idc}`,
        })
      } else {
        comprobanteRevisado = await marcarAprobado(id, idc, req.usuario.id, client)
        if (!comprobanteRevisado) {
          throw new ErrorHttp(409, 'El comprobante ya fue revisado')
        }

        await client.query(
          'UPDATE pedido SET estado_pago = $1 WHERE id_pedido = $2',
          [ESTADO_PAGO_CONFIRMADO, id]
        )

        // Contra entrega: el PRIMER abono (50 % redondeado a pesos) se calcula
        // SIEMPRE en el servidor, con id_comprobante; nunca con un valor que
        // mande el cliente. Se registra solo si no hay pagos previos para no
        // superar el saldo. La venta queda Pagada cuando el saldo llegue a 0
        // (recalcularVenta, al registrarse el abono o al entregarse).
        // Si ya hubo abonos (p. ej. una aprobación PARCIAL previa) solo se
        // registra lo que falta para llegar al 50 %; sin abonos previos el
        // monto es exactamente el mismo de siempre.
        if (esContraEntrega(pedido.metodo_pago)) {
          const saldoAlAprobar = await saldoPendiente(client, id)
          const abonadoPrevio = Number(pedido.total) - saldoAlAprobar
          const faltaRequerido = Math.max(
            0,
            montoRequerido(pedido.metodo_pago, pedido.total) - abonadoPrevio
          )
          if (saldoAlAprobar > 0 && faltaRequerido > 0) {
            await registrar(client, {
              idPedido: id,
              registradoPor: req.usuario.id,
              monto: Math.min(faltaRequerido, saldoAlAprobar),
              metodo: pedido.metodo_pago,
              observacion: 'Abono parcial',
              idComprobante: idc,
            })
          }
        } else {
          const saldoAlAprobar = await saldoPendiente(client, id)
          if (saldoAlAprobar > 0) {
            await registrar(client, {
              idPedido: id,
              registradoPor: req.usuario.id,
              monto: saldoAlAprobar,
              metodo: pedido.metodo_pago,
              observacion: 'Pago total confirmado por comprobante',
              idComprobante: idc,
              claveIdempotencia: `comprobante:${idc}`,
            })
          } else {
            await recalcularVenta(client, id)
          }
        }
      }

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      if (error.status) {
        return res.status(error.status).json({ error: error.message })
      }
      console.error('Error en POST /api/pedidos/:id/comprobantes/:idc/aprobar:', error.message)
      return res.status(500).json({ error: 'No se pudo aprobar el comprobante' })
    } finally {
      client.release()
    }

    // A partir de aquí la decisión ya está confirmada: un fallo del correo
    // solo se informa y queda registrado, nunca revierte la aprobación.
    // La plantilla habla del pago del PEDIDO: no se envía para comprobantes
    // de una venta adicional.
    let correoEnviado = false
    try {
      if (!esComprobanteDeVenta) {
        correoEnviado = await notificarDecisionComprobante({
          tipo: 'pago_aprobado',
          idPedido: id,
          idComprobante: idc,
        })
      }
    } catch (error) {
      console.error('Error al registrar la notificación de pago aprobado:', error.message)
    }

    try {
      const actualizado = await obtenerPedidoPorId(id)
      const comprobanteActualizado = await leerComprobantes(id, { idComprobante: idc })
      return res.json({
        ...actualizado,
        comprobante: comprobanteActualizado,
        correo_enviado: correoEnviado,
      })
    } catch (error) {
      console.error('Error al cargar el pedido tras aprobar el comprobante:', error.message)
      return res.json({
        id,
        comprobante: comprobanteRevisado,
        correo_enviado: correoEnviado,
      })
    }
  }
)

// POST /:id/comprobantes/:idc/aprobar-parcial -> el pago del comprobante es
// válido pero no cubre lo requerido. En UNA transacción registra un pago
// confirmado por el monto recibido (idempotente por comprobante) y marca el
// comprobante 'Parcial'. estado_pago NO pasa a 'Pago confirmado' y el estado
// logístico del pedido no se toca: el cliente sube un complemento que se
// aprueba con el flujo normal. Solo para comprobantes del pedido (no de
// ventas adicionales).
router.post(
  '/:id/comprobantes/:idc/aprobar-parcial',
  requierePrivilegio('Pedidos', 'Actualizar'),
  async (req, res) => {
    const id = Number.parseInt(req.params.id, 10)
    const idc = Number.parseInt(req.params.idc, 10)
    if (Number.isNaN(id) || Number.isNaN(idc)) {
      return res.status(400).json({ error: 'Identificador inválido' })
    }

    const crudo = Number(req.body?.monto)
    if (!Number.isFinite(crudo) || crudo <= 0) {
      return res.status(400).json({
        error: 'Indica el monto recibido (mayor que 0)',
        campo: 'monto',
      })
    }
    if (crudo > 999999999) {
      return res.status(400).json({
        error: 'El monto excede el máximo permitido (999999999)',
        campo: 'monto',
      })
    }
    const monto = Math.round(crudo * 100) / 100

    const notaCruda = req.body?.nota
    if (notaCruda !== undefined && notaCruda !== null && typeof notaCruda !== 'string') {
      return res.status(400).json({ error: 'La nota no es válida', campo: 'nota' })
    }
    const nota = String(notaCruda ?? '').trim()
    if (nota.length > 300) {
      return res.status(400).json({
        error: 'La nota debe tener máximo 300 caracteres',
        campo: 'nota',
      })
    }

    const client = await pool.connect()
    let comprobanteRevisado = null
    let faltaDespues = 0
    try {
      await client.query('BEGIN')

      const { rows } = await client.query(
        `SELECT id_pedido, estado, total, estado_pago, metodo_pago
           FROM pedido
          WHERE id_pedido = $1
          FOR UPDATE`,
        [id]
      )
      const pedido = rows[0]

      if (!pedido) {
        throw new ErrorHttp(404, 'Pedido no encontrado')
      }
      if (pedido.estado === ESTADO_CANCELADO) {
        throw new ErrorHttp(409, 'El pedido está cancelado')
      }

      const comprobante = await leerParaRevision(id, idc, client)
      if (!comprobante) {
        throw new ErrorHttp(404, 'Comprobante no encontrado')
      }
      if (comprobante.estado !== 'Pendiente') {
        throw new ErrorHttp(409, 'El comprobante ya fue revisado')
      }
      if (comprobante.id_venta) {
        throw new ErrorHttp(409, 'La aprobación parcial no aplica a comprobantes de ventas adicionales')
      }

      // Lo que falta para el monto requerido (misma regla que Aprobar),
      // nunca por encima del saldo real del pedido.
      const saldo = await saldoPendiente(client, id)
      const abonado = Number(pedido.total) - saldo
      const falta = Math.max(
        0,
        Math.min(montoRequerido(pedido.metodo_pago, pedido.total) - abonado, saldo)
      )
      if (falta <= 0) {
        throw new ErrorHttp(409, 'El pedido ya cubre el monto requerido. Usa "Aprobar".')
      }
      if (monto >= falta) {
        throw new ErrorHttp(
          400,
          'El monto recibido cubre lo que falta. Usa "Aprobar" en lugar de "Aprobar parcial".',
          'monto'
        )
      }

      comprobanteRevisado = await marcarParcial(
        id, idc, req.usuario.id, monto, nota || null, client
      )
      if (!comprobanteRevisado) {
        throw new ErrorHttp(409, 'El comprobante ya fue revisado')
      }

      await registrar(client, {
        idPedido: id,
        registradoPor: req.usuario.id,
        monto,
        metodo: pedido.metodo_pago || 'Transferencia',
        observacion: nota
          ? `Pago parcial confirmado por comprobante: ${nota}`.slice(0, 500)
          : 'Pago parcial confirmado por comprobante',
        idComprobante: idc,
        claveIdempotencia: `comprobante:${idc}`,
      })

      faltaDespues = Math.max(0, Math.round((falta - monto) * 100) / 100)

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      if (error.status) {
        const detalle = error.campo ? { error: error.message, campo: error.campo } : { error: error.message }
        return res.status(error.status).json(detalle)
      }
      console.error('Error en POST /api/pedidos/:id/comprobantes/:idc/aprobar-parcial:', error.message)
      return res.status(500).json({ error: 'No se pudo aprobar parcialmente el comprobante' })
    } finally {
      client.release()
    }

    // La decisión ya está guardada: un fallo del correo solo se informa.
    let correoEnviado = false
    try {
      correoEnviado = await notificarDecisionComprobante({
        tipo: 'pago_parcial',
        idPedido: id,
        idComprobante: idc,
        montoRecibido: monto,
        falta: faltaDespues,
        nota: nota || null,
      })
    } catch (error) {
      console.error('Error al registrar la notificación de pago parcial:', error.message)
    }

    try {
      const actualizado = await obtenerPedidoPorId(id)
      const comprobanteActualizado = await leerComprobantes(id, { idComprobante: idc })
      return res.json({
        ...actualizado,
        comprobante: comprobanteActualizado,
        monto_recibido: monto,
        falta: faltaDespues,
        correo_enviado: correoEnviado,
      })
    } catch (error) {
      console.error('Error al cargar el pedido tras la aprobación parcial:', error.message)
      return res.json({
        id,
        comprobante: comprobanteRevisado,
        monto_recibido: monto,
        falta: faltaDespues,
        correo_enviado: correoEnviado,
      })
    }
  }
)

// POST /:id/comprobantes/:idc/solicitar-correccion -> el comprobante no se
// puede validar (ilegible, monto o datos que no coinciden, archivo
// equivocado). No es un rechazo definitivo: el comprobante pasa a
// 'Corrección solicitada' con su motivo y el cliente sube uno nuevo.
// Opcional: con registrar_abono = true se registra, en la MISMA transacción,
// un abono por el monto recibido (mismas reglas que aprobar-parcial). Sin
// abono no se toca ningún pago, total, abonado ni saldo. estado_pago y el
// estado logístico del pedido no cambian. Solo comprobantes del pedido.
router.post(
  '/:id/comprobantes/:idc/solicitar-correccion',
  requierePrivilegio('Pedidos', 'Actualizar'),
  async (req, res) => {
    const id = Number.parseInt(req.params.id, 10)
    const idc = Number.parseInt(req.params.idc, 10)
    if (Number.isNaN(id) || Number.isNaN(idc)) {
      return res.status(400).json({ error: 'Identificador inválido' })
    }

    const motivoCrudo = req.body?.motivo
    if (motivoCrudo !== undefined && motivoCrudo !== null && typeof motivoCrudo !== 'string') {
      return res.status(400).json({ error: 'El motivo no es válido', campo: 'motivo' })
    }
    const motivo = String(motivoCrudo ?? '').trim()
    if (motivo.length < 10 || motivo.length > 500) {
      return res.status(400).json({
        error: 'El motivo de la corrección debe tener entre 10 y 500 caracteres',
        campo: 'motivo',
      })
    }

    const registrarAbono = req.body?.registrar_abono === true
    let monto = null
    if (registrarAbono) {
      const crudo = Number(req.body?.monto)
      if (!Number.isFinite(crudo) || crudo <= 0) {
        return res.status(400).json({
          error: 'Indica el monto recibido (mayor que 0)',
          campo: 'monto',
        })
      }
      if (crudo > 999999999) {
        return res.status(400).json({
          error: 'El monto excede el máximo permitido (999999999)',
          campo: 'monto',
        })
      }
      monto = Math.round(crudo * 100) / 100
    }

    const client = await pool.connect()
    let comprobanteRevisado = null
    try {
      await client.query('BEGIN')

      const { rows } = await client.query(
        `SELECT id_pedido, estado, total, estado_pago, metodo_pago
           FROM pedido
          WHERE id_pedido = $1
          FOR UPDATE`,
        [id]
      )
      const pedido = rows[0]

      if (!pedido) {
        throw new ErrorHttp(404, 'Pedido no encontrado')
      }
      if (pedido.estado === ESTADO_CANCELADO) {
        throw new ErrorHttp(409, 'El pedido está cancelado')
      }
      if (pedido.estado === ESTADO_ENTREGADO) {
        throw new ErrorHttp(409, 'El pedido ya fue entregado')
      }

      const comprobante = await leerParaRevision(id, idc, client)
      if (!comprobante) {
        throw new ErrorHttp(404, 'Comprobante no encontrado')
      }
      if (comprobante.estado !== 'Pendiente') {
        throw new ErrorHttp(409, 'El comprobante ya fue revisado')
      }
      if (comprobante.id_venta) {
        throw new ErrorHttp(409, 'La solicitud de corrección no aplica a comprobantes de ventas adicionales')
      }

      // Pedido cerrado: ya avanzó y está pagado por completo.
      const saldo = await saldoPendiente(client, id)
      const abonado = Number(pedido.total) - saldo
      if (pedido.estado !== ESTADO_INICIAL && abonado >= Number(pedido.total)) {
        throw new ErrorHttp(409, 'El pedido está cerrado: ya avanzó y su pago está completo')
      }

      if (registrarAbono) {
        // Misma regla que aprobar-parcial: lo que falta para el requerido,
        // nunca por encima del saldo real del pedido.
        const falta = Math.max(
          0,
          Math.min(montoRequerido(pedido.metodo_pago, pedido.total) - abonado, saldo)
        )
        if (falta <= 0) {
          throw new ErrorHttp(409, 'El pedido ya cubre el monto requerido: no hace falta registrar un abono')
        }
        if (monto >= falta) {
          throw new ErrorHttp(
            400,
            'El monto debe ser menor a lo que falta. Si el pago cubre lo que falta, usa "Aprobar".',
            'monto'
          )
        }
      }

      comprobanteRevisado = await marcarCorreccion(
        id, idc, req.usuario.id, motivo, monto, client
      )
      if (!comprobanteRevisado) {
        throw new ErrorHttp(409, 'El comprobante ya fue revisado')
      }

      if (registrarAbono) {
        await registrar(client, {
          idPedido: id,
          registradoPor: req.usuario.id,
          monto,
          metodo: pedido.metodo_pago || 'Transferencia',
          observacion: `Abono registrado al solicitar corrección del comprobante: ${motivo}`.slice(0, 500),
          idComprobante: idc,
          claveIdempotencia: `comprobante:${idc}`,
        })
      }

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      if (error.status) {
        const detalle = error.campo ? { error: error.message, campo: error.campo } : { error: error.message }
        return res.status(error.status).json(detalle)
      }
      console.error('Error en POST /api/pedidos/:id/comprobantes/:idc/solicitar-correccion:', error.message)
      return res.status(500).json({ error: 'No se pudo solicitar la corrección del comprobante' })
    } finally {
      client.release()
    }

    // La decisión ya está guardada: un fallo del correo solo se informa.
    let correoEnviado = false
    try {
      correoEnviado = await notificarDecisionComprobante({
        tipo: 'pago_correccion',
        idPedido: id,
        idComprobante: idc,
        motivo,
        montoAbonado: monto,
      })
    } catch (error) {
      console.error('Error al registrar la notificación de corrección solicitada:', error.message)
    }

    try {
      const actualizado = await obtenerPedidoPorId(id)
      const comprobanteActualizado = await leerComprobantes(id, { idComprobante: idc })
      return res.json({
        ...actualizado,
        comprobante: comprobanteActualizado,
        abono_registrado: registrarAbono,
        monto_abonado: monto,
        correo_enviado: correoEnviado,
      })
    } catch (error) {
      console.error('Error al cargar el pedido tras solicitar la corrección:', error.message)
      return res.json({
        id,
        comprobante: comprobanteRevisado,
        abono_registrado: registrarAbono,
        monto_abonado: monto,
        correo_enviado: correoEnviado,
      })
    }
  }
)

// POST /:id/comprobantes/:idc/rechazar -> deja el pedido Registrado y el pago
// rechazado, sin tocar stock ni cancelar nada. El cliente puede subir otro.
router.post(
  '/:id/comprobantes/:idc/rechazar',
  requierePrivilegio('Pedidos', 'Actualizar'),
  async (req, res) => {
    const id = Number.parseInt(req.params.id, 10)
    const idc = Number.parseInt(req.params.idc, 10)
    if (Number.isNaN(id) || Number.isNaN(idc)) {
      return res.status(400).json({ error: 'Identificador inválido' })
    }

    const motivo = String(req.body?.motivo || '').trim()
    if (motivo.length < 5 || motivo.length > 300) {
      return res.status(400).json({
        error: 'El motivo del rechazo debe tener entre 5 y 300 caracteres',
        campo: 'motivo',
      })
    }

    const client = await pool.connect()
    let comprobanteRevisado = null
    let esComprobanteDeVenta = false
    try {
      await client.query('BEGIN')

      const { rows } = await client.query(
        `SELECT id_pedido, estado, estado_pago, metodo_pago
           FROM pedido
          WHERE id_pedido = $1
          FOR UPDATE`,
        [id]
      )
      const pedido = rows[0]

      if (!pedido) {
        throw new ErrorHttp(404, 'Pedido no encontrado')
      }
      if (pedido.estado === ESTADO_CANCELADO) {
        throw new ErrorHttp(409, 'El pedido está cancelado')
      }

      const comprobante = await leerParaRevision(id, idc, client)
      if (!comprobante) {
        throw new ErrorHttp(404, 'Comprobante no encontrado')
      }
      if (comprobante.estado !== 'Pendiente') {
        throw new ErrorHttp(409, 'El comprobante ya fue revisado')
      }

      esComprobanteDeVenta = Boolean(comprobante.id_venta)

      comprobanteRevisado = await marcarRechazado(id, idc, req.usuario.id, motivo, client)
      if (!comprobanteRevisado) {
        throw new ErrorHttp(409, 'El comprobante ya fue revisado')
      }

      // Rechazar el comprobante de una venta adicional solo cambia el estado
      // del comprobante; el pedido no se toca.
      if (!esComprobanteDeVenta) {
        await client.query(
          'UPDATE pedido SET estado_pago = $1 WHERE id_pedido = $2',
          [ESTADO_PAGO_RECHAZADO, id]
        )
      }

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      if (error.status) {
        return res.status(error.status).json({ error: error.message })
      }
      console.error('Error en POST /api/pedidos/:id/comprobantes/:idc/rechazar:', error.message)
      return res.status(500).json({ error: 'No se pudo rechazar el comprobante' })
    } finally {
      client.release()
    }

    let correoEnviado = false
    try {
      if (!esComprobanteDeVenta) {
        correoEnviado = await notificarDecisionComprobante({
          tipo: 'pago_rechazado',
          idPedido: id,
          idComprobante: idc,
          motivo,
        })
      }
    } catch (error) {
      console.error('Error al registrar la notificación de pago rechazado:', error.message)
    }

    try {
      const actualizado = await obtenerPedidoPorId(id)
      const comprobanteActualizado = await leerComprobantes(id, { idComprobante: idc })
      return res.json({
        ...actualizado,
        comprobante: comprobanteActualizado,
        correo_enviado: correoEnviado,
      })
    } catch (error) {
      console.error('Error al cargar el pedido tras rechazar el comprobante:', error.message)
      return res.json({
        id,
        comprobante: comprobanteRevisado,
        correo_enviado: correoEnviado,
      })
    }
  }
)

router.get(
  '/:id/comprobantes',
  autorizarConsultaComprobantes,
  async (req, res) => {
    const id = Number.parseInt(req.params.id, 10)

    try {
      // Sin id_venta: historial del pedido. Con ?id_venta: el de esa venta
      // adicional del pedido.
      const idVenta = leerIdVentaOpcional(req)
      const historial = await leerComprobantes(id, { idVenta: idVenta ?? null })
      res.json(historial)
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({ error: error.message })
      }
      console.error('Error en GET /api/pedidos/:id/comprobantes:', error.message)
      res.status(500).json({ error: 'No se pudo cargar el historial de comprobantes' })
    }
  }
)

router.get(
  '/:id/comprobantes/:idc/archivo',
  autorizarConsultaComprobantes,
  async (req, res) => {
    const id = Number.parseInt(req.params.id, 10)
    const idc = Number.parseInt(req.params.idc, 10)
    if (Number.isNaN(idc)) {
      return res.status(400).json({ error: 'Identificador inválido' })
    }

    try {
      const archivo = await leerComprobantes(id, {
        idComprobante: idc,
        incluirContenido: true,
      })

      if (!archivo || !archivo.contenido) {
        return res.status(404).json({ error: 'Comprobante no encontrado' })
      }

      const nombre = String(archivo.nombre_original || 'comprobante').replace(/["\\]/g, '_')
      res.set({
        'Content-Type': archivo.tipo_mime,
        'Content-Disposition': `inline; filename="${nombre}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      })
      res.send(archivo.contenido)
    } catch (error) {
      console.error('Error en GET /api/pedidos/:id/comprobantes/:idc/archivo:', error.message)
      res.status(500).json({ error: 'No se pudo cargar el comprobante' })
    }
  }
)

// GET /mis -> pedidos del cliente autenticado (solo Cliente)
router.get('/mis', soloRoles('Cliente'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `${SELECT_PEDIDO} WHERE p.id_usuario = $1 ORDER BY p.id_pedido DESC`,
      [req.usuario.id]
    )
    const conItems = await adjuntarItems(rows)
    const conPagos = await adjuntarPagos(conItems)
    const conAdicionales = await adjuntarVentasAdicionales(conPagos)
    res.json(conAdicionales.map(sinDatosDocumento))
  } catch (error) {
    console.error('Error en GET /api/pedidos/mis:', error.message)
    res.status(500).json({ error: 'No se pudieron cargar tus pedidos' })
  }
})

// GET / -> lista de pedidos (requiere Pedidos:Consultar)
router.get('/', requierePrivilegio('Pedidos', 'Consultar'), async (req, res) => {
  try {
    const todos = req.query.todos === '1'
    const { pagina, limite, offset } = leerParametrosPaginacion(req, {
      limitePorDefecto: todos ? 1000 : 6,
      limiteMaximo: todos ? 1000 : 50,
    })
    const valores = []
    const condiciones = []
    const busqueda = String(req.query.busqueda ?? req.query.q ?? '').trim()
    if (busqueda) {
      valores.push(`%${busqueda}%`)
      condiciones.push(`(p.id_pedido::text ILIKE $${valores.length} OR (u.nombres || ' ' || u.apellidos) ILIKE $${valores.length} OR u.correo ILIKE $${valores.length})`)
    }
    if (['1', 'true'].includes(String(req.query.con_saldo || '').toLowerCase())) {
      condiciones.push(`(p.total - (SELECT COALESCE(SUM(monto), 0) FROM pago WHERE id_pedido = p.id_pedido AND id_venta IS NULL)) > 0`)
    }
    const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : ''
    const from = `FROM pedido p JOIN usuario u ON u.id_usuario = p.id_usuario LEFT JOIN pedido_abonos pa ON pa.id_pedido = p.id_pedido ${where}`
    const [{ rows }, conteo] = await Promise.all([
      pool.query(`${SELECT_PEDIDO} ${where} ORDER BY p.id_pedido DESC LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`, [...valores, limite, offset]),
      pool.query(`SELECT COUNT(*)::int AS total ${from}`, valores),
    ])
    const conItems = await adjuntarItems(rows)
    const conPagos = await adjuntarPagos(conItems)
    const conAdicionales = await adjuntarVentasAdicionales(conPagos)
    const enriquecidas = conAdicionales.map((pedido) => ({
      ...pedido,
      modalidad: pedido.es_contra_entrega ? 'Contra entrega' : 'Pago anticipado',
      estado_pago_etiqueta: traducirEstadoMonto(pedido.estado_monto),
    }))
    res.json(todos ? enriquecidas : armarRespuestaPaginada(enriquecidas, conteo.rows[0]?.total, pagina, limite))
  } catch (error) {
    console.error('Error en GET /api/pedidos:', error.message)
    res.status(500).json({ error: 'No se pudieron cargar los pedidos' })
  }
})

// ===== PANEL DE ADMINISTRACIÓN (Pedidos:Crear) =====
// Catálogo reutilizado de ventas.js (servicio compartido), sin duplicar lógica.

router.get('/panel/clientes', requierePrivilegio('Pedidos', 'Crear'), async (req, res) => {
  try {
    const busqueda = String(req.query.q ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
    if (busqueda.length < 2) return res.json([])
    const { rows } = await pool.query(
      `SELECT u.id_usuario AS id,
              TRIM(u.nombres || ' ' || u.apellidos) AS nombre,
              u.tipo_documento,
              u.documento,
              u.correo,
              u.telefono,
              u.direccion
         FROM usuario u
         JOIN rol r ON r.id_rol = u.id_rol
        WHERE r.nombre = 'Cliente'
          AND u.estado = TRUE
          AND STRPOS(
                TRANSLATE(
                  LOWER(CONCAT_WS(' ', TRIM(u.nombres || ' ' || u.apellidos),
                    u.tipo_documento, u.documento, u.correo)),
                  'áéíóúüñ', 'aeiouun'
                ),
                $1
              ) > 0
        ORDER BY nombre, u.id_usuario
        LIMIT 20`,
      [busqueda]
    )
    res.json(rows)
  } catch (error) {
    console.error('Error en GET /api/pedidos/panel/clientes:', error.message)
    res.status(500).json({ error: 'No se pudieron cargar los clientes' })
  }
})

router.get('/panel/productos', requierePrivilegio('Pedidos', 'Crear'), async (req, res) => {
  try {
    const texto = String(req.query.q ?? '').trim()
    if (texto.replace(/\s+/g, '').length < 2) return res.json([])
    const rows = await buscarProductosVenta(texto)
    const nombres = Array.from(new Set(rows.map((r) => r.nombre).filter(Boolean)))
    let tipoPorNombre = {}
    if (nombres.length > 0) {
      const { rows: categorias } = await pool.query(
        `SELECT nombre, id_categoria, COALESCE(tipo_talla, '') AS tipo_talla
           FROM categoria
          WHERE nombre = ANY($1)`,
        [nombres]
      )
      for (const c of categorias) {
        tipoPorNombre[c.nombre] = {
          id_categoria: c.id_categoria,
          nombre: c.nombre,
          tipo_talla: c.tipo_talla || 'ninguna',
        }
      }
    }
    const ids = rows.map((r) => r.id_producto ?? r.id)
    let imagenesPorId = new Map()
    if (ids.length) {
      try {
        const { rows: fotos } = await pool.query(
          `SELECT p.id_producto,
                  COALESCE(
                    NULLIF(p.imagenes->>0, ''),
                    (SELECT NULLIF(pv.imagen, '')
                       FROM producto_variante pv
                      WHERE pv.id_producto = p.id_producto
                        AND NULLIF(pv.imagen, '') IS NOT NULL
                      ORDER BY pv.id_variante
                      LIMIT 1)
                  ) AS imagen,
                  p.imagenes_por_color
             FROM producto p
            WHERE p.id_producto = ANY($1::int[])`,
          [ids]
        )
        imagenesPorId = new Map(fotos.map((foto) => [foto.id_producto, foto]))
      } catch (error) {
        console.warn('No se pudieron resolver las imágenes de productos:', error.message)
      }
    }
    const respuesta = rows.map((r) => {
      const idProducto = r.id_producto ?? r.id
      const fotos = imagenesPorId.get(idProducto)
      return {
        ...r,
        imagen: fotos?.imagen || null,
        imagenes_por_color: fotos?.imagenes_por_color || {},
        categoria: tipoPorNombre[r.nombre] || null,
      }
    })
    res.json(respuesta)
  } catch (error) {
    console.error('Error en GET /api/pedidos/panel/productos:', error.message)
    res.status(500).json({ error: 'No se pudieron buscar los productos' })
  }
})

// GET /panel/productos/:id/variantes -> todas las variantes del producto con
// su stock y precio (para el frontend: filtrar tallas/colores dependientes).
router.get('/panel/productos/:id/variantes', requierePrivilegio('Pedidos', 'Crear'), async (req, res) => {
  const idProducto = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(idProducto) || idProducto <= 0) {
    return res.status(400).json({ error: 'El id del producto no es válido' })
  }

  try {
    const { rows } = await pool.query(
      `SELECT pv.id_variante,
             pv.id_talla,
             t.nombre AS talla,
             pv.id_color,
             c.nombre AS color,
             pv.stock,
             p.precio::float8 AS precio
        FROM producto_variante pv
        JOIN producto p
          ON p.id_producto = pv.id_producto AND p.estado = TRUE
        LEFT JOIN talla t ON t.id_talla = pv.id_talla
        LEFT JOIN color c ON c.id_color = pv.id_color
       WHERE pv.id_producto = $1
       ORDER BY pv.id_variante`,
      [idProducto]
    )
    res.json(rows.map((v) => ({
      id_variante: v.id_variante,
      talla: v.talla,
      color: v.color,
      stock: v.stock,
      precio: v.precio,
    })))
  } catch (error) {
    console.error('Error en GET /api/pedidos/panel/productos/:id/variantes:', error.message)
    res.status(500).json({ error: 'No se pudieron cargar las variantes del producto' })
  }
})

router.get('/panel/productos/:id/tallas', requierePrivilegio('Pedidos', 'Crear'), async (req, res) => {
  const idProducto = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(idProducto) || idProducto <= 0) {
    return res.status(400).json({ error: 'El id del producto no es válido' })
  }
  try {
    const rows = await tallasProductoVenta(idProducto)
    res.json(rows)
  } catch (error) {
    console.error('Error en GET /api/pedidos/panel/productos/:id/tallas:', error.message)
    res.status(500).json({ error: 'No se pudieron cargar las tallas del producto' })
  }
})

router.get('/panel/productos/:id/colores', requierePrivilegio('Pedidos', 'Crear'), async (req, res) => {
  const idProducto = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(idProducto) || idProducto <= 0) {
    return res.status(400).json({ error: 'El id del producto no es válido' })
  }
  const tallaTexto = String(req.query.talla ?? '').trim()
  const sinTalla =
    tallaTexto === '' ||
    tallaTexto.toLowerCase() === 'null' ||
    tallaTexto.toLowerCase() === 'undefined'
  const idTalla = sinTalla ? null : Number.parseInt(tallaTexto, 10)
  if (!sinTalla && (Number.isNaN(idTalla) || idTalla <= 0)) {
    return res.status(400).json({ error: 'La talla no es válida' })
  }
  try {
    const rows = await coloresProductoVenta(idProducto, idTalla)
    res.json(rows)
  } catch (error) {
    console.error('Error en GET /api/pedidos/panel/productos/:id/colores:', error.message)
    res.status(500).json({ error: 'No se pudieron cargar los colores del producto' })
  }
})

router.get('/panel/productos/:id/variante', requierePrivilegio('Pedidos', 'Crear'), async (req, res) => {
  const idProducto = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(idProducto) || idProducto <= 0) {
    return res.status(400).json({ error: 'El id del producto no es válido' })
  }
  const tallaTexto = String(req.query.talla ?? '').trim()
  const sinTalla =
    tallaTexto === '' ||
    tallaTexto.toLowerCase() === 'null' ||
    tallaTexto.toLowerCase() === 'undefined'
  const idTalla = sinTalla ? null : Number.parseInt(tallaTexto, 10)
  if (!sinTalla && (Number.isNaN(idTalla) || idTalla <= 0)) {
    return res.status(400).json({ error: 'La talla no es válida' })
  }
  const idColor = Number.parseInt(req.query.color, 10)
  if (Number.isNaN(idColor) || idColor <= 0) {
    return res.status(400).json({ error: 'El color es obligatorio y debe ser válido' })
  }
  try {
    const variante = await varianteProductoVenta(idProducto, idTalla, idColor)
    if (!variante) return res.status(404).json({ error: 'Variante no encontrada' })
    res.json(variante)
  } catch (error) {
    console.error('Error en GET /api/pedidos/panel/productos/:id/variante:', error.message)
    res.status(500).json({ error: 'No se pudo cargar la variante' })
  }
})

// GET /:id -> detalle. El Cliente solo ve los suyos; el personal necesita Pedidos:Consultar.
const autorizarDetalle = (req, res, next) => {
  if (req.usuario?.rol === 'Cliente') return next()
  return requierePrivilegio('Pedidos', 'Consultar')(req, res, next)
}
router.get('/:id', soloRoles('Administrador', 'Vendedor', 'Cliente'), autorizarDetalle, async (req, res) => {
  try {
    const id = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Identificador inválido' })
    }

    const pedido = await obtenerPedidoPorId(id)
    if (!pedido) {
      return res.status(404).json({ error: 'Pedido no encontrado' })
    }

    if (req.usuario.rol === 'Cliente' && pedido.id_usuario !== req.usuario.id) {
      return res.status(403).json({ error: 'No tienes permisos para acceder a este recurso' })
    }

    // documento/teléfono solo para quien tenga Pedidos:Consultar.
    res.json(req.usuario.rol === 'Cliente' ? sinDatosDocumento(pedido) : pedido)
  } catch (error) {
    console.error('Error en GET /api/pedidos/:id:', error.message)
    res.status(500).json({ error: 'No se pudo cargar el pedido' })
  }
})

// PATCH /:id/estado -> cambia el estado (requiere Pedidos:Cambiar estado).
// pago, comprobantes, stock, abonos y venta viven en
// services/estadosPedido.js para reutilizarlos desde Domicilios.
router.patch('/:id/estado', requierePrivilegio('Pedidos', 'Cambiar estado'), async (req, res) => {
  const id = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Identificador inválido' })
  }

  const estado = String(req.body.estado || '').trim()
  if (!ESTADOS.includes(estado)) {
    return res.status(400).json({
      error: `Estado inválido. Usa: ${ESTADOS.join(', ')}`,
    })
  }

  try {
    await cambiarEstadoPedido({ id, estado, registradoPor: req.usuario.id })

    const actualizado = await obtenerPedidoPorId(id)
    res.json(actualizado)
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ error: error.message })
    }
    console.error('Error en PATCH /api/pedidos/:id/estado:', error.message)
    res.status(500).json({ error: 'No se pudo cambiar el estado del pedido' })
  }
})

// GET /:id/abonos -> historial inmutable de pagos (el más reciente primero)
// y totales. Cliente: solo los suyos. Personal: Abonos:Consultar o
// Pedidos:Consultar. No existen rutas para editar ni borrar pagos.
router.get('/:id/abonos', autorizarAbonosPedido, async (req, res) => {
  const id = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Identificador inválido' })
  }

  try {
    const { rows: abonos } = await pool.query(
      `SELECT pa.id_pago AS id,
              TRIM(uc.nombres || ' ' || uc.apellidos) AS cliente,
              TO_CHAR(pa.fecha, 'YYYY-MM-DD') AS fecha,
              TO_CHAR(pa.registrado_en, 'YYYY-MM-DD HH24:MI:SS') AS fecha_hora,
              pa.registrado_en,
              pa.metodo,
              pa.monto::float8 AS monto,
              pa.referencia,
              pa.id_comprobante,
              cp.estado AS estado_comprobante,
              cp.monto_aprobado::float8 AS monto_aprobado_comprobante,
              cp.nota_revision AS nota_revision_comprobante,
              pa.observacion,
              TRIM(ru.nombres || ' ' || ru.apellidos) AS usuario,
              (pe.total - SUM(pa.monto) OVER (
                 PARTITION BY pa.id_pedido
                 ORDER BY pa.registrado_en ASC, pa.id_pago ASC
               ))::float8 AS saldo_despues
         FROM pago pa
         JOIN pedido pe ON pe.id_pedido = pa.id_pedido
         LEFT JOIN usuario uc ON uc.id_usuario = pe.id_usuario
         LEFT JOIN usuario ru ON ru.id_usuario = pa.registrado_por
         LEFT JOIN comprobante_pago cp ON cp.id_comprobante = pa.id_comprobante
        WHERE pa.id_pedido = $1
          AND pa.id_venta IS NULL
        ORDER BY pa.registrado_en DESC, pa.id_pago DESC`,
      [id]
    )

    const { rows: totalesRows } = await pool.query(
      `SELECT a.total::float8 AS total,
              a.total_abonado::float8 AS total_abonado,
              a.saldo_pendiente::float8 AS saldo_pendiente,
              a.porcentaje_pagado,
              a.estado_monto,
              a.cantidad_pagos,
              -- Desglose guardado del pedido (el total ya incluye el IVA).
              p.subtotal::float8 AS subtotal,
              p.iva::float8 AS valor_iva,
              ${sqlIvaPorcentajePedido('p')} AS iva_porcentaje,
              p.costo_envio::float8 AS costo_envio,
              p.costo_envio_pendiente
         FROM pedido_abonos a
         JOIN pedido p ON p.id_pedido = a.id_pedido
        WHERE a.id_pedido = $1`,
      [id]
    )
    let totales = totalesRows[0]
    if (totales && totales.estado_monto) {
      totales.estado_monto = traducirEstadoMonto(totales.estado_monto)
    }

    if (!totales || !totales.total) {
      const { rows: existe } = await pool.query(
        'SELECT 1 FROM pedido WHERE id_pedido = $1',
        [id]
      )
      if (existe.length === 0) {
        return res.status(404).json({ error: 'Pedido no encontrado' })
      }
      const { rows: fallback } = await pool.query(
        `SELECT total::float8 AS total,
                COALESCE((SELECT SUM(monto) FROM pago WHERE id_pedido = p.id_pedido AND id_venta IS NULL), 0)::float8
                  AS total_abonado
           FROM pedido p
          WHERE p.id_pedido = $1`,
        [id]
      )
      const saldo = Number(fallback[0].total) - Number(fallback[0].total_abonado)
      totales = {
        total: Number(fallback[0].total),
        total_abonado: Number(fallback[0].total_abonado),
        saldo_pendiente: saldo,
        porcentaje_pagado:
          Number(fallback[0].total) > 0
            ? Math.round((Number(fallback[0].total_abonado) / Number(fallback[0].total)) * 100)
            : 0,
        estado_monto: saldo <= 0 ? 'Pagado' : 'Abono parcial',
        cantidad_pagos: abonos.length,
      }
    }

    // Último comprobante del pedido si tiene corrección solicitada (con o
    // sin abono), para mostrar la etiqueta y su motivo junto a los abonos.
    const { rows: correccionRows } = await pool.query(
      `SELECT id_comprobante AS id, nota_revision AS motivo,
              monto_aprobado::float8 AS monto_abonado,
              revisado_en AS fecha_revision
         FROM (
           SELECT * FROM comprobante_pago
            WHERE id_pedido = $1 AND id_venta IS NULL
            ORDER BY creado_en DESC, id_comprobante DESC
            LIMIT 1
         ) ultimo
        WHERE estado = $2`,
      [id, ESTADO_CORRECCION]
    )

    res.json({ abonos, totales, correccion: correccionRows[0] || null })
  } catch (error) {
    console.error('Error en GET /api/pedidos/:id/abonos:', error.message)
    res.status(500).json({ error: 'No se pudo cargar el historial de abonos' })
  }
})

// POST /:id/abonos -> registra un abono nuevo (Abonos:Crear). Solo pedidos de
// contra entrega no cancelados. En UNA transacción: bloquea el pedido con
// FOR UPDATE, valida monto (positivo, >= mínimo y <= saldo) y escribe a
// través de services/abonos.js, que además recalcula venta.estado_pago.
// El historial es inmutable: esta es la única forma de crear abonos.
router.post('/:id/abonos', requierePrivilegio('Abonos', 'Crear'), async (req, res) => {
  const id = Number.parseInt(req.params.id, 10)
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'Identificador inválido' })
  }

  try {
    const crudo = Number(req.body?.monto)
    if (!Number.isFinite(crudo) || crudo <= 0) {
      return res.status(400).json({
        error: 'El abono debe ser un monto positivo',
        campo: 'monto',
      })
    }
    if (crudo > 999999999) {
      return res.status(400).json({
        error: 'El abono excede el máximo permitido (999999999)',
        campo: 'monto',
      })
    }
    const monto = Math.round(crudo * 100) / 100

    const metodo = String(req.body?.metodo || '').trim()
    if (!METODOS_PAGO_PERSONAL.includes(metodo)) {
      return res.status(400).json({
        error: 'El método del abono debe ser Efectivo, Transferencia, Nequi, Bancolombia o QR',
        campo: 'metodo',
      })
    }

    const referencia = String(req.body?.referencia || '').trim().slice(0, 100) || null
    const observacion = String(req.body?.observacion || '').trim().slice(0, 500) || null
    const clave = String(req.body?.clave_idempotencia || '').trim().slice(0, 80) || null

    const client = await pool.connect()
    try {
      await client.query('BEGIN')

      const { rows } = await client.query(
        `SELECT id_pedido, estado, metodo_pago
           FROM pedido
          WHERE id_pedido = $1
          FOR UPDATE`,
        [id]
      )
      const pedido = rows[0]
      if (!pedido) {
        await client.query('ROLLBACK')
        return res.status(404).json({ error: 'Pedido no encontrado' })
      }
      if (pedido.estado === ESTADO_CANCELADO) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'Un pedido cancelado no admite abonos' })
      }
      // Idempotencia: repetir la misma clave devuelve el mismo resultado sin
      // duplicar (el pago es inmutable; solo se vuelve a leer y responder).
      if (clave) {
        const previo = await abonoPorClave(client, clave)
        if (previo) {
          if (previo.id_pedido !== id || previo.id_venta !== null) {
            await client.query('ROLLBACK')
            return res.status(409).json({ error: 'La clave de idempotencia ya fue usada en otro pedido' })
          }
          const saldo = await saldoPendiente(client, id)
          const { rows: ventaRows } = await client.query(
            `SELECT estado_pago, TO_CHAR(fecha_pago, 'YYYY-MM-DD') AS fecha_pago
               FROM venta WHERE id_pedido = $1 AND es_adicional = FALSE`,
            [id]
          )
          const { rows: estadoRows } = await client.query(
            `SELECT total::float8 AS total, total_abonado::float8 AS total_abonado,
                    saldo_pendiente::float8 AS saldo_pendiente,
                    porcentaje_pagado, estado_monto
               FROM pedido_abonos WHERE id_pedido = $1`,
            [id]
          )
          await client.query('COMMIT')
          return res.status(201).json({
            abono: previo,
            pedido: estadoRows[0] || null,
            venta: ventaRows[0] || null,
            saldo_pendiente: saldo,
          })
        }
      }

      const saldoActual = await saldoPendiente(client, id)
      const minimo = await montoMinimo(client)
      if (monto < minimo) {
        await client.query('ROLLBACK')
        return res.status(400).json({
          error: `El abono debe ser mayor o igual a $${minimo}`,
          campo: 'monto',
        })
      }
      if (monto > saldoActual) {
        await client.query('ROLLBACK')
        return res.status(400).json({
          error: 'El abono no puede superar el saldo pendiente del pedido',
          campo: 'monto',
        })
      }

      const registrado = await registrar(client, {
        idPedido: id,
        registradoPor: req.usuario.id,
        monto,
        metodo,
        observacion,
        referencia,
        claveIdempotencia: clave,
      })
      if (Number(registrado.saldo) <= 0) {
        await client.query(
          "UPDATE pedido SET estado_pago = 'Pago confirmado' WHERE id_pedido = $1 AND estado <> 'Cancelado'",
          [id]
        )
      }
      await client.query('COMMIT')

      const { rows: estadoRows } = await pool.query(
        `SELECT total::float8 AS total, total_abonado::float8 AS total_abonado,
                saldo_pendiente::float8 AS saldo_pendiente,
                porcentaje_pagado, estado_monto
           FROM pedido_abonos WHERE id_pedido = $1`,
        [id]
      )
      return res.status(201).json({
        abono: registrado.abono,
        pedido: estadoRows[0] || null,
        venta: registrado.venta,
        saldo_pendiente: registrado.saldo,
      })
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ error: error.message })
    }
    console.error('Error en POST /api/pedidos/:id/abonos:', error.message)
    res.status(500).json({ error: 'No se pudo registrar el abono' })
  }
})

// Métodos con los que el personal cobra al entregar (pago dividido).
const METODOS_PAGO_ENTREGA = ['Efectivo', 'Transferencia']
const MAX_LINEAS_PAGO_ENTREGA = 3

// Valida y normaliza las líneas { metodo, monto, referencia } del cuerpo.
// Lanza ErrorHttp(400) con `campo` = "lineas.<i>.<campo>" para que el
// formulario muestre el error bajo el input correcto.
const normalizarLineasPagoEntrega = (crudas) => {
  if (!Array.isArray(crudas) || crudas.length === 0) {
    throw new ErrorHttp(400, 'Agrega al menos un pago', 'lineas')
  }
  if (crudas.length > MAX_LINEAS_PAGO_ENTREGA) {
    throw new ErrorHttp(400, `Máximo ${MAX_LINEAS_PAGO_ENTREGA} pagos por registro`, 'lineas')
  }
  return crudas.map((linea, i) => {
    const metodo = String(linea?.metodo || '').trim()
    if (!METODOS_PAGO_ENTREGA.includes(metodo)) {
      throw new ErrorHttp(400, 'El método debe ser Efectivo o Transferencia', `lineas.${i}.metodo`)
    }
    const crudo = Number(linea?.monto)
    if (!Number.isFinite(crudo) || crudo <= 0) {
      throw new ErrorHttp(400, 'El monto debe ser mayor que 0', `lineas.${i}.monto`)
    }
    if (crudo > 999999999) {
      throw new ErrorHttp(400, 'El monto excede el máximo permitido (999999999)', `lineas.${i}.monto`)
    }
    const monto = Math.round(crudo * 100) / 100
    // La referencia solo aplica a transferencias.
    const referencia = metodo === 'Transferencia'
      ? String(linea?.referencia || '').trim().slice(0, 100) || null
      : null
    return { metodo, monto, referencia }
  })
}

// Estado de pago del pedido tal como lo muestra el panel (vista pedido_abonos).
const leerEstadoAbonos = async (db, id) => {
  const { rows } = await db.query(
    `SELECT total::float8 AS total, total_abonado::float8 AS total_abonado,
            saldo_pendiente::float8 AS saldo_pendiente,
            porcentaje_pagado, estado_monto
       FROM pedido_abonos WHERE id_pedido = $1`,
    [id]
  )
  const fila = rows[0] || null
  if (fila?.estado_monto) fila.estado_monto = traducirEstadoMonto(fila.estado_monto)
  return fila
}

// POST /:id/pagos-entrega -> cobro al ENTREGAR con pago dividido, p. ej.
// $300.000 por transferencia + $300.000 en efectivo. Cuerpo:
//   { lineas: [{ metodo, monto, referencia? }], clave_idempotencia? }
// Crea UN pago (abono) por línea en UNA sola transacción (todo o nada) a
// través de services/abonos.js#registrar, igual que POST /:id/abonos.
// Permiso: Abonos:Crear (quien registra abonos) o Domicilios:Cambiar estado
// (quien ya puede marcar "Entregado", que hoy cobra el saldo completo).
// Reglas en el servidor: pedido de contra entrega, no cancelado, con saldo
// > 0; la suma no supera el saldo; cada línea >= monto mínimo del abono,
// salvo cuando la suma liquida exactamente el saldo. Los pagos quedan con
// id_venta NULL (son del pedido, no de una venta adicional).
router.post(
  '/:id/pagos-entrega',
  requierePrivilegioAlguno('Abonos:Crear', 'Domicilios:Cambiar estado'),
  async (req, res) => {
    const id = Number.parseInt(req.params.id, 10)
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'Identificador inválido' })
    }

    try {
      const lineas = normalizarLineasPagoEntrega(req.body?.lineas)
      const clave = String(req.body?.clave_idempotencia || '').trim().slice(0, 70) || null
      const claveLinea = (i) => (clave ? `${clave}:${i + 1}` : null)

      const client = await pool.connect()
      try {
        await client.query('BEGIN')

        const { rows } = await client.query(
          `SELECT p.id_pedido, p.estado,
                  COALESCE(
                    p.metodo_pago,
                    (SELECT metodo FROM pago
                      WHERE id_pedido = p.id_pedido AND id_venta IS NULL
                      ORDER BY id_pago LIMIT 1)
                  ) AS metodo_pago
             FROM pedido p
            WHERE p.id_pedido = $1
            FOR UPDATE`,
          [id]
        )
        const pedido = rows[0]
        if (!pedido) {
          throw new ErrorHttp(404, 'Pedido no encontrado')
        }

        // Reintento de la misma petición: no se duplica nada.
        if (clave) {
          const previo = await abonoPorClave(client, claveLinea(0))
          if (previo) {
            if (previo.id_pedido !== id || previo.id_venta !== null) {
              throw new ErrorHttp(409, 'La clave de idempotencia ya fue usada en otro pedido')
            }
            const { rows: abonosPrevios } = await client.query(
              `SELECT id_pago AS id, metodo, monto::float8 AS monto, referencia
                 FROM pago
                WHERE clave_idempotencia LIKE $1 AND id_pedido = $2
                ORDER BY id_pago`,
              [`${clave}:%`, id]
            )
            const estado = await leerEstadoAbonos(client, id)
            await client.query('COMMIT')
            return res.status(201).json({
              abonos: abonosPrevios,
              pedido: estado,
              saldo_pendiente: Number(estado?.saldo_pendiente ?? 0),
            })
          }
        }

        if (pedido.estado === ESTADO_CANCELADO) {
          throw new ErrorHttp(409, 'El pedido está cancelado: no admite pagos')
        }
        if (!esContraEntrega(pedido.metodo_pago)) {
          throw new ErrorHttp(
            409,
            'El pago al entregar solo aplica a pedidos contra entrega; los de pago anticipado se confirman con el comprobante'
          )
        }

        const saldo = await saldoPendiente(client, id)
        if (saldo <= 0) {
          throw new ErrorHttp(409, 'El pedido no tiene saldo pendiente: su pago está completo')
        }

        const suma = Math.round(lineas.reduce((acc, l) => acc + l.monto, 0) * 100) / 100
        if (suma > saldo) {
          throw new ErrorHttp(
            400,
            `La suma de los pagos ($${suma}) supera el saldo pendiente ($${saldo})`,
            'lineas'
          )
        }

        // Mismo mínimo que POST /:id/abonos; se exime cuando la suma liquida
        // el saldo completo (el último cobro puede ser menor que el mínimo).
        const minimo = await montoMinimo(client)
        if (suma < saldo) {
          const indice = lineas.findIndex((l) => l.monto < minimo)
          if (indice !== -1) {
            throw new ErrorHttp(
              400,
              `Cada pago debe ser mayor o igual a $${minimo} (o la suma debe cubrir todo el saldo)`,
              `lineas.${indice}.monto`
            )
          }
        }

        const abonos = []
        let saldoFinal = saldo
        for (const [i, linea] of lineas.entries()) {
          const registrado = await registrar(client, {
            idPedido: id,
            registradoPor: req.usuario.id,
            monto: linea.monto,
            metodo: linea.metodo,
            referencia: linea.referencia,
            observacion: 'Pago al entregar',
            claveIdempotencia: claveLinea(i),
          })
          abonos.push(registrado.abono)
          saldoFinal = Number(registrado.saldo)
        }

        // Misma regla que POST /:id/abonos al llegar el saldo a 0.
        if (saldoFinal <= 0) {
          await client.query(
            "UPDATE pedido SET estado_pago = 'Pago confirmado' WHERE id_pedido = $1 AND estado <> 'Cancelado'",
            [id]
          )
        }

        const estado = await leerEstadoAbonos(client, id)
        await client.query('COMMIT')

        return res.status(201).json({
          abonos,
          pedido: estado,
          saldo_pendiente: saldoFinal,
        })
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {})
        throw error
      } finally {
        client.release()
      }
    } catch (error) {
      if (error.status) {
        return res.status(error.status).json({
          error: error.message,
          ...(error.campo ? { campo: error.campo } : {}),
        })
      }
      console.error('Error en POST /api/pedidos/:id/pagos-entrega:', error.message)
      res.status(500).json({ error: 'No se pudieron registrar los pagos' })
    }
  }
)

// Mapa en memoria para idempotencia del panel (clave -> id_pedido).
// Persistente solo en el proceso; para producción conviene migrar a columna/tabla.
const panelIdempotencia = new Map()

// POST /panel -> crea un pedido desde el panel (Pedidos:Crear).
router.post('/panel', requierePrivilegio('Pedidos', 'Crear'), async (req, res) => {
  const client = await pool.connect()
  try {
    const idCliente = Number.parseInt(req.body?.id_cliente, 10)
    if (!Number.isInteger(idCliente) || idCliente <= 0) {
      return res.status(400).json({ error: 'El cliente es obligatorio', campo: 'id_cliente' })
    }

    const { rows: clienteRows } = await pool.query(
      `SELECT u.id_usuario
         FROM usuario u
         JOIN rol r ON r.id_rol = u.id_rol
        WHERE u.id_usuario = $1 AND r.nombre = 'Cliente' AND u.estado = TRUE`,
      [idCliente]
    )
    if (clienteRows.length === 0) {
      return res.status(400).json({ error: 'El cliente no existe o no está activo', campo: 'id_cliente' })
    }

    const modalidad = String(req.body?.modalidad || '').trim()
    if (!['Contra entrega', 'Pago anticipado'].includes(modalidad)) {
      return res.status(400).json({ error: "Modalidad inválida. Usa: Contra entrega o Pago anticipado", campo: 'modalidad' })
    }

    // La fecha del pedido del panel siempre es la de hoy en Bogotá, calculada
    // en el servidor. Se ignora cualquier fecha enviada por el cliente.
    const fecha = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())

    const cantidades = normalizarItems(req.body?.items)
    const entregaInput = req.body?.entrega || {}
    const entregaBody = {
      nombre_entrega: String(entregaInput.nombre_entrega || entregaInput.nombre || '').trim(),
      telefono_entrega: String(entregaInput.telefono_entrega || entregaInput.telefono || '').trim(),
      departamento_codigo: String(entregaInput.departamento_codigo || entregaInput.departamento || '').trim(),
      municipio_codigo: String(entregaInput.municipio_codigo || entregaInput.municipio || '').trim(),
      barrio: entregaInput.barrio,
      direccion: entregaInput.direccion,
      metodo_envio: entregaInput.metodo_envio || 'Domicilio',
    }
    const metodoEnvio = normalizarEnvio(entregaBody)
    const entrega = validarEntrega(entregaBody, metodoEnvio)

    const abono = req.body?.abono_inicial || null
    const montoAbono = abono ? Number(abono.monto) : 0
    if (abono && (abono.monto !== undefined && abono.monto !== null && String(abono.monto).trim() !== '')) {
      if (!Number.isFinite(montoAbono) || montoAbono <= 0) {
        return res.status(400).json({ error: 'El abono inicial debe ser un monto positivo', campo: 'monto' })
      }
      if (montoAbono > 999999999) {
        return res.status(400).json({ error: 'El abono excede el máximo permitido (999999999)', campo: 'monto' })
      }
    }
    const montoAbonoFinal = (abono && montoAbono > 0) ? Math.round(montoAbono * 100) / 100 : 0
    const medioAbono = String(abono?.medio || '').trim()
    if (montoAbonoFinal > 0) {
      const mediosPermitidos = ['Nequi', 'Bancolombia', 'Efectivo', 'QR']
      if (!mediosPermitidos.includes(medioAbono)) {
        return res.status(400).json({ error: 'El medio del abono es obligatorio', campo: 'medio' })
      }
    }

    const clave = String(req.body?.clave_idempotencia || '').trim().slice(0, 80) || null
    if (clave && panelIdempotencia.has(clave)) {
      const idExistente = panelIdempotencia.get(clave)
      const existente = await obtenerPedidoPorId(idExistente)
      return res.status(200).json(existente)
    }

    const medioTexto = medioAbono || (modalidad === 'Contra entrega' ? 'Nequi' : 'Nequi')
    const metodoGuardado = modalidad === 'Contra entrega'
      ? (montoAbonoFinal > 0 ? `Contra entrega - Abono 50% - ${medioAbono || 'Nequi'}` : 'Contra entrega')
      : `Pago anticipado - ${medioAbono || 'Nequi'}`

    await client.query('BEGIN')

    const idPedido = await crearPedidoTransaccion(client, {
      idUsuario: idCliente,
      cantidades,
      metodoGuardado,
      metodoEnvio,
      entrega,
      fecha,
      estadoInicial: ESTADO_INICIAL,
      estadoPago: 'No aplica',
      origen: 'Mostrador',
    })

    if (montoAbonoFinal > 0) {
      const { rows: totalRows } = await client.query(
        'SELECT total::float8 AS total FROM pedido WHERE id_pedido = $1',
        [idPedido]
      )
      const totalPedido = Number(totalRows[0]?.total || 0)
      if (montoAbonoFinal > totalPedido) {
        await client.query('ROLLBACK')
        return res.status(400).json({ error: 'El abono no puede superar el total del pedido', campo: 'monto' })
      }
      const minimo = await montoMinimo(client)
      if (montoAbonoFinal < minimo) {
        await client.query('ROLLBACK')
        return res.status(400).json({ error: `El abono debe ser mayor o igual a ${minimo}`, campo: 'monto' })
      }
      await registrar(client, {
        idPedido,
        registradoPor: req.usuario.id,
        monto: montoAbonoFinal,
        metodo: medioAbono,
        observacion: String(abono?.observacion || '').trim().slice(0, 500) || null,
        referencia: String(abono?.referencia || '').trim().slice(0, 100) || null,
      })
    }

    await client.query('COMMIT')

    if (clave) panelIdempotencia.set(clave, idPedido)

    const pedido = await obtenerPedidoPorId(idPedido)
    res.status(201).json(pedido)
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if (error.status) {
      const detalle = error.campo ? { error: error.message, campo: error.campo } : { error: error.message }
      return res.status(error.status).json(detalle)
    }
    console.error('Error en POST /api/pedidos/panel:', error.message)
    res.status(500).json({ error: 'No se pudo crear el pedido' })
  } finally {
    client.release()
  }
})

// Endpoint retirado: los productos agregados a un pedido ya no modifican el
// pedido; ahora forman una venta adicional enlazada.
router.post('/:id/items', requierePrivilegio('Pedidos', 'Actualizar'), (req, res) => {
  res.status(410).json({ error: 'Usa POST /api/pedidos/:id/ventas-adicionales' })
})

// POST /:id/ventas-adicionales -> crea una VENTA ADICIONAL enlazada a un
// pedido Registrado (Pedidos:Actualizar). El pedido original NO cambia.
// Body: { items: [{ id_variante, cantidad }], pago?: 'ninguno' | 'aprobado',
//         metodo_pago?: string }
// venta no tiene columna de clave de idempotencia: el frontend bloquea el
// doble clic.
router.post('/:id/ventas-adicionales', requierePrivilegio('Pedidos', 'Actualizar'), async (req, res) => {
  const id = Number.parseInt(req.params.id, 10)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Identificador de pedido inválido' })
  }

  const client = await pool.connect()
  try {
    const cantidades = normalizarItems(req.body?.items)

    const modoPago = String(req.body?.pago ?? '').trim() || 'ninguno'
    if (!['ninguno', 'aprobado'].includes(modoPago)) {
      throw new ErrorHttp(400, 'El pago debe ser "ninguno" o "aprobado"', 'pago')
    }
    let metodoPago = null
    if (modoPago === 'aprobado') {
      metodoPago = String(req.body?.metodo_pago || '').trim()
      if (!METODOS_PAGO_PERSONAL.includes(metodoPago)) {
        throw new ErrorHttp(
          400,
          `El método de pago debe ser ${METODOS_PAGO_PERSONAL.join(', ')}`,
          'metodo_pago'
        )
      }
    }

    await client.query('BEGIN')

    const { rows } = await client.query(
      `SELECT p.id_pedido, p.estado, p.id_usuario, p.metodo_pago,
              TRIM(u.nombres || ' ' || u.apellidos) AS nombre_cliente
         FROM pedido p
         JOIN usuario u ON u.id_usuario = p.id_usuario
        WHERE p.id_pedido = $1
        FOR UPDATE OF p`,
      [id]
    )
    const pedido = rows[0]
    if (!pedido) throw new ErrorHttp(404, 'Pedido no encontrado')
    if (pedido.estado !== ESTADO_INICIAL) {
      throw new ErrorHttp(409, 'Solo se pueden agregar productos a pedidos en estado Registrado')
    }

    const { ids, variantes } = await bloquearVariantesPedido(client, cantidades)
    const venta = await crearVentaAdicionalTransaccion(client, {
      pedido,
      cantidades,
      ids,
      variantes,
      idVendedor: req.usuario.id,
    })

    if (modoPago === 'aprobado') {
      await registrar(client, {
        idPedido: id,
        idVenta: venta.id_venta,
        registradoPor: req.usuario.id,
        monto: venta.total,
        metodo: metodoPago,
        observacion: 'Pago de venta adicional',
        claveIdempotencia: `venta-adicional:${venta.id_venta}`,
      })
    }

    await client.query('COMMIT')

    const actualizado = await obtenerPedidoPorId(id)
    const adicional = (actualizado?.ventas_adicionales || []).find(
      (v) => v.id_venta === venta.id_venta
    )
    res.status(201).json({
      venta: {
        id_venta: venta.id_venta,
        codigo: adicional?.codigo ?? `V-${String(venta.id_venta).padStart(5, '0')}`,
        subtotal: adicional?.subtotal ?? venta.subtotal,
        iva_porcentaje: adicional?.iva_porcentaje ?? venta.iva_porcentaje,
        valor_iva: adicional?.valor_iva ?? venta.valor_iva,
        costo_envio: null,
        total: adicional?.total ?? venta.total,
        estado_pago: adicional?.estado_pago ?? (modoPago === 'aprobado' ? 'Pagada' : 'Pendiente'),
        items: adicional?.items ?? [],
      },
      pedido: actualizado,
    })
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if (error.status) {
      const detalle = error.campo ? { error: error.message, campo: error.campo } : { error: error.message }
      return res.status(error.status).json(detalle)
    }
    console.error('Error en POST /api/pedidos/:id/ventas-adicionales:', error.message)
    res.status(500).json({ error: 'No se pudo crear la venta adicional' })
  } finally {
    client.release()
  }
})


export default router
