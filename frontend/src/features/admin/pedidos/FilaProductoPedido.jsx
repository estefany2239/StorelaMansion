import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ShoppingBag, Trash2 } from "lucide-react";

import { buscarProductosPanel, obtenerVariantesPanel } from "../../../shared/services/api";
import { urlImagen } from "../../../shared/utils/imagenes";
import { optimizarUrlCloudinary } from "../../../shared/services/cloudinary";

import "./FilaProductoPedido.css";
import Tooltip from "../../../shared/components/tooltip/Tooltip";

const MONEDA = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const ORDEN_TALLAS = ["XS", "S", "M", "L", "XL", "XXL"];
const RESULTADOS_VISIBLES = 3;
const precio = (valor) => MONEDA.format(Number(valor) || 0);
const fotoProducto = (foto) => optimizarUrlCloudinary(
  urlImagen(foto, { optimizarCloudinary: false }),
  { ancho: 180 }
);
const normalizarColor = (valor) => String(valor || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const valorTalla = (valor) => {
  const normalizada = String(valor || "").trim().toUpperCase();
  if (/^\d+(\.\d+)?$/.test(normalizada)) return Number(normalizada);
  const posicion = ORDEN_TALLAS.indexOf(normalizada);
  return posicion < 0 ? 10000 : posicion + 1000;
};

function opcionesUnicas(variantes, campo, filtroCampo, filtroValor) {
  const opciones = new Map();
  variantes
    .filter((variante) => !filtroValor || String(variante[filtroCampo] || "") === String(filtroValor))
    .forEach((variante) => {
      const valor = variante[campo];
      if (valor === null || valor === undefined || String(valor).trim() === "") return;
      const clave = String(valor);
      opciones.set(clave, (opciones.get(clave) || 0) + (Number(variante.stock) || 0));
    });
  return Array.from(opciones, ([valor, stock]) => ({ valor, stock })).sort((a, b) =>
    campo === "talla"
      ? valorTalla(a.valor) - valorTalla(b.valor)
      : a.valor.localeCompare(b.valor, "es")
  );
}

export default function FilaProductoPedido({
  producto,
  productos,
  indice,
  onChange,
  onRemove,
  onToast,
  // Opcional: al cambiar, la fila vuelve a consultar las variantes del
  // producto elegido para refrescar existencias (p. ej. tras un 409).
  versionStock = 0,
}) {
  const [consulta, setConsulta] = useState(producto.nombre || "");
  const [resultados, setResultados] = useState([]);
  const [variantes, setVariantes] = useState([]);
  const [talla, setTalla] = useState(producto.talla || "");
  const [color, setColor] = useState(producto.color || "");
  const [buscando, setBuscando] = useState(false);
  const [cargandoVariantes, setCargandoVariantes] = useState(false);
  const [error, setError] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [indiceActivo, setIndiceActivo] = useState(-1);
  const [nombreBloqueado, setNombreBloqueado] = useState(Boolean(producto.id_producto));
  const [imagenFallida, setImagenFallida] = useState(false);
  const contenedorNombre = useRef(null);
  const secuenciaBusqueda = useRef(0);
  const secuenciaVariantes = useRef(0);

  const galeriaColor = Object.entries(producto.imagenes_por_color || {}).find(
    ([nombreColor]) => normalizarColor(nombreColor) === normalizarColor(producto.color)
  )?.[1];
  const imagenElegida = Array.isArray(galeriaColor) && galeriaColor.length
    ? galeriaColor[0]
    : producto.imagen;
  const srcImagen = fotoProducto(imagenElegida);

  useEffect(() => setImagenFallida(false), [producto.id_producto, producto.color, producto.imagen]);

  const tieneTalla = variantes.some((variante) => variante.talla);
  const tieneColor = variantes.some((variante) => variante.color);
  const opcionesTalla = useMemo(
    () => opcionesUnicas(variantes, "talla", "color", color),
    [variantes, color]
  );
  const opcionesColor = useMemo(
    () => opcionesUnicas(variantes, "color", "talla", talla),
    [variantes, talla]
  );

  const reportarCambio = useCallback((cambios) => {
    onChange({ ...producto, ...cambios });
  }, [onChange, producto]);

  useEffect(() => {
    const texto = consulta.trim();
    const secuencia = ++secuenciaBusqueda.current;
    if (nombreBloqueado || texto.length < 2) {
      setResultados([]);
      setBuscando(false);
      setAbierto(false);
      return undefined;
    }

    setResultados([]);
    setBuscando(true);
    setAbierto(true);
    const timer = setTimeout(async () => {
      try {
        const filas = await buscarProductosPanel(texto);
        if (secuencia !== secuenciaBusqueda.current) return;
        setResultados(Array.isArray(filas) ? filas : []);
        setIndiceActivo(-1);
        setAbierto(true);
      } catch (buscarError) {
        if (secuencia !== secuenciaBusqueda.current) return;
        setResultados([]);
        setAbierto(true);
        setError(buscarError?.message || "No se pudieron buscar los productos");
        onToast?.(buscarError?.message || "No se pudieron buscar los productos", "error");
      } finally {
        if (secuencia === secuenciaBusqueda.current) setBuscando(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [consulta, nombreBloqueado, onToast]);

  useEffect(() => {
    const cerrarFuera = (evento) => {
      if (!contenedorNombre.current?.contains(evento.target)) setAbierto(false);
    };
    document.addEventListener("mousedown", cerrarFuera);
    return () => document.removeEventListener("mousedown", cerrarFuera);
  }, []);

  useEffect(() => {
    const tallasDisponibles = opcionesUnicas(variantes, "talla", "color", color);
    const tallaValida = tallasDisponibles.some((opcion) => opcion.valor === talla);
    let siguienteTalla = tallaValida ? talla : "";
    if (tieneTalla && !siguienteTalla) {
      const disponibles = tallasDisponibles.filter((opcion) => opcion.stock > 0);
      if (disponibles.length === 1) siguienteTalla = disponibles[0].valor;
    }

    const coloresDisponibles = opcionesUnicas(variantes, "color", "talla", siguienteTalla);
    const colorValido = coloresDisponibles.some((opcion) => opcion.valor === color);
    let siguienteColor = colorValido ? color : "";
    if (tieneColor && !siguienteColor) {
      const disponibles = coloresDisponibles.filter((opcion) => opcion.stock > 0);
      if (disponibles.length === 1) siguienteColor = disponibles[0].valor;
    }

    if (siguienteTalla !== talla) setTalla(siguienteTalla);
    if (siguienteColor !== color) setColor(siguienteColor);
    if (siguienteTalla !== talla || siguienteColor !== color) return;

    const variante = variantes.find((fila) =>
      (tieneTalla ? String(fila.talla || "") === String(talla) : !fila.talla) &&
      (tieneColor ? String(fila.color || "") === String(color) : !fila.color)
    );
    const idVariante = variante?.id_variante ?? null;
    if (
      producto.id_variante !== idVariante ||
      Number(producto.precio || 0) !== Number(variante?.precio || 0) ||
      Number(producto.stock || 0) !== Number(variante?.stock || 0) ||
      producto.talla !== (variante?.talla || "") ||
      producto.color !== (variante?.color || "")
    ) {
      reportarCambio({
        id_variante: idVariante,
        talla: variante?.talla || "",
        color: variante?.color || "",
        precio: Number(variante?.precio) || 0,
        stock: Number(variante?.stock) || 0,
      });
    }
  }, [variantes, talla, color, tieneTalla, tieneColor, producto, reportarCambio]);

  const versionStockInicial = useRef(versionStock);
  const idProductoActual = producto.id_producto;
  useEffect(() => {
    if (versionStock === versionStockInicial.current || !idProductoActual) return undefined;
    versionStockInicial.current = versionStock;
    const secuencia = ++secuenciaVariantes.current;
    obtenerVariantesPanel(idProductoActual)
      .then((filas) => {
        if (secuencia !== secuenciaVariantes.current) return;
        setVariantes(Array.isArray(filas) ? filas : []);
      })
      .catch(() => {});
    return undefined;
  }, [versionStock, idProductoActual]);

  const seleccionarProducto = async (resultado) => {
    const secuencia = ++secuenciaVariantes.current;
    setNombreBloqueado(true);
    setConsulta(resultado.nombre || "");
    setAbierto(false);
    setError("");
    setVariantes([]);
    setTalla("");
    setColor("");
    reportarCambio({
      id_producto: resultado.id_producto ?? resultado.id,
      nombre: resultado.nombre || "",
      codigo: resultado.codigo || "",
      categoria: resultado.categoria?.nombre || resultado.categoria || "",
      imagen: resultado.imagen || "",
      imagenes_por_color: resultado.imagenes_por_color || {},
      id_variante: null,
      talla: "",
      color: "",
      precio: 0,
      stock: 0,
    });
    setCargandoVariantes(true);
    try {
      const filas = await obtenerVariantesPanel(resultado.id_producto ?? resultado.id);
      if (secuencia !== secuenciaVariantes.current) return;
      setVariantes(Array.isArray(filas) ? filas : []);
      if (!Array.isArray(filas) || filas.length === 0) {
        setError("Este producto no tiene variantes disponibles.");
      }
    } catch (variantesError) {
      if (secuencia !== secuenciaVariantes.current) return;
      setError(variantesError?.message || "No se pudieron cargar las variantes");
      onToast?.(variantesError?.message || "No se pudieron cargar las variantes", "error");
    } finally {
      if (secuencia === secuenciaVariantes.current) setCargandoVariantes(false);
    }
  };

  const cambiarNombre = (evento) => {
    const valor = evento.target.value;
    setConsulta(valor);
    setError("");
    setVariantes([]);
    setTalla("");
    setColor("");
    reportarCambio({
      nombre: valor,
      id_producto: null,
      codigo: "",
      categoria: "",
      imagen: "",
      imagenes_por_color: {},
      id_variante: null,
      talla: "",
      color: "",
      precio: 0,
      stock: 0,
    });
    setAbierto(valor.trim().length >= 2);
  };

  const activarCambio = () => {
    if (!nombreBloqueado) return;
    ++secuenciaVariantes.current;
    setNombreBloqueado(false);
    setConsulta("");
    setVariantes([]);
    setTalla("");
    setColor("");
    setError("");
    setResultados([]);
    setAbierto(false);
    reportarCambio({
      nombre: "",
      id_producto: null,
      codigo: "",
      categoria: "",
      imagen: "",
      imagenes_por_color: {},
      id_variante: null,
      talla: "",
      color: "",
      precio: 0,
      stock: 0,
    });
  };

  const moverSeleccion = (evento) => {
    if (!abierto || nombreBloqueado) {
      if (evento.key === "Enter" && nombreBloqueado) activarCambio();
      return;
    }
    const indicesElegibles = resultados
      .map((resultado, indice) => Number(resultado.stock_total) > 0 ? indice : -1)
      .filter((indice) => indice >= 0);
    if (evento.key === "ArrowDown" && indicesElegibles.length) {
      evento.preventDefault();
      setIndiceActivo((actual) => {
        const posicion = indicesElegibles.indexOf(actual);
        return indicesElegibles[(posicion + 1) % indicesElegibles.length];
      });
    } else if (evento.key === "ArrowUp" && indicesElegibles.length) {
      evento.preventDefault();
      setIndiceActivo((actual) => {
        const posicion = indicesElegibles.indexOf(actual);
        return indicesElegibles[(posicion <= 0 ? indicesElegibles.length - 1 : posicion - 1)];
      });
    } else if (
      evento.key === "Enter" &&
      indiceActivo >= 0 &&
      Number(resultados[indiceActivo]?.stock_total) > 0
    ) {
      evento.preventDefault();
      seleccionarProducto(resultados[indiceActivo]);
    } else if (evento.key === "Escape") {
      setAbierto(false);
    }
  };

  const filasVariante = productos.filter((fila) =>
    fila.id_variante && String(fila.id_variante) === String(producto.id_variante)
  );
  const cantidadTotalVariante = filasVariante.reduce(
    (suma, fila) => suma + (Number(fila.cantidad) || 0),
    0
  );
  let errorFila = "";
  if (producto.id_variante && filasVariante.length > 1) {
    errorFila = "Esta variante ya está en otra fila del pedido";
  } else if (
    producto.id_variante &&
    (Number(producto.cantidad) > Number(producto.stock) || cantidadTotalVariante > Number(producto.stock))
  ) {
    errorFila = `Solo hay ${Number(producto.stock) || 0} unidades disponibles de esta variante`;
  }

  const cambiarCantidad = (evento) => {
    const cantidad = evento.target.value.replace(/[^0-9]/g, "");
    reportarCambio({ cantidad });
  };

  const renderSelect = (etiqueta, valor, opciones, cambiar, aplica) => (
    <div className="pedido-product-edit-field">
      <label>{etiqueta}</label>
      <select
        className="fila-producto-select"
        value={aplica ? valor : ""}
        disabled={!aplica || cargandoVariantes || variantes.length === 0}
        onChange={(evento) => cambiar(evento.target.value)}
      >
        <option value="">
          {!producto.id_producto
            ? "Selecciona producto"
            : cargandoVariantes
              ? "Cargando…"
              : aplica
                ? "Seleccionar"
                : "No aplica"}
        </option>
        {opciones.map((opcion) => (
          <option key={opcion.valor} value={opcion.valor} disabled={opcion.stock <= 0}>
            {opcion.valor}{opcion.stock <= 0 ? " (agotado)" : ""}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <article className={`pedido-product-edit pedido-registro-linea fila-producto-pedido${abierto ? " fila-producto-pedido--activa" : ""}`}>
      <div className="pedido-registro-product-thumb" aria-hidden="true">
        {srcImagen && !imagenFallida ? (
          <img src={srcImagen} alt="" loading="lazy" onError={() => setImagenFallida(true)} />
        ) : (
          <ShoppingBag size={22} />
        )}
      </div>
      <div className="pedido-registro-linea-content">
      <div className="pedido-product-edit-head pedido-registro-linea-head">
        <span className="pedido-product-edit-number">Producto #{indice + 1}</span>
      </div>

      <div className="pedido-product-edit-fields pedido-registro-linea-fields">
        <div className="pedido-product-edit-field nombre" ref={contenedorNombre}>
          <label htmlFor={`pedido-producto-nombre-${indice}`}>NOMBRE</label>
          <input
            id={`pedido-producto-nombre-${indice}`}
            type="text"
            value={consulta}
            placeholder="Buscar producto"
            readOnly={nombreBloqueado}
            aria-expanded={abierto}
            aria-controls={`pedido-producto-resultados-${indice}`}
            onClick={activarCambio}
            onChange={cambiarNombre}
            onFocus={() => { if (!nombreBloqueado && consulta.trim().length >= 2) setAbierto(true); }}
            onKeyDown={moverSeleccion}
          />
          {abierto && !nombreBloqueado && consulta.trim().length >= 2 && (
            <ul id={`pedido-producto-resultados-${indice}`} className="fila-producto-resultados pedido-registro-resultados" role="listbox">
              {buscando ? (
                <li className="fila-producto-estado">Buscando…</li>
              ) : resultados.length === 0 ? (
                <li className="fila-producto-estado">Sin resultados</li>
              ) : resultados.map((resultado, posicion) => (
                <li key={`${resultado.id_producto ?? resultado.id}-${resultado.codigo || posicion}`}>
                  <button
                    type="button"
                    role="option"
                    disabled={Number(resultado.stock_total) <= 0}
                    aria-selected={indiceActivo === posicion}
                    className={`fila-producto-resultado pedido-registro-resultado${indiceActivo === posicion ? " activo" : ""}${Number(resultado.stock_total) <= 0 ? " agotado" : ""}`}
                    onMouseEnter={() => setIndiceActivo(posicion)}
                    onMouseDown={(evento) => evento.preventDefault()}
                    onClick={() => seleccionarProducto(resultado)}
                  >
                    <span className="pedido-registro-product-thumb pedido-registro-result-thumb" aria-hidden="true">
                      {fotoProducto(resultado.imagen) ? (
                        <img src={fotoProducto(resultado.imagen)} alt="" loading="lazy" />
                      ) : <ShoppingBag size={18} />}
                    </span>
                    <span className="pedido-registro-result-info"><strong>{resultado.nombre}</strong>
                    <small>
                      {resultado.codigo || "Sin código"} · {resultado.categoria?.nombre || resultado.categoria || "Sin categoría"} · {precio(resultado.precio)} · {Number(resultado.stock_total) > 0 ? `${Number(resultado.stock_total)} unidades` : "Agotado"}
                    </small>
                    </span>
                  </button>
                </li>
              ))}
              {!buscando && resultados.length > RESULTADOS_VISIBLES && (
                <li className="fila-producto-afinar">Sigue escribiendo para afinar la búsqueda</li>
              )}
            </ul>
          )}
        </div>

        <div className="pedido-product-edit-field">
          <label htmlFor={`pedido-producto-cantidad-${indice}`}>CANTIDAD</label>
          <input
            id={`pedido-producto-cantidad-${indice}`}
            type="number"
            min="1"
            value={producto.cantidad ?? "1"}
            onChange={cambiarCantidad}
          />
        </div>

        {renderSelect("TALLA", talla, opcionesTalla, setTalla, tieneTalla)}
        {renderSelect("COLOR", color, opcionesColor, setColor, tieneColor)}

        <div className="pedido-product-edit-field">
          <label>PRECIO (COP)</label>
          <input type="text" value={producto.id_variante ? precio(producto.precio) : ""} placeholder="Se define con la variante" readOnly />
        </div>

        <div className="pedido-registro-quitar-wrap">
          <Tooltip texto="Quitar producto">
            <button type="button" className="pedido-registro-quitar" aria-label="Quitar producto" onClick={onRemove}>
              <Trash2 size={17} />
            </button>
          </Tooltip>
        </div>
      </div>

      <div className="fila-producto-mensajes" aria-live="polite">
        {producto.id_variante && <small>{Number(producto.stock) || 0} unidades disponibles</small>}
        {cargandoVariantes && <small>Cargando variantes…</small>}
        {error && <span className="error-text">{error}</span>}
        {errorFila && <span className="error-text">{errorFila}</span>}
      </div>
      </div>
    </article>
  );
}
