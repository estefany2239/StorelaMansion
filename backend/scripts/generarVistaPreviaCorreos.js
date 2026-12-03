// Genera scripts/vistaPreviaCorreos.html con todas las plantillas de correo
// renderizadas con datos de prueba. NO envía nada ni lee .env.
//
// Uso (desde la carpeta backend):
//   node scripts/generarVistaPreviaCorreos.js

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { PLANTILLAS, escaparHtml } from '../src/services/plantillasCorreo.js'

const nombre = 'pedro pablo'
const enlace = 'https://storelamansion.example/?vista=login'
const vencimiento = new Date(Date.now() + 48 * 60 * 60 * 1000)

const ejemplos = [
  ['Recuperación de contraseña', PLANTILLAS.plantillaRecuperacion({ nombre, codigo: '482913', minutos: 15 })],
  ['Pago aprobado', PLANTILLAS.plantillaPagoAprobado({ nombre, numeroPedido: 103 })],
  ['Pago rechazado', PLANTILLAS.plantillaPagoRechazado({ nombre, numeroPedido: 103, motivo: 'El valor del comprobante no coincide con el total del pedido.' })],
  ['Pago parcial', PLANTILLAS.plantillaPagoParcial({ nombre, numeroPedido: 103, montoRecibido: 80000, falta: 148150, nota: 'El comprobante muestra un valor menor al del pedido.', totales: { subtotal: 185000, ivaPorcentaje: 19, valorIva: 35150, costoEnvio: 8000, envioPendiente: false, total: 228150 } })],
  ['Invitación (personal)', PLANTILLAS.plantillaInvitacion({ nombre, contrasenaTemporal: 'Ab3dEf7hJk9m', enlaceLogin: enlace, vencimiento })],
  ['Invitación (cliente creado en el panel)', PLANTILLAS.plantillaInvitacionCliente({ nombre, correo: 'pedro.pablo@ejemplo.com', contrasenaTemporal: 'Ab3dEf7hJk9m', enlaceLogin: enlace, vencimiento })],
  ['Bienvenida (registro público)', PLANTILLAS.plantillaBienvenida({ nombre, enlaceTienda: 'https://storelamansion.example/' })],
]

const secciones = ejemplos
  .map(
    ([titulo, { asunto, html, texto }]) => `
  <section>
    <h2>${escaparHtml(titulo)}</h2>
    <p class="asunto"><strong>Asunto:</strong> ${escaparHtml(asunto)}</p>
    <div class="vistas">
      <iframe title="${escaparHtml(titulo)}" srcdoc="${escaparHtml(html)}"></iframe>
      <iframe class="movil" title="${escaparHtml(titulo)} (celular)" srcdoc="${escaparHtml(html)}"></iframe>
    </div>
    <details><summary>Versión en texto plano</summary><pre>${escaparHtml(texto)}</pre></details>
  </section>`
  )
  .join('\n')

const pagina = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Vista previa de correos – Store La Mansión</title>
<style>
  body { margin: 0; padding: 24px; background: #efe6d6; font-family: Arial, sans-serif; color: #4B3626; }
  h1 { margin: 0 0 4px; }
  .ayuda { margin: 0 0 24px; color: #8A7660; }
  section { margin-bottom: 40px; padding: 16px; background: #fff; border: 1px solid #E8D9BE; border-radius: 12px; }
  h2 { margin: 0 0 6px; font-size: 18px; }
  .asunto { margin: 0 0 12px; font-size: 14px; }
  .vistas { display: flex; gap: 16px; flex-wrap: wrap; align-items: flex-start; }
  iframe { width: 680px; max-width: 100%; height: 780px; border: 1px solid #E8D9BE; border-radius: 8px; background: #fff; }
  iframe.movil { width: 375px; }
  pre { white-space: pre-wrap; background: #FFFDF7; padding: 12px; border-radius: 8px; border: 1px solid #E8D9BE; }
</style>
</head>
<body>
  <h1>Vista previa de correos</h1>
  <p class="ayuda">Datos de prueba: nombre "pedro pablo", pedido #103. A la izquierda, escritorio; a la derecha, ancho de celular (375px). Archivo generado: no envía nada.</p>
${secciones}
</body>
</html>
`

const destino = join(dirname(fileURLToPath(import.meta.url)), 'vistaPreviaCorreos.html')
writeFileSync(destino, pagina, 'utf8')
console.log(`Vista previa generada: ${destino}`)
