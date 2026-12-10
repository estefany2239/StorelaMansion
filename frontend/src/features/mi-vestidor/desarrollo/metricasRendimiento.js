// Métricas de rendimiento de MI VESTIDOR — SOLO DESARROLLO (etapa 0 del
// plan de rendimiento: medir antes de optimizar).
//
// Mide, sin cambiar el comportamiento del probador:
//   - FPS de MediaPipe (cuadros analizados) y de Three.js (dibujos de la
//     prenda), por separado;
//   - tiempo de inferencia (detectForVideo) y del cuadro completo
//     (inferencia + todos los suscriptores: esqueleto, torso, prenda);
//   - tiempo de render de Three.js (llamada a renderer.render, CPU);
//   - latencias con los metadatos de requestVideoFrameCallback, cuando el
//     navegador los entrega (captureTime, presentationTime,
//     expectedDisplayTime);
//   - cuadros de video presentados que el detector no llegó a analizar
//     (saltos en presentedFrames);
//   - tareas largas del hilo principal (PerformanceObserver «longtask»).
//
// Coste mínimo:
//   - Desactivadas, los puntos de medida hacen solo `metricasActivas()`,
//     que devuelve null (una lectura de variable).
//   - Activadas, cada medida escribe números en búferes circulares
//     preasignados (Float64Array): sin objetos nuevos por cuadro. Los
//     promedios y percentiles se calculan solo al pedir una instantánea
//     (el panel lo hace una vez por segundo).
//   - Nunca se toca el estado de React desde aquí.
//
// Privacidad: solo tiempos y contadores. Ni imágenes, ni puntos del cuerpo,
// ni datos del navegador. Nada se envía ni se guarda: el resumen solo
// existe si la persona lo descarga desde el panel.
//
// Lógica pura y con dependencias inyectables (reloj y PerformanceObserver)
// para probarla en Node.

// Solo se pueden activar con el servidor de desarrollo de Vite. En Node
// (pruebas) import.meta.env no existe: las pruebas usan { forzar: true }.
const EN_DESARROLLO = typeof import.meta.env === "object" && import.meta.env?.DEV === true;

export const CAPACIDAD_MUESTRAS = 600; // ≈ 20 s a 30 FPS
const CAPACIDAD_MARCAS = 256; // marcas de tiempo para los FPS del último segundo
const VENTANA_FPS_MS = 1000;
// Una inferencia que supera el intervalo de un cuadro a 30 FPS impide
// analizar el siguiente cuadro de la cámara.
export const PRESUPUESTO_CUADRO_MS = 1000 / 30;
// Latencias fuera de este rango se descartan (relojes distintos, pestaña
// en segundo plano, datos incoherentes del navegador).
const LATENCIA_MAXIMA_MS = 2000;

const esNumero = (v) => typeof v === "number" && Number.isFinite(v);

/** Búfer circular de números con estadísticas a demanda. */
export function crearMuestras(capacidad = CAPACIDAD_MUESTRAS) {
  const datos = new Float64Array(capacidad);
  let cantidad = 0;
  let siguiente = 0;
  let total = 0; // registradas desde el último reinicio (no solo las guardadas)
  let maximoHistorico = -Infinity;
  return {
    agregar(valor) {
      if (!esNumero(valor)) return;
      datos[siguiente] = valor;
      siguiente = (siguiente + 1) % capacidad;
      if (cantidad < capacidad) cantidad += 1;
      total += 1;
      if (valor > maximoHistorico) maximoHistorico = valor;
    },
    /** { n, total, media, p50, p95, max, maxHistorico } (null sin datos). */
    estadisticas() {
      if (cantidad === 0) return { n: 0, total, media: null, p50: null, p95: null, max: null, maxHistorico: null };
      const v = Array.from(datos.subarray(0, cantidad)).sort((a, b) => a - b);
      const percentil = (p) => {
        const i = (v.length - 1) * p;
        const a = Math.floor(i);
        return v[a] + (v[Math.min(a + 1, v.length - 1)] - v[a]) * (i - a);
      };
      return {
        n: cantidad,
        total,
        media: v.reduce((s, x) => s + x, 0) / v.length,
        p50: percentil(0.5),
        p95: percentil(0.95),
        max: v[v.length - 1],
        maxHistorico: maximoHistorico,
      };
    },
    /** Fracción de las muestras guardadas que superan `umbral`. */
    fraccionSobre(umbral) {
      if (cantidad === 0) return null;
      let sobre = 0;
      for (let i = 0; i < cantidad; i += 1) if (datos[i] > umbral) sobre += 1;
      return sobre / cantidad;
    },
    reiniciar() {
      cantidad = 0;
      siguiente = 0;
      total = 0;
      maximoHistorico = -Infinity;
    },
  };
}

/** Marcas de tiempo recientes para calcular FPS del último segundo. */
export function crearContadorFps(capacidad = CAPACIDAD_MARCAS) {
  const marcas = new Float64Array(capacidad);
  let cantidad = 0;
  let siguiente = 0;
  let total = 0;
  return {
    registrar(t) {
      marcas[siguiente] = t;
      siguiente = (siguiente + 1) % capacidad;
      if (cantidad < capacidad) cantidad += 1;
      total += 1;
    },
    /** Eventos por segundo en la ventana que termina en `ahora`. */
    fps(ahora, ventana = VENTANA_FPS_MS) {
      let n = 0;
      for (let i = 0; i < cantidad; i += 1) if (ahora - marcas[i] <= ventana && marcas[i] <= ahora) n += 1;
      return (n * 1000) / ventana;
    },
    get total() {
      return total;
    },
    reiniciar() {
      cantidad = 0;
      siguiente = 0;
      total = 0;
    },
  };
}

const latenciaValida = (valor) => esNumero(valor) && valor >= 0 && valor <= LATENCIA_MAXIMA_MS;

/**
 * Colector de métricas.
 *
 * @param opciones {
 *   ahora                 reloj en ms (por defecto performance.now).
 *   PerformanceObserver   constructor (por defecto el global, si existe).
 * }
 *
 * Puntos de medida (los llaman useDeteccionCorporal y renderizadorThree):
 *   inicioCuadro()                          antes de detectForVideo; devuelve t0.
 *   cuadroDetectado(t0, metadatos | null)   tras detectForVideo, ANTES de
 *                                           avisar a los suscriptores.
 *   finCuadro(t0)                           tras avisar a los suscriptores.
 *   cuadroRepetido()                        cuadro descartado por repetido.
 *   siluetaExtraida(ms)                     lectura de la máscara de segmentación.
 *   inicioRender() / prendaDibujada(t0, visible)   alrededor de renderer.render.
 */
export function crearColectorMetricas(opciones = {}) {
  const ahora = opciones.ahora ?? (() => performance.now());
  const Observador =
    "PerformanceObserver" in opciones ? opciones.PerformanceObserver : globalThis.PerformanceObserver;

  const inferencia = crearMuestras();
  const cuadroCompleto = crearMuestras();
  const render = crearMuestras();
  const silueta = crearMuestras(); // máscara → rejilla (solo prendas con segmentación)
  const latCapturaDeteccion = crearMuestras(); // captureTime → fin de la inferencia
  const latCapturaPrenda = crearMuestras(); // captureTime → prenda enviada a la GPU
  const latCapturaPantallaVideo = crearMuestras(); // captureTime → expectedDisplayTime (navegador)
  const latPresentacionPrenda = crearMuestras(); // presentationTime → prenda enviada
  const intervaloDeteccion = crearMuestras(); // ms entre cuadros analizados
  const duracionTareasLargas = crearMuestras();

  const fpsDeteccion = crearContadorFps();
  const fpsRender = crearContadorFps(); // todos los dibujos (con y sin prenda)
  const fpsRenderVisible = crearContadorFps(); // solo con la prenda visible
  const fpsVideo = crearContadorFps(); // cuadros presentados por el video (según presentedFrames)

  let inicio = ahora();
  let presentadosPrevio = null;
  let cuadrosVideo = 0; // presentados desde el primer cuadro analizado
  let cuadrosPerdidos = 0; // presentados y no analizados
  let cuadrosRepetidos = 0;
  let cuadrosConMetadatos = 0;
  let cuadrosConCaptura = 0;
  let ultimaDeteccion = null;
  let tareasLargas = 0;
  let tareasLargasMs = 0;
  // Cuadro en curso: la prenda se dibuja dentro de la misma llamada que la
  // detección (los ciclos aún no están separados), así que el dibujo se
  // empareja con la captura de este cuadro.
  let capturaActual = null;
  let presentacionActual = null;
  let observador = null;
  let observadorDisponible = false;

  const iniciarObservador = () => {
    if (observador || typeof Observador !== "function") return;
    const tipos = Observador.supportedEntryTypes;
    if (Array.isArray(tipos) && !tipos.includes("longtask")) return;
    try {
      observador = new Observador((lista) => {
        for (const entrada of lista.getEntries()) {
          tareasLargas += 1;
          tareasLargasMs += entrada.duration;
          duracionTareasLargas.agregar(entrada.duration);
        }
      });
      observador.observe({ type: "longtask", buffered: false });
      observadorDisponible = true;
    } catch {
      observador = null;
      observadorDisponible = false;
    }
  };

  const detenerObservador = () => {
    try {
      observador?.disconnect();
    } catch {
      // no-op
    }
    observador = null;
  };

  const reiniciar = () => {
    for (const m of [inferencia, cuadroCompleto, render, silueta, latCapturaDeteccion, latCapturaPrenda, latCapturaPantallaVideo, latPresentacionPrenda, intervaloDeteccion, duracionTareasLargas]) m.reiniciar();
    for (const c of [fpsDeteccion, fpsRender, fpsRenderVisible, fpsVideo]) c.reiniciar();
    inicio = ahora();
    presentadosPrevio = null;
    cuadrosVideo = 0;
    cuadrosPerdidos = 0;
    cuadrosRepetidos = 0;
    cuadrosConMetadatos = 0;
    cuadrosConCaptura = 0;
    ultimaDeteccion = null;
    tareasLargas = 0;
    tareasLargasMs = 0;
    capturaActual = null;
    presentacionActual = null;
  };

  iniciarObservador();

  return {
    inicioCuadro: () => ahora(),

    cuadroDetectado(t0, metadatos) {
      const fin = ahora();
      inferencia.agregar(fin - t0);
      fpsDeteccion.registrar(fin);
      if (ultimaDeteccion !== null) intervaloDeteccion.agregar(fin - ultimaDeteccion);
      ultimaDeteccion = fin;

      capturaActual = null;
      presentacionActual = null;
      if (!metadatos) return;
      cuadrosConMetadatos += 1;

      const presentados = metadatos.presentedFrames;
      if (esNumero(presentados)) {
        if (presentadosPrevio !== null && presentados > presentadosPrevio) {
          const salto = presentados - presentadosPrevio;
          cuadrosVideo += salto;
          cuadrosPerdidos += salto - 1;
          for (let i = 0; i < salto && i < 8; i += 1) fpsVideo.registrar(fin);
        } else if (presentadosPrevio === null) {
          cuadrosVideo += 1;
          fpsVideo.registrar(fin);
        }
        presentadosPrevio = presentados;
      }

      if (esNumero(metadatos.captureTime) && metadatos.captureTime > 0) {
        capturaActual = metadatos.captureTime;
        cuadrosConCaptura += 1;
        const l = fin - capturaActual;
        if (latenciaValida(l)) latCapturaDeteccion.agregar(l);
        const lv = metadatos.expectedDisplayTime - capturaActual;
        if (latenciaValida(lv)) latCapturaPantallaVideo.agregar(lv);
      }
      if (esNumero(metadatos.presentationTime) && metadatos.presentationTime > 0) {
        presentacionActual = metadatos.presentationTime;
      }
    },

    /** Duración (ms) de la lectura de la máscara de segmentación y su reducción. */
    siluetaExtraida(ms) {
      silueta.agregar(ms);
    },

    finCuadro(t0) {
      cuadroCompleto.agregar(ahora() - t0);
      capturaActual = null;
      presentacionActual = null;
    },

    cuadroRepetido() {
      cuadrosRepetidos += 1;
    },

    inicioRender: () => ahora(),

    prendaDibujada(t0, visible) {
      const fin = ahora();
      render.agregar(fin - t0);
      fpsRender.registrar(fin);
      if (!visible) return;
      fpsRenderVisible.registrar(fin);
      if (capturaActual !== null) {
        const l = fin - capturaActual;
        if (latenciaValida(l)) latCapturaPrenda.agregar(l);
      }
      if (presentacionActual !== null) {
        const l = fin - presentacionActual;
        if (latenciaValida(l)) latPresentacionPrenda.agregar(l);
      }
    },

    /** Datos para el panel o para descargar (objeto plano, sin referencias). */
    instantanea() {
      const t = ahora();
      const duracionS = Math.max(0, (t - inicio) / 1000);
      return {
        duracionS,
        mediapipe: {
          fps: fpsDeteccion.fps(t),
          cuadros: fpsDeteccion.total,
          inferenciaMs: inferencia.estadisticas(),
          sobrePresupuestoPct: esNumero(inferencia.fraccionSobre(PRESUPUESTO_CUADRO_MS))
            ? 100 * inferencia.fraccionSobre(PRESUPUESTO_CUADRO_MS)
            : null,
          intervaloMs: intervaloDeteccion.estadisticas(),
          cuadroCompletoMs: cuadroCompleto.estadisticas(),
          siluetaMs: silueta.estadisticas(),
          repetidos: cuadrosRepetidos,
        },
        three: {
          fps: fpsRender.fps(t),
          fpsVisible: fpsRenderVisible.fps(t),
          dibujos: fpsRender.total,
          dibujosVisibles: fpsRenderVisible.total,
          renderMs: render.estadisticas(),
        },
        video: {
          metadatosDisponibles: cuadrosConMetadatos > 0,
          fpsPresentados: cuadrosConMetadatos > 0 ? fpsVideo.fps(t) : null,
          presentados: cuadrosVideo,
          perdidos: cuadrosConMetadatos > 0 ? cuadrosPerdidos : null,
          perdidosPct: cuadrosVideo > 0 ? (100 * cuadrosPerdidos) / cuadrosVideo : null,
        },
        latencia: {
          captureTimeDisponible: cuadrosConCaptura > 0,
          capturaDeteccionMs: latCapturaDeteccion.estadisticas(),
          capturaPrendaMs: latCapturaPrenda.estadisticas(),
          capturaPantallaVideoMs: latCapturaPantallaVideo.estadisticas(),
          presentacionPrendaMs: latPresentacionPrenda.estadisticas(),
        },
        tareasLargas: {
          disponible: observadorDisponible,
          cantidad: observadorDisponible ? tareasLargas : null,
          totalMs: observadorDisponible ? tareasLargasMs : null,
          porMinuto: observadorDisponible && duracionS > 0 ? (tareasLargas * 60) / duracionS : null,
          duracionMs: duracionTareasLargas.estadisticas(),
        },
      };
    },

    reiniciar,
    destruir: detenerObservador,
  };
}

// ---------------------------------------------------------------------------
// Colector global (uno por pestaña). Los puntos de medida lo consultan en
// cada cuadro con metricasActivas(): null = no medir nada.
// ---------------------------------------------------------------------------

let colector = null;

/** Colector activo o null. Es lo único que se ejecuta con las métricas apagadas. */
export const metricasActivas = () => colector;

/**
 * Activa las métricas (si ya estaban activas, devuelve el mismo colector).
 * Fuera del servidor de desarrollo no hace nada y devuelve null, salvo con
 * { forzar: true } (solo pruebas).
 */
export function activarMetricas(opciones = {}) {
  if (!EN_DESARROLLO && !opciones.forzar) return null;
  if (!colector) colector = crearColectorMetricas(opciones);
  return colector;
}

/** Desactiva y descarta todo lo medido. */
export function desactivarMetricas() {
  colector?.destruir();
  colector = null;
}
