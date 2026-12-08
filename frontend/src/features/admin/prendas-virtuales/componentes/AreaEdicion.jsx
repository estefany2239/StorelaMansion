import { useEffect, useRef, useState } from "react";
import { estadoPunto } from "../logica/estadoEditor.js";

// Contorno de la prenda que une los puntos (solo guía visual).
const CONTORNO = [
  "punoIzquierdoInferior", "punoIzquierdoSuperior", "hombroIzquierdo", "limiteSuperior", "hombroDerecho",
  "punoDerechoSuperior", "punoDerechoInferior", "axilaDerecha", "dobladilloDerecho", "limiteInferior",
  "dobladilloIzquierdo", "axilaIzquierda", "punoIzquierdoInferior",
];

const NOMBRE_ESTADO = {
  alta: "confianza alta", media: "confianza media", baja: "revisar", revisado: "revisado",
  manual: "colocado a mano", guardado: "guardado", falta: "sin colocar",
};

/**
 * Foto con los puntos de ajuste encima. Los puntos se arrastran con el
 * mouse o el dedo, y con las flechas del teclado (Mayúsculas: 10 px).
 * Si el punto seleccionado falta, un clic sobre la foto lo coloca.
 */
export default function AreaEdicion({ fotoUrl, nombreFoto, estado, zoom, guias, despachar }) {
  const marcoRef = useRef(null);
  const lienzoRef = useRef(null);
  const arrastreRef = useRef(null);
  const [disponible, setDisponible] = useState({ ancho: 800, alto: 600 });
  const { imagen, tipo, puntos, seleccionado } = estado;

  useEffect(() => {
    const marco = marcoRef.current;
    if (!marco) return undefined;
    const medir = () => setDisponible({ ancho: Math.max(240, marco.clientWidth - 48), alto: Math.max(240, marco.clientHeight - 48) });
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(marco);
    return () => observador.disconnect();
  }, []);

  const proporcion = imagen.ancho / imagen.alto;
  const anchoBase = Math.min(disponible.ancho, disponible.alto * proporcion);
  const ancho = Math.round(anchoBase * zoom);
  const alto = Math.round(ancho / proporcion);

  const aUV = (evento) => {
    const r = lienzoRef.current.getBoundingClientRect();
    return { x: (evento.clientX - r.left) / r.width, y: (evento.clientY - r.top) / r.height };
  };

  const seleccionadoFalta = seleccionado && !puntos[seleccionado];
  const definicionSeleccionada = tipo.puntos.find((p) => p.id === seleccionado);

  const alPulsarFoto = (evento) => {
    if (!seleccionadoFalta || evento.target.closest(".pp-marca")) return;
    despachar({ tipo: "colocar", id: seleccionado, posicion: aUV(evento) });
  };

  const tomar = (id) => (evento) => {
    if (evento.button !== undefined && evento.button !== 0) return;
    evento.preventDefault();
    evento.currentTarget.setPointerCapture?.(evento.pointerId);
    evento.currentTarget.focus();
    arrastreRef.current = { id, movido: false };
    despachar({ tipo: "seleccionar", id });
  };
  const mover = (id) => (evento) => {
    const arrastre = arrastreRef.current;
    if (!arrastre || arrastre.id !== id) return;
    const { x, y } = aUV(evento);
    // La primera vez se guarda el paso para deshacer; el resto del arrastre no.
    despachar({ tipo: "mover", id, x, y, registrar: !arrastre.movido });
    arrastre.movido = true;
  };
  const soltar = (evento) => {
    evento.currentTarget.releasePointerCapture?.(evento.pointerId);
    arrastreRef.current = null;
  };
  const teclado = (id) => (evento) => {
    const paso = evento.shiftKey ? 10 : 1;
    const dx = { ArrowLeft: -paso, ArrowRight: paso }[evento.key] ?? 0;
    const dy = { ArrowUp: -paso, ArrowDown: paso }[evento.key] ?? 0;
    if (!dx && !dy) return;
    evento.preventDefault();
    // Mantener la tecla pulsada cuenta como un solo paso para deshacer.
    despachar({ tipo: "desplazar", id, dx: dx / imagen.ancho, dy: dy / imagen.alto, registrar: !evento.repeat });
  };

  const tramos = [];
  for (let i = 1; i < CONTORNO.length; i += 1) {
    const a = puntos[CONTORNO[i - 1]], b = puntos[CONTORNO[i]];
    if (a && b) tramos.push({ clave: i, a, b });
  }
  const orden = tipo.puntos.map((d, i) => ({ d, numero: i + 1 })).filter(({ d }) => puntos[d.id]);
  orden.sort((a, b) => (a.d.id === seleccionado) - (b.d.id === seleccionado));

  return (
    <div className="pp-area" ref={marcoRef}>
      {seleccionadoFalta && (
        <p className="pp-area-aviso" role="status">
          Haz clic en la foto para colocar «{definicionSeleccionada.nombre}», o usa «Colocar punto» en el panel.
        </p>
      )}
      <div
        className={`pp-lienzo${seleccionadoFalta ? " is-colocando" : ""}`}
        ref={lienzoRef}
        style={{ width: ancho, height: alto }}
        onClick={alPulsarFoto}
      >
        <img src={fotoUrl} alt={`Fotografía de la prenda${nombreFoto ? `: ${nombreFoto}` : ""}`} draggable={false} />
        {guias && (
          <svg className="pp-guias" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            {tramos.map(({ clave, a, b }) => (
              <line key={clave} x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
        )}
        {orden.map(({ d, numero }) => {
          const p = puntos[d.id];
          const visual = estadoPunto(estado, d.id);
          return (
            <button
              key={d.id}
              type="button"
              className={`pp-marca pp-marca--${visual}${d.id === seleccionado ? " is-seleccionada" : ""}`}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              aria-label={`${numero}. ${d.nombre}, ${NOMBRE_ESTADO[visual]}. Flechas para mover.`}
              aria-pressed={d.id === seleccionado}
              onPointerDown={tomar(d.id)}
              onPointerMove={mover(d.id)}
              onPointerUp={soltar}
              onPointerCancel={soltar}
              onKeyDown={teclado(d.id)}
              onFocus={() => d.id !== seleccionado && despachar({ tipo: "seleccionar", id: d.id })}
            >
              <span className="pp-marca-anillo" aria-hidden="true" />
              <span className="pp-marca-numero" aria-hidden="true">{numero}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
