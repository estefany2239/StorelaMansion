// Envío de correos transaccionales con Brevo (API v3 SMTP).
//
// Documentación consultada en esta sesión:
// https://developers.brevo.com/reference/send-transac-email
//   - POST https://api.brevo.com/v3/smtp/email
//   - Autenticación con el encabezado "api-key"
//   - Cuerpo JSON: sender { email, name }, to [{ email }], subject,
//     htmlContent y textContent
//   - Respuesta 201 con messageId; errores 400 con message
//
// Si BREVO_API_KEY no está definido (solo fuera de producción), el envío se
// SIMULA: el correo queda guardado en memoria (buzonSimulado), accesible a
// través del endpoint GET /api/admin/usuarios/invitaciones-simuladas. NADA
// se imprime en la consola: la contraseña temporal nunca aparece en logs.
//
// En producción (NODE_ENV=production) la simulación está prohibida: si falta
// BREVO_API_KEY o CORREO_REMITENTE, enviarCorreo lanza error y el envío
// queda marcado como fallido (invitacion_enviada = FALSE).
//
// Las plantillas (HTML + texto plano) viven en plantillasCorreo.js con una
// plantilla base común; se reexportan aquí para no cambiar ningún import.

import crypto from 'node:crypto'

export {
  plantillaInvitacion,
  plantillaInvitacionCliente,
  plantillaBienvenida,
  plantillaRecuperacion,
  plantillaPagoAprobado,
  plantillaPagoRechazado,
  plantillaPagoParcial,
  plantillaPagoCorreccion,
} from './plantillasCorreo.js'

const MAXIMO_BUZON = 50

// Correos simulados de esta ejecución del servidor (solo en memoria).
export const buzonSimulado = []

// La simulación solo existe fuera de producción. En NODE_ENV=production
// nunca se simula: si falta la configuración, enviarCorreo lanza error.
export const modoSimulacion = () =>
  process.env.NODE_ENV !== 'production' && !process.env.BREVO_API_KEY

// Contraseña temporal de 12 caracteres (letras y números, sin ambiguos
// como 0/O/1/l). Se genera con crypto para que sea impredecible.
export const generarContrasenaTemporal = (longitud = 12) => {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const bytes = crypto.randomBytes(longitud)
  let clave = ''
  for (let i = 0; i < longitud; i += 1) {
    clave += alfabeto[bytes[i] % alfabeto.length]
  }
  return clave
}

let avisoSimulacionMostrado = false

const URL_ENVIO_BREVO = 'https://api.brevo.com/v3/smtp/email'
const COMANDO_ENVIO_BREVO = 'POST /v3/smtp/email'

// Oculta direcciones de correo (deja la inicial y el dominio) para que los
// logs no expongan destinatarios ni remitentes completos.
const enmascararCorreos = (texto) =>
  String(texto ?? '').replace(
    /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
    '$1***@$2'
  )

// Texto seguro para console.error con el error real del envío: estado HTTP,
// código y comando de Brevo y su mensaje. Nunca incluye la clave de API.
export const describirErrorCorreo = (error) => {
  const partes = [
    `comando=${error?.comando || COMANDO_ENVIO_BREVO}`,
    `status=${error?.status ?? '-'}`,
    `codigo=${error?.codigo || error?.code || '-'}`,
    `mensaje=${enmascararCorreos(error?.message || 'sin mensaje')}`,
  ]
  return partes.join(' | ')
}

// Envía un correo. Devuelve { ok, modo }. Lanza error si Brevo lo rechaza
// o si falta la configuración (nunca se reporta éxito sin envío real).
// En modo simulación el correo solo queda en memoria (buzonSimulado);
// no se imprime nada en consola.
export const enviarCorreo = async ({ para, asunto, html, texto }) => {
  if (modoSimulacion()) {
    // Aviso único: en simulación NINGÚN correo sale realmente.
    if (!avisoSimulacionMostrado) {
      avisoSimulacionMostrado = true
      console.warn(
        '[correos] Modo simulación: BREVO_API_KEY no está definida y NODE_ENV no es production; los correos NO se envían.'
      )
    }
    buzonSimulado.unshift({
      para,
      asunto,
      html,
      texto,
      enviadoEn: new Date().toISOString(),
    })
    if (buzonSimulado.length > MAXIMO_BUZON) buzonSimulado.pop()
    return { ok: true, modo: 'simulado' }
  }

  // En producción, conBrevo configurado o no, hace falta remitente y clave.
  if (!process.env.BREVO_API_KEY) {
    throw new Error(
      'Falta BREVO_API_KEY: en producción no se simula el envío de correos'
    )
  }
  if (!process.env.CORREO_REMITENTE) {
    throw new Error('Falta CORREO_REMITENTE en la configuración del backend')
  }

  let respuesta
  try {
    respuesta = await fetch(URL_ENVIO_BREVO, {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: {
          email: process.env.CORREO_REMITENTE,
          name: process.env.CORREO_REMITENTE_NOMBRE || 'La Mansión Store',
        },
        to: [{ email: para }],
        subject: asunto,
        htmlContent: html,
        textContent: texto,
      }),
    })
  } catch (error) {
    // Fallo de red/DNS/TLS antes de recibir respuesta de Brevo.
    const fallo = new Error(
      `No se pudo conectar con Brevo: ${error?.cause?.message || error.message}`
    )
    fallo.codigo = error?.cause?.code || error.code || 'RED'
    fallo.comando = COMANDO_ENVIO_BREVO
    throw fallo
  }

  const datos = await respuesta.json().catch(() => ({}))

  if (!respuesta.ok) {
    const fallo = new Error(
      `Brevo rechazó el correo (${respuesta.status}): ${datos.message || 'error desconocido'}`
    )
    fallo.status = respuesta.status
    fallo.codigo = datos.code || null
    fallo.comando = COMANDO_ENVIO_BREVO
    throw fallo
  }

  return { ok: true, modo: 'brevo', status: respuesta.status, messageId: datos.messageId }
}
