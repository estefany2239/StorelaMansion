// Estado de MI VESTIDOR para un color en el formulario de Productos
// (etapa 3, T7): Analizando / Lista para MI VESTIDOR / No apta, con los
// motivos del rechazo. Lo alimenta useVestidorFormulario.js.

import { useState } from "react";
import { ESTADO_VESTIDOR_COLOR as ESTADO } from "../automatico/registroVestidor.js";
import "./EstadoVestidorColor.css";

const TEXTOS = {
  [ESTADO.ANALIZANDO]: { titulo: "Analizando foto para MI VESTIDOR…", clase: "analizando" },
  [ESTADO.LISTA]: { titulo: "Lista para MI VESTIDOR", clase: "lista", detalle: "Se registrará al guardar el producto." },
  [ESTADO.NO_APTA]: { titulo: "No apta para MI VESTIDOR", clase: "no-apta" },
  [ESTADO.ERROR]: { titulo: "No se pudo analizar la foto", clase: "no-apta" },
  [ESTADO.REGISTRANDO]: { titulo: "Registrando en MI VESTIDOR…", clase: "analizando" },
  [ESTADO.REGISTRADA]: { titulo: "Lista para MI VESTIDOR", clase: "lista", detalle: "Registrada: los clientes pueden probársela." },
  [ESTADO.ERROR_REGISTRO]: { titulo: "Aprobada, pero no registrada", clase: "no-apta" },
};

export default function EstadoVestidorColor({ color, estado, onQuitar, disabled = false }) {
  const [error, setError] = useState("");
  const [quitando, setQuitando] = useState(false);

  if (!estado) {
    return (
      <p className="vestidor-color vestidor-color--vacio">
        MI VESTIDOR: sube una foto frontal de la camiseta con fondo blanco liso para prepararla automáticamente.
      </p>
    );
  }

  const texto = TEXTOS[estado.estado] ?? TEXTOS[ESTADO.ERROR];
  const ocupado = estado.estado === ESTADO.ANALIZANDO || estado.estado === ESTADO.REGISTRANDO;

  const quitar = async () => {
    setError("");
    setQuitando(true);
    try {
      await onQuitar?.(color);
    } catch (e) {
      setError(e?.message || "No se pudo quitar la prenda de MI VESTIDOR.");
    } finally {
      setQuitando(false);
    }
  };

  return (
    <div
      className={`vestidor-color vestidor-color--${texto.clase}`}
      role={estado.estado === ESTADO.NO_APTA || estado.estado === ESTADO.ERROR ? "alert" : "status"}
      aria-live="polite"
      data-estado={estado.estado}
    >
      <div className="vestidor-color__cabecera">
        <strong>{texto.titulo}</strong>
        {estado.archivo && <span className="vestidor-color__archivo">{estado.archivo}</span>}
        {!ocupado && onQuitar && (
          <button type="button" className="vestidor-color__quitar" disabled={disabled || quitando} onClick={quitar}>
            {estado.estado === ESTADO.REGISTRADA ? "Quitar de MI VESTIDOR" : "Descartar"}
          </button>
        )}
      </div>
      {texto.detalle && <p className="vestidor-color__detalle">{texto.detalle}</p>}
      {estado.motivos?.length > 0 && (
        <ul className="vestidor-color__motivos">
          {estado.motivos.map((m, i) => (
            <li key={`${m.codigo}-${i}`}>{m.mensaje}</li>
          ))}
        </ul>
      )}
      {(estado.estado === ESTADO.NO_APTA || estado.estado === ESTADO.ERROR) && (
        <p className="vestidor-color__detalle">
          El producto se puede guardar igual; solo no tendrá prueba virtual en este color. Sube otra foto para volver a intentarlo.
        </p>
      )}
      {estado.avisos?.length > 0 && (estado.estado === ESTADO.LISTA || estado.estado === ESTADO.REGISTRADA) && (
        <details className="vestidor-color__avisos">
          <summary>{estado.avisos.length === 1 ? "1 aviso" : `${estado.avisos.length} avisos`}</summary>
          <ul>
            {estado.avisos.map((a, i) => (
              <li key={`${a.codigo}-${i}`}>{a.mensaje}</li>
            ))}
          </ul>
        </details>
      )}
      {error && <p className="vestidor-color__error" role="alert">{error}</p>}
    </div>
  );
}
