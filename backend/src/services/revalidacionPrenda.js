// MI VESTIDOR — revalidación GEOMÉTRICA de una prenda en el servidor (I3).
//
// El servidor es la autoridad: no se fía de `decision` ni de
// `geometria.valida` ni de las métricas que envía el navegador. Repite, con
// las MISMAS reglas JavaScript del frontend, todo lo que se puede comprobar
// solo con los anclajes (pasos 4, 8 y 9 de prepararPrendaAutomatica.js):
//
//   leerPuntosAjuste → tipo por geometría (manga larga) → coherencia del
//   editor con los 12 puntos obligatorios (+ cuelloCentro si es coherente)
//   → deformación de la malla sobre los cuerpos de referencia.
//
// Las reglas viven en frontend/src (una sola fuente). Se cargan con import()
// DINÁMICO dentro de un worker_threads, nunca al arrancar:
//   · si frontend/ no está disponible o falla la importación, el backend
//     arranca y funciona igual, y el registro responde 503
//     «validacion-no-disponible» sin escribir nada (cierre seguro);
//   · el cálculo (≈ 0,1–0,25 s de CPU) no bloquea el proceso principal.
// Un worker por petición: sin estado compartido ni cola; el registro es una
// operación administrativa poco frecuente y la barrera general de la API
// (limitadorGeneral) ya acota las ráfagas.
//
// Lo que NO se puede repetir aquí (necesita la foto original, que no se
// envía): silueta, contacto con los bordes, fondo, collage, puntos sobre el
// contorno, confianza/origen de los puntos detectados.

import { Worker } from 'node:worker_threads'

// Raíz de frontend/ junto a backend/ (misma estructura del repositorio).
export const RAIZ_FRONTEND_POR_DEFECTO = new URL('../../../frontend/', import.meta.url)
let raizFrontend = RAIZ_FRONTEND_POR_DEFECTO

/** Solo pruebas: simular otra ubicación (o la ausencia) de frontend/. */
export const establecerRaizFrontend = (url = null) => {
  raizFrontend = url ? new URL(url) : RAIZ_FRONTEND_POR_DEFECTO
}

export const TIEMPO_MAX_REVALIDACION_MS = 15_000
const LIMITES_TRABAJADOR = { maxOldGenerationSizeMb: 256 }

// Módulos del frontend que se reutilizan (rutas relativas a frontend/).
const MODULOS = {
  tipos: 'src/features/mi-vestidor/tipos/registroTipos.js',
  editor: 'src/features/admin/prendas-virtuales/logica/estadoEditor.js',
  reglas: 'src/features/admin/prendas-virtuales/automatico/reglasAutomaticas.js',
  geometria: 'src/features/admin/prendas-virtuales/automatico/validacionGeometria.js',
}

/** Importa las reglas del frontend. Lanza si no están disponibles. */
export async function cargarReglas(raiz = raizFrontend) {
  const base = raiz instanceof URL ? raiz : new URL(raiz)
  const [tipos, editor, reglas, geometria] = await Promise.all(
    Object.values(MODULOS).map((ruta) => import(new URL(ruta, base).href)),
  )
  const necesarias = {
    obtenerTipoPrenda: tipos.obtenerTipoPrenda,
    leerPuntosAjuste: tipos.leerPuntosAjuste,
    crearEstadoEditor: editor.crearEstadoEditor,
    validarEditor: editor.validarEditor,
    motivosCoherencia: reglas.motivosCoherencia,
    evaluarTipoGeometrico: reglas.evaluarTipoGeometrico,
    TIPO_CAMISETA_OBLIGATORIOS: reglas.TIPO_CAMISETA_OBLIGATORIOS,
    validarGeometria: geometria.validarGeometria,
  }
  const faltan = Object.entries(necesarias).filter(([, v]) => !v).map(([k]) => k)
  if (faltan.length) throw new Error(`Faltan reglas en el frontend: ${faltan.join(', ')}`)
  return necesarias
}

const motivo = (codigo, mensaje) => ({ codigo, mensaje })
const redondear = (v, d = 3) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null)
// Igual que soloCoordenadas de prepararPrendaAutomatica.js: solo x e y.
const soloCoordenadas = (puntos, tipo) =>
  Object.fromEntries(tipo.puntos.map((d) => [d.id, puntos?.[d.id] ? { x: puntos[d.id].x, y: puntos[d.id].y } : null]))

/**
 * Evalúa unos anclajes YA LIMPIOS (validarAnclajes) con las reglas cargadas.
 * Lógica del proceso automático (pasos 4, 8 y 9), sin la foto.
 * @returns {{ valida, motivos, avisos, anclajes, geometria, tipo }}
 *   anclajes: los que se deben guardar (sin cuelloCentro si no es coherente).
 */
export function evaluarAnclajes(reglas, anclajes, { tipoPrenda = 'camiseta', versionPreparacion = null } = {}) {
  const motivos = []
  const avisos = []
  const tipo = reglas.obtenerTipoPrenda(tipoPrenda)
  if (!tipo) {
    return { valida: false, motivos: [motivo('tipo-no-compatible', 'Tipo de prenda no compatible con MI VESTIDOR.')], avisos, anclajes: null, geometria: null, tipo: null }
  }
  // Los 12 obligatorios siempre; cuelloCentro solo si viene (el proceso
  // guarda 12 puntos cuando el cuello no es fiable). leerPuntosAjuste lanza
  // si falta un punto: eso es un dato inválido (422), no un fallo (503).
  const obligatorios = reglas.TIPO_CAMISETA_OBLIGATORIOS
  let puntos
  try {
    puntos = reglas.leerPuntosAjuste(anclajes.cuerpo?.cuelloCentro ? tipo : obligatorios, anclajes)
  } catch (error) {
    return { valida: false, motivos: [motivo('puntos-no-detectados', error.message)], avisos, anclajes: null, geometria: null, tipo: null }
  }
  const imagen = { ancho: anclajes.imagen.ancho, alto: anclajes.imagen.alto }
  const base = { version: anclajes.version, coordenadas: anclajes.coordenadas, lados: anclajes.lados, tipo: anclajes.tipo, imagen }

  // Paso 4: tipo por geometría (manga corta frente a manga larga).
  const tipoGeo = reglas.evaluarTipoGeometrico(puntos)
  motivos.push(...tipoGeo.motivos)
  const resumenTipo = { origen: 'servidor', largoMangaRelativo: redondear(tipoGeo.largoManga) }

  // Paso 8: coherencia con los 12 puntos OBLIGATORIOS.
  const obligatoria = reglas.validarEditor(
    reglas.crearEstadoEditor({ tipo: obligatorios, imagen, puntos: soloCoordenadas(puntos, obligatorios), base: { ...base, imagen } }),
  )
  motivos.push(...reglas.motivosCoherencia(obligatoria, tipo))

  // cuelloCentro (informativo): se conserva solo si los 13 puntos son
  // coherentes y sin avisos; si no, se guarda con 12 (como el proceso).
  let final = anclajes
  let incluyeCuello = false
  if (puntos.cuelloCentro) {
    if (obligatoria.valido) {
      const completa = reglas.validarEditor(
        reglas.crearEstadoEditor({ tipo, imagen, puntos: soloCoordenadas(puntos, tipo), base: { ...base, imagen } }),
      )
      incluyeCuello = completa.valido && !completa.avisos.length
    }
    if (!incluyeCuello) {
      avisos.push(motivo('cuello-incoherente', 'El centro del cuello no es coherente con los demás puntos: no se guarda (es informativo).'))
      const { cuelloCentro, ...cuerpo } = anclajes.cuerpo // eslint-disable-line no-unused-vars
      final = { ...anclajes, cuerpo }
    }
  }
  if (motivos.length || !obligatoria.valido) {
    return { valida: false, motivos, avisos, anclajes: null, geometria: null, tipo: resumenTipo }
  }
  final = {
    ...final,
    preparacion: {
      version: versionPreparacion ?? final.preparacion?.version ?? null,
      puntos: incluyeCuello ? 13 : 12,
      origen: final.preparacion?.origen ?? 'E2 (sin correcciones manuales)',
    },
  }

  // Paso 9: geometría sobre cuerpos y poses de referencia.
  const g = reglas.validarGeometria(final)
  motivos.push(...g.motivos)
  if (!g.valida && !g.motivos.length) motivos.push(motivo('malla-no-dibujable', 'La prenda no supera la prueba de deformación.'))
  const geometria = { origen: 'servidor', valida: g.valida && !motivos.length, poses: g.resultados?.length ?? 0, peor: g.peor }
  if (motivos.length) return { valida: false, motivos, avisos, anclajes: null, geometria, tipo: resumenTipo }
  return { valida: true, motivos, avisos, anclajes: final, geometria, tipo: resumenTipo }
}

const noDisponible = (causa) => ({ disponible: false, causa: String(causa?.message ?? causa ?? 'desconocida').slice(0, 300) })

/**
 * Revalida unos anclajes limpios en un worker. Nunca lanza.
 * @returns {Promise<{ disponible: false, causa } | { disponible: true, valida, motivos, avisos, anclajes, geometria, tipo, ms }>}
 */
export function revalidarPrenda(anclajes, { tipoPrenda = 'camiseta', versionPreparacion = null, tiempoMaxMs = TIEMPO_MAX_REVALIDACION_MS } = {}) {
  return new Promise((resolver) => {
    let trabajador
    let terminado = false
    let temporizador = null
    const terminar = (resultado) => {
      if (terminado) return
      terminado = true
      clearTimeout(temporizador)
      trabajador?.terminate().catch(() => {})
      resolver(resultado)
    }
    try {
      trabajador = new Worker(new URL('./trabajadorRevalidacion.js', import.meta.url), {
        workerData: { raiz: raizFrontend.href, anclajes, tipoPrenda, versionPreparacion },
        resourceLimits: LIMITES_TRABAJADOR,
      })
    } catch (error) {
      terminar(noDisponible(error))
      return
    }
    temporizador = setTimeout(() => terminar(noDisponible('tiempo de revalidación agotado')), tiempoMaxMs)
    trabajador.once('message', (m) => terminar(m?.ok ? { disponible: true, ...m.resultado } : noDisponible(m?.error)))
    trabajador.once('error', (error) => terminar(noDisponible(error)))
    trabajador.once('exit', (codigo) => terminar(noDisponible(`el trabajador terminó sin respuesta (código ${codigo})`)))
  })
}
