// Detecta columnas de galería opcionales sin asumir que la migración ya corrió.
let columnasProductoImagenPromise

export const columnasProductoImagen = async (db) => {
  if (!columnasProductoImagenPromise) {
    columnasProductoImagenPromise = db.query(
      `SELECT column_name
         FROM information_schema.columns
        WHERE table_schema = ANY(current_schemas(false))
          AND table_name = 'producto'
          AND column_name IN ('imagen', 'imagenes')`
    ).then(({ rows }) => new Set(rows.map((row) => row.column_name)))
      .catch((error) => {
        columnasProductoImagenPromise = null
        throw error
      })
  }
  return columnasProductoImagenPromise
}

export const normalizarImagenes = (imagenes, imagenFallback = '') => {
  let lista = imagenes
  if (typeof lista === 'string') {
    try { lista = JSON.parse(lista) } catch { lista = [] }
  }
  const resultado = []
  const vistos = new Set()
  if (Array.isArray(lista)) {
    for (const valor of lista) {
      if (typeof valor !== 'string') continue
      const limpio = valor.trim()
      if (!limpio || vistos.has(limpio)) continue
      vistos.add(limpio)
      resultado.push(limpio)
      if (resultado.length === 6) break
    }
  }
  if (resultado.length) return resultado
  const fallback = typeof imagenFallback === 'string' ? imagenFallback.trim() : ''
  return fallback ? [fallback] : []
}

export const leerImagenes = (body = {}) => {
  const imagenes = Array.isArray(body.imagenes)
    ? normalizarImagenes(body.imagenes)
    : normalizarImagenes([], body.imagen)
  return { imagenes, imagen: imagenes[0] || '' }
}

export const expresionesImagenProducto = async (db, alias = 'p') => {
  const columnas = await columnasProductoImagen(db)
  return [
    columnas.has('imagen') ? `${alias}.imagen AS imagen_producto` : `NULL::text AS imagen_producto`,
    columnas.has('imagenes') ? `${alias}.imagenes AS imagenes_producto` : `'[]'::jsonb AS imagenes_producto`,
  ].join(', ')
}

export const guardarImagenesProducto = async (db, idProducto, imagenes) => {
  const columnas = await columnasProductoImagen(db)
  const sets = []
  const valores = []
  if (columnas.has('imagen')) {
    valores.push(imagenes[0] || '')
    sets.push(`imagen = $${valores.length}`)
  }
  if (columnas.has('imagenes')) {
    valores.push(JSON.stringify(imagenes))
    sets.push(`imagenes = $${valores.length}::jsonb`)
  }
  if (!sets.length) return
  valores.push(idProducto)
  await db.query(`UPDATE producto SET ${sets.join(', ')} WHERE id_producto = $${valores.length}`, valores)
}

export const incluirImagenesProducto = (fila, imagenFallback = '') => {
  const principal = fila.imagen_producto || imagenFallback
  const imagenes = normalizarImagenes(fila.imagenes_producto, principal)
  return { ...fila, imagen: imagenes[0] || '', imagenes }
}
