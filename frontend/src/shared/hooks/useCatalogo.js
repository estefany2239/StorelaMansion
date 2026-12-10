import { useEffect, useState } from 'react'
import { obtenerProductos, urlAnclajesPrendaVirtual } from '../services/api'
import { urlImagen } from '../utils/imagenes'
import { normalizarImagenesProducto, stockProducto, tallaVisible } from '../utils/catalogo'

// Nombre de la categoría en Neon -> id que usa el catálogo del frontend
const ID_CATEGORIA = {
  camisetas: 'camisetas',
  buzos: 'busos',
  tenis: 'tenis',
  sudaderas: 'blusas',
}

const sinTildes = (texto) =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// categoryId del cat\u00e1logo para un nombre de categor\u00eda de la base de datos
// (\u00abCamisetas\u00bb \u2192 \u00abcamisetas\u00bb). Lo usa tambi\u00e9n el panel (MI VESTIDOR) para
// saber si un producto es compatible antes de guardarlo.
export const categoriaCatalogo = (nombre) => {
  const categoria = sinTildes(String(nombre || '').trim())
  return ID_CATEGORIA[categoria] || categoria
}

const esEnteroPositivo = (valor) => Number.isInteger(valor) && valor > 0

// MI VESTIDOR (etapa 3): resumen de la prenda virtual de la variante que
// entrega GET /api/productos (o null). Productos antiguos, backends sin la
// columna y bases de datos sin la tabla llegan sin el campo: null.
// La textura se usa TAL CUAL (sin urlImagen: f_auto podr\u00eda quitar la
// transparencia) y los anclajes se piden aparte, al abrir la c\u00e1mara.
export const adaptarPrendaVirtual = (datos, color) => {
  if (!datos || typeof datos !== 'object') return null
  const id = Number(datos.id)
  const version = Number(datos.version)
  if (!esEnteroPositivo(id) || !esEnteroPositivo(version)) return null
  if (typeof datos.tipo !== 'string' || !datos.tipo) return null
  if (typeof datos.textura !== 'string' || !datos.textura.startsWith('https://')) return null
  if (typeof color !== 'string' || !color.trim()) return null
  return {
    idPrendaVirtual: id,
    version,
    tipo: datos.tipo,
    color: color.trim(),
    imagen: datos.textura,
    anclajes: urlAnclajesPrendaVirtual(id, version),
  }
}

const formatearPrecio = (valor) => '$' + Number(valor).toLocaleString('es-CO')

// Convierte una fila de la API al formato que ya usa el catálogo.
// Cada fila es UNA variante real (id_variante + talla + color + stock).
const adaptarVariante = (p) => {
  const categoria = sinTildes(p.categoria || '')
  const galeria = normalizarImagenesProducto(p)
  const imagenesProcesadas = galeria.imagenes.map(urlImagen).filter(Boolean)
  const imagen = imagenesProcesadas[0] || urlImagen(galeria.imagen)
  const imagenes = imagenesProcesadas.length ? imagenesProcesadas : (imagen ? [imagen] : [])
  let mapaFotosColor = p.imagenes_por_color
  if (typeof mapaFotosColor === 'string') {
    try { mapaFotosColor = JSON.parse(mapaFotosColor) } catch { mapaFotosColor = {} }
  }
  const imagenes_por_color = mapaFotosColor && typeof mapaFotosColor === 'object' && !Array.isArray(mapaFotosColor)
    ? Object.fromEntries(Object.entries(mapaFotosColor).map(([color, fotos]) => [
      String(color).trim(),
      Array.isArray(fotos) ? fotos.map(urlImagen).filter(Boolean).slice(0, 6) : [],
    ]).filter(([color, fotos]) => color && fotos.length))
    : {}
  return {
    id: p.id_variante,
    id_variante: p.id_variante,
    grupoId: p.id_producto,
    id_producto: p.id_producto,
    name: p.nombre,
    categoryId: ID_CATEGORIA[categoria] || categoria,
    gender: p.genero,
    size: tallaVisible(p.talla),
    color: p.color || '',
    // Hex real del color (tabla color) y foto propia de la variante: el
    // carrito los usa para mostrar el circulito y la foto de ESTA variante.
    codigo_hex: p.codigo_hex || '',
    imagen_variante: p.imagen_variante ? urlImagen(p.imagen_variante) : '',
    // Stock real de la variante (producto_variante.stock). Viaja en el
    // producto y se copia a cada línea del carrito para respetar el tope.
    // Sin dato (null/undefined/vacío) queda null y no se aplica tope local.
    stock:
      p.stock === null || p.stock === undefined || p.stock === ""
        ? null
        : Number.isFinite(Number(p.stock))
          ? Number(p.stock)
          : null,
    price: formatearPrecio(p.precio),
    // Precio numérico real de la variante (para filtros y ordenamientos).
    // `price` sigue siendo el string formateado que muestra la tarjeta.
    precio: Number.isFinite(Number(p.precio)) ? Number(p.precio) : null,
    image: imagen,
    imagen,
    imagenes,
    imagenes_por_color,
    prenda_virtual: adaptarPrendaVirtual(p.prenda_virtual, p.color),
  }
}

// El backend entrega una fila por variante. La tienda muestra un solo
// producto por id_producto y guarda todas sus variantes en `variantes`.
const agruparProductos = (filas) => {
  const grupos = new Map()
  const orden = []

  filas.forEach((fila) => {
    const clave = fila.id_producto ?? fila.id_variante
    const variante = adaptarVariante(fila)
    let grupo = grupos.get(clave)

    if (!grupo) {
      grupo = {
        ...variante,
        id: variante.id,
        id_variante: variante.id_variante,
        grupoId: clave,
        id_producto: clave,
        variantes: [],
      }
      grupos.set(clave, grupo)
      orden.push(grupo)
    }

    grupo.variantes.push(variante)
  })

  orden.forEach((grupo) => {
    grupo.stock = stockProducto(grupo)
    // MI VESTIDOR: una prenda virtual por color (las tallas la repiten).
    grupo.prendas_virtuales = [...new Map(grupo.variantes
      .map((variante) => variante.prenda_virtual)
      .filter(Boolean)
      .map((prenda) => [prenda.idPrendaVirtual, prenda])).values()]
  })

  return orden
}

// Se pide una sola vez y se reutiliza en todas las pantallas.
// Los suscriptores permiten que un refresco (stock que cambió mientras el
// cliente compra) actualice TODAS las instancias del hook, no solo la que
// lo pidió.
let cache = null
const suscriptores = new Set()

const notificar = (productos) => {
  suscriptores.forEach((suscriptor) => suscriptor(productos))
}

// Suscripción a los resultados del catálogo. Sirve para quien necesite
// reaccionar al dato recién pedido sin guardar estado propio: p. ej. el
// carrito, que recorta sus cantidades al stock real. Devuelve la función
// para darse de baja (se usa como limpieza del effect).
export const suscribirCatalogo = (suscriptor) => {
  suscriptores.add(suscriptor)
  return () => suscriptores.delete(suscriptor)
}

const cargarCatalogo = () => {
  if (!cache) {
    cache = obtenerProductos()
      .then((filas) => {
        const datos = agruparProductos(Array.isArray(filas) ? filas : [])
        // Avisa también el primer resultado (no solo los refrescos
        // manuales): así quien se suscriba no depende del effect de este
        // hook para enterarse del stock inicial.
        notificar(datos)
        return datos
      })
      .catch((error) => {
        cache = null
        throw error
      })
  }
  return cache
}

// Vuelve a pedir el catálogo al backend (stock y precios reales) y avisa a
// todas las vistas suscritas. Devuelve los productos nuevos o null si falla.
export const refrescarCatalogo = async () => {
  cache = null
  try {
    // cargarCatalogo ya notifica a los suscriptores al resolverse.
    return await cargarCatalogo()
  } catch {
    return null
  }
}

// `error` distingue «no se pudo cargar el catálogo» (servidor caído, CORS,
// sin red, 5xx) de «la categoría no tiene productos». Con error el catálogo
// queda vacío igual que antes, pero la vista puede decirlo. Un refresco que
// sí llega (suscriptores) lo limpia.
export function useCatalogo() {
  const [catalogo, setCatalogo] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let activo = true

    const suscriptor = (productos) => {
      if (!activo) return
      setCatalogo(productos)
      setError(null)
    }
    suscriptores.add(suscriptor)

    cargarCatalogo()
      .then((datos) => {
        if (!activo) return
        setCatalogo(datos)
        setError(null)
      })
      .catch((causa) => {
        if (!activo) return
        setCatalogo([])
        setError(causa instanceof Error ? causa : new Error('No se pudieron cargar los productos'))
      })
      .finally(() => activo && setCargando(false))

    return () => {
      activo = false
      suscriptores.delete(suscriptor)
    }
  }, [])

  return { catalogo, cargando, error, refrescar: refrescarCatalogo }
}
