import {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import "./Tooltip.css";

const RETRASO_MS = 250;
const MARGEN_VIEWPORT = 8;
const SEPARACION = 8;
const OPUESTO = { top: "bottom", bottom: "top", left: "right", right: "left" };

// Determina si el disparador está en una zona con tema oscuro.
// Panel: .admin-container (.admin-dark). Tienda: [data-tema] o <html data-theme>.
function esTemaOscuro(elemento) {
  if (!elemento) return false;
  const panel = elemento.closest(".admin-container");
  if (panel) return panel.classList.contains("admin-dark");
  const conTema = elemento.closest("[data-tema]");
  if (conTema) return conTema.getAttribute("data-tema") === "oscuro";
  return document.documentElement.getAttribute("data-theme") === "dark";
}

function tieneTextoVisible(children) {
  let hayTexto = false;
  Children.forEach(children, (hijo) => {
    if (hayTexto) return;
    if (typeof hijo === "string" || typeof hijo === "number") {
      if (String(hijo).trim()) hayTexto = true;
    } else if (isValidElement(hijo) && typeof hijo.type === "string" && hijo.props?.children) {
      hayTexto = tieneTextoVisible(hijo.props.children);
    }
  });
  return hayTexto;
}

function calcularPosicion(ancla, globo, ladoPreferido) {
  const r = ancla.getBoundingClientRect();
  const ancho = globo.offsetWidth;
  const alto = globo.offsetHeight;
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;

  const cabe = {
    top: r.top - alto - SEPARACION >= MARGEN_VIEWPORT,
    bottom: r.bottom + alto + SEPARACION <= vh - MARGEN_VIEWPORT,
    left: r.left - ancho - SEPARACION >= MARGEN_VIEWPORT,
    right: r.right + ancho + SEPARACION <= vw - MARGEN_VIEWPORT,
  };
  let lado = ladoPreferido;
  if (!cabe[lado]) {
    if (cabe[OPUESTO[lado]]) lado = OPUESTO[lado];
    else lado = ["top", "bottom", "right", "left"].find((l) => cabe[l]) || ladoPreferido;
  }

  let top;
  let left;
  if (lado === "top" || lado === "bottom") {
    top = lado === "top" ? r.top - alto - SEPARACION : r.bottom + SEPARACION;
    left = r.left + r.width / 2 - ancho / 2;
  } else {
    left = lado === "left" ? r.left - ancho - SEPARACION : r.right + SEPARACION;
    top = r.top + r.height / 2 - alto / 2;
  }
  const leftAjustado = Math.min(Math.max(left, MARGEN_VIEWPORT), vw - ancho - MARGEN_VIEWPORT);
  const topAjustado = Math.min(Math.max(top, MARGEN_VIEWPORT), vh - alto - MARGEN_VIEWPORT);

  // La flecha sigue apuntando al centro del disparador aunque el globo se haya desplazado.
  const flecha =
    lado === "top" || lado === "bottom"
      ? { left: Math.min(Math.max(r.left + r.width / 2 - leftAjustado, 10), ancho - 10) }
      : { top: Math.min(Math.max(r.top + r.height / 2 - topAjustado, 8), alto - 8) };

  return { lado, top: topAjustado, left: leftAjustado, flecha };
}

/**
 * Globo de ayuda accesible.
 *
 * <Tooltip texto="Editar" lado="top"><button>…</button></Tooltip>
 *
 * - Se muestra con hover de mouse (retraso ≈250ms) o foco por teclado (:focus-visible).
 * - Se oculta al salir, con blur, con Escape, al hacer scroll o al hacer clic.
 * - Portal a document.body con position: fixed (no lo recortan overflow:hidden).
 * - No envuelve al hijo (lo clona); solo si el hijo está deshabilitado lo envuelve
 *   en un span enfocable, porque un elemento disabled no recibe eventos del mouse.
 * - soloSiRecortado: solo se muestra si el texto del hijo está cortado (ellipsis).
 */
export default function Tooltip({ texto, lado = "top", soloSiRecortado = false, children }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const [oscuro, setOscuro] = useState(false);
  const anclaRef = useRef(null);
  const temporizador = useRef(null);

  const limpiarTemporizador = () => {
    if (temporizador.current) {
      clearTimeout(temporizador.current);
      temporizador.current = null;
    }
  };

  const ocultar = useCallback(() => {
    limpiarTemporizador();
    setVisible(false);
  }, []);

  const mostrar = (ancla) => {
    if (!ancla || !texto) return;
    if (soloSiRecortado && ancla.scrollWidth <= ancla.clientWidth && ancla.scrollHeight <= ancla.clientHeight) {
      return;
    }
    anclaRef.current = ancla;
    setOscuro(esTemaOscuro(ancla));
    setVisible(true);
  };

  const alEntrar = (evento) => {
    if (evento.pointerType && evento.pointerType !== "mouse" && evento.pointerType !== "pen") return;
    const ancla = evento.currentTarget;
    limpiarTemporizador();
    temporizador.current = setTimeout(() => mostrar(ancla), RETRASO_MS);
  };

  const alSalir = () => ocultar();

  const alEnfocar = (evento) => {
    const ancla = evento.currentTarget;
    let porTeclado;
    try {
      porTeclado = ancla.matches(":focus-visible");
    } catch {
      porTeclado = true;
    }
    if (porTeclado) mostrar(ancla);
  };

  // Limpieza del temporizador al desmontar.
  useEffect(() => limpiarTemporizador, []);

  // Listeners globales solo mientras el globo está visible.
  useEffect(() => {
    if (!visible) return undefined;
    const alTeclear = (evento) => {
      if (evento.key === "Escape") ocultar();
    };
    window.addEventListener("keydown", alTeclear);
    window.addEventListener("scroll", ocultar, true);
    window.addEventListener("resize", ocultar);
    return () => {
      window.removeEventListener("keydown", alTeclear);
      window.removeEventListener("scroll", ocultar, true);
      window.removeEventListener("resize", ocultar);
    };
  }, [visible, ocultar]);

  // Posiciona el globo directamente en el DOM al montarse (sin re-render extra).
  const colocarGlobo = useCallback(
    (globo) => {
      if (!globo || !anclaRef.current) return;
      const pos = calcularPosicion(anclaRef.current, globo, lado);
      globo.style.top = `${pos.top}px`;
      globo.style.left = `${pos.left}px`;
      globo.dataset.lado = pos.lado;
      const flecha = globo.querySelector(".tooltip-flecha");
      if (flecha) {
        flecha.style.left = pos.flecha.left !== undefined ? `${pos.flecha.left}px` : "";
        flecha.style.top = pos.flecha.top !== undefined ? `${pos.flecha.top}px` : "";
      }
      requestAnimationFrame(() => globo.classList.add("is-visible"));
    },
    // texto: si cambia mientras está visible, se recalcula la posición.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lado, texto],
  );

  if (!isValidElement(children)) return children ?? null;
  if (!texto) return children;

  const props = children.props || {};
  const deshabilitado = Boolean(props.disabled);
  const esElementoDom = typeof children.type === "string";

  const extra = {};
  if (props.title !== undefined) extra.title = undefined;
  const sinNombre =
    esElementoDom &&
    !props["aria-label"] &&
    !props["aria-labelledby"] &&
    (children.type === "button" || children.type === "a" || props.role === "button") &&
    !tieneTextoVisible(props.children);
  if (sinNombre) extra["aria-label"] = texto;
  const etiquetaFinal = extra["aria-label"] ?? props["aria-label"];
  const describir = visible && etiquetaFinal !== texto;

  let disparador;
  if (deshabilitado) {
    // Un botón disabled no dispara eventos de mouse ni recibe foco: el span lo hace por él.
    disparador = (
      <span
        className="tooltip-envoltura-deshabilitado"
        tabIndex={0}
        aria-describedby={visible ? id : undefined}
        onPointerEnter={alEntrar}
        onPointerLeave={alSalir}
        onFocus={alEnfocar}
        onBlur={alSalir}
        onPointerDown={alSalir}
      >
        {cloneElement(children, extra)}
      </span>
    );
  } else {
    // Se re-renderiza el mismo elemento (mismo tipo y props, incluido ref en React 19)
    // con los manejadores encadenados; no se agrega ningún envoltorio al DOM.
    const Hijo = children.type;
    const describedby = describir
      ? [props["aria-describedby"], id].filter(Boolean).join(" ")
      : props["aria-describedby"];
    disparador = (
      <Hijo
        {...props}
        {...extra}
        aria-describedby={describedby}
        onPointerEnter={(e) => {
          props.onPointerEnter?.(e);
          alEntrar(e);
        }}
        onPointerLeave={(e) => {
          props.onPointerLeave?.(e);
          alSalir(e);
        }}
        onFocus={(e) => {
          props.onFocus?.(e);
          alEnfocar(e);
        }}
        onBlur={(e) => {
          props.onBlur?.(e);
          alSalir(e);
        }}
        onPointerDown={(e) => {
          props.onPointerDown?.(e);
          alSalir(e);
        }}
      />
    );
  }

  return (
    <>
      {disparador}
      {visible &&
        createPortal(
          <div
            ref={colocarGlobo}
            id={id}
            role="tooltip"
            data-lado={lado}
            className={`tooltip-globo${oscuro ? " tooltip-globo--oscuro" : ""}`}
          >
            {texto}
            <span className="tooltip-flecha" aria-hidden="true" />
          </div>,
          document.body,
        )}
    </>
  );
}
