// Detecta columnas de galería opcionales sin asumir que la migración ya corrió.
let columnasProductoImagenPromise
let consultaColumnasEnCurso
let ultimaConsultaColumnas = 0
const INTERVALO_REINTENTO_COLUMNAS_MS = 30_000
const COLUMNAS_GALERIA_ESPERADAS = ['imagenes', 'imagenes_por_color']

const consultarColumnasProductoImagen = (db) => {
  if (consultaColumnasEnCurso) return consultaColumnasEnCurso

  ultimaConsultaColumnas = Date.now()
  consultaColumnasEnCurso = db.query(
    `SELECT column_name
       FROM information_schema.columns
      WHERE table_schema = ANY(current_schemas(false))
        AND table_name = 'producto'
        AND column_name IN ('imagen', 'imagenes', 'imagenes_por_color')`
  ).then(({ rows }) => {
    const columnas = new Set(rows.map((row) => row.column_name))
    columnasProductoImagenPromise = Promise.resolve(columnas)
    return columnas
  }).finally(() => {
    consultaColumnasEnCurso = null
  })

  return consultaColumnasEnCurso
}

export const columnasProductoImagen = async (db) => {
  if (!columnasProductoImagenPromise) return consultarColumnasProductoImagen(db)

  const columnas = await columnasProductoImagenPromise
  const faltaColumnaEsperada = COLUMNAS_GALERIA_ESPERADAS.some((nombre) => !columnas.has(nombre))
  if (!faltaColumnaEsperada) return columnas

  if (consultaColumnasEnCurso) return consultaColumnasEnCurso
  if (Date.now() - ultimaConsultaColumnas < INTERVALO_REINTENTO_COLUMNAS_MS) return columnas

  return consultarColumnasProductoImagen(db)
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

const claveColor = (valor) => String(valor || '')
  .trim()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()

export const normalizarImagenesPorColor = (fuente, coloresPermitidos) => {
  let objeto = fuente
  if (typeof objeto === 'string') {
    try { objeto = JSON.parse(objeto) } catch { objeto = {} }
  }
  if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) return {}

  const permitidos = Array.isArray(coloresPermitidos)
    ? new Map(coloresPermitidos
      .filter((color) => typeof color === 'string' && color.trim())
      .map((color) => [claveColor(color), color.trim()]))
    : null
  const acumuladas = new Map()

  for (const [nombreColor, fotos] of Object.entries(objeto)) {
    const nombreLimpio = typeof nombreColor === 'string' ? nombreColor.trim() : ''
    const clave = claveColor(nombreLimpio)
    if (!nombreLimpio || !clave) continue
    if (permitidos && !permitidos.has(clave)) continue
    const nombreCanonico = permitidos?.get(clave) || nombreLimpio
    const lista = Array.isArray(fotos) ? fotos : []
    const previas = acumuladas.get(nombreCanonico) || []
    const vistos = new Set(previas)
    for (const foto of lista) {
      if (previas.length >= 6) break
      if (typeof foto !== 'string') continue
      const limpio = foto.trim()
      if (!limpio || vistos.has(limpio)) continue
      vistos.add(limpio)
      previas.push(limpio)
      if (previas.length >= 6) break
    }
    if (previas.length) acumuladas.set(nombreCanonico, previas)
  }

  return Object.fromEntries(acumuladas)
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
    columnas.has('imagenes_por_color')
      ? `${alias}.imagenes_por_color AS imagenes_por_color_producto`
      : `'{}'::jsonb AS imagenes_por_color_producto`,
  ].join(', ')
}

export const guardarImagenesProducto = async (db, idProducto, imagenes, imagenesPorColor) => {
  const columnas = await columnasProductoImagen(db)
  const sets = []
  const valores = []
  const tieneFotosGenerales = Array.isArray(imagenes) && imagenes.some((foto) => typeof foto === 'string' && foto.trim())
  const tieneFotosPorColor = imagenesPorColor && typeof imagenesPorColor === 'object' &&
    Object.values(imagenesPorColor).some((fotos) => Array.isArray(fotos) && fotos.some((foto) => typeof foto === 'string' && foto.trim()))

  if (!columnas.has('imagenes') && tieneFotosGenerales) {
    console.warn(`[productos] La columna imagenes no existe; no se guardó la galería general del producto ${idProducto}.`)
  }
  if (!columnas.has('imagenes_por_color') && tieneFotosPorColor) {
    console.warn(`[productos] La columna imagenes_por_color no existe; no se guardaron las galerías por color del producto ${idProducto}.`)
  }

  if (columnas.has('imagen')) {
    valores.push(imagenes[0] || '')
    sets.push(`imagen = $${valores.length}`)
  }
  if (columnas.has('imagenes')) {
    valores.push(JSON.stringify(imagenes))
    sets.push(`imagenes = $${valores.length}::jsonb`)
  }
  if (columnas.has('imagenes_por_color') && imagenesPorColor !== undefined) {
    valores.push(JSON.stringify(imagenesPorColor || {}))
    sets.push(`imagenes_por_color = $${valores.length}::jsonb`)
  }
  if (!sets.length) return
  valores.push(idProducto)
  await db.query(`UPDATE producto SET ${sets.join(', ')} WHERE id_producto = $${valores.length}`, valores)
}

export const incluirImagenesProducto = (fila, imagenFallback = '') => {
  const principal = fila.imagen_producto || imagenFallback
  const imagenes = normalizarImagenes(fila.imagenes_producto, principal)
  const imagenes_por_color = normalizarImagenesPorColor(fila.imagenes_por_color_producto)
  return { ...fila, imagen: imagenes[0] || '', imagenes, imagenes_por_color }
}
