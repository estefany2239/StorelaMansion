import { Router } from 'express'
import { createHash, randomBytes } from 'node:crypto'
import { verificarToken, bloquearCambioPendiente, requierePrivilegioAlguno } from '../middlewares/auth.js'
import { limitadorFirmaCloudinary } from '../middlewares/limitadores.js'

const router = Router()
const PREFIJO_FOLDER_PRODUCTOS = 'storelamansion/productos'

const crearSlug = (valor) => String(valor || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/-+/g, '-')
  .replace(/^-|-$/g, '')
  .slice(0, 60)
  .replace(/-+$/g, '')

const leerSlug = (cuerpo, campo, respaldo) => {
  if (Object.prototype.hasOwnProperty.call(cuerpo, campo) && typeof cuerpo[campo] !== 'string') {
    return { error: `El campo ${campo} debe ser texto.` }
  }
  return { valor: crearSlug(cuerpo[campo]) || respaldo }
}

router.use(verificarToken, bloquearCambioPendiente)

router.post(
  '/firma',
  limitadorFirmaCloudinary,
  requierePrivilegioAlguno('Productos:Crear', 'Productos:Actualizar'),
  (req, res) => {
    const cuerpo = req.body ?? {}
    if (typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
      return res.status(400).json({ error: 'El cuerpo debe ser un objeto con textos de categoría, color y producto.' })
    }
    const categoria = leerSlug(cuerpo, 'categoria', 'sin-categoria')
    const color = leerSlug(cuerpo, 'color', 'general')
    const producto = leerSlug(cuerpo, 'producto', 'sin-nombre')
    const errorCampo = [categoria, color, producto].find((resultado) => resultado.error)
    if (errorCampo) return res.status(400).json({ error: errorCampo.error })

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim()
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim()
    const apiSecret = process.env.CLOUDINARY_API_SECRET

    if (!cloudName || !apiKey || !apiSecret) {
      return res.status(503).json({
        error: 'Cloudinary no está configurado en el backend. Configura CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET.',
      })
    }

    const timestamp = Math.floor(Date.now() / 1000)
    const folder = `${PREFIJO_FOLDER_PRODUCTOS}/${categoria.valor}/${color.valor}`
    const publicId = `${producto.valor}-${randomBytes(4).toString('hex').slice(0, 6)}`
    const tags = producto.valor
    const cadenaFirmada = `folder=${folder}&public_id=${publicId}&tags=${tags}&timestamp=${timestamp}${apiSecret}`
    const firma = createHash('sha1').update(cadenaFirmada, 'utf8').digest('hex')

    return res.json({ cloudName, apiKey, timestamp, folder, publicId, tags, firma })
  }
)

export default router
