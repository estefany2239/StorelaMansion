// Diagnóstico del envío de correos (Brevo, API HTTP v3).
//
// Uso (desde la carpeta backend):
//   node scripts/probarCorreo.js destino@correo.com
//
// 1) Indica qué variables están definidas (solo true/false, nunca valores).
// 2) "Verifica el transporte": el proyecto no usa nodemailer, así que el
//    equivalente a transporter.verify() es validar la clave con
//    GET /v3/account y comprobar que CORREO_REMITENTE es un remitente activo
//    de la cuenta (GET /v3/senders).
// 3) Envía un correo de prueba simple con el mismo servicio que usa el backend.

import 'dotenv/config'
import { enviarCorreo, modoSimulacion, describirErrorCorreo } from '../src/services/correos.js'

const destino = String(process.argv[2] || '').trim()
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destino)) {
  console.error('Uso: node scripts/probarCorreo.js destino@correo.com')
  process.exit(1)
}

const definida = (nombre) => Boolean(String(process.env[nombre] ?? '').trim())

console.log('Variables de entorno (definida = true/false):')
for (const nombre of ['BREVO_API_KEY', 'CORREO_REMITENTE', 'CORREO_REMITENTE_NOMBRE', 'NODE_ENV']) {
  console.log(`  ${nombre}: ${definida(nombre)}`)
}
console.log(`  NODE_ENV es "production": ${process.env.NODE_ENV === 'production'}`)
console.log(`  Modo simulación activo: ${modoSimulacion()}`)

if (modoSimulacion()) {
  console.log(
    '\nRESULTADO: en modo simulación el backend NO envía correos (solo los guarda en memoria).' +
      '\nDefine BREVO_API_KEY (y CORREO_REMITENTE) para enviar de verdad.'
  )
  process.exit(1)
}

if (!definida('BREVO_API_KEY') || !definida('CORREO_REMITENTE')) {
  console.log('\nRESULTADO: faltan BREVO_API_KEY y/o CORREO_REMITENTE; el envío fallará.')
  process.exit(1)
}

const cabeceras = {
  'api-key': process.env.BREVO_API_KEY,
  accept: 'application/json',
}

const consultarBrevo = async (ruta) => {
  const respuesta = await fetch(`https://api.brevo.com/v3${ruta}`, { headers: cabeceras })
  const datos = await respuesta.json().catch(() => ({}))
  return { respuesta, datos }
}

// ---- Verificación (equivalente a transporter.verify()) ----
// Muestra el mensaje de Brevo sin exponer direcciones completas.
const enmascarar = (texto) =>
  String(texto ?? '').replace(
    /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
    '$1***@$2'
  )

const detalleBrevo = (respuesta, datos) =>
  `status=${respuesta.status} | codigo=${datos.code || '-'} | mensaje=${enmascarar(datos.message || 'sin mensaje')}`

console.log('\nVerificando conexión y clave de Brevo (GET /v3/account)...')
try {
  const { respuesta, datos } = await consultarBrevo('/account')
  if (respuesta.status === 401) {
    console.error(`  ERROR: clave inválida o revocada. ${detalleBrevo(respuesta, datos)}`)
    process.exit(1)
  } else if (respuesta.status === 403) {
    // Una clave restringida puede enviar correos sin poder leer la cuenta.
    console.log('  Omitido (la clave no tiene permiso de cuenta). Se continúa.')
  } else if (!respuesta.ok) {
    console.error(`  Aviso: no se pudo verificar la cuenta. ${detalleBrevo(respuesta, datos)}. Se continúa.`)
  } else {
    console.log('  OK: la clave es válida.')
  }
} catch (error) {
  console.error(
    `  ERROR de red: codigo=${error?.cause?.code || error.code || '-'} | mensaje=${error?.cause?.message || error.message}`
  )
  process.exit(1)
}

console.log('Comprobando que CORREO_REMITENTE es un remitente activo (GET /v3/senders)...')
try {
  const { respuesta, datos } = await consultarBrevo('/senders')
  if (respuesta.status === 401) {
    console.error(`  ERROR: clave inválida o revocada. ${detalleBrevo(respuesta, datos)}`)
    process.exit(1)
  } else if (respuesta.status === 403) {
    console.error(
      `  No se pudo consultar remitentes: la clave no tiene permiso de "senders" o la IP no está autorizada en Brevo. ${detalleBrevo(respuesta, datos)}`
    )
  } else if (!respuesta.ok) {
    console.error(`  No se pudo consultar remitentes. ${detalleBrevo(respuesta, datos)}`)
  } else {
    const remitente = String(process.env.CORREO_REMITENTE).trim().toLowerCase()
    const encontrado = (datos.senders || []).find(
      (s) => String(s.email || '').toLowerCase() === remitente
    )
    console.log(`  Remitente registrado en la cuenta: ${Boolean(encontrado)}`)
    console.log(`  Remitente activo/verificado: ${Boolean(encontrado?.active)}`)
    if (!encontrado) {
      console.log('  -> CORREO_REMITENTE no está registrado en Brevo: agrégalo en Senders, Domains & Dedicated IPs.')
    } else if (!encontrado.active) {
      console.log('  -> CORREO_REMITENTE está registrado pero no verificado: confirma el correo o el dominio en Brevo.')
    }
  }
} catch (error) {
  console.error(
    `  ERROR de red: codigo=${error?.cause?.code || error.code || '-'} | mensaje=${error?.cause?.message || error.message}`
  )
}

// ---- Envío de prueba ----
console.log('\nEnviando correo de prueba...')
try {
  const resultado = await enviarCorreo({
    para: destino,
    asunto: 'Prueba de correo – Store La Mansión',
    html: '<p>Este es un correo de prueba del backend de Store La Mansión.</p>',
    texto: 'Este es un correo de prueba del backend de Store La Mansión.',
  })
  console.log(
    `  OK: Brevo aceptó el correo. status=${resultado.status ?? '-'} | codigo=- | messageId=${resultado.messageId || '-'}`
  )
  console.log('  Si no llega, revisa spam y los logs "Transactional" de Brevo.')
} catch (error) {
  console.error(`  ERROR: ${describirErrorCorreo(error)}`)
  process.exit(1)
}
