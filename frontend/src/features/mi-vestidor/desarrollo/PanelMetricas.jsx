import { useEffect, useState } from "react";
import { activarMetricas, desactivarMetricas, PRESUPUESTO_CUADRO_MS } from "./metricasRendimiento.js";

// El panel lee las métricas UNA vez por segundo: es la única actualización
// de React que añade la medición (nunca una por cuadro).
const INTERVALO_UI_MS = 1000;

const f = (v, d = 1) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(d) : "—");
const estad = (e) => (e && e.n > 0 ? `${f(e.media)} / ${f(e.p95)} / ${f(e.max)}` : "—");

const ajustesCamara = (videoRef) => {
  try {
    const pista = videoRef?.current?.srcObject?.getVideoTracks?.()[0];
    const s = pista?.getSettings?.();
    return s ? { ancho: s.width ?? null, alto: s.height ?? null, fps: s.frameRate ?? null } : null;
  } catch {
    return null;
  }
};

const nombreArchivo = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `mi-vestidor-metricas-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.json`;
};

const estiloTabla = { borderCollapse: "collapse", fontVariantNumeric: "tabular-nums", width: "100%" };
const estiloCelda = { padding: "1px 6px", textAlign: "left", verticalAlign: "top" };
const estiloNota = { margin: "4px 0 0", fontSize: 11, opacity: 0.8 };

function Fila({ nombre, valor, tipo }) {
  return (
    <tr>
      <th scope="row" style={{ ...estiloCelda, fontWeight: 400 }}>{nombre}</th>
      <td style={estiloCelda}>{valor}</td>
      <td style={{ ...estiloCelda, opacity: 0.7 }}>{tipo}</td>
    </tr>
  );
}

/**
 * Panel de métricas de rendimiento — SOLO DESARROLLO (etapa 0).
 *
 * MiVestidor.jsx lo carga de forma diferida únicamente si
 * import.meta.env.DEV es true y la URL tiene ?mv-metricas. Al montarse
 * activa el colector (metricasRendimiento.js); al desmontarse o con
 * «Pausar», lo desactiva y el probador vuelve a no medir nada.
 *
 * Columna «Tipo»: «medido» = medición real de esta sesión; «navegador» =
 * dato que entrega el navegador (requestVideoFrameCallback) tal cual;
 * «bloquea el hilo» = duración de la llamada en el hilo principal
 * (detectForVideo espera el resultado, también con GPU); «CPU (sin GPU)» =
 * solo el envío de órdenes de Three.js (la GPU trabaja después, aparte).
 *
 * @param {object}   props.videoRef  ref del <video> (solo para leer los ajustes de la cámara).
 * @param {string}   props.delegado  'GPU' | 'CPU' | null.
 */
export default function PanelMetricas({ videoRef, delegado }) {
  const [activo, setActivo] = useState(true);
  const [datos, setDatos] = useState(null);
  const [mensaje, setMensaje] = useState("");

  useEffect(() => {
    if (!activo) return undefined;
    const colector = activarMetricas();
    if (!colector) return undefined;
    const intervalo = setInterval(() => setDatos({ ...colector.instantanea(), camara: ajustesCamara(videoRef) }), INTERVALO_UI_MS);
    return () => {
      clearInterval(intervalo);
      desactivarMetricas();
      setDatos(null);
    };
  }, [activo, videoRef]);

  const reiniciar = () => {
    activarMetricas()?.reiniciar();
    setDatos(null);
    setMensaje("Métricas reiniciadas.");
  };

  const descargar = () => {
    const colector = activarMetricas();
    if (!colector) return;
    const resumen = {
      formato: "mi-vestidor-metricas",
      version: 1,
      fecha: new Date().toISOString(),
      delegado: delegado ?? null,
      camara: ajustesCamara(videoRef),
      requestVideoFrameCallback: typeof HTMLVideoElement !== "undefined" && "requestVideoFrameCallback" in HTMLVideoElement.prototype,
      metricas: colector.instantanea(),
    };
    const nombre = nombreArchivo();
    const url = URL.createObjectURL(new Blob([JSON.stringify(resumen, null, 2)], { type: "application/json" }));
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setMensaje(`Resumen descargado: ${nombre}`);
  };

  const d = datos;
  return (
    <fieldset className="mv-desarrollo" style={{ flexDirection: "column", opacity: 1 }}>
      <legend>Métricas de rendimiento (solo desarrollo)</legend>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" onClick={() => setActivo((a) => !a)}>
          {activo ? "Pausar medición" : "Reanudar medición"}
        </button>
        <button type="button" onClick={reiniciar} disabled={!activo}>Reiniciar</button>
        <button type="button" onClick={descargar} disabled={!activo || !d}>Descargar resumen</button>
        <span aria-live="polite">{mensaje}</span>
      </div>
      {!activo && <p style={estiloNota}>Medición apagada: el probador no mide nada.</p>}
      {activo && !d && <p style={estiloNota}>Midiendo… (primer dato en 1 s)</p>}
      {activo && d && (
        <>
          <table style={estiloTabla}>
            <thead>
              <tr>
                <th style={estiloCelda}>Métrica</th>
                <th style={estiloCelda}>Valor</th>
                <th style={estiloCelda}>Tipo</th>
              </tr>
            </thead>
            <tbody>
              <Fila nombre={`MediaPipe · FPS (delegado ${delegado ?? "—"})`} valor={f(d.mediapipe.fps, 0)} tipo="medido" />
              <Fila nombre="Inferencia ms (media / p95 / máx)" valor={estad(d.mediapipe.inferenciaMs)} tipo="medido · bloquea el hilo" />
              <Fila nombre={`Inferencias > ${f(PRESUPUESTO_CUADRO_MS, 1)} ms`} valor={`${f(d.mediapipe.sobrePresupuestoPct, 0)} %`} tipo="medido" />
              <Fila nombre="Cuadro completo ms (detección + suscriptores)" valor={estad(d.mediapipe.cuadroCompletoMs)} tipo="medido · bloquea el hilo" />
              <Fila
                nombre="Silueta ms (máscara → rejilla)"
                valor={d.mediapipe.siluetaMs?.n > 0 ? estad(d.mediapipe.siluetaMs) : "sin segmentación"}
                tipo="medido · bloquea el hilo"
              />
              <Fila nombre="Intervalo entre análisis ms" valor={estad(d.mediapipe.intervaloMs)} tipo="medido" />
              <Fila nombre="Three.js · FPS (todos / con prenda)" valor={`${f(d.three.fps, 0)} / ${f(d.three.fpsVisible, 0)}`} tipo="medido" />
              <Fila nombre="Render ms (media / p95 / máx)" valor={estad(d.three.renderMs)} tipo="medido · CPU (sin GPU)" />
              <Fila
                nombre="Cámara (ajustes)"
                valor={d.camara ? `${d.camara.ancho ?? "?"}×${d.camara.alto ?? "?"} @ ${f(d.camara.fps, 0)} FPS` : "—"}
                tipo="navegador"
              />
              <Fila
                nombre="Video · FPS presentados"
                valor={d.video.metadatosDisponibles ? f(d.video.fpsPresentados, 0) : "no disponible"}
                tipo="navegador"
              />
              <Fila
                nombre="Cuadros sin analizar"
                valor={d.video.perdidos === null ? "no disponible" : `${d.video.perdidos} de ${d.video.presentados} (${f(d.video.perdidosPct, 1)} %)`}
                tipo="medido"
              />
              <Fila nombre="Cuadros omitidos (repetidos o video no listo)" valor={String(d.mediapipe.repetidos)} tipo="medido" />
              <Fila
                nombre="Latencia captura → detección ms"
                valor={d.latencia.captureTimeDisponible ? estad(d.latencia.capturaDeteccionMs) : "no disponible"}
                tipo="medido"
              />
              <Fila
                nombre="Latencia captura → prenda enviada ms"
                valor={d.latencia.captureTimeDisponible ? estad(d.latencia.capturaPrendaMs) : "no disponible"}
                tipo="medido"
              />
              <Fila
                nombre="Latencia captura → video en pantalla ms"
                valor={d.latencia.captureTimeDisponible ? estad(d.latencia.capturaPantallaVideoMs) : "no disponible"}
                tipo="navegador (previsto)"
              />
              <Fila nombre="Cuadro presentado → prenda enviada ms" valor={estad(d.latencia.presentacionPrendaMs)} tipo="medido" />
              <Fila
                nombre="Tareas largas (cantidad · por min · máx ms)"
                valor={
                  d.tareasLargas.disponible
                    ? `${d.tareasLargas.cantidad} · ${f(d.tareasLargas.porMinuto, 1)} · ${f(d.tareasLargas.duracionMs.max, 0)}`
                    : "no disponible"
                }
                tipo="navegador"
              />
            </tbody>
          </table>
          <p style={estiloNota}>
            {f(d.duracionS, 0)} s medidos · últimos ~20 s para media/p95/máx · FPS del último segundo. «Prenda
            enviada» = Three.js terminó de enviar el dibujo; se ve en el siguiente refresco de pantalla (≈ +0–17 ms
            a 60 Hz, estimado). El render mide solo el envío de órdenes (CPU): el trabajo de la GPU es asíncrono y no se incluye.
          </p>
        </>
      )}
    </fieldset>
  );
}
