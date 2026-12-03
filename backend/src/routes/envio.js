import { Router } from 'express'
import { calcularEnvio } from '../services/tarifasEnvio.js'
import { obtenerIvaPorcentaje } from '../services/configuracionIva.js'

const router = Router()

const LARGO_MAX_UBICACION = 100

// GET /iva (pública, ver middlewares/rutasPublicas.js) -> porcentaje de IVA
// vigente (configuracion_negocio.iva_porcentaje, 19 por defecto). El
// checkout y el Registrar pedido lo usan para MOSTRAR el desglose con la
// fórmula compartida; al crear el pedido el backend recalcula todo.
router.get('/iva', async (req, res) => {
  try {
    res.json({ iva_porcentaje: await obtenerIvaPorcentaje() })
  } catch (error) {
    console.error('Error en GET /api/envio/iva:', error.message)
    res.status(500).json({ error: 'No se pudo consultar el IVA' })
  }
})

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
