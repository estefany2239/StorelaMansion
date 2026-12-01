import { useEffect, useId, useState } from "react";
import { X, Image as ImageIcon } from "lucide-react";

import { getColorStyle } from "../../../shared/utils/catalogo";
import "./detalleModal.css";
import Tooltip from "../../../shared/components/tooltip/Tooltip";

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const COLORES_CLAROS = /^(#fff|#ffffff|#fefefe|#fafafa|#f5f5f5)$/i;

// Circulito de color + nombre. Usa el hex si llega; si no, el color de
// apoyo por nombre. Los colores claros llevan borde gris.
export function DetalleColor({ nombre, hex = null }) {
  if (!nombre) return <span>—</span>;
  const hexValido = HEX.test(String(hex || "").trim()) ? String(hex).trim() : null;
  const estilo = hexValido ? { background: hexValido } : getColorStyle(nombre);
  const claro =
    (hexValido && COLORES_CLAROS.test(hexValido)) ||
    /blanco|transparente/i.test(nombre);
  return (
    <span className="detalle-modal-color">
      <span
        aria-hidden="true"
        className={`detalle-modal-color-punto${claro ? " claro" : ""}`}
        style={estilo}
      />
      <span>{nombre}</span>
    </span>
  );
}

// Miniatura de producto (caja pequeña, fondo claro, contain). Sin foto o si
// falla la carga muestra un recuadro neutro con icono.
export function DetalleMiniatura({ src, alt = "" }) {
  const [fallo, setFallo] = useState(false);
  return (
    <span className="detalle-modal-mini">
      {src && !fallo ? (
        <img src={src} alt={alt} loading="lazy" onError={() => setFallo(true)} />
      ) : (
        <ImageIcon size={18} strokeWidth={1.6} aria-hidden="true" />
      )}
    </span>
  );
}

/* =========================================================
   MODAL DE DETALLE (compartido por los "Ver detalle" del panel)
   Estilo premium dorado: encabezado con barra dorada, cuerpo con
   scroll interno, pie fijo con botón "Cerrar" dorado.
   - titulo:   texto del encabezado.
   - onCerrar: cierra el modal (X, botón Cerrar, Escape y clic fuera).
   - pie:      contenido opcional a la izquierda del pie (p. ej. la
               píldora de estado).
   - children: cuerpo. Usa las clases detalle-modal-* de
               detalleModal.css (tarjetas, sección, tabla, píldoras).
   Se renderiza dentro de .admin-container, así hereda los tokens
   --admin-* del tema (claro / .admin-dark).
   ========================================================= */

// Tono de color de un estado para .detalle-modal-chip (verde / ambar /
// rojo / azul). Solo presentación: el texto del estado no cambia.
// eslint-disable-next-line react-refresh/only-export-components
export const tonoEstado = (estado) => {
  const valor = String(estado || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  if (!valor) return "";
  if (/(inactiv|anulad|cancelad|rechaz|fallid|vencid|agotad)/.test(valor)) return "rojo";
  if (/(correccion)/.test(valor)) return "azul";
  if (/(pendiente|parcial|abono|proceso|preparacion|despachad|registrad|verificacion|en camino|asignad)/.test(valor)) return "ambar";
  if (/(activ|aprobad|pagad|confirmad|entregad|completad|recibid|enviad)/.test(valor)) return "verde";
  return "";
};

// Píldora de estado del pie (punto verde / rojo / ámbar).
export function DetalleEstado({ estado, etiqueta = "Estado" }) {
  const tono = tonoEstado(estado);
  const clase =
    tono === "verde" ? "activo" : tono === "rojo" ? "inactivo" : tono ? "pendiente" : "";
  return (
    <span className={`detalle-modal-estado ${clase}`.trim()}>
      <span className="detalle-modal-estado-punto" aria-hidden="true" />
      {etiqueta}: {estado || "—"}
    </span>
  );
}

// Tarjeta de dato: icono dorado + etiqueta pequeña + valor en negrita.
// grande: valor grande (montos, totales). ancho: ocupa toda la fila.
// destacada: tarjeta clave del modal (fondo dorado muy tenue).
export function DetalleDato({
  icono: Icono = null,
  etiqueta,
  children,
  grande = false,
  ancho = false,
  destacada = false,
}) {
  const clases = ["detalle-modal-dato"];
  if (grande) clases.push("grande");
  if (ancho) clases.push("ancho");
  if (destacada) clases.push("detalle-modal-tarjeta--destacada");

  return (
    <div className={clases.join(" ")}>
      {Icono && (
        <span className="detalle-modal-dato-icono">
          <Icono size={grande ? 20 : 17} aria-hidden="true" />
        </span>
      )}
      <div className="detalle-modal-dato-texto">
        <span className="detalle-modal-dato-etiqueta">{etiqueta}</span>
        <span className="detalle-modal-dato-valor">{children}</span>
      </div>
    </div>
  );
}

// Sección con título y barra dorada.
export function DetalleSeccion({ titulo, children, acciones = null }) {
  return (
    <section className="detalle-modal-seccion">
      <div className="detalle-modal-seccion-head">
        <h4 className="detalle-modal-seccion-titulo">{titulo}</h4>
        {acciones}
      </div>
      {children}
    </section>
  );
}

export default function DetalleModal({
  titulo,
  onCerrar,
  children,
  pie = null,
  textoCerrar = "Cerrar",
  className = "",
  ancho = "normal",
  // false en modales con formularios: no se cierran con Escape ni con
  // clic fuera (evita perder lo escrito); solo con la X o "Cerrar".
  cierreRapido = true,
}) {
  const idTitulo = useId();

  useEffect(() => {
    if (!cierreRapido) return undefined;
    const alPresionar = (evento) => {
      if (evento.key === "Escape") onCerrar?.();
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [onCerrar, cierreRapido]);

  return (
    <div
      className="detalle-modal-overlay"
      onMouseDown={(evento) => {
        if (cierreRapido && evento.target === evento.currentTarget) onCerrar?.();
      }}
    >
      <div
        className={`detalle-modal ${ancho === "lg" ? "ancho-lg" : ""} ${className}`.replace(/\s+/g, " ").trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
      >
        <div className="detalle-modal-header">
          <h3 id={idTitulo} className="detalle-modal-titulo">
            {titulo}
          </h3>

          <Tooltip texto="Cerrar">
            <button
              type="button"
              className="detalle-modal-x"
              onClick={onCerrar}
              aria-label="Cerrar"
            >
              <X size={20} />
            </button>
          </Tooltip>
        </div>

        <div className="detalle-modal-body">{children}</div>

        <div className="detalle-modal-footer">
          <div className="detalle-modal-footer-info">{pie}</div>

          <button
            type="button"
            className="detalle-modal-cerrar"
            onClick={onCerrar}
          >
            <X size={16} />
            {textoCerrar}
          </button>
        </div>
      </div>
    </div>
  );
}
