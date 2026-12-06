import { Camera } from "lucide-react";

/**
 * Aviso previo a la cámara (CONSTITUTION 6.2: explicar por qué se necesita
 * la cámara e informar dónde se procesa el video ANTES de pedir permiso).
 * La cámara solo se pide al pulsar «Aceptar y activar cámara».
 */
export default function AvisoCamara({ onAceptar, onRechazar }) {
  return (
    <div className="mv-aviso-camara">
      <h3 className="mv-aviso-camara-titulo">
        <Camera size={20} aria-hidden="true" /> Antes de activar la cámara
      </h3>
      <ul id="mv-descripcion" className="mv-aviso-camara-lista">
        <li>
          MI VESTIDOR usa la cámara de tu dispositivo para mostrarte en vivo y detectar la posición de tu cuerpo.
        </li>
        <li>
          El video se procesa en este dispositivo, dentro del navegador. No se graba, no se guarda y no se envía a los
          servidores de STORE LA MANSIÓN.
        </li>
        <li>
          La detección corporal usa MediaPipe, una herramienta de Google. MediaPipe envía a Google métricas técnicas de
          rendimiento y uso de la herramienta; según su documentación, no envía las imágenes de la cámara.
        </li>
        <li>Es una simulación visual: no garantiza la talla ni el ajuste real de la prenda.</li>
        <li>
          Puedes detener la cámara o cerrar MI VESTIDOR en cualquier momento. Si prefieres no usar la cámara, puedes
          seguir comprando normalmente.
        </li>
      </ul>
      <div className="mv-acciones">
        <button type="button" className="mv-btn mv-btn--primario" onClick={onAceptar}>
          Aceptar y activar cámara
        </button>
        <button type="button" className="mv-btn" onClick={onRechazar}>
          Ahora no
        </button>
      </div>
    </div>
  );
}
