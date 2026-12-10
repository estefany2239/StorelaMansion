// Pruebas de las rutas de MI VESTIDOR (etapa 3, T4–T5) SIN base de datos.
//
// Ejecutar desde backend/:  node tests/test-prendas-virtuales.mjs
//
// A diferencia de las demás pruebas del backend, esta NO necesita el servidor
// ni backend/.env ni Postgres: monta la app en memoria (puerto efímero) y
// sustituye pool.query por una base de datos SIMULADA. Por eso comprueba la
// lógica de las rutas (permisos, validación, respuestas, compatibilidad sin
// tabla), pero NO la sintaxis SQL contra un Postgres real: eso queda para
// cuando se ejecute la migración en una copia de la base de datos.

import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { monitorEventLoopDelay } from 'node:perf_hooks'

process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex') // secreto solo de esta prueba
process.env.CLOUDINARY_CLOUD_NAME = 'tienda-prueba'
delete process.env.DATABASE_URL

const { default: jwt } = await import('jsonwebtoken')
const { pool } = await import('../src/config/db.js')
const { default: app } = await import('../src/app.js')
const servicio = await import('../src/services/prendasVirtuales.js')
const revalidacion = await import('../src/services/revalidacionPrenda.js')
const { reiniciarRegistroFallosPrenda } = await import('../src/routes/productos.js')
const { RUTAS_PUBLICAS } = await import('../src/middlewares/rutasPublicas.js')

let fallos = 0
// Errores registrados por el backend (console.error), para comprobar el diagnóstico.
const erroresRegistrados = []
const consoleErrorOriginal = console.error
console.error = (...args) => { erroresRegistrados.push(args.map(String).join(' ')) }

const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}

// ---------------------------------------------------------------------------
// Base de datos simulada
// ---------------------------------------------------------------------------
const db = {
  tabla: true,
  romperCatalogoUnaVez: false,
  // I1: error que lanza la consulta del catálogo CON prenda_virtual (cada vez,
  // hasta que se limpie), la consulta SIN ella y la comprobación to_regclass.
  errorCatalogoConPrenda: null,
  errorCatalogoSinPrenda: null,
  errorRegclass: null,
  consultas: [],
  usuarios: {
    1: { estado: true, rol: 'Administrador' }, 2: { estado: true, rol: 'Vendedor' }, 3: { estado: true, rol: 'Consulta' },
    4: { estado: true, rol: 'Creador' }, 5: { estado: true, rol: 'Editor' },
  },
  permisos: {
    1: ['Productos:Consultar', 'Productos:Crear', 'Productos:Actualizar', 'Productos:Eliminar'],
    2: [],
    3: ['Productos:Consultar'],
    4: ['Productos:Consultar', 'Productos:Crear'], // I4: solo crear
    5: ['Productos:Consultar', 'Productos:Actualizar'], // I4: solo actualizar
  },
  productos: { 49: { categoria: 'Camisetas', estado: true }, 50: { categoria: 'Buzos', estado: true }, 51: { categoria: 'Camisetas', estado: false } },
  colores: { 49: [{ id_color: 1, nombre: 'Negro' }, { id_color: 2, nombre: 'Rosado' }], 50: [{ id_color: 1, nombre: 'Negro' }], 51: [{ id_color: 3, nombre: 'Azul' }] },
  prendas: [],
  inserciones: [],
  // I7: transacciones y fallos simulados.
  coloresBorrados: new Set(),
  usuariosBorrados: new Set(),
  interceptar: null, // async (sentencia, valores) => antes de ejecutarla (carreras, errores)
  sentenciasTx: [],
  conexiones: { abiertas: 0, liberadas: 0, destruidas: 0 },
  cambiosTx: null,
  siguienteId: 1,
}
const nombreColor = (id) => Object.values(db.colores).flat().find((c) => c.id_color === id)?.nombre
const errorSinTabla = () => Object.assign(new Error('relation "prenda_virtual" does not exist'), { code: '42P01' })

pool.query = async (sql, valores = []) => {
  const texto = String(sql)
  db.consultas.push(texto)
  if (texto.includes('FROM usuario u') && texto.includes('LEFT JOIN rol r')) {
    const u = db.usuarios[valores[0]]
    return { rows: u ? [{ id_usuario: valores[0], estado: u.estado, cambio_contrasena_obligatorio: false, rol: u.rol }] : [] }
  }
  if (texto.includes('JOIN rol_permiso') && texto.includes('ORDER BY p.nombre')) {
    // obtenerPermisos(idUsuario): todos los permisos del rol, leídos de la BD.
    return { rows: (db.permisos[valores[0]] || []).map((nombre) => ({ nombre })) }
  }
  if (texto.includes('JOIN rol_permiso')) {
    const lista = db.permisos[valores[0]] || []
    const pedidos = Array.isArray(valores[1]) ? valores[1] : [valores[1]]
    return { rows: pedidos.some((p) => lista.includes(p)) ? [{ '?column?': 1 }] : [] }
  }
  if (texto.includes('information_schema.columns')) {
    return { rows: ['imagen', 'imagenes', 'imagenes_por_color'].map((column_name) => ({ column_name })) }
  }
  if (texto.includes('to_regclass')) {
    if (db.errorRegclass) throw db.errorRegclass
    return { rows: [{ existe: db.tabla }] }
  }
  if (texto.includes('FROM producto_variante v') && texto.includes('JOIN producto p')) {
    // Catálogo público.
    if (texto.includes('prenda_virtual pv')) {
      if (!db.tabla) throw errorSinTabla()
      if (db.romperCatalogoUnaVez) { db.romperCatalogoUnaVez = false; throw errorSinTabla() }
      if (db.errorCatalogoConPrenda) throw db.errorCatalogoConPrenda
    } else if (db.errorCatalogoSinPrenda) {
      throw db.errorCatalogoSinPrenda
    }
    const filas = []
    let idVariante = 200
    for (const [id, p] of Object.entries(db.productos)) {
      if (!p.estado) continue
      for (const c of db.colores[id]) {
        const pv = texto.includes('prenda_virtual pv')
          ? db.prendas.find((x) => x.id_producto === Number(id) && x.id_color === c.id_color && x.activa)
          : null
        filas.push({
          id_variante: idVariante++, id_producto: Number(id), nombre: `P${id}`, precio: 10, genero: 'unisex', categoria: p.categoria,
          talla: 'M', color: c.nombre, codigo_hex: '#000', stock: 3, imagen_variante: '', imagen_producto: '', imagenes_producto: [], imagenes_por_color_producto: {},
          prenda_virtual: pv ? { id: pv.id_prenda_virtual, tipo: pv.tipo, textura: pv.textura_url, version: pv.version, ancho: pv.anclajes.imagen.ancho, alto: pv.anclajes.imagen.alto } : null,
        })
      }
    }
    return { rows: filas }
  }
  if (texto.includes('FROM producto p LEFT JOIN categoria')) {
    const p = db.productos[valores[0]]
    return { rows: p ? [{ id_producto: valores[0], categoria: p.categoria }] : [] }
  }
  if (texto.includes('SELECT id_color FROM color WHERE id_color = $1 FOR KEY SHARE')) {
    const existe = Object.values(db.colores).flat().some((c) => c.id_color === valores[0]) && !db.coloresBorrados.has(valores[0])
    return { rows: existe ? [{ id_color: valores[0] }] : [] }
  }
  if (texto.includes('SELECT DISTINCT co.id_color')) {
    // Sin ORDER BY, PostgreSQL no garantiza orden: se devuelven tal cual
    // (desordenados en los casos de I5); con ORDER BY co.id_color, ordenados.
    const filas = [...(db.colores[valores[0]] || [])]
    return { rows: /ORDER BY co\.id_color/.test(texto) ? filas.sort((a, b) => a.id_color - b.id_color) : filas }
  }
  if (/prenda_virtual/.test(texto) && !db.tabla) throw errorSinTabla()
  if (texto.startsWith('\n  SELECT pv.id_prenda_virtual') || texto.includes('FROM prenda_virtual pv\n    JOIN color')) {
    return { rows: db.prendas.filter((x) => x.id_producto === valores[0]).map((x) => ({ ...x, color: nombreColor(x.id_color) })) }
  }
  if (texto.includes('INSERT INTO prenda_virtual')) {
    // Imita ON CONFLICT según el TEXTO de la sentencia: DO NOTHING no
    // devuelve filas; DO UPDATE aplica su SET (creado_por / actualizado_por
    // solo cambian si el SET los nombra). La comprobación de existencia y la
    // escritura son un solo paso, como en PostgreSQL.
    const [id_producto, id_color, tipo, textura_url, anclajes, version_preparacion, sha256_foto, informe, usuario] = valores
    db.inserciones.push({ usuario, doNothing: /DO NOTHING/.test(texto) })
    // Claves foráneas (I7): como PostgreSQL, 23503 con el nombre por defecto.
    const errorFk = (constraint) => Object.assign(new Error(`insert or update on table "prenda_virtual" violates foreign key constraint "${constraint}"`),
      { code: '23503', constraint, detail: 'Key (id)=(…) is not present in table …', table: 'prenda_virtual' })
    if (!db.productos[id_producto]) throw errorFk('prenda_virtual_id_producto_fkey')
    if (db.coloresBorrados.has(id_color)) throw errorFk('prenda_virtual_id_color_fkey')
    if (db.usuariosBorrados.has(usuario)) throw errorFk('prenda_virtual_creado_por_fkey')
    let fila = db.prendas.find((x) => x.id_producto === id_producto && x.id_color === id_color)
    db.cambiosTx?.push({ id: fila?.id_prenda_virtual ?? db.siguienteId, antes: fila ? structuredClone(fila) : null })
    const creada = !fila
    const datos = { tipo, textura_url, anclajes: JSON.parse(anclajes), version_preparacion, sha256_foto, informe: JSON.parse(informe), activa: true, fecha_actualizacion: new Date().toISOString() }
    if (fila) {
      if (/DO NOTHING/.test(texto)) return { rows: [] }
      if (!texto.includes('DO UPDATE SET')) throw Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' })
      const set = texto.slice(texto.indexOf('DO UPDATE SET'), texto.indexOf('RETURNING'))
      Object.assign(fila, datos, { version: fila.version + 1 })
      if (/actualizado_por = EXCLUDED\.creado_por/.test(set)) fila.actualizado_por = usuario
      if (/(^|[\s,])creado_por\s*=/.test(set)) fila.creado_por = usuario
    } else {
      fila = { id_prenda_virtual: db.siguienteId++, id_producto, id_color, ...datos, creado_por: usuario, actualizado_por: null, version: 1 }
      db.prendas.push(fila)
    }
    return { rows: [{ ...fila, creada }] }
  }
  if (texto.includes('DELETE FROM prenda_virtual')) {
    const i = db.prendas.findIndex((x) => x.id_prenda_virtual === valores[0])
    if (i < 0) return { rows: [] }
    const [fila] = db.prendas.splice(i, 1)
    return { rows: [fila] }
  }
  if (texto.includes('SELECT pv.anclajes')) {
    const x = db.prendas.find((f) => f.id_prenda_virtual === valores[0] && f.activa && db.productos[f.id_producto]?.estado)
    return { rows: x ? [{ anclajes: x.anclajes, version: x.version }] : [] }
  }
  throw new Error(`Consulta no simulada: ${texto.slice(0, 120)}`)
}
// Transacciones simuladas (I7). Cada conexión registra sus sentencias; un
// ROLLBACK deshace SOLO los cambios de esa transacción (como PostgreSQL), de
// modo que dos peticiones simultáneas no se pisan. db.interceptar permite
// provocar carreras o errores justo antes de una sentencia.
const consultaSimulada = pool.query
pool.connect = async () => {
  db.conexiones.abiertas += 1
  let cambios = null
  let liberada = false
  return {
    query: async (sql, valores = []) => {
      if (liberada) throw new Error('consulta sobre una conexión ya liberada')
      const t = String(sql).trim()
      db.sentenciasTx.push(t)
      if (db.interceptar) await db.interceptar(t, valores)
      if (t === 'BEGIN') { cambios = []; return { rows: [] } }
      if (t === 'COMMIT') { cambios = null; return { rows: [] } }
      if (t === 'ROLLBACK') {
        for (const { id, antes } of (cambios ?? []).reverse()) {
          const i = db.prendas.findIndex((x) => x.id_prenda_virtual === id)
          if (antes === null) { if (i >= 0) db.prendas.splice(i, 1) } else if (i >= 0) db.prendas[i] = antes
        }
        cambios = null
        return { rows: [] }
      }
      if (t.startsWith('SET LOCAL')) return { rows: [] }
      db.cambiosTx = cambios // consultaSimulada es síncrona hasta devolver: no se mezcla con otra conexión
      try { return await consultaSimulada(sql, valores) } finally { db.cambiosTx = null }
    },
    release: (destruir) => {
      if (liberada) throw new Error('release doble')
      liberada = true
      db.conexiones.liberadas += 1
      if (destruir) db.conexiones.destruidas += 1
    },
  }
}

// ---------------------------------------------------------------------------
// Servidor en memoria
// ---------------------------------------------------------------------------
const servidor = app.listen(0, '127.0.0.1')
await new Promise((r) => servidor.once('listening', r))
const BASE = `http://127.0.0.1:${servidor.address().port}/api`
const token = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '5m' })
const pedir = async (metodo, ruta, { cuerpo, usuario } = {}) => {
  const headers = {}
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json'
  if (usuario) headers.Authorization = `Bearer ${token(usuario)}`
  const r = await fetch(`${BASE}${ruta}`, { method: metodo, headers, body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined })
  let datos = null
  try { datos = await r.json() } catch { /* sin cuerpo */ }
  return { status: r.status, datos, headers: r.headers }
}

// Anclajes y datos válidos (los de la Clemont rosada preparada automáticamente).
const ANCLAJES = {
  version: 1, coordenadas: 'UV 0..1 sobre la imagen; origen arriba-izquierda', lados: 'imagen', tipo: 'preparada automáticamente (MI VESTIDOR, etapa 3)',
  imagen: { ancho: 1024, alto: 936 },
  cuerpo: {
    limiteSuperior: 0.0926, hombroIzquierdo: { x: 0.1776, y: 0.241 }, hombroDerecho: { x: 0.8232, y: 0.2402 }, axilaIzquierda: { x: 0.2058, y: 0.5997 },
    axilaDerecha: { x: 0.7957, y: 0.603 }, dobladilloIzquierdo: { x: 0.2218, y: 0.8565 }, dobladilloDerecho: { x: 0.7797, y: 0.8574 }, limiteInferior: 0.8741,
  },
  mangas: {
    izquierda: { raizSuperior: { x: 0.1776, y: 0.241 }, raizInferior: { x: 0.2058, y: 0.5997 }, puntaSuperior: { x: 0.0008, y: 0.5279 }, puntaInferior: { x: 0.1524, y: 0.6622 } },
    derecha: { raizSuperior: { x: 0.8232, y: 0.2402 }, raizInferior: { x: 0.7957, y: 0.603 }, puntaSuperior: { x: 0.9992, y: 0.5229 }, puntaInferior: { x: 0.8483, y: 0.6597 } },
  },
  preparacion: { version: 'e3-auto-1', puntos: 12, origen: 'E2 (sin correcciones manuales)' },
}
const TEXTURA = 'https://res.cloudinary.com/tienda-prueba/image/upload/v1765000000/storelamansion/productos/camisetas/negro/clemont-vestidor-a1b2c3.webp'
const PREPARACION = {
  decision: 'aprobada', version: 'e3-auto-1', sha256: 'a'.repeat(64),
  avisos: [{ codigo: 'margen-ajustado', mensaje: 'La prenda roza el borde.' }],
  geometria: { valida: true, poses: 20, peor: { invertidos: 0.0099, estiramientoP99: 1.82, compresionP01: 0.43 } },
}
const cuerpoValido = (cambios = {}) => ({ color: 'negro', tipo: 'camiseta', texturaUrl: TEXTURA, anclajes: ANCLAJES, preparacion: PREPARACION, ...cambios })

try {
  console.log('--- Esquema (servicio) ---')
  comprobar('anclajes válidos → aceptados', !servicio.validarAnclajes(ANCLAJES).error)
  const limpio = servicio.validarAnclajes({ ...ANCLAJES, extra: '<script>', recurso: 'x' }).anclajes
  comprobar('campos desconocidos se descartan', limpio && !('extra' in limpio) && !('recurso' in limpio))
  const conCuello = structuredClone(ANCLAJES); conCuello.cuerpo.cuelloCentro = { x: 0.5, y: 0.15 }
  comprobar('cuelloCentro (13 puntos) aceptado y conservado', servicio.validarAnclajes(conCuello).anclajes?.cuerpo.cuelloCentro?.y === 0.15)
  const casos = [
    ['versión 2', { ...ANCLAJES, version: 2 }],
    ['lados «persona»', { ...ANCLAJES, lados: 'persona' }],
    ['con bloque frente (D5)', { ...ANCLAJES, frente: {} }],
    ['punto fuera de 0..1', (() => { const j = structuredClone(ANCLAJES); j.cuerpo.hombroIzquierdo.x = 1.2; return j })()],
    ['costura rota (raíz ≠ hombro)', (() => { const j = structuredClone(ANCLAJES); j.mangas.izquierda.raizSuperior.y = 0.3; return j })()],
    ['orden vertical incorrecto', (() => { const j = structuredClone(ANCLAJES); j.cuerpo.axilaDerecha.y = 0.2; j.mangas.derecha.raizInferior.y = 0.2; return j })()],
    ['lados cruzados', (() => { const j = structuredClone(ANCLAJES); j.cuerpo.dobladilloIzquierdo.x = 0.9; return j })()],
    ['dimensiones decimales', { ...ANCLAJES, imagen: { ancho: 1024.5, alto: 936 } }],
    ['texto en vez de objeto', 'hola'],
  ]
  for (const [nombre, j] of casos) comprobar(`anclajes rechazados: ${nombre}`, Boolean(servicio.validarAnclajes(j).error))
  comprobar('textura válida', !servicio.validarTexturaUrl(TEXTURA).error)
  for (const [nombre, url] of [
    ['otro dominio', 'https://evil.example/storelamansion/productos/a.webp'],
    ['otra cuenta de Cloudinary', TEXTURA.replace('tienda-prueba', 'otra')],
    ['fuera de la carpeta de productos', TEXTURA.replace('storelamansion/productos', 'otra/carpeta')],
    ['con transformación f_auto', TEXTURA.replace('/upload/', '/upload/f_auto/')],
    ['JPG (sin transparencia)', TEXTURA.replace('.webp', '.jpg')],
    ['http', TEXTURA.replace('https', 'http')],
    ['ruta con %2e%2e', TEXTURA.replace('productos/camisetas', 'productos/%2e%2e/%2e%2e/otra')],
    ['ruta con %2f', TEXTURA.replace('camisetas/negro', 'camisetas%2fnegro')],
    ['cualquier % en la ruta', TEXTURA.replace('clemont-vestidor', 'clemont%20vestidor')],
  ]) comprobar(`textura rechazada: ${nombre}`, Boolean(servicio.validarTexturaUrl(url).error))

  console.log('\n--- I2: cuenta de Cloudinary obligatoria ---')
  comprobar('ruta válida de la cuenta configurada → aceptada', servicio.validarTexturaUrl(TEXTURA).url === TEXTURA)
  comprobar('ruta válida sin versión (v123/) → aceptada', !servicio.validarTexturaUrl(TEXTURA.replace('v1765000000/', '')).error)
  comprobar('cuenta incorrecta → rechazada', /cuenta de Cloudinary de la tienda/.test(servicio.validarTexturaUrl(TEXTURA.replace('tienda-prueba', 'tienda-prueba2')).error ?? ''))
  comprobar('cuenta incorrecta aunque la carpeta coincida → rechazada', Boolean(servicio.validarTexturaUrl(TEXTURA, 'otra-cuenta').error))
  for (const [nombre, valor] of [['sin definir', undefined], ['vacía', ''], ['solo espacios', '   ']]) {
    const guardado = process.env.CLOUDINARY_CLOUD_NAME
    if (valor === undefined) delete process.env.CLOUDINARY_CLOUD_NAME
    else process.env.CLOUDINARY_CLOUD_NAME = valor
    const r = servicio.validarTexturaUrl(TEXTURA)
    process.env.CLOUDINARY_CLOUD_NAME = guardado
    comprobar(`CLOUDINARY_CLOUD_NAME ${nombre} → rechazada (503, cloudinary-no-configurado)`, Boolean(r.error) && r.estado === 503 && r.codigo === 'cloudinary-no-configurado' && !r.url)
  }
  comprobar('sin cuenta: tampoco se acepta otra cuenta cualquiera', Boolean(servicio.validarTexturaUrl(TEXTURA.replace('tienda-prueba', 'cualquiera'), '').error))
  // I3: decision y geometria del cliente se IGNORAN (ni se exigen ni se guardan).
  const prepIgnorada = servicio.validarPreparacion({ ...PREPARACION, decision: 'rechazada', geometria: { valida: false, peor: { invertidos: 9 } } })
  comprobar('validarPreparacion ignora decision y geometria del cliente', !prepIgnorada.error && !('decision' in prepIgnorada) && !('geometria' in prepIgnorada) && !('informe' in prepIgnorada))
  comprobar('validarPreparacion acepta una preparación sin decision ni geometria', !servicio.validarPreparacion({ version: 'e3-auto-1' }).error)
  comprobar('versión de preparación no admitida → rechazada', Boolean(servicio.validarPreparacion({ ...PREPARACION, version: 'e9-inventada' }).error) &&
    Boolean(servicio.validarPreparacion({ ...PREPARACION, version: undefined }).error))
  comprobar('las versiones admitidas incluyen la actual del proceso (e3-auto-1)', servicio.VERSIONES_PREPARACION.includes('e3-auto-1'))
  comprobar('SHA-256 mal formado rechazado', Boolean(servicio.validarPreparacion({ ...PREPARACION, sha256: 'xyz' }).error))

  console.log('\n--- Permisos y sesión ---')
  comprobar('lista blanca: solo GET /api/prendas-virtuales/* es pública', RUTAS_PUBLICAS.includes('GET /api/prendas-virtuales/*') &&
    !RUTAS_PUBLICAS.some((r) => r.includes('admin')))
  comprobar('GET admin sin token → 401', (await pedir('GET', '/admin/prendas-virtuales/producto/49')).status === 401)
  comprobar('PUT admin sin token → 401', (await pedir('PUT', '/admin/prendas-virtuales/producto/49', { cuerpo: cuerpoValido() })).status === 401)
  comprobar('vendedor sin permisos: GET → 403', (await pedir('GET', '/admin/prendas-virtuales/producto/49', { usuario: 2 })).status === 403)
  comprobar('vendedor sin permisos: PUT → 403', (await pedir('PUT', '/admin/prendas-virtuales/producto/49', { usuario: 2, cuerpo: cuerpoValido() })).status === 403)
  comprobar('solo «Consultar»: GET → 200', (await pedir('GET', '/admin/prendas-virtuales/producto/49', { usuario: 3 })).status === 200)
  comprobar('solo «Consultar»: PUT → 403', (await pedir('PUT', '/admin/prendas-virtuales/producto/49', { usuario: 3, cuerpo: cuerpoValido() })).status === 403)
  comprobar('solo «Consultar»: DELETE → 403', (await pedir('DELETE', '/admin/prendas-virtuales/1', { usuario: 3 })).status === 403)

  console.log('\n--- Sin tabla (migración pendiente) ---')
  db.tabla = false
  servicio.reiniciarCacheTabla()
  const sinTablaGet = await pedir('GET', '/admin/prendas-virtuales/producto/49', { usuario: 1 })
  comprobar('GET admin → 200 con tablaDisponible=false', sinTablaGet.status === 200 && sinTablaGet.datos.tablaDisponible === false)
  const sinTablaPut = await pedir('PUT', '/admin/prendas-virtuales/producto/49', { usuario: 1, cuerpo: cuerpoValido() })
  comprobar('PUT admin → 503 «tabla-no-disponible»', sinTablaPut.status === 503 && sinTablaPut.datos.codigo === 'tabla-no-disponible')
  const catalogoSinTabla = await pedir('GET', '/productos')
  comprobar('catálogo sin tabla → 200, prenda_virtual null en todas las filas', catalogoSinTabla.status === 200 &&
    catalogoSinTabla.datos.length > 0 && catalogoSinTabla.datos.every((f) => f.prenda_virtual === null))
  comprobar('catálogo sin tabla: la consulta no menciona prenda_virtual', !db.consultas.filter((q) => q.includes('FROM producto_variante v')).at(-1).includes('prenda_virtual pv'))
  comprobar('anclajes públicos sin tabla → 404', (await pedir('GET', '/prendas-virtuales/1/anclajes')).status === 404)

  console.log('\n--- Con tabla ---')
  db.tabla = true
  servicio.reiniciarCacheTabla()
  const creada = await pedir('PUT', '/admin/prendas-virtuales/producto/49', { usuario: 1, cuerpo: cuerpoValido() })
  comprobar('registro → 201', creada.status === 201, JSON.stringify(creada.datos).slice(0, 200))
  comprobar('registro: color canónico de la tabla y versión 1', creada.datos.color === 'Negro' && creada.datos.version === 1 && creada.datos.id_color === 1)
  const guardada = db.prendas[0]
  comprobar('registro: anclajes guardados limpios (sin campos extra)', guardada && !('extra' in guardada.anclajes) && guardada.anclajes.version === 1)
  comprobar('registro: informe con geometría y avisos, sin la foto', guardada.informe.geometria.valida === true && guardada.informe.avisos.length === 1 && guardada.sha256_foto === 'a'.repeat(64))
  comprobar('registro: guarda quién lo hizo', guardada.creado_por === 1)
  const reemplazo = await pedir('PUT', '/admin/prendas-virtuales/producto/49', { usuario: 1, cuerpo: cuerpoValido({ color: 'Negro ' }) })
  comprobar('reemplazo del mismo color → 200 y versión 2 (misma fila)', reemplazo.status === 200 && reemplazo.datos.version === 2 && db.prendas.length === 1)
  for (const [nombre, ruta, cuerpo, esperado] of [
    ['color que el producto no tiene', '/admin/prendas-virtuales/producto/49', cuerpoValido({ color: 'Verde' }), 400],
    ['categoría que no es camisetas', '/admin/prendas-virtuales/producto/50', cuerpoValido(), 400],
    ['producto inexistente', '/admin/prendas-virtuales/producto/999', cuerpoValido(), 404],
    ['id de producto no numérico', '/admin/prendas-virtuales/producto/abc', cuerpoValido(), 400],
    ['tipo no registrado', '/admin/prendas-virtuales/producto/49', cuerpoValido({ tipo: 'pantaloneta' }), 400],
    ['tipo «__proto__»', '/admin/prendas-virtuales/producto/49', cuerpoValido({ tipo: '__proto__' }), 400],
    ['textura de otro dominio', '/admin/prendas-virtuales/producto/49', cuerpoValido({ texturaUrl: 'https://evil.example/a.webp' }), 400],
    ['anclajes inválidos', '/admin/prendas-virtuales/producto/49', cuerpoValido({ anclajes: { version: 1 } }), 400],
    ['versión de preparación no admitida', '/admin/prendas-virtuales/producto/49', cuerpoValido({ preparacion: { ...PREPARACION, version: 'e9-inventada' } }), 400],
    ['sin color', '/admin/prendas-virtuales/producto/49', cuerpoValido({ color: '' }), 400],
  ]) {
    const r = await pedir('PUT', ruta, { usuario: 1, cuerpo })
    comprobar(`PUT rechazado (${nombre}) → ${esperado}`, r.status === esperado && typeof r.datos?.error === 'string', `${r.status} ${r.datos?.error}`)
  }
  {
    const guardado = process.env.CLOUDINARY_CLOUD_NAME
    delete process.env.CLOUDINARY_CLOUD_NAME
    const r = await pedir('PUT', '/admin/prendas-virtuales/producto/49', { usuario: 1, cuerpo: cuerpoValido() })
    process.env.CLOUDINARY_CLOUD_NAME = guardado
    comprobar('PUT sin CLOUDINARY_CLOUD_NAME → 503 «cloudinary-no-configurado»', r.status === 503 && r.datos?.codigo === 'cloudinary-no-configurado', `${r.status} ${JSON.stringify(r.datos)}`)
    const r2 = await pedir('PUT', '/admin/prendas-virtuales/producto/49', { usuario: 1, cuerpo: cuerpoValido({ texturaUrl: TEXTURA.replace('tienda-prueba', 'otra') }) })
    comprobar('PUT con textura de otra cuenta → 400', r2.status === 400 && r2.datos?.campo === 'texturaUrl')
    const r3 = await pedir('PUT', '/admin/prendas-virtuales/producto/49', { usuario: 1, cuerpo: cuerpoValido({ texturaUrl: TEXTURA.replace('camisetas/negro', 'camisetas%2fnegro') }) })
    comprobar('PUT con «%» en la ruta → 400', r3.status === 400 && r3.datos?.campo === 'texturaUrl')
  }
  comprobar('los rechazos no tocaron la tabla', db.prendas.length === 1 && db.prendas[0].version === 2)

  const lista = await pedir('GET', '/admin/prendas-virtuales/producto/49', { usuario: 1 })
  comprobar('consulta del panel → 1 prenda (Negro, v2)', lista.status === 200 && lista.datos.tablaDisponible && lista.datos.prendas.length === 1 &&
    lista.datos.prendas[0].color === 'Negro' && lista.datos.prendas[0].version === 2)

  const catalogo = await pedir('GET', '/productos')
  const fila49Negro = catalogo.datos.find((f) => f.id_producto === 49 && f.color === 'Negro')
  const fila49Rosado = catalogo.datos.find((f) => f.id_producto === 49 && f.color === 'Rosado')
  comprobar('catálogo: la variante Negro lleva el resumen de su prenda virtual', fila49Negro?.prenda_virtual?.id === 1 && fila49Negro.prenda_virtual.version === 2 &&
    fila49Negro.prenda_virtual.textura === TEXTURA && fila49Negro.prenda_virtual.ancho === 1024)
  comprobar('catálogo: el resumen NO incluye los anclajes', !('anclajes' in (fila49Negro?.prenda_virtual || {})))
  comprobar('catálogo: otro color del mismo producto → null', fila49Rosado?.prenda_virtual === null)
  comprobar('catálogo: campos existentes intactos', fila49Negro && ['id_variante', 'nombre', 'precio', 'categoria', 'talla', 'color', 'stock', 'imagen', 'imagenes', 'imagenes_por_color'].every((k) => k in fila49Negro))

  db.romperCatalogoUnaVez = true
  const catalogoRoto = await pedir('GET', '/productos')
  comprobar('catálogo: si la tabla desaparece (42P01) responde igual, sin prendas', catalogoRoto.status === 200 && catalogoRoto.datos.every((f) => f.prenda_virtual === null))
  servicio.reiniciarCacheTabla()

  console.log('\n--- I1: el catálogo sobrevive a cualquier fallo de prenda_virtual ---')
  const consultasCatalogo = (desde) => db.consultas.slice(desde).filter((q) => q.includes('FROM producto_variante v'))
  const regclassDesde = (desde) => db.consultas.slice(desde).filter((q) => q.includes('to_regclass')).length
  const errorPg = (code, message) => Object.assign(new Error(message), { code })
  for (const [nombre, error] of [
    ['permisos (42501)', errorPg('42501', 'permission denied for table prenda_virtual')],
    ['columna inexistente en el JOIN (42703)', errorPg('42703', 'column pv.activa does not exist')],
    ['error sin código (fallo genérico)', new Error('fallo inesperado del JOIN')],
  ]) {
    await pedir('GET', '/productos') // detección de la tabla ya hecha («sí»)
    reiniciarRegistroFallosPrenda()
    erroresRegistrados.length = 0
    db.errorCatalogoConPrenda = error
    const desde = db.consultas.length
    const r1 = await pedir('GET', '/productos')
    const r2 = await pedir('GET', '/productos')
    const intentos = consultasCatalogo(desde)
    comprobar(`${nombre}: catálogo → 200 con todas las filas y prenda_virtual null`, r1.status === 200 && r2.status === 200 &&
      r1.datos.length === catalogo.datos.length && r1.datos.every((f) => f.prenda_virtual === null))
    comprobar(`${nombre}: campos del catálogo intactos`, JSON.stringify(r1.datos.map(({ prenda_virtual, ...resto }) => resto)) ===
      JSON.stringify(catalogo.datos.map(({ prenda_virtual, ...resto }) => resto)))
    comprobar(`${nombre}: cada petición intenta primero con prenda_virtual y luego sin ella`, intentos.length === 4 &&
      intentos[0].includes('prenda_virtual pv') && !intentos[1].includes('prenda_virtual pv') &&
      intentos[2].includes('prenda_virtual pv') && !intentos[3].includes('prenda_virtual pv'))
    comprobar(`${nombre}: no se toma por «tabla ausente» (no se vuelve a consultar to_regclass)`, regclassDesde(desde) === 0)
    const log = erroresRegistrados.filter((l) => l.includes('prenda_virtual'))
    comprobar(`${nombre}: se registra el error original (código y mensaje), una sola vez`, log.length === 1 &&
      log[0].includes(error.code ?? 'sin código') && log[0].includes(error.message), JSON.stringify(log))
    db.errorCatalogoConPrenda = null
    const r3 = await pedir('GET', '/productos')
    comprobar(`${nombre}: resuelto el fallo, la prenda vuelve a aparecer en la siguiente petición`,
      r3.datos.find((f) => f.id_producto === 49 && f.color === 'Negro')?.prenda_virtual?.id === 1)
  }

  // El aviso no se repite en cada petición, pero no se pierde la cuenta.
  reiniciarRegistroFallosPrenda()
  erroresRegistrados.length = 0
  db.errorCatalogoConPrenda = errorPg('42501', 'permission denied for table prenda_virtual')
  for (let i = 0; i < 5; i += 1) await pedir('GET', '/productos')
  comprobar('fallo persistente: 5 peticiones → 1 aviso en el log (los demás se cuentan)',
    erroresRegistrados.filter((l) => l.includes('prenda_virtual')).length === 1)
  db.errorCatalogoConPrenda = null

  // Si también falla la consulta de siempre, NO se oculta: 500 como antes.
  db.errorCatalogoConPrenda = errorPg('57P01', 'terminating connection due to administrator command')
  db.errorCatalogoSinPrenda = errorPg('57P01', 'terminating connection due to administrator command')
  const caido = await pedir('GET', '/productos')
  comprobar('si la base de datos falla también sin prenda_virtual → 500 (no se oculta)', caido.status === 500)
  db.errorCatalogoConPrenda = null
  db.errorCatalogoSinPrenda = null

  // 42P01: la tabla desaparece de forma persistente → se olvida la detección.
  servicio.reiniciarCacheTabla()
  await pedir('GET', '/productos')
  db.tabla = false
  {
    const desde = db.consultas.length
    const r = await pedir('GET', '/productos')
    const r2 = await pedir('GET', '/productos')
    comprobar('tabla borrada (42P01): catálogo → 200 sin prendas', r.status === 200 && r2.status === 200 && r.datos.every((f) => f.prenda_virtual === null))
    comprobar('tabla borrada (42P01): la siguiente petición ya no lo intenta (se olvida la detección)',
      consultasCatalogo(desde).filter((q) => q.includes('prenda_virtual pv')).length === 1)
  }
  db.tabla = true
  servicio.reiniciarCacheTabla()

  // Un fallo al COMPROBAR la tabla no se cachea como «no existe».
  db.errorRegclass = errorPg('53300', 'too many connections')
  const conRegclassRoto = await pedir('GET', '/productos')
  db.errorRegclass = null
  const trasRegclass = await pedir('GET', '/productos')
  comprobar('fallo de to_regclass: catálogo → 200 (sin prendas en esa petición)', conRegclassRoto.status === 200 && conRegclassRoto.datos.every((f) => f.prenda_virtual === null))
  comprobar('fallo de to_regclass: no se cachea como ausencia; la siguiente petición ya trae la prenda',
    trasRegclass.datos.find((f) => f.id_producto === 49 && f.color === 'Negro')?.prenda_virtual?.id === 1)

  const anclajes = await pedir('GET', '/prendas-virtuales/1/anclajes?v=2')
  comprobar('anclajes públicos sin sesión → 200 con el JSON guardado', anclajes.status === 200 && anclajes.datos.version === 1 && anclajes.datos.cuerpo.hombroIzquierdo.x === 0.1776)
  comprobar('anclajes públicos: caché corta y ETag con la versión', anclajes.headers.get('cache-control') === 'public, max-age=300' && anclajes.headers.get('etag') === '"pv-1-2"')
  comprobar('anclajes públicos: id inexistente → 404', (await pedir('GET', '/prendas-virtuales/77/anclajes')).status === 404)
  comprobar('anclajes públicos: id no válido → 400', (await pedir('GET', '/prendas-virtuales/abc/anclajes')).status === 400)
  db.productos[49].estado = false
  comprobar('anclajes públicos: producto inactivo → 404', (await pedir('GET', '/prendas-virtuales/1/anclajes')).status === 404)
  db.productos[49].estado = true
  comprobar('otra ruta bajo /api/prendas-virtuales no existe → 404', (await pedir('GET', '/prendas-virtuales/1')).status === 404)

  comprobar('DELETE inexistente → 404', (await pedir('DELETE', '/admin/prendas-virtuales/55', { usuario: 1 })).status === 404)
  const borrada = await pedir('DELETE', '/admin/prendas-virtuales/1', { usuario: 1 })
  comprobar('DELETE → 200 y la fila desaparece', borrada.status === 200 && borrada.datos.eliminada && db.prendas.length === 0)
  const catalogoFinal = await pedir('GET', '/productos')
  comprobar('catálogo tras eliminar → sin prenda virtual', catalogoFinal.datos.every((f) => f.prenda_virtual === null))

  console.log('\n--- I4: crear con Productos:Crear, reemplazar solo con Productos:Actualizar ---')
  db.productos[52] = { categoria: 'Camisetas', estado: true }
  db.colores[52] = [{ id_color: 4, nombre: 'Verde' }, { id_color: 5, nombre: 'Blanco' }, { id_color: 6, nombre: 'Gris' }]
  const prendaDe = (idProducto, idColor) => db.prendas.find((x) => x.id_producto === idProducto && x.id_color === idColor)
  const instantanea = () => JSON.stringify(db.prendas)
  const PUT = (usuario, cambios = {}, idProducto = 52) => pedir('PUT', `/admin/prendas-virtuales/producto/${idProducto}`, { usuario, cuerpo: cuerpoValido(cambios) })
  const TEXTURA_2 = TEXTURA.replace('clemont-vestidor-a1b2c3', 'clemont-vestidor-d4e5f6')

  // 1. Solo Crear: registra una prenda NUEVA.
  const nuevaCreador = await PUT(4, { color: 'Verde' })
  const verde = prendaDe(52, 4)
  comprobar('solo «Crear»: registrar una prenda nueva → 201', nuevaCreador.status === 201, `${nuevaCreador.status} ${JSON.stringify(nuevaCreador.datos)}`)
  comprobar('al crear: creado_por = usuario, actualizado_por = NULL (BD y respuesta)', verde?.creado_por === 4 && verde.actualizado_por === null &&
    nuevaCreador.datos?.creado_por === 4 && nuevaCreador.datos?.actualizado_por === null)
  comprobar('sin Actualizar, la sentencia enviada es ON CONFLICT DO NOTHING', db.inserciones.at(-1)?.doNothing === true && db.inserciones.at(-1)?.usuario === 4)

  // 2. Ese usuario NO puede reemplazarla (ni la suya ni la de otro).
  let antes = instantanea()
  const reemplazoCreador = await PUT(4, { color: 'Verde', texturaUrl: TEXTURA_2 })
  comprobar('solo «Crear»: reemplazar una existente → 403 que pide Productos:Actualizar', reemplazoCreador.status === 403 &&
    reemplazoCreador.datos?.codigo === 'FORBIDDEN' && reemplazoCreador.datos?.permisoRequerido === 'Productos:Actualizar' &&
    /requiere el permiso Productos:Actualizar/.test(reemplazoCreador.datos?.error ?? ''), `${reemplazoCreador.status} ${JSON.stringify(reemplazoCreador.datos)}`)
  comprobar('el 403 no modificó nada (textura, versión, autores)', instantanea() === antes)
  await PUT(1, { color: 'Blanco' })
  antes = instantanea()
  const ajena = await PUT(4, { color: 'Blanco', texturaUrl: TEXTURA_2 })
  comprobar('solo «Crear»: reemplazar la prenda que creó otro usuario → 403 y sin cambios', ajena.status === 403 && instantanea() === antes)

  // 3. Solo Actualizar: puede reemplazar.
  const reemplazoEditor = await PUT(5, { color: 'Verde', texturaUrl: TEXTURA_2 })
  const verde2 = prendaDe(52, 4)
  comprobar('solo «Actualizar»: reemplazar → 200 y versión 2', reemplazoEditor.status === 200 && verde2.version === 2 && verde2.textura_url === TEXTURA_2,
    `${reemplazoEditor.status} ${JSON.stringify(reemplazoEditor.datos)}`)
  comprobar('al reemplazar: creado_por intacto (4) y actualizado_por = quien reemplazó (5)', verde2.creado_por === 4 && verde2.actualizado_por === 5 &&
    reemplazoEditor.datos?.creado_por === 4 && reemplazoEditor.datos?.actualizado_por === 5)
  const nuevaEditor = await PUT(5, { color: 'Gris' })
  comprobar('solo «Actualizar»: también puede crear (201, actualizado_por NULL)', nuevaEditor.status === 201 && prendaDe(52, 6)?.creado_por === 5 && prendaDe(52, 6).actualizado_por === null)

  // 4. Ambos permisos: crea y reemplaza.
  const blanco = prendaDe(52, 5)
  comprobar('ambos permisos: crear → creado_por 1, actualizado_por NULL', blanco?.creado_por === 1 && blanco.actualizado_por === null && blanco.version === 1)
  const reemplazoAdmin = await PUT(1, { color: 'Blanco', texturaUrl: TEXTURA_2 })
  comprobar('ambos permisos: reemplazar → 200, versión 2, creado_por 1, actualizado_por 1', reemplazoAdmin.status === 200 &&
    prendaDe(52, 5).version === 2 && prendaDe(52, 5).creado_por === 1 && prendaDe(52, 5).actualizado_por === 1)
  const otraVez = await PUT(5, { color: 'Blanco' })
  comprobar('un segundo reemplazo por otro usuario: creado_por sigue 1, actualizado_por pasa a 5, versión 3', otraVez.status === 200 &&
    prendaDe(52, 5).creado_por === 1 && prendaDe(52, 5).actualizado_por === 5 && prendaDe(52, 5).version === 3)
  const panel = await pedir('GET', '/admin/prendas-virtuales/producto/52', { usuario: 1 })
  comprobar('el panel muestra creado_por y actualizado_por', panel.status === 200 &&
    panel.datos.prendas.find((x) => x.color === 'Blanco')?.creado_por === 1 && panel.datos.prendas.find((x) => x.color === 'Blanco')?.actualizado_por === 5)

  // 5. Intentos de evasión con peticiones HTTP directas (usuario 4: solo Crear).
  antes = instantanea()
  const conCampos = await PUT(4, { color: 'Verde', creado_por: 4, actualizado_por: 4, reemplazar: true, permisos: ['Productos:Actualizar'], version: 1 })
  comprobar('evasión: campos extra en el cuerpo (creado_por, actualizado_por, reemplazar, permisos) → 403', conCampos.status === 403)
  const variantes = []
  for (const color of ['verde', ' VERDE ', 'Verde\t']) variantes.push((await PUT(4, { color })).status)
  comprobar('evasión: el mismo color escrito distinto (mayúsculas, espacios) → 403', variantes.every((x) => x === 403), variantes.join(','))
  const forjado = jwt.sign({ id: 4, rol: 'Administrador', permisos: ['Productos:Actualizar'] }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '5m' })
  const conToken = await fetch(`${BASE}/admin/prendas-virtuales/producto/52`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${forjado}`, 'X-Permisos': 'Productos:Actualizar' },
    body: JSON.stringify(cuerpoValido({ color: 'Verde' })),
  })
  comprobar('evasión: token con rol/permisos inventados y cabecera X-Permisos → 403 (los permisos salen de la BD)', conToken.status === 403)
  const otroMetodo = []
  for (const metodo of ['POST', 'PATCH']) otroMetodo.push((await pedir(metodo, '/admin/prendas-virtuales/producto/52', { usuario: 4, cuerpo: cuerpoValido({ color: 'Verde' }) })).status)
  comprobar('evasión: POST/PATCH a la misma ruta no existen (404) y no escriben', otroMetodo.every((x) => x === 404), otroMetodo.join(','))
  comprobar('ningún intento de evasión modificó la tabla', instantanea() === antes)

  // 6. Carrera: dos «solo Crear» registran a la vez el mismo color nuevo.
  db.colores[52].push({ id_color: 7, nombre: 'Rojo' })
  const [carreraA, carreraB] = await Promise.all([PUT(4, { color: 'Rojo' }), PUT(4, { color: 'Rojo', texturaUrl: TEXTURA_2 })])
  const estados = [carreraA.status, carreraB.status].sort()
  comprobar('carrera: dos altas simultáneas del mismo color sin Actualizar → una 201 y otra 403, nunca un reemplazo',
    estados[0] === 201 && estados[1] === 403 && prendaDe(52, 7)?.version === 1 && prendaDe(52, 7).actualizado_por === null, estados.join(','))

  // 7. El permiso se lee en cada petición: concederlo o retirarlo aplica al momento.
  db.permisos[4].push('Productos:Actualizar')
  const concedido = await PUT(4, { color: 'Rojo', texturaUrl: TEXTURA_2 })
  db.permisos[4] = db.permisos[4].filter((x) => x !== 'Productos:Actualizar')
  const retirado = await PUT(4, { color: 'Rojo' })
  comprobar('permiso concedido al momento → puede reemplazar (actualizado_por 4); retirado → 403 otra vez',
    concedido.status === 200 && prendaDe(52, 7).actualizado_por === 4 && retirado.status === 403)

  delete db.productos[52]
  delete db.colores[52]
  db.prendas = db.prendas.filter((x) => x.id_producto !== 52)

  console.log('\n--- I5: colores equivalentes (mayúsculas, espacios, tildes) ---')
  const n = servicio.normalizarTexto
  for (const [nombre, a, b] of [
    ['nombres iguales', 'Negro', 'Negro'],
    ['mayúsculas', 'ROSA', 'rosa'],
    ['espacios al inicio y al final', '  Azul ', 'Azul'],
    ['espacios internos repetidos', 'Azul   claro', 'azul claro'],
    ['tabulador y espacio no separable', 'Azul\t\u00a0claro', 'Azul claro'],
    ['tildes', 'Limón', 'limon'],
    ['tildes y mayúsculas', 'CAFÉ', 'cafe'],
    ['diéresis', 'Pingüino', 'pinguino'],
    ['eñe (se compara como «n», igual que el SQL del proyecto)', 'Niña', 'nina'],
    ['tilde descompuesta (NFD) frente a compuesta', 'Lim\u006f\u0301n', 'Lim\u00f3n'],
  ]) comprobar(`normalización equivalente: ${nombre}`, n(a) === n(b), `${JSON.stringify(n(a))} vs ${JSON.stringify(n(b))}`)
  for (const [nombre, a, b] of [
    ['colores distintos', 'Azul', 'Azul marino'],
    ['sin espacio no es lo mismo', 'Azulclaro', 'Azul claro'],
    ['otra letra', 'Gris', 'Grís oscuro'],
  ]) comprobar(`normalización distinta: ${nombre}`, n(a) !== n(b))

  const PRODUCTOS_I5 = {
    60: [{ id_color: 22, nombre: 'Negro' }, { id_color: 21, nombre: 'Negro' }], // iguales (id 21 llega después)
    61: [{ id_color: 24, nombre: 'ROSA' }, { id_color: 23, nombre: 'Rosa' }], // mayúsculas
    62: [{ id_color: 26, nombre: 'Azul  claro ' }, { id_color: 25, nombre: 'Azul claro' }], // espacios
    63: [{ id_color: 28, nombre: 'Limón' }, { id_color: 27, nombre: 'Limon' }], // tildes
    64: [{ id_color: 31, nombre: 'Azul marino' }, { id_color: 30, nombre: 'Azul' }, { id_color: 29, nombre: 'Celeste' }], // válidos
  }
  for (const [id, colores] of Object.entries(PRODUCTOS_I5)) {
    db.productos[id] = { categoria: 'Camisetas', estado: true }
    db.colores[id] = colores
  }
  const casosAmbiguos = [
    ['nombres iguales', 60, 'Negro', [21, 22]],
    ['mayúsculas', 61, 'rosa', [23, 24]],
    ['espacios adicionales', 62, ' azul   claro', [25, 26]],
    ['tildes', 63, 'LIMON', [27, 28]],
  ]
  for (const [nombre, idProducto, color, ids] of casosAmbiguos) {
    const antesTabla = instantanea()
    const insercionesAntes = db.inserciones.length
    const r = await PUT(1, { color }, idProducto)
    comprobar(`ambiguo (${nombre}): dos id_color equivalentes en el producto → 409 «color-ambiguo»`,
      r.status === 409 && r.datos?.codigo === 'color-ambiguo' && r.datos?.campo === 'color', `${r.status} ${JSON.stringify(r.datos)}`)
    comprobar(`ambiguo (${nombre}): informa de ambos colores, en orden de id_color`, iguales(r.datos?.colores?.map((c) => c.id_color), ids))
    comprobar(`ambiguo (${nombre}): no insertó ni reemplazó nada (ni llegó a enviar el INSERT)`,
      instantanea() === antesTabla && db.inserciones.length === insercionesAntes)
  }
  // Ambiguo aunque ya exista una prenda de uno de los dos id_color: tampoco la reemplaza.
  db.prendas.push({ id_prenda_virtual: db.siguienteId++, id_producto: 60, id_color: 21, tipo: 'camiseta', textura_url: TEXTURA, anclajes: ANCLAJES,
    version_preparacion: 'x', sha256_foto: null, informe: {}, activa: true, version: 1, creado_por: 1, actualizado_por: null })
  const antesReemplazo = instantanea()
  const reemplazoAmbiguo = await PUT(1, { color: 'negro', texturaUrl: TEXTURA_2 }, 60)
  comprobar('ambiguo con una prenda ya registrada: 409 y la prenda existente queda intacta',
    reemplazoAmbiguo.status === 409 && instantanea() === antesReemplazo)
  const soloCrearAmbiguo = await PUT(4, { color: 'Negro' }, 60)
  comprobar('ambiguo también para un usuario con solo «Crear»: 409 (antes que cualquier escritura)', soloCrearAmbiguo.status === 409)

  // Colores válidos, no duplicados, aunque se parezcan.
  const valido = await PUT(1, { color: ' azul ' }, 64)
  comprobar('válido: «Azul» con «Azul marino» en el mismo producto → 201 con el id_color de «Azul» (30)',
    valido.status === 201 && valido.datos?.id_color === 30 && valido.datos?.color === 'Azul', `${valido.status} ${JSON.stringify(valido.datos)}`)
  const validoMarino = await PUT(1, { color: 'AZUL MARINO' }, 64)
  comprobar('válido: «Azul marino» → 201 con su propio id_color (31)', validoMarino.status === 201 && validoMarino.datos?.id_color === 31)
  const validoTilde = await PUT(1, { color: 'Célêste' }, 64)
  comprobar('válido: tildes de más en lo enviado se toleran → «Celeste» (29)', validoTilde.status === 201 && validoTilde.datos?.id_color === 29)
  comprobar('válido: color que el producto no tiene → 400 (no 409)', (await PUT(1, { color: 'Negro' }, 64)).status === 400)
  const consultaColores = db.consultas.filter((q) => q.includes('SELECT DISTINCT co.id_color')).at(-1)
  comprobar('la búsqueda de colores se ordena por id_color', /ORDER BY co\.id_color/.test(consultaColores))

  for (const id of Object.keys(PRODUCTOS_I5)) {
    delete db.productos[id]
    delete db.colores[id]
  }
  db.prendas = db.prendas.filter((x) => !(x.id_producto in PRODUCTOS_I5))

  console.log('\n--- I7: transacción, integridad referencial y concurrencia ---')
  const P = 70
  const reiniciarI7 = () => {
    db.productos[P] = { categoria: 'Camisetas', estado: true }
    db.colores[P] = [{ id_color: 40, nombre: 'Negro' }, { id_color: 41, nombre: 'Blanco' }]
    db.coloresBorrados.clear()
    db.usuariosBorrados.clear()
    db.prendas = db.prendas.filter((x) => x.id_producto !== P)
    db.interceptar = null
  }
  // Ejecuta una petición con un «interceptor» que actúa justo antes de la
  // sentencia indicada (carreras, errores) y devuelve lo que se ejecutó.
  const conInterceptor = async (prefijo, accion, peticion) => {
    let disparado = false
    db.interceptar = async (t, v) => {
      if (!disparado && t.startsWith(prefijo)) { disparado = true; await accion(t, v) }
    }
    const desde = db.sentenciasTx.length
    const conexionesAntes = { ...db.conexiones }
    try {
      const r = await peticion()
      return { r, sentencias: db.sentenciasTx.slice(desde), disparado,
        liberada: db.conexiones.liberadas - conexionesAntes.liberadas === db.conexiones.abiertas - conexionesAntes.abiertas }
    } finally { db.interceptar = null }
  }
  const tipos = (sentencias) => sentencias.map((t) => {
    if (t === 'BEGIN' || t === 'COMMIT' || t === 'ROLLBACK') return t
    if (t.startsWith('SET LOCAL lock_timeout')) return 'LOCK_TIMEOUT'
    if (/FROM producto p[\s\S]*FOR KEY SHARE OF p/.test(t)) return 'BLOQUEO_PRODUCTO'
    if (t.startsWith('SELECT DISTINCT co.id_color')) return 'COLORES'
    if (t.startsWith('SELECT id_color FROM color') && /FOR KEY SHARE/.test(t)) return 'BLOQUEO_COLOR'
    if (t.startsWith('INSERT INTO prenda_virtual')) return 'INSERT'
    return `OTRA: ${t.slice(0, 40)}`
  })
  const sinDetallesInternos = (r) => !/violates|constraint|fkey|Key \(|is not present|deadlock|lock timeout|23503|55P03|40P01/i.test(JSON.stringify(r.datos))
  const errorPgI7 = (code, extra = {}) => Object.assign(new Error(`error simulado ${code}`), { code, ...extra })
  const prendasDe = () => JSON.stringify(db.prendas.filter((x) => x.id_producto === P))

  // 1. Registro válido: todo dentro de una transacción, bloqueos mínimos.
  reiniciarI7()
  const valido7 = await conInterceptor('—', () => {}, () => PUT(1, { color: 'Negro' }, P))
  comprobar('registro válido → 201', valido7.r.status === 201, `${valido7.r.status} ${JSON.stringify(valido7.r.datos)}`)
  comprobar('registro válido: BEGIN → lock_timeout → bloquea producto → colores → bloquea color → INSERT → COMMIT',
    iguales(tipos(valido7.sentencias), ['BEGIN', 'LOCK_TIMEOUT', 'BLOQUEO_PRODUCTO', 'COLORES', 'BLOQUEO_COLOR', 'INSERT', 'COMMIT']), JSON.stringify(tipos(valido7.sentencias)))
  comprobar('registro válido: conexión devuelta al pool', valido7.liberada)
  comprobar('sin bloqueos innecesarios: solo FOR KEY SHARE de filas (sin LOCK TABLE, FOR UPDATE ni SERIALIZABLE)',
    !db.sentenciasTx.some((t) => /LOCK TABLE|FOR UPDATE|FOR NO KEY UPDATE|FOR SHARE(?! )|SERIALIZABLE|REPEATABLE READ/i.test(t)) &&
    valido7.sentencias.filter((t) => /FOR KEY SHARE/.test(t)).length === 2)
  comprobar('lock_timeout acotado (5 s) y local a la transacción', valido7.sentencias.includes("SET LOCAL lock_timeout = '5s'"))

  // 2. Producto eliminado o inexistente.
  reiniciarI7()
  const prodBorrado = await conInterceptor('SELECT p.id_producto', () => { delete db.productos[P] }, () => PUT(1, { color: 'Negro' }, P))
  comprobar('producto eliminado justo antes de bloquearlo → 404, ROLLBACK, sin INSERT',
    prodBorrado.r.status === 404 && tipos(prodBorrado.sentencias).at(-1) === 'ROLLBACK' && !tipos(prodBorrado.sentencias).includes('INSERT') && prodBorrado.liberada)
  reiniciarI7()
  const prodInexistente = await conInterceptor('—', () => {}, () => PUT(1, { color: 'Negro' }, 999))
  comprobar('producto inexistente → 404 con ROLLBACK y conexión liberada', prodInexistente.r.status === 404 && tipos(prodInexistente.sentencias).at(-1) === 'ROLLBACK' && prodInexistente.liberada)

  // 3. Color eliminado o inexistente.
  reiniciarI7()
  const colorBorrado = await conInterceptor('SELECT id_color FROM color', () => { db.coloresBorrados.add(40) }, () => PUT(1, { color: 'Negro' }, P))
  comprobar('color eliminado entre la validación y su bloqueo → 409 «color-no-disponible», sin INSERT',
    colorBorrado.r.status === 409 && colorBorrado.r.datos?.codigo === 'color-no-disponible' && !tipos(colorBorrado.sentencias).includes('INSERT') &&
    tipos(colorBorrado.sentencias).at(-1) === 'ROLLBACK' && prendasDe() === '[]' && sinDetallesInternos(colorBorrado.r), `${colorBorrado.r.status} ${JSON.stringify(colorBorrado.r.datos)}`)
  reiniciarI7()
  comprobar('color inexistente en el producto → 400 (no 409)', (await PUT(1, { color: 'Morado' }, P)).status === 400)

  // 4. Violación de clave foránea 23503 en el INSERT → 409 comprensible.
  for (const [nombre, accion, codigo] of [
    ['producto', () => { delete db.productos[P] }, 'producto-no-disponible'],
    ['color', () => { db.coloresBorrados.add(40) }, 'color-no-disponible'],
    ['usuario', () => { db.usuariosBorrados.add(1) }, 'usuario-no-disponible'],
    ['otra clave (nombre desconocido)', () => { throw errorPgI7('23503', { constraint: 'fk_desconocida', detail: 'Key (x)=(1) is not present' }) }, 'referencia-no-disponible'],
  ]) {
    reiniciarI7()
    const r7 = await conInterceptor('INSERT INTO prenda_virtual', accion, () => PUT(1, { color: 'Negro' }, P))
    comprobar(`23503 (${nombre}) → 409 «${codigo}» sin detalles internos de PostgreSQL`,
      r7.r.status === 409 && r7.r.datos?.codigo === codigo && sinDetallesInternos(r7.r) && /No se registró nada/.test(r7.r.datos?.error ?? ''),
      `${r7.r.status} ${JSON.stringify(r7.r.datos)}`)
    comprobar(`23503 (${nombre}): ROLLBACK, sin filas y conexión liberada`, tipos(r7.sentencias).at(-1) === 'ROLLBACK' && prendasDe() === '[]' && r7.liberada)
  }

  // 5. Los demás errores NO se convierten en 409.
  for (const [nombre, prefijo, error, esperado] of [
    ['violación de CHECK (23514)', 'INSERT INTO prenda_virtual', errorPgI7('23514', { constraint: 'prenda_virtual_sha256' }), 500],
    ['error genérico', 'INSERT INTO prenda_virtual', new Error('conexión perdida'), 500],
    ['tabla inexistente (42P01)', 'INSERT INTO prenda_virtual', errorPgI7('42P01'), 503],
    ['bloqueo no disponible (55P03)', 'SELECT p.id_producto', errorPgI7('55P03'), 409],
    ['interbloqueo (40P01)', 'INSERT INTO prenda_virtual', errorPgI7('40P01'), 409],
  ]) {
    reiniciarI7()
    const r7 = await conInterceptor(prefijo, () => { throw error }, () => PUT(1, { color: 'Negro' }, P))
    const codigoOk = esperado === 409 ? r7.r.datos?.codigo === 'operacion-concurrente' : esperado === 503 ? r7.r.datos?.codigo === 'tabla-no-disponible' : !r7.r.datos?.codigo
    comprobar(`${nombre} → ${esperado}${esperado === 409 ? ' «operacion-concurrente»' : ''}, ROLLBACK y sin filas`,
      r7.r.status === esperado && codigoOk && sinDetallesInternos(r7.r) && tipos(r7.sentencias).at(-1) === 'ROLLBACK' && prendasDe() === '[]' && r7.liberada,
      `${r7.r.status} ${JSON.stringify(r7.r.datos)}`)
    servicio.reiniciarCacheTabla()
  }

  // 6. Concurrencia: dos peticiones validan ANTES de que ninguna escriba.
  for (const [nombre, usuario, esperados, version, actualizado] of [
    ['con «Actualizar»: una crea y la otra reemplaza', 1, [200, 201], 2, 1],
    ['solo «Crear»: una crea y la otra recibe 403 (nunca reemplaza)', 4, [201, 403], 1, null],
  ]) {
    reiniciarI7()
    let comenzadas = 0
    let liberarPrimera
    const segundaComenzo = new Promise((r) => { liberarPrimera = r })
    let primeraEsperando = false
    db.interceptar = async (t) => {
      if (t === 'BEGIN' && ++comenzadas === 2) liberarPrimera()
      if (t.startsWith('INSERT INTO prenda_virtual') && !primeraEsperando) { primeraEsperando = true; await segundaComenzo }
    }
    const [a, b] = await Promise.all([PUT(usuario, { color: 'Negro' }, P), PUT(usuario, { color: 'Negro', texturaUrl: TEXTURA_2 }, P)])
    db.interceptar = null
    const filas = db.prendas.filter((x) => x.id_producto === P)
    comprobar(`concurrencia (${nombre})`, iguales([a.status, b.status].sort(), esperados) && filas.length === 1 &&
      filas[0].version === version && filas[0].actualizado_por === actualizado && comenzadas === 2, `${a.status},${b.status} ${JSON.stringify(filas.map((f) => [f.version, f.actualizado_por]))}`)
  }

  // 7. I4 dentro de la transacción.
  reiniciarI7()
  await PUT(1, { color: 'Blanco' }, P)
  let antesI7 = prendasDe()
  const creadorI7 = await conInterceptor('—', () => {}, () => PUT(4, { color: 'Blanco', texturaUrl: TEXTURA_2 }, P))
  comprobar('solo «Crear» reemplazando → 403, ROLLBACK, sin cambios', creadorI7.r.status === 403 && tipos(creadorI7.sentencias).at(-1) === 'ROLLBACK' &&
    prendasDe() === antesI7 && creadorI7.liberada)
  const editorI7 = await PUT(5, { color: 'Blanco', texturaUrl: TEXTURA_2 }, P)
  const blancoI7 = db.prendas.find((x) => x.id_producto === P && x.id_color === 41)
  comprobar('«Actualizar» reemplazando → 200; creado_por intacto y actualizado_por registrado',
    editorI7.status === 200 && blancoI7.version === 2 && blancoI7.creado_por === 1 && blancoI7.actualizado_por === 5)

  // 8. I5 dentro de la transacción.
  reiniciarI7()
  db.colores[P].push({ id_color: 42, nombre: 'NEGRO ' })
  await PUT(1, { color: 'Blanco' }, P)
  antesI7 = prendasDe()
  const ambiguoI7 = await conInterceptor('—', () => {}, () => PUT(1, { color: 'negro' }, P))
  comprobar('colores ambiguos → 409 «color-ambiguo», ROLLBACK, sin INSERT ni cambios', ambiguoI7.r.status === 409 && ambiguoI7.r.datos?.codigo === 'color-ambiguo' &&
    !tipos(ambiguoI7.sentencias).includes('INSERT') && tipos(ambiguoI7.sentencias).at(-1) === 'ROLLBACK' && prendasDe() === antesI7 && ambiguoI7.liberada)

  // 9. Sin escrituras parciales: el fallo llega DESPUÉS del INSERT (en el COMMIT).
  reiniciarI7()
  const commitNuevo = await conInterceptor('COMMIT', () => { throw new Error('conexión cortada en el COMMIT') }, () => PUT(1, { color: 'Negro' }, P))
  comprobar('fallo en el COMMIT de un alta → 500 y la fila insertada se deshace', commitNuevo.r.status === 500 && prendasDe() === '[]' &&
    tipos(commitNuevo.sentencias).includes('INSERT') && tipos(commitNuevo.sentencias).at(-1) === 'ROLLBACK' && commitNuevo.liberada)
  await PUT(1, { color: 'Negro' }, P)
  antesI7 = prendasDe()
  const commitReemplazo = await conInterceptor('COMMIT', () => { throw new Error('conexión cortada en el COMMIT') }, () => PUT(5, { color: 'Negro', texturaUrl: TEXTURA_2 }, P))
  comprobar('fallo en el COMMIT de un reemplazo → 500 y la prenda anterior queda intacta (textura, versión, autores)',
    commitReemplazo.r.status === 500 && prendasDe() === antesI7)
  const destruidasAntes = db.conexiones.destruidas
  let rollbacks = 0
  db.interceptar = async (t) => {
    if (t.startsWith('INSERT INTO prenda_virtual')) throw new Error('fallo en el INSERT')
    if (t === 'ROLLBACK' && ++rollbacks === 1) throw new Error('el ROLLBACK también falla')
  }
  const rollbackRoto = await PUT(1, { color: 'Blanco' }, P)
  db.interceptar = null
  comprobar('si también falla el ROLLBACK: 500 y la conexión se descarta (no vuelve al pool)', rollbackRoto.status === 500 && db.conexiones.destruidas === destruidasAntes + 1)

  comprobar('todas las conexiones abiertas se liberaron exactamente una vez', db.conexiones.abiertas === db.conexiones.liberadas, JSON.stringify(db.conexiones))
  delete db.productos[P]
  delete db.colores[P]
  db.prendas = db.prendas.filter((x) => x.id_producto !== P)

  console.log('\n--- I3: el servidor revalida la geometría (no se fía del cliente) ---')
  const P3 = 80
  db.productos[P3] = { categoria: 'Camisetas', estado: true }
  db.colores[P3] = [{ id_color: 50, nombre: 'Rosado' }, { id_color: 51, nombre: 'Negro' }, { id_color: 52, nombre: 'Gris' }]
  const RAIZ_REPO = fileURLToPath(new URL('../../', import.meta.url))
  const clemont = (nombre) => {
    const j = JSON.parse(readFileSync(join(RAIZ_REPO, `frontend/public/mi-vestidor/prendas/anclajes-camiseta-${nombre}-clemont.json`), 'utf8'))
    delete j.frente // las prendas del panel no llevan imagen frontal (D5)
    return j
  }
  const ROSADA = clemont('rosada')
  const NEGRA = clemont('negra')
  const PREP_FALSA = { decision: 'aprobada', version: 'e3-auto-1', sha256: null, avisos: [],
    geometria: { valida: true, poses: 20, peor: { invertidos: 0, estiramientoP99: 1, compresionP01: 1 } } }
  const reglasFrontend = await revalidacion.cargarReglas()
  const sinTransaccion = async (peticion) => {
    const antesConexiones = db.conexiones.abiertas
    const antesSentencias = db.sentenciasTx.length
    const antesInserciones = db.inserciones.length
    const antesTabla = JSON.stringify(db.prendas)
    const r = await peticion()
    return { r, tablaIgual: JSON.stringify(db.prendas) === antesTabla, sinTx: db.conexiones.abiertas === antesConexiones && db.sentenciasTx.length === antesSentencias,
      sinEscrituras: db.inserciones.length === antesInserciones && JSON.stringify(db.prendas) === antesTabla }
  }

  // 1. Las dos Clemont reales se registran (con 13 puntos: cuello coherente).
  for (const [nombre, j, color] of [['rosada', ROSADA, 'Rosado'], ['negra', NEGRA, 'Negro']]) {
    const r = await PUT(1, { color, anclajes: j, preparacion: PREP_FALSA }, P3)
    const fila = db.prendas.find((x) => x.id_producto === P3 && x.id_color === (color === 'Rosado' ? 50 : 51))
    comprobar(`Clemont ${nombre} real → 201 con 13 puntos`, r.status === 201 && fila?.anclajes.preparacion?.puntos === 13 && 'cuelloCentro' in fila.anclajes.cuerpo,
      `${r.status} ${JSON.stringify(r.datos).slice(0, 200)}`)
    // 4 y 9. Métricas guardadas = las del servidor = las del frontend para los mismos anclajes.
    const frontend = reglasFrontend.validarGeometria(servicio.validarAnclajes(j).anclajes)
    comprobar(`Clemont ${nombre}: el informe guarda las métricas del SERVIDOR (origen «servidor»), no las enviadas`,
      fila?.informe.geometria.origen === 'servidor' && fila.informe.geometria.valida === true && fila.informe.geometria.poses === 20 &&
      JSON.stringify(fila.informe.geometria.peor) !== JSON.stringify(PREP_FALSA.geometria.peor) && fila.informe.revalidacion?.origen === 'servidor',
      JSON.stringify(fila?.informe))
    comprobar(`Clemont ${nombre}: métricas del backend idénticas a las del frontend (mismos anclajes)`,
      JSON.stringify(fila?.informe.geometria.peor) === JSON.stringify(frontend.peor), `${JSON.stringify(fila?.informe.geometria.peor)} vs ${JSON.stringify(frontend.peor)}`)
  }
  comprobar('las Clemont locales siguen intactas (los JSON protegidos no cambian al leerlos)', JSON.stringify(clemont('rosada')) === JSON.stringify(ROSADA))

  // 2 y 3. Los siete casos manipulados de la auditoría → 422 sin escribir ni abrir transacción,
  //        aunque digan decision «aprobada» y geometria.valida true con métricas perfectas.
  const conLados = (base, f) => { const j = structuredClone(base); f(j); return j }
  const recoser = (j) => {
    for (const [m, f, s] of [['izquierda', 'Izquierda', 'Izquierdo'], ['derecha', 'Derecha', 'Derecho']]) {
      j.mangas[m].raizSuperior = { ...j.cuerpo[`hombro${s}`] }
      j.mangas[m].raizInferior = { ...j.cuerpo[`axila${f}`] }
    }
  }
  const eje = (ROSADA.cuerpo.hombroIzquierdo.x + ROSADA.cuerpo.hombroDerecho.x) / 2
  const MANIPULADOS = [
    ['mangas de grosor cero', conLados(ROSADA, (j) => { for (const m of ['izquierda', 'derecha']) j.mangas[m].puntaInferior = { ...j.mangas[m].puntaSuperior } })],
    ['mangas hacia dentro (cruzan el torso)', conLados(ROSADA, (j) => { j.mangas.izquierda.puntaSuperior.x = 0.9; j.mangas.izquierda.puntaInferior.x = 0.9; j.mangas.derecha.puntaSuperior.x = 0.1; j.mangas.derecha.puntaInferior.x = 0.1 })],
    ['torso aplastado', conLados(ROSADA, (j) => { const b = j.cuerpo; b.limiteSuperior = 0.40; b.hombroIzquierdo.y = 0.41; b.hombroDerecho.y = 0.41; b.axilaIzquierda.y = 0.415; b.axilaDerecha.y = 0.415; b.dobladilloIzquierdo.y = 0.42; b.dobladilloDerecho.y = 0.42; b.limiteInferior = 0.43; delete b.cuelloCentro; recoser(j) })],
    ['torso de 1 % de ancho', conLados(ROSADA, (j) => { const b = j.cuerpo; for (const [s, x] of [['Izquierdo', 0.495], ['Derecho', 0.505]]) { b[`hombro${s}`].x = x; b[`dobladillo${s}`].x = x } b.axilaIzquierda.x = 0.495; b.axilaDerecha.x = 0.505; recoser(j) })],
    ['prenda estrechada al 25 % (proporción absurda)', conLados(ROSADA, (j) => { const ps = [j.cuerpo.hombroIzquierdo, j.cuerpo.hombroDerecho, j.cuerpo.axilaIzquierda, j.cuerpo.axilaDerecha, j.cuerpo.dobladilloIzquierdo, j.cuerpo.dobladilloDerecho, j.cuerpo.cuelloCentro, ...['izquierda', 'derecha'].flatMap((m) => Object.values(j.mangas[m]))].filter(Boolean); for (const p of ps) p.x = eje + (p.x - eje) * 0.25 })],
    ['imagen 64×4096', conLados(ROSADA, (j) => { j.imagen = { ancho: 64, alto: 4096 } })],
    ['manga larga (puños bajados)', conLados(ROSADA, (j) => { for (const m of ['izquierda', 'derecha']) { j.mangas[m].puntaSuperior.y = Math.min(0.98, j.mangas[m].puntaSuperior.y + 0.35); j.mangas[m].puntaInferior.y = Math.min(0.98, j.mangas[m].puntaInferior.y + 0.35) } })],
    ['asimétrica (un lado desplazado 10 %)', conLados(ROSADA, (j) => { j.mangas.derecha.puntaSuperior.y -= 0.1; j.mangas.derecha.puntaInferior.y -= 0.1 })],
  ]
  for (const [nombre, j] of MANIPULADOS) {
    comprobar(`manipulado (${nombre}): el esquema del backend lo aceptaba (el hallazgo era real)`, !servicio.validarAnclajes(j).error)
    const { r, sinTx, sinEscrituras } = await sinTransaccion(() => PUT(1, { color: 'Gris', anclajes: j, preparacion: PREP_FALSA }, P3))
    comprobar(`manipulado (${nombre}) con decision «aprobada» y geometria.valida true → 422 «prenda-no-valida» con motivos`,
      r.status === 422 && r.datos?.codigo === 'prenda-no-valida' && Array.isArray(r.datos.motivos) && r.datos.motivos.length > 0 &&
      r.datos.motivos.every((m) => typeof m.codigo === 'string' && typeof m.mensaje === 'string'), `${r.status} ${JSON.stringify(r.datos).slice(0, 200)}`)
    comprobar(`manipulado (${nombre}): no abrió transacción ni escribió nada`, sinTx && sinEscrituras)
  }

  // 5. Sin decision ni geometria: se registra si los anclajes superan todo.
  const sinCampos = await PUT(1, { color: 'Gris', anclajes: NEGRA, preparacion: { version: 'e3-auto-1' } }, P3)
  const gris = db.prendas.find((x) => x.id_producto === P3 && x.id_color === 52)
  comprobar('sin decision ni geometria, con anclajes válidos → 201 y métricas del servidor', sinCampos.status === 201 && gris?.informe.geometria.origen === 'servidor' && gris.informe.geometria.valida === true,
    `${sinCampos.status} ${JSON.stringify(sinCampos.datos).slice(0, 200)}`)
  // decision «rechazada» con anclajes válidos: manda el servidor (se registra).
  const rechazadaCliente = await PUT(1, { color: 'Gris', anclajes: NEGRA, preparacion: { ...PREP_FALSA, decision: 'rechazada', geometria: { valida: false } } }, P3)
  comprobar('decision «rechazada» o geometria.valida false del cliente NO cuentan: decide el servidor (200, reemplazo)', rechazadaCliente.status === 200)

  // cuelloCentro incoherente: se guarda con 12 puntos (como el proceso) y un aviso del servidor.
  const cuelloMalo = conLados(NEGRA, (j) => { j.cuerpo.cuelloCentro = { x: j.cuerpo.cuelloCentro.x, y: (j.cuerpo.hombroIzquierdo.y + j.cuerpo.axilaIzquierda.y) / 2 } })
  const r12 = await PUT(1, { color: 'Gris', anclajes: cuelloMalo, preparacion: { version: 'e3-auto-1' } }, P3)
  const gris12 = db.prendas.find((x) => x.id_producto === P3 && x.id_color === 52)
  comprobar('cuelloCentro incoherente → se registra con 12 puntos, sin el cuello y con aviso del servidor',
    r12.status === 200 && gris12.anclajes.preparacion.puntos === 12 && !('cuelloCentro' in gris12.anclajes.cuerpo) &&
    gris12.informe.avisos.some((a) => a.codigo === 'cuello-incoherente' && a.origen === 'servidor'), `${r12.status} ${JSON.stringify(gris12?.anclajes.preparacion)}`)
  comprobar('anclajes de 12 puntos (sin cuello) también se revalidan y registran', (await PUT(1, { color: 'Rosado' }, P3)).status === 200)

  // 6. Anclajes inválidos no escriben nada (también si el esquema ya los rechaza).
  const malos = await sinTransaccion(() => PUT(1, { color: 'Gris', anclajes: { ...ROSADA, version: 2 } }, P3))
  comprobar('anclajes con esquema inválido → 400 sin transacción ni escrituras', malos.r.status === 400 && malos.sinTx && malos.sinEscrituras)

  // 8. I4 e I5 siguen igual tras la revalidación.
  const creador3 = await sinTransaccion(() => PUT(4, { color: 'Rosado', anclajes: ROSADA }, P3))
  comprobar('I4: solo «Crear» reemplazando una prenda válida → 403 sin cambios', creador3.r.status === 403 && creador3.tablaIgual, `${creador3.r.status} ${creador3.sinEscrituras} ${JSON.stringify(creador3.r.datos).slice(0, 200)}`)
  const creadorInvalido = await sinTransaccion(() => PUT(4, { color: 'Rosado', anclajes: MANIPULADOS[0][1] }, P3))
  comprobar('I3 antes que I4: geometría inválida de un «solo Crear» → 422 sin transacción', creadorInvalido.r.status === 422 && creadorInvalido.sinTx)
  db.colores[P3].push({ id_color: 53, nombre: 'GRIS ' })
  const ambiguo3 = await sinTransaccion(() => PUT(1, { color: 'gris', anclajes: NEGRA }, P3))
  comprobar('I5: colores ambiguos con anclajes válidos → 409 «color-ambiguo» sin escrituras', ambiguo3.r.status === 409 && ambiguo3.r.datos?.codigo === 'color-ambiguo' && ambiguo3.sinEscrituras)
  db.colores[P3].pop()

  // Cierre seguro: frontend/ ausente o importación rota → 503 sin escrituras.
  revalidacion.establecerRaizFrontend(pathToFileURL(join(RAIZ_REPO, 'no-existe-frontend') + '/'))
  const sinFrontend = await sinTransaccion(() => PUT(1, { color: 'Rosado', anclajes: ROSADA }, P3))
  comprobar('frontend/ ausente → 503 «validacion-no-disponible», sin transacción ni escrituras', sinFrontend.r.status === 503 &&
    sinFrontend.r.datos?.codigo === 'validacion-no-disponible' && sinFrontend.sinTx && sinFrontend.sinEscrituras, `${sinFrontend.r.status} ${JSON.stringify(sinFrontend.r.datos)}`)
  comprobar('el 503 no expone rutas ni detalles internos', !/[A-Z]:\\|\/frontend\/|ERR_MODULE|Cannot find/i.test(JSON.stringify(sinFrontend.r.datos)))
  comprobar('frontend/ ausente: el catálogo y la tienda siguen funcionando', (await pedir('GET', '/productos')).status === 200)
  const rota = mkdtempSync(join(tmpdir(), 'vestidor-reglas-rotas-'))
  try {
    mkdirSync(join(rota, 'src/features/mi-vestidor/tipos'), { recursive: true })
    writeFileSync(join(rota, 'src/features/mi-vestidor/tipos/registroTipos.js'), 'export const roto = ;\n')
    revalidacion.establecerRaizFrontend(pathToFileURL(rota) + '/')
    const importacionRota = await sinTransaccion(() => PUT(1, { color: 'Rosado', anclajes: ROSADA }, P3))
    comprobar('importación rota (error de sintaxis en las reglas) → 503 sin escrituras', importacionRota.r.status === 503 && importacionRota.sinTx && importacionRota.sinEscrituras)
  } finally {
    revalidacion.establecerRaizFrontend()
    rmSync(rota, { recursive: true, force: true })
  }
  const agotado = await revalidacion.revalidarPrenda(servicio.validarAnclajes(ROSADA).anclajes, { tiempoMaxMs: 1 })
  comprobar('tiempo agotado → no disponible (503), nunca «válida»', agotado.disponible === false && !('valida' in agotado))
  comprobar('restaurada la raíz, vuelve a validar', (await PUT(1, { color: 'Rosado', anclajes: ROSADA }, P3)).status === 200)

  // El backend ARRANCA sin frontend/: proceso aparte en el que cualquier
  // import de frontend/ falla (como si la carpeta no existiera).
  const gancho = `export async function resolve(e, c, n) { if (/[\\\\/]frontend[\\\\/]/.test(e) || /[\\\\/]frontend[\\\\/]/.test(c.parentURL ?? '') && e.startsWith('.')) { const x = new Error('simulado: frontend/ no existe'); x.code = 'ERR_MODULE_NOT_FOUND'; throw x } return n(e, c) }`
  const hijo = `
    import { register } from 'node:module'
    register('data:text/javascript,' + encodeURIComponent(${JSON.stringify(gancho)}))
    const { default: app } = await import(${JSON.stringify(pathToFileURL(join(RAIZ_REPO, 'backend/src/app.js')).href)})
    const srv = app.listen(0, '127.0.0.1')
    await new Promise((r) => srv.once('listening', r))
    const salud = await fetch('http://127.0.0.1:' + srv.address().port + '/api/health')
    const rev = await import(${JSON.stringify(pathToFileURL(join(RAIZ_REPO, 'backend/src/services/revalidacionPrenda.js')).href)})
    let bloqueado = false
    try { await import(${JSON.stringify(pathToFileURL(join(RAIZ_REPO, 'frontend/src/features/mi-vestidor/tipos/registroTipos.js')).href)}) } catch { bloqueado = true }
    console.log(JSON.stringify({ salud: salud.status, bloqueado }))
    srv.close()
  `
  const salida = await new Promise((resolver) => {
    const proc = spawn(process.execPath, ['--input-type=module', '-e', hijo], {
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, JWT_SECRET: crypto.randomBytes(32).toString('hex'), RATE_LIMIT_OFF: '1' },
      cwd: tmpdir(),
    })
    let texto = ''
    proc.stdout.on('data', (d) => { texto += d })
    proc.stderr.on('data', (d) => { texto += d })
    proc.on('close', (codigo) => resolver({ codigo, texto }))
  })
  const ultima = salida.texto.trim().split('\n').at(-1)
  let datosHijo = null
  try { datosHijo = JSON.parse(ultima) } catch { /* salida no JSON */ }
  comprobar('el backend arranca y responde /api/health aunque frontend/ no exista (ningún import estático)',
    salida.codigo === 0 && datosHijo?.salud === 200 && datosHijo.bloqueado === true, salida.texto.slice(-400))

  // Rendimiento: el cálculo corre en el worker; el hilo principal no se bloquea.
  const retraso = monitorEventLoopDelay({ resolution: 5 })
  retraso.enable()
  const t0 = performance.now()
  const medida = await PUT(1, { color: 'Rosado', anclajes: ROSADA }, P3)
  const total = performance.now() - t0
  retraso.disable()
  const filaMedida = db.prendas.find((x) => x.id_producto === P3 && x.id_color === 50)
  console.log(`        rendimiento: PUT completo ${Math.round(total)} ms · cálculo en el worker ${filaMedida?.informe.revalidacion.ms} ms · ` +
    `máximo bloqueo del hilo principal ${Math.round(retraso.max / 1e6)} ms`)
  comprobar('rendimiento: el hilo principal no queda bloqueado por el cálculo (máx. < cálculo del worker)', medida.status === 200 &&
    retraso.max / 1e6 < Math.max(60, filaMedida.informe.revalidacion.ms))

  delete db.productos[P3]
  delete db.colores[P3]
  db.prendas = db.prendas.filter((x) => x.id_producto !== P3)
} catch (error) {
  comprobar('la prueba terminó sin excepciones', false, error.stack)
} finally {
  servidor.close()
  console.error = consoleErrorOriginal
}

if (fallos === 0) {
  console.log('\n=== RESULTADO PRENDAS VIRTUALES (backend, BD simulada): TODO OK ===')
} else {
  console.log(`\n=== RESULTADO PRENDAS VIRTUALES (backend, BD simulada): ${fallos} FALLO(S) ===`)
  process.exitCode = 1
}
