import { Router } from 'express'
import { calcularEnvio } from '../services/tarifasEnvio.js'

const router = Router()

const LARGO_MAX_UBICACION = 100

// GET /tarifa?departamento=...&ciudad=...&subtotal=... (pública, ver
// middlewares/rutasPublicas.js). Solo informa al checkout: al crear el
// pedido el backend recalcula el envío con el subtotal real.
router.get('/tarifa', async (req, res) => {
  const departamento = String(req.query.departamento || '').trim()
  const ciudad = String(req.query.ciudad || '').trim()

  if (!departamento || !ciudad) {
    return res.status(400).json({ error: 'Indica el departamento y la ciudad' })
  }
  if (departamento.length > LARGO_MAX_UBICACION || ciudad.length > LARGO_MAX_UBICACION) {
    return res.status(400).json({ error: 'La ubicación no es válida' })
  }

  const crudo = Number(req.query.subtotal)
  const subtotal = Number.isFinite(crudo) && crudo >= 0 ? crudo : 0

  try {
    const envio = await calcularEnvio({ departamento, ciudad, subtotal })
    res.json(envio)
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ error: error.message })
    }
    console.error('Error en GET /api/envio/tarifa:', error.message)
    res.status(500).json({ error: 'No se pudo calcular el costo de envío' })
  }
})

export default router
