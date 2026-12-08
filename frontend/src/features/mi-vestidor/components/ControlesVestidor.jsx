import { CameraOff, RotateCcw, UserCheck, UserX, ZoomOut } from "lucide-react";
import { FORMAS_ABDOMEN } from "../utils/configCamiseta.js";
import { ESTADO_TORSO } from "../utils/medidasTorso.js";

// Mensaje del indicador según la detección y la orientación del torso.
const mensajeIndicador = (detectando, personaDetectada, estadoTorso) => {
  if (!detectando) return { texto: "Preparando la detección corporal…" };
  if (!personaDetectada) {
    return { Icono: UserX, texto: "No te detectamos: aléjate un poco y muestra tus hombros" };
  }
  switch (estadoTorso) {
    case ESTADO_TORSO.FRONTAL:
      return { Icono: UserCheck, texto: "De frente ✓" };
    case ESTADO_TORSO.NO_FRONTAL:
      return { Icono: RotateCcw, texto: "Gírate hacia la cámara" };
    case ESTADO_TORSO.INCOMPLETO:
      return { Icono: ZoomOut, texto: "Aléjate para que se vean tus caderas" };
    default:
      return { Icono: UserCheck, texto: "Te estamos detectando" };
  }
};

// Mensaje de la camiseta virtual (etapa 4). null = no hay nada que avisar.
const mensajeCamiseta = (estadoCamiseta) => {
  switch (estadoCamiseta?.estado) {
    case "sin-prenda":
      return "Esta prenda aún no tiene representación virtual.";
    case "cargando":
      return "Cargando la prenda virtual…";
    case "error":
      return `${estadoCamiseta.error?.mensaje ?? "La prenda virtual no está disponible."} La cámara sigue funcionando.`;
    default:
      return null;
  }
};

const fmt = (v, decimales = 2) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(decimales) : "—");

/**
 * Controles mientras la cámara está activa (CONSTITUTION 6.3: debe existir
 * un control visible para detener la cámara).
 * Los FPS, el modo del detector y las medidas del torso solo se muestran
 * en desarrollo.
 */
export default function ControlesVestidor({
  detectando,
  personaDetectada,
  estadoTorso,
  fps,
  delegado,
  depuracion,
  estadoCamiseta,
  opcionesDesarrollo,
  onCambiarOpcionDesarrollo,
  formaAbdomen,
  onCambiarFormaAbdomen,
  onDetener,
}) {
  const { Icono, texto } = mensajeIndicador(detectando, personaDetectada, estadoTorso);
  const avisoCamiseta = detectando ? mensajeCamiseta(estadoCamiseta) : null;
  const est = estadoCamiseta?.estadisticas;
  const dim = depuracion?.dimensiones;
  const inc = depuracion?.inclinacion;
  return (
    <div className="mv-controles">
      <p className="mv-indicador" role="status" aria-live="polite">
        {Icono && <Icono size={18} aria-hidden="true" />} {texto}
      </p>
      {avisoCamiseta && (
        <p className={`mv-nota-camiseta${estadoCamiseta.estado === "error" ? " is-error" : ""}`} role="status">
          {avisoCamiseta}
        </p>
      )}
      {detectando && onCambiarFormaAbdomen && estadoCamiseta?.estado !== "sin-prenda" && (
        <fieldset className="mv-forma-abdomen">
          <legend>Forma del abdomen (opcional)</legend>
          <div className="mv-forma-abdomen__opciones">
            {FORMAS_ABDOMEN.map((forma) => (
              <label key={forma.id}>
                <input
                  type="radio"
                  name="mv-forma-abdomen"
                  value={forma.id}
                  checked={formaAbdomen === forma.id}
                  onChange={() => onCambiarFormaAbdomen(forma.id)}
                />{" "}
                {forma.etiqueta}
              </label>
            ))}
          </div>
          <p className="mv-forma-abdomen__nota">Solo ajusta la vista de la prenda. No se guarda ni se envía.</p>
        </fieldset>
      )}
      {import.meta.env.DEV && detectando && (
        <p className="mv-diagnostico">
          {fps} FPS · {delegado}
          {depuracion && (
            <>
              {" "}· giro {fmt(depuracion.anguloGiro, 0)}° ({depuracion.metodoGiro ?? "—"})
              {dim && (
                <>
                  {" "}· hombros {fmt(dim.anchoHombros)} · caderas {fmt(dim.anchoCaderas)} · torso{" "}
                  {fmt(dim.largoTorso)} · h/t {fmt(dim.proporcionHombrosTorso)} · incl. {fmt(inc?.hombros, 0)}°/
                  {fmt(inc?.torso, 0)}°
                </>
              )}
            </>
          )}
          {est && (
            <>
              {" "}· prenda {fmt(est.msPromedio)} ms (máx {fmt(est.msMaximo)}) · mangas {est.brazos?.izq ?? "—"}/
              {est.brazos?.der ?? "—"}
            </>
          )}
        </p>
      )}
      {import.meta.env.DEV && detectando && opcionesDesarrollo && onCambiarOpcionDesarrollo && (
        <fieldset className="mv-desarrollo">
          <legend>Desarrollo</legend>
          {[
            ["esqueleto", "Esqueleto"],
            ["alambre", "Alambre de la malla"],
            ["sinTextura", "Sin textura"],
          ].map(([clave, etiqueta]) => (
            <label key={clave}>
              <input
                type="checkbox"
                checked={Boolean(opcionesDesarrollo[clave])}
                onChange={(evento) => onCambiarOpcionDesarrollo(clave, evento.target.checked)}
              />{" "}
              {etiqueta}
            </label>
          ))}
        </fieldset>
      )}
      <button type="button" className="mv-btn" onClick={onDetener} data-mv-foco>
        <CameraOff size={18} aria-hidden="true" /> Detener cámara
      </button>
    </div>
  );
}
