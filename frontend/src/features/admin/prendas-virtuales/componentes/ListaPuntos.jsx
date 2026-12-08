import { estadoPunto } from "../logica/estadoEditor.js";
import { ETIQUETA_ESTADO } from "../logica/etiquetas.js";

/** Lista de los puntos de ajuste agrupados, con su estado. */
export default function ListaPuntos({ estado, despachar }) {
  const { tipo, seleccionado } = estado;
  const estados = tipo.puntos.map((d) => estadoPunto(estado, d.id));
  const porRevisar = estados.filter((e) => e === "baja" || e === "falta").length;
  const revisados = estados.filter((e) => e === "revisado").length;

  return (
    <nav className="pp-lista" aria-label="Puntos de ajuste">
      <div className="pp-lista-resumen">
        <strong>{porRevisar ? `${porRevisar} por revisar` : "Ninguno pendiente"}</strong>
        <span>{revisados} de {tipo.puntos.length} revisados</span>
      </div>
      {tipo.grupos.map((grupo) => (
        <section key={grupo} className="pp-lista-grupo" aria-label={grupo}>
          <h3>{grupo}</h3>
          <ul>
            {tipo.puntos.filter((d) => d.grupo === grupo).map((d) => {
              const numero = tipo.puntos.indexOf(d) + 1;
              const visual = estadoPunto(estado, d.id);
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    className={`pp-fila${d.id === seleccionado ? " is-seleccionada" : ""}`}
                    aria-current={d.id === seleccionado ? "true" : undefined}
                    onClick={() => despachar({ tipo: "seleccionar", id: d.id })}
                  >
                    <span className={`pp-fila-numero pp-fila-numero--${visual}`} aria-hidden="true">{numero}</span>
                    <span className="pp-fila-nombre">{d.nombre}</span>
                    <span className={`pp-chip pp-chip--${visual}`}>{ETIQUETA_ESTADO[visual]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
