import { AlertTriangle, CameraOff, Loader2 } from "lucide-react";

/**
 * Mensajes sobre el escenario: espera de permiso, carga del detector,
 * cámara detenida y errores. role="status"/"alert" para que los lectores
 * de pantalla los anuncien sin mover el foco.
 *
 * tipo: 'carga' | 'info' | 'error'
 */
export default function MensajeEstado({ tipo = "carga", mensaje, onAccion, textoAccion = "Volver a intentar" }) {
  const esError = tipo === "error";
  const Icono = esError ? AlertTriangle : tipo === "info" ? CameraOff : Loader2;
  return (
    <div className={`mv-mensaje-estado${esError ? " is-error" : ""}`} role={esError ? "alert" : "status"}>
      <Icono size={32} className={tipo === "carga" ? "mv-girando" : undefined} aria-hidden="true" />
      <p>{mensaje}</p>
      {onAccion && (
        <button type="button" className="mv-btn mv-btn--primario" onClick={onAccion} data-mv-foco>
          {textoAccion}
        </button>
      )}
    </div>
  );
}
