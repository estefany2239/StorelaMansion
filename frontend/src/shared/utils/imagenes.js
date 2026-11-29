import { optimizarUrlCloudinary } from '../services/cloudinary'

const imagenes = import.meta.glob('../../assets/img/*', {
  eager: true,
  query: '?url',
  import: 'default',
})

export const urlImagen = (nombre, opciones) => {
  if (!nombre) return ''
  if (/^https?:\/\//.test(nombre)) {
    return opciones?.optimizarCloudinary === false
      ? nombre
      : optimizarUrlCloudinary(nombre, opciones)
  }
  // useCatalogo puede entregar ya la URL que Vite generÃ³ para un asset local.
  if (/^(?:\/|data:|blob:)/i.test(nombre)) return nombre
  return imagenes[`../../assets/img/${nombre}`] || ''
}
