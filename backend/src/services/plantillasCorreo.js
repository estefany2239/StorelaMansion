// Plantillas de correo de Store La Mansión.
//
// Todas comparten una plantilla base (plantillaBase) con estilos en línea,
// ancho máximo de 600px y ajuste para celular: fondo beige, tarjeta crema,
// texto café y acentos dorados. Cada plantilla devuelve { asunto, html, texto }
// (el texto plano es la versión para clientes que no muestran HTML).
// Todo dato que entra al HTML pasa por escaparHtml.

const COLOR = {
  fondo: '#F7E7CE',
  tarjeta: '#FFFDF7',
  borde: '#E8D9BE',
  texto: '#4B3626',
  secundario: '#8A7660',
  dorado: '#D4AF37',
}

const FUENTE = "'Poppins', Arial, sans-serif"

const PIE = 'Store La Mansión – Fashion Premium'

export const escaparHtml = (texto) =>
  String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// "pedro pablo" -> "Pedro Pablo" solo para mostrar (el dato guardado no cambia).
export const capitalizarNombre = (nombre, respaldo = 'cliente') => {
  const limpio = String(nombre ?? '').trim().replace(/\s+/g, ' ')
  if (!limpio) return respaldo
  return limpio
    .toLocaleLowerCase('es')
    .replace(/(^|[\s-])(\p{L})/gu, (_, separador, letra) => separador + letra.toLocaleUpperCase('es'))
}

export const formatearVencimiento = (vencimiento) => {
  if (!vencimiento) return ''
  try {
    return new Date(vencimiento).toLocaleString('es-CO', {
      timeZone: 'America/Bogota',
      dateStyle: 'long',
      timeStyle: 'short',
    })
  } catch {
    return new Date(vencimiento).toISOString()
  }
}

export const formatearPesos = (valor) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number(valor) || 0)

// Desglose del pedido como pares [etiqueta, valor] sin escapar: Subtotal,
// IVA (solo si el pedido lo tiene; los antiguos no), Envío y Total. Los
// valores vienen guardados en el pedido; aquí no se recalcula nada.
const filasDesglose = (totales) => {
  if (!totales || totales.total === null || totales.total === undefined) return []
  const filas = [['Subtotal:', formatearPesos(totales.subtotal)]]
  if (Number(totales.valorIva) > 0) {
    filas.push([`IVA (${Number(totales.ivaPorcentaje) || 0}%):`, formatearPesos(totales.valorIva)])
  }
  filas.push([
    'Envío:',
    totales.envioPendiente ? 'Por confirmar' : formatearPesos(totales.costoEnvio),
  ])
  filas.push([
    totales.envioPendiente ? 'Total productos:' : 'Total del pedido:',
    formatearPesos(totales.total),
  ])
  return filas
}

// ---------------------------------------------------------------------------
// Piezas del cuerpo (reciben HTML ya escapado)
// ---------------------------------------------------------------------------

const parrafo = (html) =>
  `<p style="margin:0 0 14px;font-family:${FUENTE};font-size:14px;line-height:1.7;color:${COLOR.texto};">${html}</p>`

const nota = (html) =>
  `<p style="margin:0 0 12px;font-family:${FUENTE};font-size:12px;line-height:1.6;color:${COLOR.secundario};">${html}</p>`

// Bloque destacado: un código grande o una lista de datos "Etiqueta: valor".
const bloqueCodigo = (etiqueta, valor) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;">
  <tr>
    <td align="center" style="padding:18px 12px;background:${COLOR.fondo};border:1px solid ${COLOR.borde};border-radius:12px;">
      <p style="margin:0 0 8px;font-family:${FUENTE};font-size:11px;letter-spacing:2px;color:${COLOR.secundario};">${etiqueta}</p>
      <p class="slm-codigo" style="margin:0;font-family:${FUENTE};font-size:28px;font-weight:700;letter-spacing:6px;color:${COLOR.texto};word-break:break-all;">${valor}</p>
    </td>
  </tr>
</table>`

const bloqueDatos = (filas) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;">
  <tr>
    <td style="padding:14px 16px;background:${COLOR.fondo};border-left:3px solid ${COLOR.dorado};border-radius:8px;font-family:${FUENTE};font-size:14px;line-height:1.8;color:${COLOR.texto};word-break:break-word;">
      ${filas.map(([etiqueta, valor]) => `<strong>${etiqueta}</strong> ${valor}`).join('<br />')}
    </td>
  </tr>
</table>`

const boton = (texto, enlace) => `
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px auto 18px;">
  <tr>
    <td style="background:${COLOR.dorado};border-radius:10px;">
      <a href="${enlace}" style="display:inline-block;padding:12px 28px;font-family:${FUENTE};font-size:14px;font-weight:700;color:${COLOR.texto};text-decoration:none;">${texto}</a>
    </td>
  </tr>
</table>
${nota(`Si el botón no funciona, copia este enlace en tu navegador:<br /><span style="word-break:break-all;">${enlace}</span>`)}`

const lista = (items) =>
  `<ol style="margin:0 0 16px 20px;padding:0;font-family:${FUENTE};font-size:14px;line-height:1.8;color:${COLOR.texto};">${items
    .map((item) => `<li>${item}</li>`)
    .join('')}</ol>`

// ---------------------------------------------------------------------------
// Plantilla base
// ---------------------------------------------------------------------------

const plantillaBase = ({ asunto, nombre, respaldoNombre, contenido }) => {
  const saludo = escaparHtml(capitalizarNombre(nombre, respaldoNombre))

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escaparHtml(asunto)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @media only screen and (max-width: 620px) {
      .slm-exterior { padding: 16px 8px !important; }
      .slm-tarjeta { padding: 24px 18px !important; border-radius: 12px !important; }
      .slm-codigo { font-size: 24px !important; letter-spacing: 4px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${COLOR.fondo};font-family:${FUENTE};color:${COLOR.texto};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="slm-exterior" style="background:${COLOR.fondo};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="slm-tarjeta" style="max-width:600px;background:${COLOR.tarjeta};border:1px solid ${COLOR.borde};border-radius:16px;padding:32px;">
          <tr>
            <td style="text-align:center;padding-bottom:18px;">
              <p style="margin:0;font-family:${FUENTE};font-size:12px;letter-spacing:6px;color:${COLOR.texto};">STORE</p>
              <h1 style="margin:4px 0 0;font-family:${FUENTE};font-size:24px;font-weight:700;letter-spacing:4px;color:${COLOR.texto};">LA MANSI<span style="color:${COLOR.dorado};">Ó</span>N</h1>
              <p style="margin:6px 0 0;font-family:${FUENTE};font-size:10px;letter-spacing:5px;color:${COLOR.secundario};">FASHION PREMIUM</p>
            </td>
          </tr>
          <tr>
            <td style="height:3px;background:${COLOR.dorado};border-radius:2px;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:24px 4px 8px;">
              <h2 style="margin:0 0 14px;font-family:${FUENTE};font-size:18px;font-weight:600;color:${COLOR.texto};">Hola, ${saludo}.</h2>
              ${contenido}
            </td>
          </tr>
          <tr>
            <td style="padding-top:16px;border-top:1px solid ${COLOR.borde};text-align:center;">
              <p style="margin:0;font-family:${FUENTE};font-size:12px;color:${COLOR.secundario};">${PIE}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim()
}

// Versión en texto plano con el mismo saludo y pie.
const textoBase = ({ nombre, respaldoNombre, lineas }) =>
  [
    `Hola, ${capitalizarNombre(nombre, respaldoNombre)}.`,
    '',
    ...lineas,
    '',
    PIE,
  ].join('\n')

// ---------------------------------------------------------------------------
// Plantillas
// ---------------------------------------------------------------------------

// El enlace SIEMPRE apunta al login (?vista=login). La pantalla de cambio
// de contraseña solo aparece después de iniciar sesión con la clave
// temporal; nunca se enlaza directamente.
export const plantillaInvitacion = ({
  nombre,
  contrasenaTemporal,
  enlaceLogin,
  vencimiento,
}) => {
  const enlaceEscapado = escaparHtml(enlaceLogin)
  const claveEscapada = escaparHtml(contrasenaTemporal)
  const vencimientoTexto = formatearVencimiento(vencimiento)

  const asunto = 'Invitación a La Mansión Store'

  const html = plantillaBase({
    asunto,
    nombre,
    respaldoNombre: 'usuario',
    contenido: [
      parrafo(
        'Se creó tu cuenta en La Mansión Store. Usa esta contraseña temporal para confirmar tu cuenta y crear tu propia contraseña.'
      ),
      bloqueCodigo('CONTRASEÑA TEMPORAL', claveEscapada),
      vencimientoTexto ? nota(`Vence: ${escaparHtml(vencimientoTexto)}`) : '',
      boton('Confirmar cuenta', enlaceEscapado),
    ].join('\n'),
  })

  const texto = textoBase({
    nombre,
    respaldoNombre: 'usuario',
    lineas: [
      'Se creó tu cuenta en La Mansión Store. Usa esta contraseña temporal',
      'para confirmar tu cuenta y crear tu propia contraseña:',
      '',
      `Contraseña temporal: ${contrasenaTemporal}`,
      ...(vencimientoTexto ? [`Vence: ${vencimientoTexto}`] : []),
      '',
      `Confirma tu cuenta aquí: ${enlaceLogin}`,
    ],
  })

  return { asunto, html, texto }
}

// Invitación del CLIENTE creado desde el panel de administración: la
// bienvenida a la tienda y el CORREO DE ACCESO (la única vez que la
// plataforma se lo recuerda). El enlace sigue apuntando solo a ?vista=login.
export const plantillaInvitacionCliente = ({
  nombre,
  correo,
  contrasenaTemporal,
  enlaceLogin,
  vencimiento,
}) => {
  const correoEscapado = escaparHtml(correo || '')
  const enlaceEscapado = escaparHtml(enlaceLogin)
  const claveEscapada = escaparHtml(contrasenaTemporal)
  const vencimientoTexto = formatearVencimiento(vencimiento)

  const asunto = 'Bienvenido a Store La Mansión'

  const html = plantillaBase({
    asunto,
    nombre,
    respaldoNombre: 'cliente',
    contenido: [
      parrafo(
        '¡Bienvenido a Store La Mansión! Tu cuenta ya está lista. Usa el correo de acceso y la contraseña temporal que aparecen más abajo para confirmar tu cuenta y crear tu propia contraseña.'
      ),
      bloqueDatos([['Correo de acceso:', correoEscapado]]),
      bloqueCodigo('CONTRASEÑA TEMPORAL', claveEscapada),
      nota(
        `Esta contraseña es temporal${vencimientoTexto ? ` y vence: ${escaparHtml(vencimientoTexto)}` : ''}. Solo la verás una vez: úsala para confirmar tu cuenta.`
      ),
      boton('Confirmar cuenta', enlaceEscapado),
    ].join('\n'),
  })

  const texto = textoBase({
    nombre,
    respaldoNombre: 'cliente',
    lineas: [
      'Tu cuenta ya está lista. Usa este correo y la contraseña temporal para',
      'confirmar tu cuenta y crear tu propia contraseña:',
      '',
      `Correo de acceso: ${correo}`,
      `Contraseña temporal: ${contrasenaTemporal}`,
      vencimientoTexto ? `Es temporal. Vence: ${vencimientoTexto}` : 'Es temporal.',
      '',
      `Confirma tu cuenta aquí: ${enlaceLogin}`,
    ],
  })

  return { asunto, html, texto }
}

// Bienvenida del registro PÚBLICO (POST /api/auth/register): el usuario ya
// conoce su contraseña, así que no lleva datos sensibles.
export const plantillaBienvenida = ({ nombre, enlaceTienda }) => {
  const enlaceEscapado = escaparHtml(enlaceTienda)

  const asunto = '¡Bienvenido a Store La Mansión!'

  const html = plantillaBase({
    asunto,
    nombre,
    respaldoNombre: 'cliente',
    contenido: [
      parrafo(
        '¡Bienvenido a Store La Mansión! Tu cuenta fue creada correctamente y ya puedes iniciar sesión con tu correo y tu contraseña.'
      ),
      parrafo('Conoce nuestra colección y realiza tus compras cuando quieras.'),
      boton('Ir a la tienda', enlaceEscapado),
    ].join('\n'),
  })

  const texto = textoBase({
    nombre,
    respaldoNombre: 'cliente',
    lineas: [
      'Tu cuenta fue creada correctamente y ya puedes iniciar sesión con tu',
      'correo y tu contraseña.',
      '',
      'Conoce nuestra colección y realiza tus compras cuando quieras.',
      '',
      `Entra a la tienda aquí: ${enlaceTienda}`,
    ],
  })

  return { asunto, html, texto }
}

// Código de recuperación de contraseña: lleva el código de 6 dígitos y su
// vigencia; no incluye enlaces con token ni contraseñas.
export const plantillaRecuperacion = ({ nombre, codigo, minutos }) => {
  const codigoEscapado = escaparHtml(codigo)
  const minutosEscapados = escaparHtml(minutos)

  const asunto = 'Código de recuperación de contraseña'

  const html = plantillaBase({
    asunto,
    nombre,
    respaldoNombre: 'cliente',
    contenido: [
      parrafo(
        'Recibimos una solicitud para recuperar tu contraseña. Usa el código que aparece más abajo en la pantalla de recuperación.'
      ),
      bloqueCodigo('CÓDIGO DE VERIFICACIÓN', codigoEscapado),
      nota(`Vence en ${minutosEscapados} minutos y solo puede usarse una vez.`),
      nota('Si tú no pediste este código, ignora este correo: tu contraseña no cambiará.'),
    ].join('\n'),
  })

  const texto = textoBase({
    nombre,
    respaldoNombre: 'cliente',
    lineas: [
      'Recibimos una solicitud para recuperar tu contraseña. Usa este código',
      'en la pantalla de recuperación:',
      '',
      `Código: ${codigo}`,
      `Vence en ${minutos} minutos y solo puede usarse una vez.`,
      '',
      'Si tú no pediste este código, ignora este correo: tu contraseña no cambiará.',
    ],
  })

  return { asunto, html, texto }
}

export const plantillaPagoAprobado = ({ nombre, numeroPedido }) => {
  const numeroEscapado = escaparHtml(numeroPedido)

  const asunto = 'Tu pago ha sido confirmado – Store La Mansión'

  const html = plantillaBase({
    asunto,
    nombre,
    respaldoNombre: 'cliente',
    contenido: [
      parrafo(
        `¡Buenas noticias! Te informamos que el comprobante de pago correspondiente a tu pedido #${numeroEscapado} ha sido revisado y aprobado correctamente.`
      ),
      parrafo(
        `Tu pago ha sido confirmado y tu pedido ahora se encuentra en estado <strong>"En preparación"</strong>.`
      ),
      parrafo('Gracias por confiar en Store La Mansión.'),
    ].join('\n'),
  })

  const texto = textoBase({
    nombre,
    respaldoNombre: 'cliente',
    lineas: [
      `¡Buenas noticias! Te informamos que el comprobante de pago correspondiente a tu pedido #${numeroPedido} ha sido revisado y aprobado correctamente.`,
      '',
      'Tu pago ha sido confirmado y tu pedido ahora se encuentra en estado "En preparación".',
      '',
      'Gracias por confiar en Store La Mansión.',
    ],
  })

  return { asunto, html, texto }
}

export const plantillaPagoRechazado = ({ nombre, numeroPedido, motivo }) => {
  const numeroEscapado = escaparHtml(numeroPedido)
  const motivoEscapado = escaparHtml(motivo || '')

  const asunto =
    'Tu comprobante de pago necesita una nueva revisión – Store La Mansión'

  const pasos = [
    'Ingresa a tu cuenta.',
    'Dirígete a la sección "Mis pedidos".',
    'Selecciona el pedido correspondiente.',
    'Realiza el proceso de pago si es necesario.',
    'Adjunta un nuevo comprobante.',
  ]

  const html = plantillaBase({
    asunto,
    nombre,
    respaldoNombre: 'cliente',
    contenido: [
      parrafo(
        `Te informamos que el comprobante de pago que adjuntaste para tu pedido #${numeroEscapado} no pudo ser aprobado después de nuestra revisión.`
      ),
      bloqueDatos([['Motivo del rechazo:', motivoEscapado]]),
      parrafo(
        'No te preocupes, puedes realizar nuevamente el pago y adjuntar un nuevo comprobante desde tu cuenta en Store La Mansión.'
      ),
      parrafo('Para hacerlo:'),
      lista(pasos.map(escaparHtml)),
      parrafo('Tu pedido continúa registrado y pendiente de pago.'),
      parrafo('Gracias por tu comprensión.'),
    ].join('\n'),
  })

  const texto = textoBase({
    nombre,
    respaldoNombre: 'cliente',
    lineas: [
      `Te informamos que el comprobante de pago que adjuntaste para tu pedido #${numeroPedido} no pudo ser aprobado después de nuestra revisión.`,
      '',
      `Motivo del rechazo: ${motivo}`,
      '',
      'No te preocupes, puedes realizar nuevamente el pago y adjuntar un nuevo comprobante desde tu cuenta en Store La Mansión.',
      '',
      'Para hacerlo:',
      ...pasos.map((paso, i) => `${i + 1}. ${paso}`),
      '',
      'Tu pedido continúa registrado y pendiente de pago.',
      '',
      'Gracias por tu comprensión.',
    ],
  })

  return { asunto, html, texto }
}

// Pago parcial: el comprobante es válido pero no cubre lo requerido. Informa
// lo recibido, lo que falta, la nota del revisor y cómo subir el complemento.
export const plantillaPagoParcial = ({
  nombre,
  numeroPedido,
  montoRecibido,
  falta,
  nota: notaRevisor,
  totales = null,
}) => {
  const numeroEscapado = escaparHtml(numeroPedido)
  const recibido = formatearPesos(montoRecibido)
  const pendiente = formatearPesos(falta)
  const desglose = filasDesglose(totales)

  const asunto = 'Recibimos un pago parcial de tu pedido – Store La Mansión'

  const filas = [
    ...desglose.map(([etiqueta, valor]) => [etiqueta, escaparHtml(valor)]),
    ['Valor recibido:', escaparHtml(recibido)],
    ['Saldo por completar:', escaparHtml(pendiente)],
  ]
  if (notaRevisor) filas.push(['Nota de la tienda:', escaparHtml(notaRevisor)])

  const pasos = [
    'Realiza el pago del saldo por completar.',
    'Ingresa a tu cuenta y ve a "Mis pedidos".',
    `Selecciona el pedido #${numeroPedido}.`,
    'Adjunta el comprobante del complemento.',
  ]

  const html = plantillaBase({
    asunto,
    nombre,
    respaldoNombre: 'cliente',
    contenido: [
      parrafo(
        `Revisamos el comprobante de pago de tu pedido #${numeroEscapado}. El pago es válido, pero el valor recibido no cubre el total requerido para confirmar tu pedido.`
      ),
      bloqueDatos(filas),
      parrafo('Para completar el pago:'),
      lista(pasos.map(escaparHtml)),
      parrafo('Tu pedido sigue registrado y el valor recibido ya quedó abonado.'),
    ].join('\n'),
  })

  const texto = textoBase({
    nombre,
    respaldoNombre: 'cliente',
    lineas: [
      `Revisamos el comprobante de pago de tu pedido #${numeroPedido}. El pago es válido, pero el valor recibido no cubre el total requerido para confirmar tu pedido.`,
      '',
      ...desglose.map(([etiqueta, valor]) => `${etiqueta} ${valor}`),
      `Valor recibido: ${recibido}`,
      `Saldo por completar: ${pendiente}`,
      ...(notaRevisor ? [`Nota de la tienda: ${notaRevisor}`] : []),
      '',
      'Para completar el pago:',
      ...pasos.map((paso, i) => `${i + 1}. ${paso}`),
      '',
      'Tu pedido sigue registrado y el valor recibido ya quedó abonado.',
    ],
  })

  return { asunto, html, texto }
}

// Corrección solicitada: el comprobante no se pudo validar (ilegible, datos
// que no coinciden, archivo equivocado). No es un rechazo definitivo: el
// cliente sube un comprobante nuevo. Si la tienda registró un abono con lo
// recibido, se informa el valor abonado.
export const plantillaPagoCorreccion = ({
  nombre,
  numeroPedido,
  motivo,
  montoAbonado = null,
  totales = null,
}) => {
  const numeroEscapado = escaparHtml(numeroPedido)
  const hayAbono = Number(montoAbonado) > 0
  const abonado = hayAbono ? formatearPesos(montoAbonado) : null
  const desglose = filasDesglose(totales)

  const asunto =
    'Necesitamos que corrijas tu comprobante de pago – Store La Mansión'

  const filas = [['Qué debes corregir:', escaparHtml(motivo || '')]]
  filas.push(...desglose.map(([etiqueta, valor]) => [etiqueta, escaparHtml(valor)]))
  if (hayAbono) filas.push(['Valor abonado a tu pedido:', escaparHtml(abonado)])

  const pasos = [
    'Ingresa a tu cuenta y ve a "Mis pedidos".',
    `Selecciona el pedido #${numeroPedido}.`,
    'Adjunta un nuevo comprobante con la corrección indicada.',
  ]

  const html = plantillaBase({
    asunto,
    nombre,
    respaldoNombre: 'cliente',
    contenido: [
      parrafo(
        `Revisamos el comprobante de pago de tu pedido #${numeroEscapado} y no pudimos validarlo. Esto no es un rechazo definitivo: solo necesitamos que nos envíes un comprobante corregido.`
      ),
      bloqueDatos(filas),
      parrafo('Para enviarlo:'),
      lista(pasos.map(escaparHtml)),
      parrafo(
        hayAbono
          ? 'Tu pedido sigue registrado y el valor indicado ya quedó abonado.'
          : 'Tu pedido sigue registrado mientras recibimos el nuevo comprobante.'
      ),
    ].join('\n'),
  })

  const texto = textoBase({
    nombre,
    respaldoNombre: 'cliente',
    lineas: [
      `Revisamos el comprobante de pago de tu pedido #${numeroPedido} y no pudimos validarlo. Esto no es un rechazo definitivo: solo necesitamos que nos envíes un comprobante corregido.`,
      '',
      `Qué debes corregir: ${motivo}`,
      ...desglose.map(([etiqueta, valor]) => `${etiqueta} ${valor}`),
      ...(hayAbono ? [`Valor abonado a tu pedido: ${abonado}`] : []),
      '',
      'Para enviarlo:',
      ...pasos.map((paso, i) => `${i + 1}. ${paso}`),
      '',
      hayAbono
        ? 'Tu pedido sigue registrado y el valor indicado ya quedó abonado.'
        : 'Tu pedido sigue registrado mientras recibimos el nuevo comprobante.',
    ],
  })

  return { asunto, html, texto }
}

// Todas las plantillas, para la vista previa (scripts/generarVistaPreviaCorreos.js).
export const PLANTILLAS = {
  plantillaInvitacion,
  plantillaInvitacionCliente,
  plantillaBienvenida,
  plantillaRecuperacion,
  plantillaPagoAprobado,
  plantillaPagoRechazado,
  plantillaPagoParcial,
  plantillaPagoCorreccion,
}
