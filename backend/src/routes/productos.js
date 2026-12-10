import { Router } from 'express'
import { pool } from '../config/db.js'
import { expresionesImagenProducto, incluirImagenesProducto } from '../utils/imagenesProducto.js'
import {
  existeTablaPrendaVirtual, olvidarTablaPrendaVirtual, esErrorTablaInexistente, sqlPrendaVirtualCatalogo,
} from '../services/prendasVirtuales.js'

const router = Router()

// Registro del fallo de la consulta con prenda_virtual (I1). Se escribe el
// primero y luego, como mucho, uno por minuto con las repeticiones omitidas,
// para no inundar los logs si el fallo persiste en cada petición.
const INTERVALO_LOG_PRENDA_MS = 60_000
let ultimoLogPrenda = 0
let fallosOmitidosPrenda = 0
const registrarFalloPrendaVirtual = (error) => {
  const ahora = Date.now()
  if (ultimoLogPrenda && ahora - ultimoLogPrenda < INTERVALO_LOG_PRENDA_MS) {
    fallosOmitidosPrenda += 1
    return
  }
  const repeticiones = fallosOmitidosPrenda ? ` (+${fallosOmitidosPrenda} fallos más desde el último aviso)` : ''
  console.error(
    `[productos] Falló la consulta con prenda_virtual; se responde el catálogo sin MI VESTIDOR${repeticiones}:`,
    error?.code ?? 'sin código', error?.message
  )
  ultimoLogPrenda = ahora
  fallosOmitidosPrenda = 0
}

/** Solo para pruebas. */
export const reiniciarRegistroFallosPrenda = () => {
  ultimoLogPrenda = 0
  fallosOmitidosPrenda = 0
}

// GET /api/productos
// Filtros opcionales: ?genero=mujer&categoria=Tenis&talla=36&color=Negro
router.get('/', async (req, res) => {
  try {
    const { genero, categoria, talla, color } = req.query
    const condiciones = ['p.estado = TRUE']
    const valores = []

    const agregar = (sql, valor) => {
      valores.push(valor)
      condiciones.push(sql.replace('?', `$${valores.length}`))
    }

    if (genero) agregar("(p.genero = ? OR p.genero = 'unisex')", genero)
    if (categoria) agregar('LOWER(c.nombre) = LOWER(?)', categoria)
    if (talla) agregar('t.nombre = ?', talla)
    if (color) agregar('LOWER(co.nombre) = LOWER(?)', color)

    // Regla de género por categoría: no se muestran productos cuyo género no
    // esté permitido por su categoría (p. ej. una sudadera con género mujer),
    // aunque existan en la base de datos. "unisex" solo se muestra en
    // categorías que permiten hombre y mujer. Categorías sin géneros definidos
    // o productos sin género no se filtran (compatibilidad).
    condiciones.push(`(
      c.generos IS NULL OR array_length(c.generos, 1) IS NULL
      OR p.genero IS NULL
      OR p.genero = ANY(c.generos)
      OR (p.genero = 'unisex' AND 'hombre' = ANY(c.generos) AND 'mujer' = ANY(c.generos))
    )`)

    // MI VESTIDOR (etapa 3): resumen de la prenda virtual de la variante
    // (prenda_virtual, o null). Compatible con bases de datos sin la tabla.
    const consultar = async (conPrendaVirtual) => {
      const prenda = sqlPrendaVirtualCatalogo(conPrendaVirtual)
      return pool.query(
        `SELECT v.id_variante, p.id_producto, p.nombre, p.precio::float8 AS precio,
                p.genero, c.nombre AS categoria, t.nombre AS talla,
                co.nombre AS color, co.codigo_hex, v.stock,
                v.imagen AS imagen_variante,
                ${await expresionesImagenProducto(pool)},
                ${prenda.columna}
         FROM producto_variante v
         JOIN producto p ON p.id_producto = v.id_producto
         LEFT JOIN categoria c ON c.id_categoria = p.id_categoria
         LEFT JOIN talla t ON t.id_talla = v.id_talla
         LEFT JOIN color co ON co.id_color = v.id_color
         ${prenda.join}
         WHERE ${condiciones.join(' AND ')}
         ORDER BY p.id_producto`,
        valores
      )
    }

    // I1: MI VESTIDOR nunca debe tumbar el catálogo. Si la consulta con
    // prenda_virtual falla por CUALQUIER motivo (tabla borrada, permisos
    // 42501, JOIN…), se registra el error original y se responde con la
    // consulta de siempre, sin prendas virtuales. Solo un 42P01 (la tabla ya
    // no existe) cambia la detección; cualquier otro error se reintenta en la
    // siguiente petición, así que no se oculta ni pasa por «tabla ausente».
    // Si la consulta de siempre también falla, el error llega al 500 de abajo.
    let resultado
    if (await existeTablaPrendaVirtual(pool)) {
      try {
        resultado = await consultar(true)
      } catch (error) {
        if (esErrorTablaInexistente(error)) olvidarTablaPrendaVirtual()
        registrarFalloPrendaVirtual(error)
        resultado = await consultar(false)
      }
    } else {
      resultado = await consultar(false)
    }
    const { rows } = resultado

    res.json(rows.map((row) => incluirImagenesProducto(row, row.imagen_variante)))
  } catch (error) {
    console.error('Error en /api/productos:', error.message)
    res.status(500).json({ error: 'No se pudieron cargar los productos' })
  }
})

export default router
