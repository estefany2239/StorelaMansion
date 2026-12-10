// MI VESTIDOR — administración de prendas virtuales (etapa 3, T4).
//
//   GET    /api/admin/prendas-virtuales/producto/:idProducto   Productos:Consultar
//   PUT    /api/admin/prendas-virtuales/producto/:idProducto   crear: Productos:Crear o Productos:Actualizar
//                                                               reemplazar: Productos:Actualizar
//          cuerpo: { color, tipo, texturaUrl, anclajes, preparacion }
//          crea o reemplaza la prenda del producto en ese color (version + 1).
//          Al crear se guarda creado_por (actualizado_por = NULL); al reemplazar
//          se conserva creado_por y se guarda actualizado_por.
//   DELETE /api/admin/prendas-virtuales/:id                    Productos:Actualizar o Productos:Eliminar
//
// Solo se guardan prendas que superan las validaciones automáticas (D2). El
// SERVIDOR es la autoridad (I3): ignora `decision` y `geometria` del cliente
// y repite todo lo que se puede comprobar sin la foto: producto y color
// reales, tipo ↔ categoría, URL de la textura, esquema de los anclajes y,
// con las reglas del frontend (services/revalidacionPrenda.js), coherencia
// de los puntos, manga corta y deformación de la malla. Respuestas:
//   422 «prenda-no-valida» (con motivos) · 503 «validacion-no-disponible»
//   (no se pudieron cargar las reglas) · 503 «tabla-no-disponible».
// Ninguna de ellas escribe nada.

import { Router } from 'express'
import { pool } from '../config/db.js'
import {
  verificarToken, bloquearCambioPendiente, requierePrivilegio, requierePrivilegioAlguno, obtenerPermisos,
} from '../middlewares/auth.js'
import {
  TIPOS_PRENDA, existeTablaPrendaVirtual, olvidarTablaPrendaVirtual, esErrorTablaInexistente,
  normalizarTexto, validarAnclajes, validarTexturaUrl, validarPreparacion, construirInforme, filaParaPanel,
} from '../services/prendasVirtuales.js'
import { revalidarPrenda } from '../services/revalidacionPrenda.js'

const router = Router()
router.use(verificarToken, bloquearCambioPendiente)

const SIN_TABLA = {
  error: 'MI VESTIDOR todavía no está activado en la base de datos (falta la migración prenda_virtual).',
  codigo: 'tabla-no-disponible',
}

const PERMISO_REEMPLAZAR = 'Productos:Actualizar'

// INSERT de una prenda. $9 = usuario de la sesión: creado_por al crear;
// al reemplazar, creado_por NO se toca y $9 va a actualizado_por.
export const sqlRegistrarPrenda = (puedeReemplazar) => `
  INSERT INTO prenda_virtual
    (id_producto, id_color, tipo, textura_url, anclajes, version_preparacion, sha256_foto, informe, creado_por)
  VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9)
  ON CONFLICT (id_producto, id_color) ${puedeReemplazar ? `DO UPDATE SET
    tipo = EXCLUDED.tipo,
    textura_url = EXCLUDED.textura_url,
    anclajes = EXCLUDED.anclajes,
    version_preparacion = EXCLUDED.version_preparacion,
    sha256_foto = EXCLUDED.sha256_foto,
    informe = EXCLUDED.informe,
    activa = TRUE,
    version = prenda_virtual.version + 1,
    actualizado_por = EXCLUDED.creado_por,
    fecha_actualizacion = NOW()` : 'DO NOTHING'}
  RETURNING id_prenda_virtual, id_producto, id_color, tipo, textura_url, version, version_preparacion,
            sha256_foto, informe, activa, creado_por, actualizado_por, fecha_actualizacion, (xmax = 0) AS creada`

const ESPERA_BLOQUEO = '5s'

const VALIDACION_NO_DISPONIBLE = {
  error: 'MI VESTIDOR no puede validar la prenda en el servidor en este momento. No se registró nada; inténtalo más tarde.',
  codigo: 'validacion-no-disponible',
}

// I7: errores de integridad y de concurrencia → 409 comprensible, sin
// detalles internos de PostgreSQL. Solo estos códigos; el resto sigue su
// camino (503 sin tabla, 500 genérico).
const RESPUESTA_REFERENCIA = {
  producto: { error: 'El producto se eliminó mientras se registraba la prenda virtual. No se registró nada.', codigo: 'producto-no-disponible' },
  color: { error: 'El color se eliminó mientras se registraba la prenda virtual. No se registró nada.', codigo: 'color-no-disponible', campo: 'color' },
  usuario: { error: 'Tu usuario ya no está disponible. No se registró nada; vuelve a iniciar sesión.', codigo: 'usuario-no-disponible' },
  otra: { error: 'Un dato relacionado con la prenda virtual ya no existe. No se registró nada.', codigo: 'referencia-no-disponible' },
}
// Nombre de la clave foránea (por defecto en PostgreSQL: tabla_columna_fkey)
// → qué dato falta. Con otros nombres se usa el mensaje genérico.
const REFERENCIA_POR_RESTRICCION = {
  prenda_virtual_id_producto_fkey: 'producto',
  prenda_virtual_id_color_fkey: 'color',
  prenda_virtual_creado_por_fkey: 'usuario',
  prenda_virtual_actualizado_por_fkey: 'usuario',
}
export const respuestaConflicto = (error) => {
  if (error?.code === '23503') {
    return RESPUESTA_REFERENCIA[REFERENCIA_POR_RESTRICCION[error.constraint] ?? 'otra']
  }
  if (error?.code === '55P03' || error?.code === '40P01') {
    return { error: 'Otra operación está modificando este producto en este momento. No se registró nada; vuelve a intentarlo.', codigo: 'operacion-concurrente' }
  }
  return null
}

const leerId = (valor) => {
  const n = Number(valor)
  return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : null
}

const responderError = (res, error, mensaje) => {
  if (esErrorTablaInexistente(error)) {
    olvidarTablaPrendaVirtual()
    return res.status(503).json(SIN_TABLA)
  }
  console.error(`[prendas-virtuales] ${mensaje}:`, error.message)
  return res.status(500).json({ error: mensaje })
}

const SELECT_PRENDAS = `
  SELECT pv.id_prenda_virtual, pv.id_producto, pv.id_color, co.nombre AS color, pv.tipo,
         pv.textura_url, pv.version, pv.version_preparacion, pv.sha256_foto, pv.informe,
         pv.activa, pv.creado_por, pv.actualizado_por, pv.fecha_actualizacion
    FROM prenda_virtual pv
    JOIN color co ON co.id_color = pv.id_color`

router.get('/producto/:idProducto', requierePrivilegio('Productos', 'Consultar'), async (req, res) => {
  const idProducto = leerId(req.params.idProducto)
  if (!idProducto) return res.status(400).json({ error: 'Producto no válido.' })
  try {
    if (!(await existeTablaPrendaVirtual(pool))) {
      return res.json({ tablaDisponible: false, prendas: [] })
    }
    const { rows } = await pool.query(`${SELECT_PRENDAS} WHERE pv.id_producto = $1 ORDER BY co.nombre`, [idProducto])
    return res.json({ tablaDisponible: true, prendas: rows.map(filaParaPanel) })
  } catch (error) {
    if (esErrorTablaInexistente(error)) {
      olvidarTablaPrendaVirtual()
      return res.json({ tablaDisponible: false, prendas: [] })
    }
    return responderError(res, error, 'No se pudieron cargar las prendas virtuales')
  }
})

router.put(
  '/producto/:idProducto',
  requierePrivilegioAlguno('Productos:Crear', 'Productos:Actualizar'),
  async (req, res) => {
    const idProducto = leerId(req.params.idProducto)
    if (!idProducto) return res.status(400).json({ error: 'Producto no válido.' })
    const cuerpo = req.body
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
      return res.status(400).json({ error: 'El cuerpo debe ser un objeto.' })
    }
    const { color, tipo, texturaUrl, anclajes, preparacion } = cuerpo
    if (typeof color !== 'string' || !color.trim() || color.length > 60) {
      return res.status(400).json({ error: 'Falta el color de la prenda.', campo: 'color' })
    }
    const definicionTipo = Object.prototype.hasOwnProperty.call(TIPOS_PRENDA, tipo) ? TIPOS_PRENDA[tipo] : null
    if (!definicionTipo) return res.status(400).json({ error: 'Tipo de prenda no compatible con MI VESTIDOR.', campo: 'tipo' })
    const textura = validarTexturaUrl(texturaUrl)
    if (textura.error) {
      return res.status(textura.estado ?? 400).json({ error: textura.error, campo: 'texturaUrl', ...(textura.codigo && { codigo: textura.codigo }) })
    }
    const esquema = validarAnclajes(anclajes)
    if (esquema.error) return res.status(400).json({ error: `Anclajes no válidos: ${esquema.error}`, campo: 'anclajes' })
    const prep = validarPreparacion(preparacion)
    if (prep.error) return res.status(400).json({ error: prep.error, campo: 'preparacion' })

    let puedeReemplazar
    try {
      if (!(await existeTablaPrendaVirtual(pool))) return res.status(503).json(SIN_TABLA)
      // I4: el permiso se lee ANTES de abrir la transacción (no la alarga).
      puedeReemplazar = (await obtenerPermisos(req.usuario.id)).includes(PERMISO_REEMPLAZAR)
    } catch (error) {
      return responderError(res, error, 'No se pudo registrar la prenda virtual')
    }

    // I3: revalidación geométrica en el servidor, ANTES de la transacción de
    // I7 (no se retiene ningún bloqueo durante el cálculo). Si falla o no se
    // puede hacer, no se abre la transacción ni se escribe nada.
    const revalidacion = await revalidarPrenda(esquema.anclajes, { tipoPrenda: tipo, versionPreparacion: prep.version })
    if (!revalidacion.disponible) {
      console.error('[prendas-virtuales] Revalidación no disponible:', revalidacion.causa)
      return res.status(503).json(VALIDACION_NO_DISPONIBLE)
    }
    if (!revalidacion.valida) {
      return res.status(422).json({
        error: 'La prenda no supera las validaciones del servidor. No se registró nada.',
        codigo: 'prenda-no-valida',
        campo: 'anclajes',
        motivos: revalidacion.motivos.map(({ codigo, mensaje }) => ({ codigo, mensaje })),
      })
    }
    const informe = construirInforme(prep, revalidacion)
    if (informe.error) return res.status(400).json({ error: informe.error, campo: 'preparacion' })

    // I7: validación y escritura en UNA transacción (READ COMMITTED). Se
    // bloquean con FOR KEY SHARE solo las dos filas de las que depende la
    // prenda (el producto y el color elegido): mientras dure, nadie puede
    // BORRARLAS (ni cambiar su clave), pero sí editarlas, y no se bloquea
    // ninguna tabla. Es el mismo bloqueo que toma la clave foránea al insertar,
    // tomado antes. Así lo validado sigue siendo cierto al escribir.
    // La concurrencia sobre la MISMA prenda la resuelve el índice único con
    // ON CONFLICT (I4): una sola fila, nunca un reemplazo sin permiso.
    let db
    try {
      db = await pool.connect()
    } catch (error) {
      return responderError(res, error, 'No se pudo registrar la prenda virtual')
    }
    let abierta = false
    const terminar = async (estado, cuerpo) => {
      if (abierta) {
        await db.query('ROLLBACK') // si falla, el catch la reintenta y descarta la conexión
        abierta = false
      }
      return res.status(estado).json(cuerpo)
    }
    try {
      await db.query('BEGIN')
      abierta = true
      // Una operación concurrente que retenga estas filas no deja la
      // petición colgada: tras 5 s falla con 55P03 (→ 409 reintentable).
      await db.query(`SET LOCAL lock_timeout = '${ESPERA_BLOQUEO}'`)

      // Producto real y su categoría (fila bloqueada contra borrado).
      const producto = await db.query(
        `SELECT p.id_producto, c.nombre AS categoria
           FROM producto p LEFT JOIN categoria c ON c.id_categoria = p.id_categoria
          WHERE p.id_producto = $1
            FOR KEY SHARE OF p`,
        [idProducto],
      )
      if (!producto.rows.length) return await terminar(404, { error: 'El producto no existe.' })
      if (normalizarTexto(producto.rows[0].categoria) !== definicionTipo.categoria) {
        return await terminar(400, { error: 'La categoría del producto no corresponde a este tipo de prenda.', campo: 'tipo' })
      }

      // El color debe ser uno de los colores de las variantes del producto.
      // I5: orden determinista y SIN elegir al azar: si el producto tiene
      // varios id_color con el mismo nombre normalizado (mayúsculas, espacios,
      // tildes), no se sabe a cuál corresponde la foto → 409, sin escribir.
      const colores = await db.query(
        `SELECT DISTINCT co.id_color, co.nombre
           FROM producto_variante v JOIN color co ON co.id_color = v.id_color
          WHERE v.id_producto = $1
          ORDER BY co.id_color`,
        [idProducto],
      )
      const claveColor = normalizarTexto(color)
      const coincidencias = colores.rows.filter((fila) => normalizarTexto(fila.nombre) === claveColor)
      if (!coincidencias.length) {
        return await terminar(400, { error: `El producto no tiene variantes de color «${color.trim()}».`, campo: 'color' })
      }
      if (coincidencias.length > 1) {
        return await terminar(409, {
          error: `MI VESTIDOR: el producto tiene ${coincidencias.length} colores equivalentes a «${color.trim()}» ` +
            `(${coincidencias.map((f) => `«${f.nombre}»`).join(', ')}) y no se puede saber a cuál corresponde la foto. ` +
            'Unifica esos colores en el producto y vuelve a intentarlo; no se registró nada.',
          codigo: 'color-ambiguo',
          campo: 'color',
          colores: coincidencias.map((f) => ({ id_color: f.id_color, nombre: f.nombre })),
        })
      }
      const encontrado = coincidencias[0]

      // El color elegido, bloqueado contra borrado. Si desapareció entre la
      // consulta anterior y esta, no se escribe nada.
      const colorBloqueado = await db.query('SELECT id_color FROM color WHERE id_color = $1 FOR KEY SHARE', [encontrado.id_color])
      if (!colorBloqueado.rows.length) return await terminar(409, RESPUESTA_REFERENCIA.color)

      // I4: crear admite Productos:Crear o Productos:Actualizar (ya lo exigió
      // el middleware); REEMPLAZAR exige Productos:Actualizar. Se decide en la
      // misma sentencia del INSERT, sin «consultar y luego escribir»:
      //  · con Actualizar → ON CONFLICT DO UPDATE (crea o reemplaza);
      //  · sin Actualizar → ON CONFLICT DO NOTHING: si la fila ya existe (o
      //    la crea otra petición a la vez), PostgreSQL no la toca y no
      //    devuelve nada → 403. Nunca puede reemplazar.
      const { rows } = await db.query(
        sqlRegistrarPrenda(puedeReemplazar),
        [idProducto, encontrado.id_color, tipo, textura.url, JSON.stringify(revalidacion.anclajes), prep.version,
          prep.sha256, JSON.stringify(informe.informe), req.usuario.id],
      )
      if (!rows.length) {
        return await terminar(403, {
          error: `MI VESTIDOR: ${encontrado.nombre} ya tiene una prenda virtual registrada; reemplazarla requiere el permiso ${PERMISO_REEMPLAZAR}.`,
          codigo: 'FORBIDDEN',
          permisoRequerido: PERMISO_REEMPLAZAR,
        })
      }
      await db.query('COMMIT')
      abierta = false
      const fila = rows[0]
      return res.status(fila.creada ? 201 : 200).json(filaParaPanel({ ...fila, color: encontrado.nombre }))
    } catch (error) {
      let conexionRota = false
      if (abierta) {
        abierta = false
        await db.query('ROLLBACK').catch(() => { conexionRota = true })
      }
      db.release(conexionRota || undefined)
      db = null
      const conflicto = respuestaConflicto(error)
      if (conflicto) return res.status(409).json(conflicto)
      return responderError(res, error, 'No se pudo registrar la prenda virtual')
    } finally {
      db?.release()
    }
  },
)

router.delete(
  '/:id',
  requierePrivilegioAlguno('Productos:Actualizar', 'Productos:Eliminar'),
  async (req, res) => {
    const id = leerId(req.params.id)
    if (!id) return res.status(400).json({ error: 'Prenda virtual no válida.' })
    try {
      if (!(await existeTablaPrendaVirtual(pool))) return res.status(503).json(SIN_TABLA)
      const { rows } = await pool.query(
        'DELETE FROM prenda_virtual WHERE id_prenda_virtual = $1 RETURNING id_prenda_virtual, id_producto, textura_url',
        [id],
      )
      if (!rows.length) return res.status(404).json({ error: 'La prenda virtual no existe.' })
      // La textura queda en Cloudinary (el backend no borra recursos allí).
      return res.json({ eliminada: true, id: rows[0].id_prenda_virtual, id_producto: rows[0].id_producto, textura: rows[0].textura_url })
    } catch (error) {
      return responderError(res, error, 'No se pudo eliminar la prenda virtual')
    }
  },
)

export default router
