import { useCallback, useEffect, useRef, useState } from "react";
import {
  OPCIONES_DETECTOR,
  RUTA_MODELO,
  RUTA_WASM,
  siguienteMarcaTiempo,
} from "../utils/configMediapipe.js";
import { traducirErrorDetector } from "../utils/erroresCamara.js";
import { hayPersona } from "../utils/puntosCorporales.js";
import { extraerOcupacion } from "../utils/siluetaCorporal.js";
// Métricas de rendimiento (solo desarrollo, apagadas por defecto): con las
// métricas apagadas, metricasActivas() devuelve null y no se mide nada.
import { metricasActivas } from "../desarrollo/metricasRendimiento.js";

/**
 * Detección corporal con MediaPipe Pose Landmarker.
 *
 * estado: 'inactivo' | 'detectando' | 'error'
 * (mientras el modelo carga, el estado sigue en 'inactivo': MiVestidor lo
 * muestra como "cargando" porque la cámara ya está activa).
 *
 * - MediaPipe se descarga con import() SOLO cuando `activo` pasa a true,
 *   es decir, después del consentimiento y de que la cámara funcione.
 * - El video se analiza dentro del navegador; no se envía a ningún servidor.
 * - Los resultados se guardan en una ref y se entregan a los suscriptores
 *   en cada cuadro. NO se guardan en el estado de React: hacerlo 30 veces
 *   por segundo volvería a renderizar todo el probador en cada cuadro.
 * - segmentacion (opcional, false por defecto): pide además la máscara de
 *   la persona y la entrega reducida como `resultado.silueta`
 *   (utils/siluetaCorporal.js). Solo la piden las prendas cuyo tipo lo
 *   declara (pantalón jogger); las demás funcionan exactamente igual. La
 *   rejilla se REUTILIZA entre cuadros: vale solo durante el cuadro.
 */
export function useDeteccionCorporal(videoRef, { activo = false, onError, segmentacion = false } = {}) {
  const [estado, setEstado] = useState("inactivo");
  const [error, setError] = useState(null);
  const [personaDetectada, setPersonaDetectada] = useState(false);
  const [fps, setFps] = useState(0);
  const [delegado, setDelegado] = useState(null);

  const resultadoRef = useRef(null);
  const suscriptoresRef = useRef(new Set());
  const conexionesRef = useRef([]);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  // Suscribe una función que recibe (resultado, conexiones) en cada cuadro
  // analizado. Devuelve la función para desuscribirse.
  const suscribir = useCallback((fn) => {
    suscriptoresRef.current.add(fn);
    return () => suscriptoresRef.current.delete(fn);
  }, []);

  // Limpia un error anterior antes de reintentar (se llama desde un clic).
  const reiniciar = useCallback(() => {
    setError(null);
    setEstado("inactivo");
    setPersonaDetectada(false);
    setFps(0);
  }, []);

  useEffect(() => {
    if (!activo) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;

    let cancelado = false;
    let landmarker = null;
    let idCuadro = null;
    let usaCallbackDeVideo = false;
    let ultimaMarca = -1;
    let ultimoTiempoVideo = -1;
    let personaPrevia = null;
    let cuadros = 0;
    let inicioVentana = performance.now();
    let silueta = null; // rejilla reutilizada entre cuadros

    const cancelarCuadro = () => {
      if (idCuadro === null) return;
      if (usaCallbackDeVideo) video.cancelVideoFrameCallback?.(idCuadro);
      else cancelAnimationFrame(idCuadro);
      idCuadro = null;
    };

    const cerrarDetector = () => {
      try {
        landmarker?.close();
      } catch {
        // no-op
      }
      landmarker = null;
    };

    const fallar = (e) => {
      if (cancelado) return;
      cancelado = true;
      cancelarCuadro();
      cerrarDetector();
      // Solo nombre y mensaje: nunca imágenes ni datos de la sesión.
      console.error("MI VESTIDOR — detector:", e?.name, e?.message);
      const err = traducirErrorDetector(e);
      setError(err);
      setEstado("error");
      onErrorRef.current?.(err); // MiVestidor detiene la cámara
    };

    // requestVideoFrameCallback avisa solo cuando llega un cuadro NUEVO de
    // la cámara; si el navegador no lo tiene, se usa requestAnimationFrame
    // y se descartan cuadros repetidos comparando currentTime.
    const programar = () => {
      if (cancelado) return;
      if (typeof video.requestVideoFrameCallback === "function") {
        usaCallbackDeVideo = true;
        idCuadro = video.requestVideoFrameCallback(procesar);
      } else {
        idCuadro = requestAnimationFrame(procesar);
      }
    };

    // requestVideoFrameCallback entrega (ahora, metadatos del cuadro);
    // requestAnimationFrame, solo (ahora). Los metadatos solo se leen para
    // las métricas.
    const procesar = (_ahora, metadatosCuadro) => {
      idCuadro = null;
      if (cancelado || !landmarker) return;
      const metricas = metricasActivas();
      try {
        if (video.readyState >= 2 && video.videoWidth > 0 && video.currentTime !== ultimoTiempoVideo) {
          ultimoTiempoVideo = video.currentTime;
          const marca = siguienteMarcaTiempo(performance.now(), ultimaMarca);
          ultimaMarca = marca;
          const t0 = metricas ? metricas.inicioCuadro() : 0;
          const r = landmarker.detectForVideo(video, marca);
          metricas?.cuadroDetectado(t0, usaCallbackDeVideo ? metadatosCuadro ?? null : null);
          // Máscara de la persona → rejilla compacta; las máscaras de
          // MediaPipe se liberan SIEMPRE en el mismo cuadro.
          let siluetaCuadro = null;
          const mascaras = r.segmentationMasks;
          if (mascaras?.length) {
            const ts = metricas ? performance.now() : 0;
            try {
              const m = mascaras[0];
              silueta = extraerOcupacion(m.getAsFloat32Array(), m.width, m.height, { destino: silueta });
              siluetaCuadro = silueta;
            } catch (eMascara) {
              siluetaCuadro = null;
              console.warn("MI VESTIDOR — silueta:", eMascara?.name, eMascara?.message);
            } finally {
              for (const m of mascaras) {
                try {
                  m.close();
                } catch {
                  // no-op
                }
              }
            }
            metricas?.siluetaExtraida(performance.now() - ts);
          }
          const resultado = {
            puntos: r.landmarks?.[0] ?? null,
            puntosMundo: r.worldLandmarks?.[0] ?? null,
            marcaTiempo: marca,
            ancho: video.videoWidth,
            alto: video.videoHeight,
            silueta: siluetaCuadro,
          };
          resultadoRef.current = resultado;
          suscriptoresRef.current.forEach((fn) => {
            try {
              fn(resultado, conexionesRef.current);
            } catch (eSuscriptor) {
              console.error("MI VESTIDOR — dibujo:", eSuscriptor?.name, eSuscriptor?.message);
            }
          });
          metricas?.finCuadro(t0);

          // Estado de React solo para datos que cambian poco.
          const hay = hayPersona(resultado.puntos);
          if (hay !== personaPrevia) {
            personaPrevia = hay;
            setPersonaDetectada(hay);
          }
          cuadros += 1;
          const ahora = performance.now();
          if (ahora - inicioVentana >= 1000) {
            setFps(Math.round((cuadros * 1000) / (ahora - inicioVentana)));
            cuadros = 0;
            inicioVentana = ahora;
          }
        } else {
          metricas?.cuadroRepetido();
        }
      } catch (e) {
        fallar(e);
        return;
      }
      programar();
    };

    (async () => {
      try {
        const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
        if (cancelado) return;
        const archivos = await FilesetResolver.forVisionTasks(RUTA_WASM);
        if (cancelado) return;

        // Primero GPU (WebGL); si no está disponible, CPU.
        let detector;
        let usado = "GPU";
        try {
          detector = await PoseLandmarker.createFromOptions(archivos, {
            baseOptions: { modelAssetPath: RUTA_MODELO, delegate: "GPU" },
            ...OPCIONES_DETECTOR,
            outputSegmentationMasks: Boolean(segmentacion),
          });
        } catch (eGpu) {
          if (cancelado) return;
          console.warn("MI VESTIDOR — GPU no disponible, se usa CPU:", eGpu?.message);
          usado = "CPU";
          detector = await PoseLandmarker.createFromOptions(archivos, {
            baseOptions: { modelAssetPath: RUTA_MODELO, delegate: "CPU" },
            ...OPCIONES_DETECTOR,
            outputSegmentationMasks: Boolean(segmentacion),
          });
        }

        // Se cerró mientras cargaba: liberar el detector recién creado.
        if (cancelado) {
          detector.close();
          return;
        }
        landmarker = detector;
        conexionesRef.current = PoseLandmarker.POSE_CONNECTIONS;
        setDelegado(usado);
        setEstado("detectando");
        programar();
      } catch (e) {
        fallar(e);
      }
    })();

    // Limpieza en orden: 1) cancelar el próximo cuadro, 2) cerrar el
    // detector (libera memoria WASM/GPU). Si se cerrara el detector con el
    // bucle vivo, el siguiente cuadro usaría un objeto destruido.
    return () => {
      cancelado = true;
      cancelarCuadro();
      cerrarDetector();
      resultadoRef.current = null;
    };
  }, [activo, videoRef, segmentacion]);

  return { estado, error, personaDetectada, fps, delegado, resultadoRef, suscribir, reiniciar };
}
