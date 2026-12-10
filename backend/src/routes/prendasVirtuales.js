// MI VESTIDOR — ruta PÚBLICA de prendas virtuales (etapa 3, T4).
//
//   GET /api/prendas-virtuales/:id/anclajes[?v=version]
//
// Devuelve el JSON de anclajes de una prenda virtual ACTIVA de un producto
// ACTIVO. Es lo que descarga el probador (capaCamiseta.js hace
// fetch(prenda.anclajes)) solo cuando el cliente abre la cámara; el catálogo
// solo lleva el resumen (id, tipo, textura, versión). Registrada en
// middlewares/rutasPublicas.js. No expone nada más que los anclajes (ni la
// huella de la foto ni quién la registró).

import { Router } from 'express'
import { pool } from '../config/db.js'
import { existeTablaPrendaVirtual, olvidarTablaPrendaVirtual, esErrorTablaInexistente } from '../services/prendasVirtuales.js'

const router = Router()

router.get('/:id/anclajes', async (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) {
    return res.status(400).json({ error: 'Prenda virtual no válida.' })
  }
  try {
    if (!(await existeTablaPrendaVirtual(pool))) return res.status(404).json({ error: 'Prenda virtual no encontrada.' })
    const { rows } = await pool.query(
      `SELECT pv.anclajes, pv.version
         FROM prenda_virtual pv
         JOIN producto p ON p.id_producto = pv.id_producto
        WHERE pv.id_prenda_virtual = $1 AND pv.activa = TRUE AND p.estado = TRUE`,
      [id],
    )
    if (!rows.length) return res.status(404).json({ error: 'Prenda virtual no encontrada.' })
    // La URL lleva la versión (?v=): una versión nueva es otra URL, así que
    // se puede guardar en caché unos minutos sin servir anclajes antiguos.
    res.set('Cache-Control', 'public, max-age=300')
    res.set('ETag', `"pv-${id}-${rows[0].version}"`)
    return res.json(rows[0].anclajes)
  } catch (error) {
    if (esErrorTablaInexistente(error)) {
      olvidarTablaPrendaVirtual()
      return res.status(404).json({ error: 'Prenda virtual no encontrada.' })
    }
    console.error('[prendas-virtuales] Error al leer anclajes:', error.message)
    return res.status(500).json({ error: 'No se pudieron cargar los anclajes de la prenda.' })
  }
})

export default router
