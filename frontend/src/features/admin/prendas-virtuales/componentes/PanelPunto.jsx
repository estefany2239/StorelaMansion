import { estadoPunto } from "../logica/estadoEditor.js";
import { ETIQUETA_ESTADO } from "../logica/etiquetas.js";

const TEXTO_ESTADO = {
  alta: "Detectado con confianza alta.",
  media: "Detectado con confianza media: compruébalo.",
  baja: "Necesita revisión.",
  falta: "No se pudo detectar. Colócalo a mano.",
  revisado: "Revisado por ti.",
  manual: "Colocado a mano.",
  guardado: "Tomado de la configuración guardada.",
};

/** Detalle del punto seleccionado con controles accesibles para moverlo. */
export default function PanelPunto({ estado, motivos, despachar }) {
  const { tipo, seleccionado, imagen, puntos } = estado;
  const definicion = tipo.puntos.find((d) => d.id === seleccionado);
  if (!definicion) return null;
  const numero = tipo.puntos.indexOf(definicion) + 1;
  const p = puntos[seleccionado];
  const visual = estadoPunto(estado, seleccionado);
  const motivo = p?.motivo ?? motivos?.[seleccionado] ?? null;
  const vertical = definicion.movimiento === "vertical";
  const mover = (dx, dy) => despachar({ tipo: "desplazar", id: seleccionado, dx: dx / imagen.ancho, dy: dy / imagen.alto, registrar: true });
  const flechas = [
    ["↑", "Subir", 0, -1, false],
    ["←", "Mover a la izquierda", -1, 0, vertical],
    ["→", "Mover a la derecha", 1, 0, vertical],
    ["↓", "Bajar", 0, 1, false],
  ];

  return (
    <section className="pp-punto" aria-labelledby="pp-punto-titulo">
      <div className="pp-punto-cabecera">
        <span className={`pp-fila-numero pp-fila-numero--${visual}`} aria-hidden="true">{numero}</span>
        <div>
          <h2 id="pp-punto-titulo">{definicion.nombre}</h2>
          <span className={`pp-chip pp-chip--${visual}`}>{ETIQUETA_ESTADO[visual]}</span>
        </div>
      </div>
      <p className="pp-punto-guia">{definicion.guia}</p>
      <p className="pp-punto-estado">
        {TEXTO_ESTADO[visual]}
        {motivo && visual !== "revisado" && <span className="pp-punto-motivo"> {motivo}</span>}
      </p>
      {vertical && <p className="pp-nota">Este punto va siempre en el centro: solo se mueve hacia arriba o hacia abajo.</p>}

      {p ? (
        <>
          <p className="pp-punto-coordenadas">
            Posición: {Math.round(p.x * imagen.ancho)} × {Math.round(p.y * imagen.alto)} px
          </p>
          <div className="pp-flechas" role="group" aria-label={`Mover ${definicion.nombre} 1 píxel`}>
            {flechas.map(([simbolo, etiqueta, dx, dy, desactivado]) => (
              <button key={etiqueta} type="button" className="pp-boton pp-boton--icono" aria-label={etiqueta} disabled={desactivado} onClick={() => mover(dx, dy)}>
                {simbolo}
              </button>
            ))}
          </div>
          {visual !== "revisado" && (
            <button type="button" className="pp-boton" onClick={() => despachar({ tipo: "revisado", id: seleccionado })}>
              Confirmar posición
            </button>
          )}
        </>
      ) : (
        <button type="button" className="pp-boton pp-boton--principal" onClick={() => despachar({ tipo: "colocar", id: seleccionado })}>
          Colocar punto
        </button>
      )}
    </section>
  );
}
