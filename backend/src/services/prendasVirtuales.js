// MI VESTIDOR — prendas virtuales preparadas desde el panel (etapa 3, T4).
//
// Validación del esquema y lectura de la tabla prenda_virtual
// (sql/2026-12-07_prenda_virtual.sql). La tabla es OPCIONAL: mientras no se
// ejecute la migración, el catálogo responde prenda_virtual = null y el panel
// recibe 503 «tabla-no-disponible».
//
// La validación de anclajes repite, en el servidor, las reglas que aplica el
// probador al cargarlos (frontend/src/features/mi-vestidor/utils/
// anclajesCamiseta.js, normalizarAnclajes): un JSON que el probador
// rechazaría nunca se guarda. Las reglas de CALIDAD (foto, puntos,
// geometría) se aplican en el navegador del administrador antes de enviar.

export const TABLA_PRENDA_VIRTUAL = 'prenda_virtual'

// Tipos de prenda admitidos y la categoría del catálogo que les corresponde
// (categoryId de useCatalogo: nombre de la categoría sin tildes y en
// minúsculas). Debe coincidir con frontend/.../tipos/*/definicion.js.
export const TIPOS_PRENDA = Object.freeze({
  camiseta: { categoria: 'camisetas' },
})

export const VERSION_ANCLAJES = 1
const TOLERANCIA_COSTURA = 0.005
const MAX_BYTES_ANCLAJES = 16 * 1024
const MAX_BYTES_INFORME = 16 * 1024
const CARPETA_CLOUDINARY = 'storelamansion/productos/'

// ---------------------------------------------------------------------------
// ¿Existe la tabla? Se cachea el SÍ; el NO se vuelve a consultar cada 30 s
// (misma estrategia que utils/imagenesProducto.js con las columnas nuevas).
// ---------------------------------------------------------------------------
let tablaExiste = false
let ultimaConsulta = 0
let consultaEnCurso = null
const REINTENTO_MS = 30_000

export const existeTablaPrendaVirtual = async (db) => {
  if (tablaExiste) return true
  if (consultaEnCurso) return consultaEnCurso
  if (ultimaConsulta && Date.now() - ultimaConsulta < REINTENTO_MS) return false
  ultimaConsulta = Date.now()
  consultaEnCurso = db
    .query(`SELECT to_regclass('${TABLA_PRENDA_VIRTUAL}') IS NOT NULL AS existe`)
    .then(({ rows }) => {
      tablaExiste = Boolean(rows[0]?.existe)
      return tablaExiste
    })
    .catch((error) => {
      // Un fallo al COMPROBAR no es una ausencia de la tabla: no se cachea el
      // «no» y la siguiente petición vuelve a comprobar.
      console.error('[prendas-virtuales] No se pudo comprobar la tabla:', error.code ?? '', error.message)
      ultimaConsulta = 0
      return false
    })
    .finally(() => {
      consultaEnCurso = null
    })
  return consultaEnCurso
}

/** Olvida el resultado (la tabla desapareció: error 42P01). */
export const olvidarTablaPrendaVirtual = () => {
  tablaExiste = false
  ultimaConsulta = 0
}

/** Solo para pruebas. */
export const reiniciarCacheTabla = olvidarTablaPrendaVirtual

export const esErrorTablaInexistente = (error) => error?.code === '42P01'

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------
// Comparación de nombres (colores, categorías): sin tildes ni diacríticos
// (NFD + quitar marcas combinantes: «Limón» = «Limon», «ñ» = «n»), sin
// distinguir mayúsculas y sin espacios sobrantes, también INTERNOS y no
// separables (« Azul  claro » = «azul claro»). Equivale a la expresión
// SQL de backend/sql/2026-10-27_producto_nombre_unico.sql.
export const normalizarTexto = (valor) => String(valor ?? '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase()

// ---------------------------------------------------------------------------
// Anclajes
// ---------------------------------------------------------------------------
const esUnitario = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1
const esObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

class ErrorEsquema extends Error {}
const fallar = (mensaje) => { throw new ErrorEsquema(mensaje) }

const punto = (objeto, clave, contexto) => {
  const p = objeto?.[clave]
  if (!esObjeto(p) || !esUnitario(p.x) || !esUnitario(p.y)) {
    fallar(`Anclaje inválido o ausente: ${contexto}.${clave} (x e y entre 0 y 1).`)
  }
  return { x: p.x, y: p.y }
}
const coincide = (a, b) => Math.abs(a.x - b.x) <= TOLERANCIA_COSTURA && Math.abs(a.y - b.y) <= TOLERANCIA_COSTURA

/**
 * Valida y LIMPIA un JSON de anclajes versión 1 preparado automáticamente.
 * Devuelve { anclajes } (copia solo con los campos conocidos) o { error }.
 * No admite el bloque «frente» (imagen frontal automática aplazada: D5).
 */
export function validarAnclajes(json) {
  try {
    if (!esObjeto(json)) fallar('Los anclajes deben ser un objeto JSON.')
    if (Buffer.byteLength(JSON.stringify(json), 'utf8') > MAX_BYTES_ANCLAJES) fallar('Los anclajes son demasiado grandes.')
    if (json.version !== VERSION_ANCLAJES) fallar(`Versión de anclajes no compatible (se esperaba ${VERSION_ANCLAJES}).`)
    if (json.lados !== 'imagen') fallar('El campo «lados» debe ser "imagen".')
    if (json.frente !== undefined) fallar('Las prendas del panel no admiten el bloque «frente».')

    const { imagen, cuerpo, mangas } = json
    if (!esObjeto(imagen) || !Number.isInteger(imagen.ancho) || !Number.isInteger(imagen.alto) ||
        imagen.ancho < 64 || imagen.alto < 64 || imagen.ancho > 4096 || imagen.alto > 4096) {
      fallar('imagen.ancho e imagen.alto deben ser enteros entre 64 y 4096.')
    }
    if (!esObjeto(cuerpo)) fallar('Falta el bloque «cuerpo».')
    if (!esObjeto(mangas)) fallar('Falta el bloque «mangas».')
    if (!esUnitario(cuerpo.limiteSuperior) || !esUnitario(cuerpo.limiteInferior)) {
      fallar('cuerpo.limiteSuperior y cuerpo.limiteInferior deben estar entre 0 y 1.')
    }

    const limpioCuerpo = { limiteSuperior: cuerpo.limiteSuperior }
    if (cuerpo.cuelloCentro !== undefined) limpioCuerpo.cuelloCentro = punto(cuerpo, 'cuelloCentro', 'cuerpo')
    const lados = {}
    for (const [m, f, manga] of [['Izquierdo', 'Izquierda', 'izquierda'], ['Derecho', 'Derecha', 'derecha']]) {
      const hombro = punto(cuerpo, `hombro${m}`, 'cuerpo')
      const axila = punto(cuerpo, `axila${f}`, 'cuerpo')
      const dobladillo = punto(cuerpo, `dobladillo${m}`, 'cuerpo')
      if (!esObjeto(mangas[manga])) fallar(`Falta la manga «${manga}».`)
      const contexto = `mangas.${manga}`
      const datosManga = {
        raizSuperior: punto(mangas[manga], 'raizSuperior', contexto),
        raizInferior: punto(mangas[manga], 'raizInferior', contexto),
        puntaSuperior: punto(mangas[manga], 'puntaSuperior', contexto),
        puntaInferior: punto(mangas[manga], 'puntaInferior', contexto),
      }
      if (!coincide(datosManga.raizSuperior, hombro)) fallar(`${contexto}.raizSuperior debe coincidir con hombro${m}.`)
      if (!coincide(datosManga.raizInferior, axila)) fallar(`${contexto}.raizInferior debe coincidir con axila${f}.`)
      const ordenado = cuerpo.limiteSuperior < hombro.y && hombro.y < axila.y && axila.y < dobladillo.y &&
        dobladillo.y <= cuerpo.limiteInferior
      if (!ordenado) fallar(`Orden vertical incorrecto en el lado ${m.toLowerCase()}.`)
      limpioCuerpo[`hombro${m}`] = hombro
      limpioCuerpo[`axila${f}`] = axila
      limpioCuerpo[`dobladillo${m}`] = dobladillo
      lados[manga] = { hombro, axila, dobladillo, manga: datosManga }
    }
    limpioCuerpo.limiteInferior = cuerpo.limiteInferior
    const { izquierda: i, derecha: d } = lados
    if (!(i.hombro.x < d.hombro.x && i.axila.x < d.axila.x && i.dobladillo.x < d.dobladillo.x)) {
      fallar('Los anclajes izquierdos deben tener x menor que los derechos.')
    }

    const anclajes = {
      version: VERSION_ANCLAJES,
      coordenadas: 'UV 0..1 sobre la imagen; origen arriba-izquierda',
      lados: 'imagen',
      tipo: 'preparada automáticamente (MI VESTIDOR, etapa 3)',
      imagen: { ancho: imagen.ancho, alto: imagen.alto },
      cuerpo: limpioCuerpo,
      mangas: { izquierda: i.manga, derecha: d.manga },
    }
    if (esObjeto(json.preparacion)) {
      const { version, puntos, origen } = json.preparacion
      anclajes.preparacion = {
        version: typeof version === 'string' ? version.slice(0, 40) : null,
        puntos: puntos === 12 || puntos === 13 ? puntos : null,
        origen: typeof origen === 'string' ? origen.slice(0, 80) : null,
      }
    }
    return { anclajes }
  } catch (error) {
    if (error instanceof ErrorEsquema) return { error: error.message }
    throw error
  }
}

// ---------------------------------------------------------------------------
// Textura: solo una URL de Cloudinary de la CUENTA DE LA TIENDA y de la
// carpeta de productos, sin transformaciones (f_auto podría quitar la
// transparencia). Sin CLOUDINARY_CLOUD_NAME no se puede saber cuál es la
// cuenta de la tienda: se rechaza (503) en vez de aceptar cualquier cuenta.
// ---------------------------------------------------------------------------
export function validarTexturaUrl(url, cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim()) {
  if (!cloudName) {
    return {
      error: 'El servidor no tiene configurada la cuenta de Cloudinary (CLOUDINARY_CLOUD_NAME): no se pueden registrar prendas virtuales.',
      estado: 503,
      codigo: 'cloudinary-no-configurado',
    }
  }
  if (typeof url !== 'string' || url.length > 500) return { error: 'La textura debe ser una URL de Cloudinary.' }
  // Sin codificaciones (%2e%2e, %2f…) que puedan disfrazar la ruta.
  if (url.includes('%')) return { error: 'La URL de la textura no es válida.' }
  const m = /^https:\/\/res\.cloudinary\.com\/([A-Za-z0-9_-]+)\/image\/upload\/(?:v\d+\/)?(.+)$/.exec(url)
  if (!m) return { error: 'La textura debe ser una URL de Cloudinary (https://res.cloudinary.com/.../image/upload/...).' }
  if (cloudName && m[1] !== cloudName) return { error: 'La textura no pertenece a la cuenta de Cloudinary de la tienda.' }
  if (!m[2].startsWith(CARPETA_CLOUDINARY)) return { error: 'La textura debe estar en la carpeta de productos.' }
  if (!/\.(webp|png)$/i.test(m[2])) return { error: 'La textura debe ser WebP o PNG (con transparencia).' }
  if (/[?#\s]|\.\./.test(m[2])) return { error: 'La URL de la textura no es válida.' }
  return { url }
}

// ---------------------------------------------------------------------------
// Datos de la preparación (lo que se guarda en «informe»).
// ---------------------------------------------------------------------------
// I3: el servidor es la autoridad. `decision`, `geometria` (valida y
// métricas) y cualquier otro campo de calidad que envíe el navegador se
// IGNORAN: no se exigen ni se guardan. La geometría la calcula el servidor
// (services/revalidacionPrenda.js) y construirInforme la guarda con su origen.
// Solo se aceptan las versiones de preparación conocidas por el proyecto
// (VERSION_PREPARACION de prepararPrendaAutomatica.js; lo comprueba
// frontend/tests/test-integracion-vestidor.mjs).
export const VERSIONES_PREPARACION = Object.freeze(['e3-auto-1'])

export function validarPreparacion(preparacion) {
  if (!esObjeto(preparacion)) return { error: 'Faltan los datos de la preparación automática.' }
  const { version, sha256, avisos } = preparacion
  if (typeof version !== 'string' || !VERSIONES_PREPARACION.includes(version)) {
    return { error: `Versión de la preparación no admitida (admitidas: ${VERSIONES_PREPARACION.join(', ')}).` }
  }
  if (sha256 !== undefined && sha256 !== null && !(typeof sha256 === 'string' && /^[0-9a-f]{64}$/.test(sha256))) {
    return { error: 'La huella SHA-256 de la foto no es válida.' }
  }
  // Avisos informativos del navegador (p. ej. «cuello no detectado»): no
  // deciden nada; se guardan acotados y marcados como del cliente.
  const avisosCliente = Array.isArray(avisos)
    ? avisos.slice(0, 20).filter(esObjeto).map((a) => ({
      codigo: String(a.codigo ?? '').slice(0, 40),
      mensaje: String(a.mensaje ?? '').slice(0, 300),
      origen: 'cliente',
    }))
    : []
  return { version, sha256: sha256 || null, avisos: avisosCliente }
}

/**
 * Informe que se guarda: avisos (cliente y servidor) y las métricas que
 * CALCULÓ EL SERVIDOR al revalidar, con su origen. Devuelve { informe } o { error }.
 */
export function construirInforme(prep, revalidacion) {
  const numeros = (o) => (esObjeto(o)
    ? Object.fromEntries(['invertidos', 'estiramientoP99', 'compresionP01'].map((k) => [k, Number.isFinite(o[k]) ? o[k] : null]))
    : null)
  const informe = {
    avisos: [
      ...prep.avisos,
      ...(revalidacion.avisos ?? []).map((a) => ({ codigo: a.codigo, mensaje: a.mensaje, origen: 'servidor' })),
    ],
    geometria: {
      origen: 'servidor',
      valida: revalidacion.geometria?.valida === true,
      poses: Number.isInteger(revalidacion.geometria?.poses) ? revalidacion.geometria.poses : null,
      peor: numeros(revalidacion.geometria?.peor),
    },
    tipo: { origen: 'servidor', largoMangaRelativo: revalidacion.tipo?.largoMangaRelativo ?? null },
    revalidacion: { origen: 'servidor', ms: Number.isFinite(revalidacion.ms) ? revalidacion.ms : null },
  }
  if (Buffer.byteLength(JSON.stringify(informe), 'utf8') > MAX_BYTES_INFORME) return { error: 'El informe es demasiado grande.' }
  return { informe }
}

/** Fila de la tabla → respuesta del panel. */
export const filaParaPanel = (fila) => ({
  id: fila.id_prenda_virtual,
  id_producto: fila.id_producto,
  id_color: fila.id_color,
  color: fila.color,
  tipo: fila.tipo,
  textura: fila.textura_url,
  version: fila.version,
  version_preparacion: fila.version_preparacion,
  sha256_foto: fila.sha256_foto,
  informe: fila.informe,
  activa: fila.activa,
  creado_por: fila.creado_por ?? null,
  actualizado_por: fila.actualizado_por ?? null,
  fecha_actualizacion: fila.fecha_actualizacion,
})

// ---------------------------------------------------------------------------
// Catálogo (T5): resumen de la prenda virtual de cada variante (su producto y
// su color). Sin la tabla, prenda_virtual = null en todas las filas.
// El resumen es pequeño; los anclajes se descargan aparte, al abrir la cámara.
// ---------------------------------------------------------------------------
export const sqlPrendaVirtualCatalogo = (conTabla, { producto = 'p', variante = 'v' } = {}) => conTabla
  ? {
    columna: `CASE WHEN pv.id_prenda_virtual IS NULL THEN NULL ELSE json_build_object(
        'id', pv.id_prenda_virtual, 'tipo', pv.tipo, 'textura', pv.textura_url, 'version', pv.version,
        'ancho', (pv.anclajes->'imagen'->>'ancho')::int, 'alto', (pv.anclajes->'imagen'->>'alto')::int
      ) END AS prenda_virtual`,
    join: `LEFT JOIN prenda_virtual pv ON pv.id_producto = ${producto}.id_producto
             AND pv.id_color = ${variante}.id_color AND pv.activa = TRUE`,
  }
  : { columna: 'NULL::json AS prenda_virtual', join: '' }
