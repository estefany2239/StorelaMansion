import { pool } from '../config/db.js'
import { ErrorHttp } from './estadosPedido.js'

// Tarifas de envío por zona del Valle de Aburrá
// (sql/2026-11-28_tarifas_envio.sql).
//
// calcularEnvio devuelve:
//   { tipo: 'domicilio', zona, valor, gratis }      municipio con zona activa
//   { tipo: 'transportadora', zona: null, valor: 0 } cualquier otro lugar:
//                                                   se cotiza al confirmar
//
// Es la ÚNICA fuente del costo: el checkout la consulta para mostrarlo y la
// creación de pedidos la vuelve a ejecutar dentro de su transacción (db),
// sin confiar en ningún valor enviado por el cliente.

// Minúsculas, sin tildes ni diéresis y con espacios colapsados:
// "MEDELLÍN" -> "medellin", "Itagüí" -> "itagui".
export const normalizarTexto = (valor) =>
  String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

const TRANSPORTADORA = Object.freeze({
  tipo: 'transportadora',
  zona: null,
  valor: 0,
  gratis: false,
})

// 42P01: tabla inexistente; 42703: columna inexistente (SQL sin aplicar).
const ERRORES_ESQUEMA = new Set(['42P01', '42703'])

export const calcularEnvio = async ({ departamento, ciudad, subtotal, db = pool } = {}) => {
  const departamentoNormalizado = normalizarTexto(departamento)
  const ciudadNormalizada = normalizarTexto(ciudad)

  if (!departamentoNormalizado || !ciudadNormalizada) {
    return { ...TRANSPORTADORA }
  }

  let fila
  try {
    const { rows } = await db.query(
      `SELECT z.nombre,
              z.valor::float8 AS valor,
              (SELECT c.envio_gratis_desde::float8
                 FROM configuracion_negocio c
                WHERE c.id_configuracion = 1) AS envio_gratis_desde
         FROM municipio_zona_envio m
         JOIN zona_envio z ON z.id_zona_envio = m.id_zona_envio
        WHERE m.departamento_normalizado = $1
          AND m.municipio_normalizado = $2
          AND z.activo = TRUE
        LIMIT 1`,
      [departamentoNormalizado, ciudadNormalizada]
    )
    fila = rows[0]
  } catch (error) {
    if (ERRORES_ESQUEMA.has(error.code)) {
      console.error('Tarifas de envío sin configurar (falta sql/2026-11-28_tarifas_envio.sql):', error.message)
      throw new ErrorHttp(503, 'Las tarifas de envío no están disponibles en este momento')
    }
    throw error
  }

  if (!fila) {
    return { ...TRANSPORTADORA }
  }

  const umbral = fila.envio_gratis_desde
  const montoSubtotal = Number(subtotal)
  const gratis =
    umbral !== null &&
    umbral !== undefined &&
    Number.isFinite(Number(umbral)) &&
    Number.isFinite(montoSubtotal) &&
    montoSubtotal >= Number(umbral)

  return {
    tipo: 'domicilio',
    zona: fila.nombre,
    valor: gratis ? 0 : Number(fila.valor),
    gratis,
  }
}

// Costo que se persiste en pedido.costo_envio / costo_envio_pendiente según
// el método elegido (ya validado por código DANE en validarEntrega):
//   Recoger en tienda           -> 0, definido
//   Domicilio con zona activa   -> tarifa de la zona (o 0 si es gratis)
//   Transportadora              -> pendiente: el admin lo cotiza después
//                                  (PATCH /api/domicilios/:id/costo-envio)
//   Domicilio sin zona activa   -> pendiente (zona desactivada)
export const costoEnvioPedido = async (db, { metodoEnvio, departamento, municipio, subtotal }) => {
  if (metodoEnvio === 'Recoger en tienda') {
    return { costo: 0, pendiente: false, envio: null }
  }

  const envio = await calcularEnvio({ departamento, ciudad: municipio, subtotal, db })

  if (metodoEnvio === 'Domicilio' && envio.tipo === 'domicilio') {
    return { costo: envio.valor, pendiente: false, envio }
  }

  return { costo: 0, pendiente: true, envio }
}
