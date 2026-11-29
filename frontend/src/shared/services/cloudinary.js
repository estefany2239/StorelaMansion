import { obtenerFirmaCloudinaryAdmin } from './api'

const TIPOS_PERMITIDOS = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_BYTES = 3 * 1024 * 1024

export async function subirImagenCloudinary(archivo, {
  categoria,
  color,
  producto,
  onProgreso,
  signal,
} = {}) {
  if (!archivo || !TIPOS_PERMITIDOS.has(archivo.type)) {
    throw new Error('Archivo inválido: selecciona una imagen JPG, PNG o WebP.')
  }
  if (archivo.size > MAX_BYTES) {
    throw new Error('Archivo demasiado grande: el máximo permitido es 3 MB.')
  }
  if (signal?.aborted) throw new Error('La subida fue cancelada.')

  let firma
  try {
    firma = await obtenerFirmaCloudinaryAdmin({ categoria, color, producto })
  } catch (error) {
    if (error?.status === 503) throw new Error('Falta configurar Cloudinary en el backend.')
    if (error?.status === 401 || error?.status === 403) throw new Error('No tienes permiso para subir fotos de productos.')
    throw new Error(error?.message || 'No se pudo solicitar la firma de Cloudinary.')
  }
  if (signal?.aborted) throw new Error('La subida fue cancelada.')

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const formData = new FormData()
    formData.append('file', archivo)
    formData.append('api_key', firma.apiKey)
    formData.append('timestamp', String(firma.timestamp))
    formData.append('signature', firma.firma)
    formData.append('folder', firma.folder)
    formData.append('public_id', firma.publicId)
    formData.append('tags', firma.tags)

    const limpiar = () => signal?.removeEventListener('abort', cancelar)
    const cancelar = () => xhr.abort()
    signal?.addEventListener('abort', cancelar, { once: true })
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(firma.cloudName)}/image/upload`)
    xhr.timeout = 120000
    xhr.upload.onprogress = (evento) => {
      if (evento.lengthComputable && typeof onProgreso === 'function') {
        onProgreso(Math.round((evento.loaded / evento.total) * 100))
      }
    }
    xhr.onload = () => {
      limpiar()
      let respuesta = {}
      try { respuesta = JSON.parse(xhr.responseText || '{}') } catch { /* respuesta no JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && respuesta.secure_url) {
        onProgreso?.(100)
        resolve(respuesta.secure_url)
        return
      }
      const mensajeCloudinary = respuesta?.error?.message
      reject(new Error(mensajeCloudinary
        ? `Cloudinary no pudo subir la imagen: ${mensajeCloudinary}`
        : 'Cloudinary no pudo completar la subida de la imagen.'))
    }
    xhr.onerror = () => { limpiar(); reject(new Error('Error de red al subir la imagen a Cloudinary.')) }
    xhr.ontimeout = () => { limpiar(); reject(new Error('La subida tardó demasiado. Intenta de nuevo.')) }
    xhr.onabort = () => { limpiar(); reject(new Error('La subida fue cancelada.')) }
    xhr.send(formData)
  })
}

export function optimizarUrlCloudinary(url, { ancho } = {}) {
  if (typeof url !== 'string' || !/^https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(url)) {
    return url
  }
  const marcador = '/image/upload/'
  const posicion = url.indexOf(marcador)
  const prefijo = url.slice(0, posicion + marcador.length)
  const ruta = url.slice(posicion + marcador.length)
  const partesRuta = ruta.split('/')
  const esSegmentoPropio = (segmento) =>
    segmento.split(',').some((parte) => /^(f_auto|q_auto|w_\d+)$/i.test(parte))
  const existentes = esSegmentoPropio(partesRuta[0])
    ? partesRuta.shift().split(',')
    : []
  const transformaciones = existentes.filter((parte) => !/^(f|q|w)_/i.test(parte))
  transformaciones.push('f_auto', 'q_auto')
  const anchoSeguro = Number(ancho)
  if (Number.isInteger(anchoSeguro) && anchoSeguro > 0) transformaciones.push(`w_${anchoSeguro}`)
  return `${prefijo}${transformaciones.join(',')}/${partesRuta.join('/')}`
}
