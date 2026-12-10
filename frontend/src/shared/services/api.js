/* =========================================================
   SERVICIO API - STORE LA MANSIÓN
   Organizado por secciones. Las funciones de cada módulo
   están juntas; los helpers van al inicio.
   ========================================================= */

/* =========================================================
   1. CONFIGURACIÓN Y HELPERS
   ========================================================= */

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

const MENSAJE_DEMASIADOS_INTENTOS =
  'Demasiados intentos, intenta de nuevo en unos minutos.'

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`
})

const procesarRespuesta = async (respuesta, mensajeError) => {
  if (respuesta.status === 401) {
    localStorage.removeItem('token')
    localStorage.removeItem('usuario')
    window.location.href = '/'
    throw new Error('Sesión expirada')
  }

  if (!respuesta.ok) {
    const data = await respuesta.json().catch(() => ({}))
    const error = new Error(data.error || mensajeError)
    // Código HTTP del backend: 409 se usa para conflictos de stock y
    // permite refrescar las cantidades permitidas en el carrito.
    error.status = respuesta.status
    // El backend indica el campo inválido/duplicado para que el
    // formulario lo muestre debajo del input correcto.
    if (data.campo) error.campo = data.campo
    throw error
  }

  return respuesta.json()
}

const peticionAdmin = async (ruta, { metodo = 'GET', cuerpo, mensajeError } = {}) => {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}${ruta}`, {
      method: metodo,
      headers: {
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        ...authHeaders()
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }
  return procesarRespuesta(respuesta, mensajeError)
}

// Arma la query string omitiendo los valores vacíos.
const construirQuery = (params) => {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([clave, valor]) => {
    if (valor !== undefined && valor !== null && String(valor).trim() !== '') {
      query.append(clave, String(valor))
    }
  })
  const texto = query.toString()
  return texto ? `?${texto}` : ''
}

/* =========================================================
   2. CATÁLOGO PÚBLICO (productos y categorías)
   ========================================================= */

export async function obtenerProductos(filtros = {}) {
  const params = new URLSearchParams()
  Object.entries(filtros).forEach(([clave, valor]) => {
    if (valor) params.append(clave, valor)
  })

  const respuesta = await fetch(`${API_URL}/api/productos?${params}`)
  if (!respuesta.ok) throw new Error('No se pudieron cargar los productos')
  return respuesta.json()
}

// MI VESTIDOR (etapa 3): URL pública de los anclajes de una prenda virtual
// preparada desde el panel. La versión va en la URL: al reemplazar la prenda
// cambia la URL y no se reutilizan anclajes antiguos en caché.
export function urlAnclajesPrendaVirtual(idPrendaVirtual, version) {
  return `${API_URL}/api/prendas-virtuales/${encodeURIComponent(idPrendaVirtual)}/anclajes?v=${encodeURIComponent(version)}`
}

export async function obtenerCategorias() {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/categorias`)
  } catch {
    throw new Error('No se pudieron cargar las categorías')
  }
  if (!respuesta.ok) throw new Error('No se pudieron cargar las categorías')
  return respuesta.json()
}

/* =========================================================
   3. AUTENTICACIÓN Y CUENTA PROPIA
   ========================================================= */

// identificacion: tipoDocumento ('CC' | 'CE' | 'NIT' | 'Pasaporte'),
// documento y fechaNacimiento ('YYYY-MM-DD'); en el registro público son
// obligatorios, igual que telefono. Si el backend rechaza la petición con
// `campo`, el error lo lleva añadido para mostrarlo bajo ese input.
//
// `ts` es el instante en que se abrió el formulario y `website` el campo
// trampa (siempre vacío: sólo un relleno automático lo rellena). El backend
// los usa para descartar registros automáticos sin decirle al atacante que
// algo falló, por eso van siempre en la petición.
//
// `turnstileToken` es el token de Turnstile (Fase C): sin él el backend
// responde 400 CAPTCHA_REQUERIDO y no se crea la cuenta.
export async function registrarUsuario(
  nombre,
  correo,
  contrasena,
  {
    telefono = '',
    tipoDocumento = '',
    documento = '',
    fechaNacimiento = '',
    website = '',
    ts = 0,
    turnstileToken = ''
  } = {}
) {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre,
        correo,
        contrasena,
        telefono,
        tipo_documento: tipoDocumento,
        documento,
        fecha_nacimiento: fechaNacimiento,
        website,
        ts,
        turnstileToken
      })
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }

  if (!respuesta.ok) {
    const data = await respuesta.json().catch(() => ({}))
    const error = new Error(
      respuesta.status === 429
        ? data.message || data.error || MENSAJE_DEMASIADOS_INTENTOS
        : data.error || 'No se pudo registrar el usuario'
    )
    error.status = respuesta.status
    if (data.campo) error.campo = data.campo
    if (data.codigo) error.codigo = data.codigo
    throw error
  }
  return respuesta.json()
}

export async function iniciarSesion(correo, contrasena) {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo, contrasena })
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }

  if (!respuesta.ok) {
    const data = await respuesta.json().catch(() => ({}))
    const error = new Error(
      respuesta.status === 429
        ? data.message || data.error || MENSAJE_DEMASIADOS_INTENTOS
        : data.error || 'Correo o contraseña incorrectos'
    )
    error.status = respuesta.status
    if (data.codigo) error.codigo = data.codigo
    throw error
  }
  return respuesta.json()
}

// Flujo público de recuperación de contraseña (código de 6 dígitos por
// correo). Solicitar siempre responde igual, exista o no el correo.
// `turnstileToken` es obligatorio (Fase C): sin él responde
// 400 CAPTCHA_REQUERIDO y no se envía ningún código.
export async function solicitarCodigoRecuperacion(correo, turnstileToken = '') {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/auth/recuperar/solicitar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo, turnstileToken })
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }

  if (!respuesta.ok) {
    const data = await respuesta.json().catch(() => ({}))
    const error = new Error(data.error || 'No se pudo enviar el código')
    if (data.codigo) error.codigo = data.codigo
    throw error
  }
  return respuesta.json()
}

// Valida el código contra el backend y devuelve un token corto para
// restablecer la contraseña.
export async function verificarCodigoRecuperacion(correo, codigo) {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/auth/recuperar/verificar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ correo, codigo })
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }

  if (!respuesta.ok) {
    const data = await respuesta.json().catch(() => ({}))
    const error = new Error(data.error || 'El código es incorrecto o ha expirado')
    if (data.campo) error.campo = data.campo
    throw error
  }
  return respuesta.json()
}

export async function restablecerContrasena(token, contrasena) {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/auth/recuperar/restablecer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, contrasena })
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }

  if (!respuesta.ok) {
    const data = await respuesta.json().catch(() => ({}))
    const error = new Error(data.error || 'No se pudo restablecer la contraseña')
    if (data.campo) error.campo = data.campo
    throw error
  }
  return respuesta.json()
}

// Datos del usuario autenticado (incluye sus permisos "Módulo:Privilegio").
// Se usa al cargar la app para refrescar la sesión guardada.
export async function obtenerPerfil() {
  return peticionAdmin('/api/auth/perfil', {
    mensajeError: 'No se pudo cargar el perfil'
  })
}

// Cambia la contraseña del usuario autenticado (incluye el paso de
// contraseña temporal de la invitación).
export async function cambiarContrasena(contrasenaActual, contrasenaNueva) {
  return peticionAdmin('/api/auth/cambiar-contrasena', {
    metodo: 'POST',
    cuerpo: { contrasenaActual, contrasenaNueva },
    mensajeError: 'No se pudo cambiar la contraseña'
  })
}

// Actualiza los datos personales del PROPIO usuario autenticado
// (tarjeta "Datos personales" de Configuración). La identidad la toma
// el backend del token, nunca del cuerpo de la petición.
// datos: { nombre, correo, telefono, documento? }
export async function actualizarMiPerfil(datos) {
  return peticionAdmin('/api/clientes/mio', {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudieron actualizar tus datos'
  })
}

// Actualiza la fotografía de perfil del usuario autenticado.
// foto: data URL (base64) de la imagen.
export async function actualizarFotoPerfil(foto) {
  return peticionAdmin('/api/auth/foto', {
    metodo: 'PUT',
    cuerpo: { foto },
    mensajeError: 'No se pudo actualizar la fotografía'
  })
}

/* =========================================================
   4. CLIENTES, PEDIDOS, COMPROBANTES Y FAVORITOS
   ========================================================= */

export async function obtenerClientes() {
  const respuesta = await fetch(`${API_URL}/api/clientes`, {
    headers: {
      Authorization: `Bearer ${localStorage.getItem('token')}`
    }
  })
  if (!respuesta.ok) throw new Error('No se pudieron cargar los clientes')
  return respuesta.json()
}

export async function crearCliente(datos) {
  const respuesta = await fetch(`${API_URL}/api/clientes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(datos)
  })
  return procesarRespuesta(respuesta, 'No se pudo crear el cliente')
}

export async function actualizarCliente(id, datos) {
  const respuesta = await fetch(`${API_URL}/api/clientes/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(datos)
  })
  return procesarRespuesta(respuesta, 'No se pudo actualizar el cliente')
}

export async function cambiarEstadoCliente(id) {
  const respuesta = await fetch(`${API_URL}/api/clientes/${id}/estado`, {
    method: 'PATCH',
    headers: authHeaders()
  })
  return procesarRespuesta(respuesta, 'No se pudo cambiar el estado del cliente')
}

export async function eliminarCliente(id) {
  const respuesta = await fetch(`${API_URL}/api/clientes/${id}`, {
    method: 'DELETE',
    headers: authHeaders()
  })
  return procesarRespuesta(respuesta, 'No se pudo eliminar el cliente')
}

export async function crearPedido(pedido) {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/pedidos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(pedido)
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }
  return procesarRespuesta(respuesta, 'No se pudo crear el pedido')
}

// Tarifa de envío para el checkout (pública). Solo informativa: el backend
// recalcula el envío al crear el pedido.
export async function obtenerTarifaEnvio({ departamento, ciudad, subtotal }, { signal } = {}) {
  const params = new URLSearchParams({
    departamento: String(departamento || ''),
    ciudad: String(ciudad || ''),
    subtotal: String(Number(subtotal) || 0)
  })
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/envio/tarifa?${params.toString()}`, { signal })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error('No se pudo conectar con el servidor', { cause: error })
  }
  return procesarRespuesta(respuesta, 'No se pudo calcular el costo de envío')
}

// Porcentaje de IVA vigente (público). Solo para MOSTRAR el desglose: el
// backend recalcula el IVA al crear el pedido o la venta.
export async function obtenerIvaVigente() {
  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/envio/iva`)
  } catch (error) {
    throw new Error('No se pudo conectar con el servidor', { cause: error })
  }
  const datos = await procesarRespuesta(respuesta, 'No se pudo consultar el IVA')
  return datos?.iva_porcentaje
}

export async function obtenerMisPedidos() {
  const respuesta = await fetch(`${API_URL}/api/pedidos/mis`, {
    headers: authHeaders()
  })
  return procesarRespuesta(respuesta, 'No se pudieron cargar tus pedidos')
}

export async function obtenerPedido(id) {
  const respuesta = await fetch(`${API_URL}/api/pedidos/${id}`, {
    headers: authHeaders()
  })
  return procesarRespuesta(respuesta, 'No se pudo cargar el pedido')
}

export async function cambiarEstadoPedido(id, estado) {
  const respuesta = await fetch(`${API_URL}/api/pedidos/${id}/estado`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ estado })
  })
  return procesarRespuesta(respuesta, 'No se pudo cambiar el estado del pedido')
}

export async function confirmarPagoPedido(id) {
  return peticionAdmin(`/api/pedidos/${id}/pago/confirmar`, {
    metodo: 'POST',
    mensajeError: 'No se pudo confirmar el pago'
  })
}

export async function rechazarPagoPedido(id) {
  return peticionAdmin(`/api/pedidos/${id}/pago/rechazar`, {
    metodo: 'POST',
    mensajeError: 'No se pudo rechazar el pago'
  })
}

// Sube el comprobante de pago de un pedido. El FormData fija el
// Content-Type multipart (con su boundary); no se debe enviar a mano.
// `idVenta` (opcional) asocia el comprobante a una venta adicional del pedido.
export async function subirComprobantePedido(id, archivo, { idVenta } = {}) {
  const formData = new FormData()
  // id_venta va antes del archivo para que multer lo tenga en req.body.
  if (idVenta !== undefined && idVenta !== null) {
    formData.append('id_venta', String(idVenta))
  }
  formData.append('comprobante', archivo)

  let respuesta
  try {
    respuesta = await fetch(`${API_URL}/api/pedidos/${id}/comprobantes`, {
      method: 'POST',
      headers: authHeaders(),
      body: formData
    })
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }
  return procesarRespuesta(respuesta, 'No se pudo subir el comprobante')
}

// Historial de comprobantes de pago de un pedido (más reciente primero).
export async function obtenerComprobantesPedido(id) {
  return peticionAdmin(`/api/pedidos/${id}/comprobantes`, {
    mensajeError: 'No se pudieron cargar los comprobantes'
  })
}

// El archivo se sirve con el token: se descarga como Blob para mostrarlo con
// un object URL y no exponer la URL privada del backend.
export async function obtenerArchivoComprobantePedido(id, idComprobante) {
  let respuesta
  try {
    respuesta = await fetch(
      `${API_URL}/api/pedidos/${id}/comprobantes/${idComprobante}/archivo`,
      { headers: authHeaders() }
    )
  } catch {
    throw new Error('No se pudo conectar con el servidor')
  }

  if (respuesta.status === 401) {
    localStorage.removeItem('token')
    localStorage.removeItem('usuario')
    window.location.href = '/'
    throw new Error('Sesión expirada')
  }

  if (!respuesta.ok) {
    const data = await respuesta.json().catch(() => ({}))
    const error = new Error(data.error || 'No se pudo cargar el comprobante')
    error.status = respuesta.status
    throw error
  }

  return respuesta.blob()
}

export async function aprobarComprobantePedido(id, idComprobante) {
  return peticionAdmin(
    `/api/pedidos/${id}/comprobantes/${idComprobante}/aprobar`,
    {
      metodo: 'POST',
      mensajeError: 'No se pudo aprobar el comprobante'
    }
  )
}

// Pago válido pero incompleto: registra el monto recibido y deja el
// comprobante en 'Parcial' (el cliente sube un complemento).
export async function aprobarParcialComprobantePedido(id, idComprobante, monto, nota) {
  return peticionAdmin(
    `/api/pedidos/${id}/comprobantes/${idComprobante}/aprobar-parcial`,
    {
      metodo: 'POST',
      cuerpo: { monto, nota },
      mensajeError: 'No se pudo aprobar parcialmente el comprobante'
    }
  )
}

// Comprobante que no se puede validar: queda en 'Corrección solicitada' con
// su motivo y el cliente sube uno nuevo. Con registrarAbono = true registra
// además un abono por el monto recibido.
export async function solicitarCorreccionComprobantePedido(
  id,
  idComprobante,
  { motivo, registrarAbono = false, monto = null }
) {
  return peticionAdmin(
    `/api/pedidos/${id}/comprobantes/${idComprobante}/solicitar-correccion`,
    {
      metodo: 'POST',
      cuerpo: registrarAbono
        ? { motivo, registrar_abono: true, monto }
        : { motivo, registrar_abono: false },
      mensajeError: 'No se pudo solicitar la corrección del comprobante'
    }
  )
}

export async function rechazarComprobantePedido(id, idComprobante, motivo) {
  return peticionAdmin(
    `/api/pedidos/${id}/comprobantes/${idComprobante}/rechazar`,
    {
      metodo: 'POST',
      cuerpo: { motivo },
      mensajeError: 'No se pudo rechazar el comprobante'
    }
  )
}

// ----- Favoritos (Mis favoritos del cliente) -----

// Lista completa de favoritos: id_producto, nombre, precio, imagen,
// categoría y si tiene stock disponible (más reciente primero).
export async function obtenerFavoritos() {
  return peticionAdmin('/api/favoritos', {
    mensajeError: 'No se pudieron cargar tus favoritos'
  })
}

// Solo los id_producto favoritos (para pintar los corazones rápido).
export async function obtenerIdsFavoritos() {
  return peticionAdmin('/api/favoritos/ids', {
    mensajeError: 'No se pudieron cargar tus favoritos'
  })
}

// Agrega un producto a favoritos; si ya estaba no se duplica (200 igual).
export async function agregarFavorito(idProducto) {
  return peticionAdmin(`/api/favoritos/${idProducto}`, {
    metodo: 'POST',
    mensajeError: 'No se pudo agregar el producto a tus favoritos'
  })
}

// Quita un producto de favoritos; si no estaba responde igual (200 igual).
export async function quitarFavorito(idProducto) {
  return peticionAdmin(`/api/favoritos/${idProducto}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo quitar el producto de tus favoritos'
  })
}

/* =========================================================
   5. ABONOS Y CONFIGURACIÓN DEL NEGOCIO
   ========================================================= */
export async function obtenerPedidos(filtros = {}) {
  const params = new URLSearchParams()
  Object.entries(filtros || {}).forEach(([clave, valor]) => {
    if (valor !== undefined && valor !== null && valor !== '') params.append(clave, valor)
  })
  const url = params.toString()
    ? `${API_URL}/api/pedidos?${params}`
    : `${API_URL}/api/pedidos`
  const respuesta = await fetch(url, {
    headers: authHeaders()
  })
  return procesarRespuesta(respuesta, 'No se pudieron cargar los pedidos')
}

export async function obtenerPedidosTodos(filtros = {}) {
  return obtenerPedidos({ ...filtros, todos: 1 })
}

// ----- Abonos (pedidos de contra entrega con pagos parciales) -----

// Lista desde la vista pedido_abonos: filas paginadas, resumen de cifras y
// paginación. pestana "saldo" devuelve solo los que deben dinero; "todos" el
// resto de contra entregas no canceladas.
export async function obtenerAbonos({
  pestana = 'saldo',
  q = '',
  pagina = 1,
  limite = 20
} = {}) {
  const params = new URLSearchParams({
    pestana,
    q,
    pagina: String(pagina),
    limite: String(limite)
  })
  return peticionAdmin(`/api/abonos?${params}`, {
    mensajeError: 'No se pudieron cargar los abonos'
  })
}

// Monto mínimo vigente para registrar un abono (se muestra en el formulario).
export async function obtenerConfiguracionAbonos() {
  return peticionAdmin('/api/abonos/configuracion', {
    mensajeError: 'No se pudo cargar la configuración de abonos'
  })
}

// Cambia el monto mínimo del abono (Abonos:Actualizar).
export async function actualizarConfiguracionAbonos(montoMinimo) {
  return peticionAdmin('/api/abonos/configuracion', {
    metodo: 'PUT',
    cuerpo: { monto_minimo: montoMinimo },
    mensajeError: 'No se pudo guardar la configuración de abonos'
  })
}

// Historial de abonos de UN pedido (el más reciente primero) y sus totales.
export async function obtenerAbonosPedido(id) {
  return peticionAdmin(`/api/pedidos/${id}/abonos`, {
    mensajeError: 'No se pudo cargar el historial de abonos'
  })
}

// Registra un abono nuevo. El backend valida el monto contra el mínimo y el
// saldo; 400 y 409 devuelven el mensaje para el toast. `claveIdempotencia`
// evita duplicar el pago si la misma petición se repite.
export async function registrarAbonoPedido(id, { monto, metodo, referencia, observacion, claveIdempotencia }) {
  return peticionAdmin(`/api/pedidos/${id}/abonos`, {
    metodo: 'POST',
    cuerpo: {
      monto,
      metodo,
      referencia,
      observacion,
      clave_idempotencia: claveIdempotencia
    },
    mensajeError: 'No se pudo registrar el abono'
  })
}

// Cobro al entregar con pago dividido (p. ej. Efectivo + Transferencia).
// `lineas` = [{ metodo, monto, referencia }]; el backend crea un abono por
// línea en una sola transacción y valida que la suma no supere el saldo.
export async function registrarPagosEntrega(id, { lineas, claveIdempotencia }) {
  return peticionAdmin(`/api/pedidos/${id}/pagos-entrega`, {
    metodo: 'POST',
    cuerpo: {
      lineas,
      clave_idempotencia: claveIdempotencia
    },
    mensajeError: 'No se pudieron registrar los pagos'
  })
}

// ----- Configuración del negocio -----

// Datos opcionales que aparecen en el comprobante de venta. Si la tabla aún
// no existe, la llamada falla y el PDF usa solo el nombre por defecto.
export async function obtenerConfiguracionNegocio() {
  return peticionAdmin('/api/configuracion/negocio', {
    mensajeError: 'No se pudo cargar la configuración del negocio'
  })
}

/* =========================================================
   6. VENTAS (módulo Ventas del panel)
   ========================================================= */

export async function obtenerVentas(filtros = {}) {
  return peticionAdmin(`/api/ventas${construirQuery(filtros)}`, {
    mensajeError: 'No se pudieron cargar las ventas'
  })
}

export async function obtenerVenta(id) {
  return peticionAdmin(`/api/ventas/${id}`, {
    mensajeError: 'No se pudo cargar la venta'
  })
}

// Indicadores del módulo Ventas: total, pagadas, pendientes, canceladas y
// valor total de las ventas pagadas.
export async function obtenerResumenVentas() {
  return peticionAdmin('/api/ventas/resumen', {
    mensajeError: 'No se pudo cargar el resumen de ventas'
  })
}

// La única transición permitida por el backend es Completada -> Anulada.
export async function anularVenta(id) {
  return peticionAdmin(`/api/ventas/${id}/estado`, {
    metodo: 'PATCH',
    cuerpo: { estado: 'Anulada' },
    mensajeError: 'No se pudo anular la venta'
  })
}

// Búsqueda de productos activos con stock para el selector por pasos.
export async function buscarProductosVenta(texto) {
  const params = new URLSearchParams({ q: texto })
  return peticionAdmin(`/api/ventas/productos?${params}`, {
    mensajeError: 'No se pudieron buscar los productos'
  })
}

// Tallas del producto con su stock total (incluye las agotadas).
export async function obtenerTallasVenta(idProducto) {
  return peticionAdmin(`/api/ventas/productos/${idProducto}/tallas`, {
    mensajeError: 'No se pudieron cargar las tallas'
  })
}

// Colores con stock > 0 para un producto y talla.
export async function obtenerColoresVenta(idProducto, idTalla) {
  const params = new URLSearchParams({ talla: idTalla })
  return peticionAdmin(
    `/api/ventas/productos/${idProducto}/colores?${params}`,
    { mensajeError: 'No se pudieron cargar los colores' }
  )
}

// Variante exacta (producto + talla + color) con stock y precio actuales.
export async function obtenerVarianteVenta(idProducto, idTalla, idColor) {
  const params = new URLSearchParams({ talla: idTalla, color: idColor })
  return peticionAdmin(
    `/api/ventas/productos/${idProducto}/variante?${params}`,
    { mensajeError: 'No se pudo cargar la variante' }
  )
}

// Clientes activos para el formulario de venta.
export async function obtenerClientesVenta() {
  return peticionAdmin('/api/ventas/clientes', {
    mensajeError: 'No se pudieron cargar los clientes'
  })
}

// Crea una venta en el mostrador. El precio lo toma el backend del producto.
export async function crearVenta(datos) {
  return peticionAdmin('/api/ventas', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo registrar la venta'
  })
}

// ----- Admin: Pedidos (selector para registrar pedido desde panel) -----

// Busca productos activos con stock para el selector de pedido (Pedido:Crear).
export async function buscarProductosPanel(texto) {
  const params = new URLSearchParams({ q: texto })
  return peticionAdmin(`/api/pedidos/panel/productos?${params}`, {
    mensajeError: 'No se pudieron buscar los productos'
  })
}

// Todas las variantes de un producto con stock y precio (Pedido:Crear).
export async function obtenerVariantesPanel(idProducto) {
  return peticionAdmin(`/api/pedidos/panel/productos/${idProducto}/variantes`, {
    mensajeError: 'No se pudieron cargar las variantes'
  })
}

// Crea un pedido desde el panel (Pedido:Crear). El precio lo toma el backend.
export async function crearPedidoPanel(datos) {
  return peticionAdmin('/api/pedidos/panel', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear el pedido'
  })
}

// Crea una venta adicional enlazada a un pedido Registrado con los productos
// agregados. El backend toma precios y stock; el pedido original no cambia.
// pago: 'ninguno' | 'aprobado' (con metodoPago).
export async function crearVentaAdicional(idPedido, { items, pago = 'ninguno', metodoPago } = {}) {
  return peticionAdmin(`/api/pedidos/${idPedido}/ventas-adicionales`, {
    metodo: 'POST',
    cuerpo: {
      items,
      pago,
      ...(pago === 'aprobado' ? { metodo_pago: metodoPago } : {})
    },
    mensajeError: 'No se pudieron agregar productos al pedido'
  })
}

/* =========================================================
   7. ADMIN: PRODUCTOS Y CATEGORÍAS
   ========================================================= */

export async function obtenerFirmaCloudinaryAdmin({ categoria, color, producto } = {}) {
  return peticionAdmin('/api/admin/cloudinary/firma', {
    metodo: 'POST',
    cuerpo: { categoria, color, producto },
    mensajeError: 'No se pudo obtener la firma para subir la imagen'
  })
}

export async function obtenerProductosAdmin() {
  return peticionAdmin('/api/admin/productos', {
    mensajeError: 'No se pudieron cargar los productos'
  })
}

export async function obtenerCatalogosAdmin() {
  return peticionAdmin('/api/admin/productos/catalogos', {
    mensajeError: 'No se pudieron cargar las opciones'
  })
}

export async function crearProductoAdmin(datos) {
  return peticionAdmin('/api/admin/productos', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear el producto'
  })
}

export async function actualizarProductoAdmin(id, datos) {
  return peticionAdmin(`/api/admin/productos/${id}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar el producto'
  })
}

export async function obtenerProductoAdmin(idProducto) {
  return peticionAdmin(`/api/admin/productos/producto/${idProducto}`, {
    mensajeError: 'No se pudo cargar el producto'
  })
}

export async function crearProductoCompletoAdmin(datos) {
  return peticionAdmin('/api/admin/productos/completo', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear el producto'
  })
}

export async function actualizarProductoCompletoAdmin(idProducto, datos) {
  return peticionAdmin(`/api/admin/productos/producto/${idProducto}/completo`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar el producto'
  })
}

// Elimina el producto completo (todas sus variantes). El backend responde
// 409 si alguna variante tiene pedidos o ventas.
export async function eliminarProductoCompletoAdmin(idProducto) {
  return peticionAdmin(`/api/admin/productos/producto/${idProducto}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo eliminar el producto'
  })
}

/* MI VESTIDOR (etapa 3): prendas virtuales por producto y color */

// { tablaDisponible, prendas: [{ id, color, version, textura, informe, ... }] }
export async function obtenerPrendasVirtualesAdmin(idProducto) {
  return peticionAdmin(`/api/admin/prendas-virtuales/producto/${idProducto}`, {
    mensajeError: 'No se pudieron cargar las prendas de MI VESTIDOR'
  })
}

// Crea o reemplaza la prenda virtual del producto en un color.
// datos: { color, tipo, texturaUrl, anclajes, preparacion }
export async function registrarPrendaVirtualAdmin(idProducto, datos) {
  return peticionAdmin(`/api/admin/prendas-virtuales/producto/${idProducto}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo registrar la prenda en MI VESTIDOR'
  })
}

export async function eliminarPrendaVirtualAdmin(idPrendaVirtual) {
  return peticionAdmin(`/api/admin/prendas-virtuales/${idPrendaVirtual}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo quitar la prenda de MI VESTIDOR'
  })
}

export async function cambiarEstadoProductoAdmin(id, estado) {
  return peticionAdmin(`/api/admin/productos/${id}/estado`, {
    metodo: 'PATCH',
    cuerpo: { estado },
    mensajeError: 'No se pudo cambiar el estado del producto'
  })
}

export async function eliminarProductoAdmin(id) {
  return peticionAdmin(`/api/admin/productos/${id}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo eliminar el producto'
  })
}

export async function obtenerCategoriasAdmin() {
  return peticionAdmin('/api/admin/categorias', {
    mensajeError: 'No se pudieron cargar las categorías'
  })
}

export async function crearCategoriaAdmin(datos) {
  return peticionAdmin('/api/admin/categorias', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear la categoría'
  })
}

export async function actualizarCategoriaAdmin(id, datos) {
  return peticionAdmin(`/api/admin/categorias/${encodeURIComponent(id)}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar la categoría'
  })
}

export async function cambiarEstadoCategoriaAdmin(id, estado) {
  return peticionAdmin(`/api/admin/categorias/${encodeURIComponent(id)}/estado`, {
    metodo: 'PATCH',
    cuerpo: { estado },
    mensajeError: 'No se pudo cambiar el estado de la categoría'
  })
}

export async function eliminarCategoriaAdmin(id) {
  return peticionAdmin(`/api/admin/categorias/${encodeURIComponent(id)}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo eliminar la categoría'
  })
}

/* =========================================================
   8. ADMIN: USUARIOS Y ROLES
   ========================================================= */

export async function obtenerUsuariosAdmin() {
  return peticionAdmin('/api/admin/usuarios', {
    mensajeError: 'No se pudieron cargar los usuarios'
  })
}

export async function obtenerRolesAdmin() {
  return peticionAdmin('/api/admin/usuarios/roles', {
    mensajeError: 'No se pudieron cargar los roles'
  })
}

export async function crearUsuarioAdmin(datos) {
  return peticionAdmin('/api/admin/usuarios', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear el usuario'
  })
}

export async function actualizarUsuarioAdmin(id, datos) {
  return peticionAdmin(`/api/admin/usuarios/${id}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar el usuario'
  })
}

export async function cambiarEstadoUsuarioAdmin(id, estado) {
  return peticionAdmin(`/api/admin/usuarios/${id}/estado`, {
    metodo: 'PATCH',
    cuerpo: { estado },
    mensajeError: 'No se pudo cambiar el estado del usuario'
  })
}

export async function reenviarInvitacionUsuarioAdmin(id) {
  return peticionAdmin(`/api/admin/usuarios/${id}/reenviar-invitacion`, {
    metodo: 'POST',
    mensajeError: 'No se pudo reenviar la invitación'
  })
}

export async function eliminarUsuarioAdmin(id) {
  return peticionAdmin(`/api/admin/usuarios/${id}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo eliminar el usuario'
  })
}

// ----- Roles (CRUD del módulo Roles) -----

export async function listarRolesAdmin() {
  return peticionAdmin('/api/admin/roles', {
    mensajeError: 'No se pudieron cargar los roles'
  })
}

export async function obtenerCatalogoPermisosAdmin() {
  return peticionAdmin('/api/admin/roles/permisos', {
    mensajeError: 'No se pudo cargar el catálogo de permisos'
  })
}

export async function crearRolAdmin(datos) {
  return peticionAdmin('/api/admin/roles', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear el rol'
  })
}

export async function actualizarRolAdmin(id, datos) {
  return peticionAdmin(`/api/admin/roles/${encodeURIComponent(id)}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar el rol'
  })
}

export async function cambiarEstadoRolAdmin(id, estado) {
  return peticionAdmin(`/api/admin/roles/${encodeURIComponent(id)}/estado`, {
    metodo: 'PATCH',
    cuerpo: { estado },
    mensajeError: 'No se pudo cambiar el estado del rol'
  })
}

export async function eliminarRolAdmin(id) {
  return peticionAdmin(`/api/admin/roles/${encodeURIComponent(id)}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo eliminar el rol'
  })
}

/* =========================================================
   9. ADMIN: TALLAS, COLORES, DOMICILIOS Y DASHBOARD
   ========================================================= */

// ----- Tallas (CRUD del módulo Tallas) -----

export async function obtenerTallasAdmin() {
  return peticionAdmin('/api/admin/tallas', {
    mensajeError: 'No se pudieron cargar las tallas'
  })
}

export async function crearTallaAdmin(datos) {
  return peticionAdmin('/api/admin/tallas', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear la talla'
  })
}

export async function actualizarTallaAdmin(id, datos) {
  return peticionAdmin(`/api/admin/tallas/${id}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar la talla'
  })
}

export async function cambiarEstadoTallaAdmin(id, estado) {
  return peticionAdmin(`/api/admin/tallas/${id}/estado`, {
    metodo: 'PATCH',
    cuerpo: { estado },
    mensajeError: 'No se pudo cambiar el estado de la talla'
  })
}

export async function eliminarTallaAdmin(id) {
  return peticionAdmin(`/api/admin/tallas/${id}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo eliminar la talla'
  })
}

// ----- Colores (CRUD del módulo Colores) -----

export async function obtenerColoresAdmin() {
  return peticionAdmin('/api/admin/colores', {
    mensajeError: 'No se pudieron cargar los colores'
  })
}

export async function crearColorAdmin(datos) {
  return peticionAdmin('/api/admin/colores', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear el color'
  })
}

export async function actualizarColorAdmin(id, datos) {
  return peticionAdmin(`/api/admin/colores/${id}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar el color'
  })
}

export async function cambiarEstadoColorAdmin(id, estado) {
  return peticionAdmin(`/api/admin/colores/${id}/estado`, {
    metodo: 'PATCH',
    cuerpo: { estado },
    mensajeError: 'No se pudo cambiar el estado del color'
  })
}

export async function eliminarColorAdmin(id) {
  return peticionAdmin(`/api/admin/colores/${id}`, {
    metodo: 'DELETE',
    mensajeError: 'No se pudo eliminar el color'
  })
}

// ----- Domicilios (módulo Domicilios del panel) -----

// Lista paginada de domicilios (lo nuevo primero). `q` busca por código,
// pedido, cliente, dirección, municipio o teléfono; el backend responde con
// { domicilios, total, pagina, porPagina, totalPaginas }.
export async function obtenerDomicilios({ q = '', pagina = 1, porPagina = 6 } = {}) {
  const params = new URLSearchParams({
    pagina: String(pagina),
    porPagina: String(porPagina)
  })
  if (q) params.set('q', q)
  return peticionAdmin(`/api/domicilios?${params}`, {
    mensajeError: 'No se pudieron cargar los domicilios'
  })
}

// Detalle completo de un domicilio, con los productos del pedido.
export async function obtenerDomicilio(id) {
  return peticionAdmin(`/api/domicilios/${id}`, {
    mensajeError: 'No se pudo cargar el domicilio'
  })
}

// Actualiza responsable, fecha programada y observaciones
// (Domicilios:Actualizar). El backend rechaza con 409 un domicilio
// Entregado o Cancelado.
export async function actualizarDomicilio(id, datos) {
  return peticionAdmin(`/api/domicilios/${id}`, {
    metodo: 'PATCH',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar el domicilio'
  })
}

// Avanza el estado: Pendiente -> En camino (exige responsable) y
// En camino -> Entregado. Sin retrocesos ni saltos: 409 si se intenta
// (Domicilios:Cambiar estado).
export async function cambiarEstadoDomicilio(id, estado, responsable) {
  return peticionAdmin(`/api/domicilios/${id}/estado`, {
    metodo: 'PATCH',
    cuerpo: {
      estado,
      ...(responsable !== undefined ? { responsable } : {})
    },
    mensajeError: 'No se pudo cambiar el estado del domicilio'
  })
}

// Registra un domicilio SOLO para un pedido que aún no tenga uno
// (Domicilios:Crear). datos: { id_pedido, metodo_envio?, direccion? }.
export async function crearDomicilio(datos) {
  return peticionAdmin('/api/domicilios', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo registrar el domicilio'
  })
}

// Define el costo de envío del pedido SOLO mientras esté pendiente
// (Domicilios:Actualizar); cambia el total del pedido y la venta.
export async function definirCostoEnvioDomicilio(id, costo) {
  return peticionAdmin(`/api/domicilios/${id}/costo-envio`, {
    metodo: 'PATCH',
    cuerpo: { costo },
    mensajeError: 'No se pudo definir el costo de envío'
  })
}

// ----- Dashboard (módulo Dashboard del panel) -----

// Resumen general del panel entre dos fechas (YYYY-MM-DD). El backend
// responde con ingresos, ventas por día, pedidos por estado, saldo
// pendiente de abonos, domicilios, top de productos, inventario,
// métodos de pago y clientes activos (Dashboard:Consultar).
export async function obtenerDashboard(desde, hasta) {
  const params = new URLSearchParams()
  if (desde) params.set('desde', desde)
  if (hasta) params.set('hasta', hasta)
  const query = params.toString()
  return peticionAdmin(`/api/admin/dashboard${query ? `?${query}` : ''}`, {
    mensajeError: 'No se pudo cargar el dashboard'
  })
}

/* =========================================================
   10. PROVEEDORES
   ========================================================= */

export async function listarProveedoresAdmin(filtros = {}) {
  return peticionAdmin(`/api/admin/proveedores${construirQuery(filtros)}`, {
    mensajeError: 'No se pudieron cargar los proveedores'
  })
}

export async function obtenerProveedorAdmin(id) {
  return peticionAdmin(`/api/admin/proveedores/${id}`, {
    mensajeError: 'No se pudo cargar el proveedor'
  })
}

export async function crearProveedorAdmin(datos) {
  return peticionAdmin('/api/admin/proveedores', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo crear el proveedor'
  })
}

export async function actualizarProveedorAdmin(id, datos) {
  return peticionAdmin(`/api/admin/proveedores/${id}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar el proveedor'
  })
}

export async function cambiarEstadoProveedorAdmin(id, estado) {
  return peticionAdmin(`/api/admin/proveedores/${id}/estado`, {
    metodo: 'PATCH',
    cuerpo: { estado },
    mensajeError: 'No se pudo cambiar el estado del proveedor'
  })
}

/* =========================================================
   11. COMPRAS (fase de lectura)
   ========================================================= */

export async function listarComprasAdmin(filtros = {}) {
  return peticionAdmin(`/api/admin/compras${construirQuery(filtros)}`, {
    mensajeError: 'No se pudieron cargar las compras'
  })
}

export async function obtenerCompraAdmin(id) {
  return peticionAdmin(`/api/admin/compras/${id}`, {
    mensajeError: 'No se pudo cargar la compra'
  })
}

export async function buscarVariantesCompraAdmin(q = '') {
  return peticionAdmin(`/api/admin/compras/variantes${construirQuery({ q, limite: 50 })}`, {
    mensajeError: 'No se pudieron buscar los productos'
  })
}

export async function crearCompraAdmin(datos) {
  return peticionAdmin('/api/admin/compras', {
    metodo: 'POST',
    cuerpo: datos,
    mensajeError: 'No se pudo registrar la compra'
  })
}

export async function actualizarCompraAdmin(id, datos) {
  return peticionAdmin(`/api/admin/compras/${id}`, {
    metodo: 'PUT',
    cuerpo: datos,
    mensajeError: 'No se pudo actualizar la compra'
  })
}

export async function anularCompraAdmin(id) {
  return peticionAdmin(`/api/admin/compras/${id}/anular`, {
    metodo: 'POST',
    mensajeError: 'No se pudo anular la compra'
  })
}
export async function confirmarCompraAdmin(id) {
  return peticionAdmin(`/api/admin/compras/${id}/confirmar`, { metodo: 'POST', mensajeError: 'No se pudo confirmar la compra' })
}
export async function registrarRecepcionCompraAdmin(id, datos) {
  return peticionAdmin(`/api/admin/compras/${id}/recepciones`, { metodo: 'POST', cuerpo: datos, mensajeError: 'No se pudo registrar la recepción' })
}
export async function cerrarCompraAdmin(id) {
  return peticionAdmin(`/api/admin/compras/${id}/cerrar`, { metodo: 'POST', mensajeError: 'No se pudo cerrar la compra' })
}
export async function registrarPagoCompraAdmin(id, datos) {
  return peticionAdmin(`/api/admin/compras/${id}/pago`, { metodo: 'POST', cuerpo: datos, mensajeError: 'No se pudo registrar el pago' })
}
export async function aplicarSaldoCompraAdmin(id, datos) {
  return peticionAdmin(`/api/admin/compras/${id}/aplicar-saldo`, { metodo: 'POST', cuerpo: datos, mensajeError: 'No se pudo aplicar el saldo' })
}
