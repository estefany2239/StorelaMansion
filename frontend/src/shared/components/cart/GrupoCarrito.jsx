import { useId, useState } from "react";
import { Trash2, Image as ImageIcon } from "lucide-react";
import CantidadControl from "./CantidadControl";
import { esAgotado, excedeStock, mensajeStock } from "./cantidad";
import { cantidadLinea, precioLinea } from "./agruparCarrito";
import { estiloColorLinea, tallaVisible } from "../../utils/catalogo";
import "./GrupoCarrito.css";
import Tooltip from "../tooltip/Tooltip";

// =========================================================
// TARJETA AGRUPADA DEL CARRITO (producto + color)
// Solo presentación: cada píldora es una línea real del carrito y llama a
// las mismas funciones de siempre (actualizar cantidad / eliminar línea).
// Se usa en el drawer, en la vista "Tu pedido" y, en modo soloLectura,
// en el resumen del checkout. El diseño se adapta al ancho del contenedor
// (container queries en GrupoCarrito.css).
// =========================================================

// Tallas visibles antes de "Ver N tallas más" (3 por columna).
const LIMITE_FILAS = 6;

const precioMasFrecuente = (lineas) => {
  const conteo = new Map();
  lineas.forEach((l) => {
    const valor = precioLinea(l.price);
    conteo.set(valor, (conteo.get(valor) || 0) + 1);
  });
  let mejor = null;
  let maximo = 0;
  conteo.forEach((veces, valor) => {
    if (veces > maximo) {
      mejor = valor;
      maximo = veces;
    }
  });
  return mejor;
};

const formatoPorDefecto = (valor) => `$${valor.toLocaleString("es-CO")} COP`;

export default function GrupoCarrito({
  grupo,
  onCambiarCantidad,
  onQuitar,
  formatoPrecio = formatoPorDefecto,
  soloLectura = false,
}) {
  const [imagenFallida, setImagenFallida] = useState(false);
  const [expandido, setExpandido] = useState(false);
  const idLista = useId();

  const { linea, nombre, color, imagen, precio, lineas } = grupo;
  const conTallas = grupo.tieneTallas;
  const numFilas = lineas.length;
  const ocultas = Math.max(0, numFilas - LIMITE_FILAS);
  const visibles =
    expandido || ocultas === 0 ? lineas : lineas.slice(0, LIMITE_FILAS);

  // Precio unitario que se muestra arriba (una sola vez). Si las tallas no
  // cuestan lo mismo, arriba va el precio más frecuente y solo las filas con
  // un precio distinto muestran el suyo en pequeño.
  const precioBase = precio ?? precioMasFrecuente(lineas);

  return (
    <div className="grupo-carrito-contenedor">
      <article
        className={`grupo-carrito${soloLectura ? " grupo-carrito--lectura" : ""}`}
      >
        <div className="grupo-carrito-media">
          {imagen && !imagenFallida ? (
            <img
              src={imagen}
              alt={color ? `${nombre} – ${color}` : nombre}
              className="grupo-carrito-img"
              loading="lazy"
              onError={() => setImagenFallida(true)}
            />
          ) : (
            <span className="grupo-carrito-img-vacia" aria-hidden="true">
              <ImageIcon size={28} strokeWidth={1.6} />
            </span>
          )}
        </div>

        <div className="grupo-carrito-info">
          <h4 className="grupo-carrito-nombre">{nombre}</h4>

          {color && (
            <p className="grupo-carrito-color">
              <span
                className="grupo-carrito-color-punto"
                style={estiloColorLinea(linea)}
                aria-hidden="true"
              />
              {color}
            </p>
          )}

          {precioBase !== null && (
            <p className="grupo-carrito-precio">
              {formatoPrecio(precioBase)}
              <span className="grupo-carrito-cu"> c/u</span>
            </p>
          )}
        </div>

        <div className="grupo-carrito-tallas-bloque">
          {conTallas && (
            <span className="grupo-carrito-tallas-titulo">
              Tallas seleccionadas:
            </span>
          )}

          {/* Dos columnas llenadas por columna (izquierda de arriba abajo y
              luego derecha); --gc-filas = ceil(n/2). Pasa a una columna
              cuando el bloque mide menos de 420px (ver CSS). */}
          <ul
            className="grupo-carrito-tallas"
            id={idLista}
            style={{ "--gc-filas": Math.ceil(visibles.length / 2) }}
          >
            {visibles.map((item) => {
              const talla = tallaVisible(item.size);
              const cantidad = cantidadLinea(item);
              const etiqueta = talla ? `talla ${talla}` : nombre;
              const unitario = precioLinea(item.price);
              const precioDistinto = unitario !== precioBase;

              return (
                <li
                  key={`${item.id_variante ?? item.id}-${talla}`}
                  className="grupo-carrito-fila-item"
                >
                  <div className="grupo-carrito-pildora">
                    <span className="grupo-carrito-talla">
                      {talla ? (
                        <>
                          <span className="grupo-carrito-talla-palabra">
                            Talla{" "}
                          </span>
                          {talla}
                        </>
                      ) : (
                        "Cantidad"
                      )}
                    </span>

                    {soloLectura ? (
                      <span className="grupo-carrito-cantidad-lectura">
                        ×{cantidad}
                      </span>
                    ) : (
                      <CantidadControl
                        className="grupo-carrito-qty"
                        cantidad={cantidad}
                        stock={item.stock}
                        etiqueta={etiqueta}
                        onChange={(valor) =>
                          onCambiarCantidad && onCambiarCantidad(item.id, valor)
                        }
                      />
                    )}

                    {!soloLectura && (
                      <Tooltip texto={talla ? `Quitar talla ${talla}` : `Eliminar ${nombre}`}>
                        <button
                          type="button"
                          className="grupo-carrito-quitar"
                          onClick={() => onQuitar && onQuitar(item.id)}
                          aria-label={talla ? `Quitar talla ${talla}` : `Eliminar ${nombre}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </Tooltip>
                    )}
                  </div>

                  {/* Sin precio por talla; solo si esta talla cuesta
                      distinto al resto se muestra su unitario. */}
                  {precioDistinto && (
                    <p className="grupo-carrito-fila-precio">
                      {formatoPrecio(unitario)} c/u
                    </p>
                  )}

                  {esAgotado(item.stock) && (
                    <p className="grupo-carrito-alerta" role="status">
                      Agotado · no hay unidades disponibles
                    </p>
                  )}
                  {excedeStock(cantidad, item.stock) && (
                    <p className="grupo-carrito-alerta" role="alert">
                      {mensajeStock(Number(item.stock))}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          {ocultas > 0 && (
            <button
              type="button"
              className="grupo-carrito-ver-mas"
              aria-expanded={expandido}
              aria-controls={idLista}
              onClick={() => setExpandido((valor) => !valor)}
            >
              {expandido
                ? "Ver menos"
                : `Ver ${ocultas} ${ocultas === 1 ? "talla" : "tallas"} más`}
            </button>
          )}
        </div>

        {/* Pie: solo el conteo. El subtotal por producto se muestra únicamente
            en el checkout (solo lectura); en el carrito ya lo da el resumen
            general (Subtotal, Envío, Total). */}
        <div
          className={`grupo-carrito-pie${soloLectura ? "" : " grupo-carrito-pie--simple"}`}
        >
          <span className="grupo-carrito-resumen">
            {conTallas &&
              `${numFilas} ${numFilas === 1 ? "talla" : "tallas"} · `}
            {grupo.unidades} {grupo.unidades === 1 ? "unidad" : "unidades"}
          </span>
          {soloLectura && (
            <span className="grupo-carrito-pie-total">
              Subtotal <strong>{formatoPrecio(grupo.subtotal)}</strong>
            </span>
          )}
        </div>
      </article>
    </div>
  );
}
