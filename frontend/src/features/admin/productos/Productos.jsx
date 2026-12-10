/* eslint-disable */
import { useState, useEffect } from "react";

import {
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  X,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Shirt,
  Barcode,
  LayoutGrid,
  Users,
  Ruler,
  Palette,
  Boxes,
  Tag,
  Package,
  ImageOff
} from "lucide-react";

import "./Productos.css";

import Pagination from "../components/Pagination";
import ConfirmDialog from "../shared/ConfirmDialog";
import DetalleModal from "../shared/DetalleModal";
import Toast from "../components/Toast";
import useToast from "../hooks/useToast";
import useValidacionFormulario from "../../../shared/hooks/useValidacionFormulario";
import { tienePermiso } from "../utils/permisos";

import {
  obtenerProductosAdmin,
  obtenerCatalogosAdmin,
  obtenerProductoAdmin,
  crearProductoCompletoAdmin,
  actualizarProductoCompletoAdmin,
  cambiarEstadoProductoAdmin,
  eliminarProductoAdmin
} from "../../../shared/services/api";

import { urlImagen } from "../../../shared/utils/imagenes";
import AgregadorFotos from "./AgregadorFotos";
// MI VESTIDOR (etapa 3): preparación automática por color.
import useVestidorFormulario from "../prendas-virtuales/automatico/useVestidorFormulario";
import EstadoVestidorColor from "../prendas-virtuales/componentes/EstadoVestidorColor";
import Tooltip from "../../../shared/components/tooltip/Tooltip";

const REGISTROS_POR_PAGINA = 6;

// Tipos de talla que reconoce el backend (productosAdmin.js):
// numérica si es un número (36, 38.5), letra si es XS, S, M, L, XL o XXL.
const TALLAS_LETRA = ["XS", "S", "M", "L", "XL", "XXL"];

const esTallaNumerica = (valor) => /^\d+(\.\d+)?$/.test(String(valor || "").trim());

const esTallaDeLetra = (valor) =>
  TALLAS_LETRA.includes(String(valor || "").trim().toUpperCase());

// Clave de comparación de nombres: sin espacios sobrantes, mayúsculas ni
// tildes, igual que la validación del backend (productosAdmin.js).
const normalizarNombreProducto = (valor) =>
  String(valor || "")
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

let secuenciaVariante = 0;

const crearVarianteVacia = () => {
  secuenciaVariante += 1;
  return {
    clave: `nueva-${Date.now()}-${secuenciaVariante}`,
    id_variante: null,
    talla: "",
    stock: 0
  };
};

const crearFormularioVacio = () => ({
  idProducto: null,
  nombre: "",
  categoria: "",
  genero: "",
  color: "",
  colores: [],
  precio: 0,
  stock: 0,
  idVarianteGeneral: null,
  estado: "Activo",
  imagen: "",
  imagenes: [],
  imagenes_por_color: {},
  variantes: []
});

const normalizarFotosFormulario = (imagenes, imagen = "") => {
  const fuente = Array.isArray(imagenes) && imagenes.length
    ? imagenes
    : (imagen ? [imagen] : []);
  return [...new Set(fuente
    .filter((foto) => typeof foto === "string")
    .map((foto) => foto.trim())
    .filter(Boolean))].slice(0, 6);
};

const normalizarClaveColor = (color) => String(color || "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const normalizarGaleriasColor = (galerias) => {
  let fuente = galerias;
  if (typeof fuente === "string") {
    try { fuente = JSON.parse(fuente); } catch { fuente = {}; }
  }
  if (!fuente || typeof fuente !== "object" || Array.isArray(fuente)) return {};
  return Object.fromEntries(Object.entries(fuente).flatMap(([color, fotos]) => {
    const nombre = String(color || "").trim();
    const lista = normalizarFotosFormulario(fotos);
    return nombre && lista.length ? [[nombre, lista]] : [];
  }));
};

export default function Productos({ user }) {
  // =====================================================
  // PERMISOS (los botones sin permiso se ocultan)
  // =====================================================

  const puedeCrear = tienePermiso(user, "Productos", "Crear");
  const puedeActualizar = tienePermiso(user, "Productos", "Actualizar");
  const puedeEliminar = tienePermiso(user, "Productos", "Eliminar");
  const puedeCambiarEstado = tienePermiso(user, "Productos", "Cambiar estado");
  const puedeConsultar = tienePermiso(user, "Productos", "Consultar");

  // =====================================================
  // PRODUCTOS
  // =====================================================

  const [productos, setProductos] = useState([]);

  // =====================================================
  // CONSTANTES
  // =====================================================

  const STOCK_MINIMO = 3;

  // =====================================================
  // ESTADOS
  // =====================================================

  const [busqueda, setBusqueda] = useState("");

  const [mostrarModal, setMostrarModal] =
    useState(false);

  const [mostrarDetalle, setMostrarDetalle] =
    useState(false);

  const [modoEdicion, setModoEdicion] =
    useState(false);

  const [productoSeleccionado, setProductoSeleccionado] =
    useState(null);

  const [productoEliminar, setProductoEliminar] =
    useState(null);

  const [confirmarEdicion, setConfirmarEdicion] =
    useState(false);

  const { toast, mostrarToast } = useToast();

  // =====================================================
  // FORMULARIO
  // =====================================================

  const [formulario, setFormulario] = useState(
    crearFormularioVacio
  );

  const [nombreOriginal, setNombreOriginal] = useState("");

  const [variantesEliminar, setVariantesEliminar] = useState([]);

  const [erroresVariantes, setErroresVariantes] = useState({});

  const [errorTallasGeneral, setErrorTallasGeneral] = useState("");

  const [seccionTallasAbierta, setSeccionTallasAbierta] =
    useState(true);

  const [pendienteCategoria, setPendienteCategoria] =
    useState(null);

  const [cargandoProducto, setCargandoProducto] =
    useState(false);

  const [guardando, setGuardando] = useState(false);

  const [subidasFotosEnCurso, setSubidasFotosEnCurso] = useState({});

  // MI VESTIDOR: estado por color y aviso persistente si el registro falla
  // (el producto ya quedó guardado).
  const vestidor = useVestidorFormulario({ categoria: formulario.categoria });
  const [avisoVestidor, setAvisoVestidor] = useState("");
  const [coloresFotosConocidos, setColoresFotosConocidos] = useState([]);

  const coloresVariantesActuales = [...new Map((formulario.variantes || [])
    .map((variante) => String(variante.color || "").trim())
    .filter(Boolean)
    .map((color) => [normalizarClaveColor(color), color])).values()];
  const coloresVariantesClave = JSON.stringify(coloresVariantesActuales);
  useEffect(() => {
    setColoresFotosConocidos((actuales) => [...new Map([...actuales, ...coloresVariantesActuales]
      .map((color) => [normalizarClaveColor(color), color])).values()]);
  }, [coloresVariantesClave]);

  const coloresGaleriasRender = [...new Map([
    ...coloresFotosConocidos,
    ...Object.keys(formulario.imagenes_por_color || {}),
    ...coloresVariantesActuales,
  ].filter(Boolean).map((color) => [normalizarClaveColor(color), color])).values()];
  const fotosPorColor = (color) => {
    const entrada = Object.entries(formulario.imagenes_por_color || {})
      .find(([nombre]) => normalizarClaveColor(nombre) === normalizarClaveColor(color));
    return entrada?.[1] || [];
  };
  const cambiarFotosPorColor = (color, fotos) => {
    setFormulario((actual) => {
      const imagenes_por_color = { ...(actual.imagenes_por_color || {}) };
      const clave = color.trim();
      const claveExistente = Object.keys(imagenes_por_color)
        .find((nombre) => nombre !== clave && normalizarClaveColor(nombre) === normalizarClaveColor(color));
      if (claveExistente) delete imagenes_por_color[claveExistente];
      const lista = normalizarFotosFormulario(fotos);
      if (lista.length) imagenes_por_color[clave] = lista;
      else delete imagenes_por_color[clave];
      return { ...actual, imagenes_por_color };
    });
  };
  const informarSubidaFotos = (clave, activa) => {
    setSubidasFotosEnCurso((actual) => {
      const siguiente = { ...actual };
      if (activa) siguiente[clave] = true;
      else delete siguiente[clave];
      return siguiente;
    });
  };
  const haySubidasFotosEnCurso = Object.values(subidasFotosEnCurso).some(Boolean);

  const REGLAS_PRODUCTO = {
    nombre: (valor) => {
      const nombre = String(valor || "").trim();
      if (!nombre) return "Este campo es obligatorio.";
      if (nombre.length > 150) {
        return "El nombre no puede superar los 150 caracteres.";
      }
      return "";
    },
    categoria: (valor) =>
      valor ? "" : "Selecciona una categoría.",
    color: () => "",
    precio: (valor) => {
      const precio = Number(valor);
      if (!Number.isFinite(precio) || precio < 0) {
        return "El precio no puede ser negativo.";
      }
      return "";
    },
    stock: (valor, formularioActual) => {
      if (
        tipoTallaCategoria(formularioActual?.categoria) !==
        "ninguna"
      ) {
        return "";
      }

      const stock = Number(valor);
      if (!Number.isInteger(stock) || stock < 0) {
        return "El stock no puede ser negativo.";
      }
      return "";
    }
  };

  const {
    errores,
    manejarBlur,
    revisarCampo,
    validarTodo,
    limpiarValidacion
  } = useValidacionFormulario(REGLAS_PRODUCTO);

  // =====================================================
  // OPCIONES
  // =====================================================

  const [categorias, setCategorias] = useState([]);
  const [tallas, setTallas] = useState([]);
  const [colores, setColores] = useState([]);

  // Categorías con un único género permitido (según la base de datos): al
  // elegirlas, el campo género queda fijado a ese valor.
  const generoFijo = (nombreCategoria) => {
    const categoria = categorias.find((c) => c.nombre === nombreCategoria);
    return categoria && categoria.generos.length === 1
      ? categoria.generos[0]
      : "";
  };

  const opcionesGenero = ["hombre", "mujer", "unisex"];

  // Tipo de talla que admite la categoría elegida ('numerica', 'letra',
  // 'ninguna' o '' si todavía no se conoce). Viene de la base de datos
  // (categoria.tipo_talla) a través de GET /catalogos.
  const tipoTallaCategoria = (nombreCategoria) => {
    const categoria = categorias.find((c) => c.nombre === nombreCategoria);
    return (categoria && categoria.tipoTalla) || "";
  };

  // Tallas que el formulario debe ofrecer para la categoría elegida:
  // solo numéricas o solo letras según tipo_talla; sin tipo conocido se
  // muestra la lista completa (compatibilidad).
  const tallasVisibles = tallas.filter((talla) => {
    const tipo = tipoTallaCategoria(formulario.categoria);
    if (!tipo) return true;
    return talla.tipo === tipo;
  });

  const tipoTallaActual = tipoTallaCategoria(formulario.categoria);

  const totalUnidades = (formulario.variantes || []).reduce(
    (total, variante) => total + (Number(variante.stock) || 0),
    0
  );

  const recargarProductos = async () => {
    const filas = await obtenerProductosAdmin();
    setProductos(filas);
    return filas;
  };

  // Carga inicial: productos y catálogos para los selects del formulario.
  // opciones.tallas es [{ nombre, tipo }]; el tipo lo deduce el servidor.
  // También se recarga al abrir el módulo después de una venta o anulación:
  // Ventas emite "inventario:actualizado" y el stock se vuelve a pedir.
  useEffect(() => {
    let activo = true;

    const cargarDatos = () => {
      Promise.all([obtenerProductosAdmin(), obtenerCatalogosAdmin()])
        .then(([filas, opciones]) => {
          if (!activo) return;
          setProductos(filas);
          setCategorias(opciones.categorias);
          setTallas(opciones.tallas || []);
          setColores(opciones.colores);
        })
        .catch((error) => {
          if (!activo) return;
          mostrarToast(error.message, "error");
        });
    };

    cargarDatos();
    window.addEventListener("inventario:actualizado", cargarDatos);

    return () => {
      activo = false;
      window.removeEventListener("inventario:actualizado", cargarDatos);
    };
  }, [mostrarToast]);

  // =====================================================
  // PRECIO
  // =====================================================

  const formatearPrecio = (valor) => {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0
    }).format(valor);
  };

  // =====================================================
  // FILTRAR PRODUCTOS
  // =====================================================

  const productosFiltrados = productos.filter((producto) => {
    const texto = busqueda.toLowerCase().trim();

    const coincideNombre = producto.nombre
      .toLowerCase()
      .includes(texto);

    return coincideNombre;
  });

  // =====================================================
  // PAGINACIÓN DE LA TABLA
  // =====================================================

  const [paginaActual, setPaginaActual] = useState(1);

  const totalPaginas = Math.max(
    1,
    Math.ceil(productosFiltrados.length / REGISTROS_POR_PAGINA)
  );

  const paginaActualVisible = Math.min(
    paginaActual,
    totalPaginas
  );

  const inicio =
    (paginaActualVisible - 1) * REGISTROS_POR_PAGINA;
  const productosPaginados = productosFiltrados.slice(
    inicio,
    inicio + REGISTROS_POR_PAGINA
  );

  // =====================================================
  // ABRIR AGREGAR
  // =====================================================

  const abrirAgregar = () => {
    setFormulario(crearFormularioVacio());
    setNombreOriginal("");
    setVariantesEliminar([]);
    setErroresVariantes({});
    setErrorTallasGeneral("");
    setSeccionTallasAbierta(true);
    setPendienteCategoria(null);
    limpiarValidacion();
    setModoEdicion(false);
    setColoresFotosConocidos([]);
    setSubidasFotosEnCurso({});
    vestidor.reiniciar();
    setMostrarModal(true);
  };

  // =====================================================
  // ABRIR EDITAR
  // =====================================================

  const tipoTallaDeProducto = (categoria, variantes = []) => {
    const tipo = tipoTallaCategoria(categoria);
    if (tipo) return tipo;

    const conTalla = variantes.find(
      (variante) => String(variante.talla || "").trim()
    );

    if (!conTalla) return "ninguna";

    return esTallaNumerica(conTalla.talla)
      ? "numerica"
      : "letra";
  };

  const cargarProductoEnFormulario = (datos) => {
    const imagenes = normalizarFotosFormulario(datos.imagenes, datos.imagen);
    const variantes = (datos.variantes || []).map(
      (variante, indice) => ({
        clave: variante.id_variante
          ? `existente-${variante.id_variante}`
          : `existente-${indice}-${Date.now()}`,
        id_variante:
          variante.id_variante ?? variante.id ?? null,
        talla: variante.talla || "",
        color: variante.color || "",
        stock: Number(variante.stock) || 0
      })
    );

    const tipo = tipoTallaDeProducto(
      datos.categoria,
      variantes
    );

    const primeraVariante = variantes[0];
    const variantesCargadas =
      tipo === "ninguna"
        ? variantes.length > 0
          ? variantes.map((v) => ({ ...v, talla: "" }))
          : [{ clave: `existente-${Date.now()}`, id_variante: null, talla: "", color: datos.color || "", stock: Number(primeraVariante?.stock) || 0 }]
        : variantes;

    setFormulario({
      idProducto: datos.id_producto,
      nombre: datos.nombre || "",
      categoria: datos.categoria || "",
      genero: datos.genero || generoFijo(datos.categoria) || "",
      color: datos.color || "",
      colores: Array.isArray(datos.colores) ? datos.colores : (datos.color ? [datos.color] : []),
      precio: Number(datos.precio) || 0,
      stock: tipo === "ninguna" ? Number(primeraVariante?.stock) || 0 : 0,
      idVarianteGeneral: tipo === "ninguna" ? (primeraVariante?.id_variante ?? null) : null,
      estado: datos.estado || "Activo",
      imagen: imagenes[0] || "",
      imagenes,
      imagenes_por_color: normalizarGaleriasColor(datos.imagenes_por_color),
      variantes: variantesCargadas
    });

    setNombreOriginal(datos.nombre || "");
    setVariantesEliminar([]);
    setErroresVariantes({});
    setErrorTallasGeneral("");
    setSeccionTallasAbierta(true);
    setColoresFotosConocidos([]);
    setSubidasFotosEnCurso({});
  };

  const abrirEditar = async (producto) => {
    if (!producto?.id_producto) {
      mostrarToast("No se pudo cargar el producto", "error");
      return;
    }

    setCargandoProducto(true);

    try {
      const datos = await obtenerProductoAdmin(
        producto.id_producto
      );

      cargarProductoEnFormulario(datos);
      limpiarValidacion();
      setPendienteCategoria(null);
      setModoEdicion(true);
      setMostrarModal(true);
      vestidor.reiniciar();
      void vestidor.cargarRegistradas(producto.id_producto);
    } catch (error) {
      mostrarToast(error.message, "error");
    } finally {
      setCargandoProducto(false);
    }
  };

  // =====================================================
  // CAMBIAR CAMPO
  // =====================================================

  const registrarVariantesEliminar = (variantes) => {
    const ids = variantes
      .map((variante) => Number(variante.id_variante))
      .filter(
        (id) => Number.isInteger(id) && id > 0
      );

    if (ids.length === 0) return;

    setVariantesEliminar((actuales) => [
      ...new Set([...actuales, ...ids])
    ]);
  };

  const aplicarCambioCategoria = (nuevaCategoria) => {
    const tipoAnterior = tipoTallaCategoria(
      formulario.categoria
    );
    const tipoNuevo = tipoTallaCategoria(nuevaCategoria);

    const siguiente = {
      ...formulario,
      categoria: nuevaCategoria,
      genero: generoFijo(nuevaCategoria)
    };

    if (!tipoNuevo) {
      registrarVariantesEliminar(formulario.variantes);
      siguiente.variantes = [];
      siguiente.stock = 0;
      siguiente.idVarianteGeneral = null;
    } else if (tipoNuevo === "ninguna") {
      if (tipoAnterior !== "ninguna") {
        const base = (formulario.variantes || []).length > 0 ? formulario.variantes : [];
        const [primera, ...resto] = base;
        if (resto.length > 0) registrarVariantesEliminar(resto);
        siguiente.variantes = primera
          ? [{ ...primera, talla: "" }]
          : [{ clave: `nueva-${Date.now()}-${Math.random()}`, id_variante: null, talla: "", color: "", stock: 0 }];
        siguiente.stock = Number(primera?.stock) || 0;
        siguiente.idVarianteGeneral = primera?.id_variante ?? null;
      } else {
        siguiente.variantes = (formulario.variantes || []).map((v) => ({ ...v, talla: "" }));
      }
    } else if (tipoAnterior === "ninguna") {
      siguiente.stock = 0;
      siguiente.idVarianteGeneral = null;
      siguiente.variantes = (formulario.variantes || []).map((v) => ({ ...v, talla: "" }));
      if (siguiente.variantes.length === 0) {
        siguiente.variantes = [{ clave: `nueva-${Date.now()}-${Math.random()}`, id_variante: null, talla: "", color: "", stock: 0 }];
      }
    } else if (tipoAnterior && tipoAnterior !== tipoNuevo) {
      registrarVariantesEliminar(formulario.variantes);
      siguiente.variantes = [];
    }

    setFormulario(siguiente);
    setErroresVariantes({});
    setErrorTallasGeneral("");
    setSeccionTallasAbierta(true);
    revisarCampo("categoria", nuevaCategoria, siguiente);
    revisarCampo("stock", siguiente.stock, siguiente);
  };

  const cambiarCampo = (campo, valor) => {
    if (campo === "categoria") {
      if (valor === formulario.categoria) return;

      const hayDatos =
        modoEdicion ||
        formulario.variantes.some(
          (variante) =>
            Boolean(variante.talla) ||
            Number(variante.stock) > 0
        ) ||
        Number(formulario.stock) > 0;

      if (formulario.categoria && hayDatos) {
        setPendienteCategoria(valor);
        return;
      }

      aplicarCambioCategoria(valor);
      return;
    }

    const siguiente = { ...formulario, [campo]: valor };

    setFormulario(siguiente);
    revisarCampo(campo, valor, siguiente);
  };

  const validarVariantes = () => {
    if (formulario.variantes.length === 0) {
      setErroresVariantes({});
      setErrorTallasGeneral(
        tipoTallaActual === "ninguna"
          ? "Agrega al menos una variante."
          : "Agrega al menos una talla."
      );
      return false;
    }

    const nuevosErrores = {};
    const combinacionesVistas = new Set();

    formulario.variantes.forEach((variante) => {
      const talla = String(variante.talla || "").trim();
      const colorNormalizado = String(variante.color || "").trim().toLowerCase();
      const combinacion = `${talla.toUpperCase()}|${colorNormalizado}`;
      let errorTalla = "";

      if (tipoTallaActual !== "ninguna") {
        if (!talla) {
          errorTalla = "Selecciona una talla.";
        } else if (combinacionesVistas.has(combinacion)) {
          errorTalla = "Esta talla ya está agregada en ese color.";
        } else if (
          tipoTallaActual === "numerica" &&
          !esTallaNumerica(talla)
        ) {
          errorTalla =
            "Esta categoría usa tallas numéricas (por ejemplo 36 o 38.5).";
        } else if (
          tipoTallaActual === "letra" &&
          !esTallaDeLetra(talla)
        ) {
          errorTalla =
            "Esta categoría usa tallas de letra (XS, S, M, L, XL o XXL).";
        }

        if (talla) combinacionesVistas.add(combinacion);
      }

      let errorStock = "";
      if (!modoEdicion) {
        const stockTexto = String(
          variante.stock ?? ""
        ).trim();

        if (stockTexto === "") {
          errorStock = "Ingresa el stock.";
        } else if (!/^\d+$/.test(stockTexto)) {
          errorStock =
            "El stock debe ser un número entero mayor o igual a 0.";
        } else {
          const stock = Number(stockTexto);
          if (!Number.isInteger(stock) || stock < 0) {
            errorStock =
              "El stock debe ser un número entero mayor o igual a 0.";
          }
        }
      }

      if (errorTalla || errorStock) {
        nuevosErrores[variante.clave] = {
          talla: errorTalla,
          stock: errorStock
        };
      }
    });

    setErrorTallasGeneral("");
    setErroresVariantes(nuevosErrores);

    const primerError = formulario.variantes.find(
      (variante) => nuevosErrores[variante.clave]
    );

    if (primerError) {
      const error = nuevosErrores[primerError.clave];
      const campo = error.talla ? "talla" : "stock";

      window.setTimeout(() => {
        const elemento = document.getElementById(
          `campo-variante-${primerError.clave}-${campo}`
        );

        if (elemento) {
          elemento.scrollIntoView({
            block: "center",
            behavior: "smooth"
          });
          elemento.focus({ preventScroll: true });
        }
      }, 60);

      return false;
    }

    return true;
  };

  // =====================================================
  // GUARDAR PRODUCTO
  // =====================================================

  // true si otro producto de la lista ya usa el mismo nombre normalizado.
  // En edición se excluye el producto actual (mismo id_producto).
  const existeProductoConNombre = (nombre, idProductoExcluir = null) => {
    const clave = normalizarNombreProducto(nombre);
    if (!clave) return false;

    return productos.some(
      (producto) =>
        producto.id_producto !== idProductoExcluir &&
        normalizarNombreProducto(producto.nombre) === clave
    );
  };

  const construirPayload = () => {
    const coloresUnicos = [...new Map((formulario.variantes || []).map((v) => String(v.color || "").trim()).filter(Boolean)
      .map((color) => [normalizarClaveColor(color), color])).values()];
    const galeriasNormalizadas = new Map(Object.entries(formulario.imagenes_por_color || {})
      .map(([color, fotos]) => [normalizarClaveColor(color), normalizarFotosFormulario(fotos)]));
    const imagenes_por_color = Object.fromEntries(coloresUnicos.flatMap((color) => {
      const fotos = galeriasNormalizadas.get(normalizarClaveColor(color)) || [];
      return fotos.length ? [[color, fotos]] : [];
    }));
    const datos = {
      nombre: formulario.nombre.trim(),
      categoria: formulario.categoria,
      genero: formulario.genero,
      color: coloresUnicos[0] || formulario.color || "",
      colores: coloresUnicos,
      precio: Number(formulario.precio),
      estado: formulario.estado,
      imagen: formulario.imagenes[0] || "",
      imagenes: formulario.imagenes,
      imagenes_por_color
    };

    if (tipoTallaActual === "ninguna") {
      return {
        ...datos,
        variantes: (formulario.variantes || []).map((variante) => ({
          ...(variante.id_variante ? { id_variante: variante.id_variante } : {}),
          talla: "",
          color: String(variante.color || "").trim(),
          stock: Number(variante.stock)
        }))
      };
    }

    return {
      ...datos,
      variantes: (formulario.variantes || []).map((variante) => ({
        ...(variante.id_variante ? { id_variante: variante.id_variante } : {}),
        talla: String(variante.talla || "").trim(),
        color: String(variante.color || "").trim(),
        stock: Number(variante.stock)
      }))
    };
  };

  // MI VESTIDOR: después de guardar el producto, registra las prendas
  // aprobadas de sus colores. Nunca lanza ni deshace el guardado: un fallo se
  // informa con un aviso que no desaparece solo.
  const registrarVestidor = async (idProducto, payload) => {
    const resumen = await vestidor.registrarPendientes(idProducto, {
      nombreProducto: payload.nombre,
      colores: payload.colores
    });
    if (resumen?.tipo === "error") setAvisoVestidor(resumen.mensaje);
    return resumen;
  };

  const ejecutarGuardado = async () => {
    setGuardando(true);

    try {
      if (modoEdicion) {
        const payload = construirPayload();
        await actualizarProductoCompletoAdmin(
          formulario.idProducto,
          payload
        );
        const resumenVestidor = await registrarVestidor(formulario.idProducto, payload);

        const fallos = [];

        for (const idVariante of variantesEliminar) {
          try {
            await eliminarProductoAdmin(idVariante);
          } catch (error) {
            fallos.push(error);
          }
        }

        await recargarProductos();

        if (fallos.length > 0) {
          const error =
            fallos.find(
              (item) => item.status === 409
            ) || fallos[0];

          mostrarToast(
            error.message ||
              "No se pudieron eliminar algunas tallas",
            "error"
          );

          try {
            const datos = await obtenerProductoAdmin(
              formulario.idProducto
            );
            cargarProductoEnFormulario(datos);
          } catch {
            cerrarModal();
          }

          return;
        }

        mostrarToast(
          resumenVestidor?.tipo === "exito"
            ? `Producto actualizado con éxito. ${resumenVestidor.mensaje}`
            : "Producto actualizado con éxito"
        );
      } else {
        const payload = construirPayload();
        const creado = await crearProductoCompletoAdmin(
          payload
        );
        const resumenVestidor = creado?.id_producto
          ? await registrarVestidor(creado.id_producto, payload)
          : null;
        await recargarProductos();
        setBusqueda("");
        setPaginaActual(1);
        mostrarToast(
          resumenVestidor?.tipo === "exito"
            ? `Producto creado con éxito. ${resumenVestidor.mensaje}`
            : "Producto creado con éxito"
        );
      }

      cerrarModal();
    } catch (error) {
      mostrarToast(error.message, "error");
    } finally {
      setGuardando(false);
    }
  };

  const guardarProducto = async () => {
    if (!validarTodo(formulario)) {
      return;
    }

    if (!validarVariantes()) {
      return;
    }

    const cambioNombre =
      !modoEdicion ||
      normalizarNombreProducto(formulario.nombre) !==
        normalizarNombreProducto(nombreOriginal);

    if (
      cambioNombre &&
      existeProductoConNombre(
        formulario.nombre,
        modoEdicion ? formulario.idProducto : null
      )
    ) {
      mostrarToast("Ese producto ya existe", "error");
      return;
    }

    if (modoEdicion) {
      setConfirmarEdicion(true);
      return;
    }

    await ejecutarGuardado();
  };

  const confirmarEdicionProducto = async () => {
    setConfirmarEdicion(false);
    await ejecutarGuardado();
  };

  // =====================================================
  // CAMBIAR ESTADO
  // =====================================================

  const cambiarEstado = async (producto) => {
    const nuevoEstado =
      producto.estado === "Activo"
        ? "Inactivo"
        : "Activo";

    try {
      const fila = await cambiarEstadoProductoAdmin(
        producto.id,
        nuevoEstado
      );

      setProductos((actuales) =>
        actuales.map((item) =>
          item.id === fila.id ? fila : item
        )
      );

      // Si el detalle del producto está abierto,
      // también actualizamos el producto seleccionado.
      setProductoSeleccionado((actual) =>
        actual && actual.id === fila.id ? fila : actual
      );
    } catch (error) {
      mostrarToast(error.message, "error");
    }
  };

  // =====================================================
  // ELIMINAR PRODUCTO
  // =====================================================

  const eliminarProducto = (producto) => {
    setProductoEliminar(producto);
  };

  const confirmarEliminarProducto = async () => {
    try {
      await eliminarProductoAdmin(productoEliminar.id);

      setProductos((actuales) =>
        actuales.filter(
          (item) => item.id !== productoEliminar.id
        )
      );

      setProductoSeleccionado((actual) =>
        actual && actual.id === productoEliminar.id
          ? null
          : actual
      );

      setProductoEliminar(null);
      mostrarToast("Producto eliminado con éxito");
    } catch (error) {
      setProductoEliminar(null);
      mostrarToast(error.message, "error");
    }
  };

  // =====================================================
  // VER DETALLE
  // =====================================================

  const verDetalle = async (producto) => {
    if (!producto?.id_producto) {
      mostrarToast("No se pudo cargar el producto", "error");
      return;
    }

    try {
      const datos = await obtenerProductoAdmin(producto.id_producto);
      const stockTotal = (datos.variantes || []).reduce(
        (total, variante) => total + (Number(variante.stock) || 0),
        0
      );

      setProductoSeleccionado({
        ...datos,
        id: producto.id,
        stock: stockTotal
      });
      setMostrarDetalle(true);
    } catch (error) {
      mostrarToast(error.message, "error");
    }
  };

  // =====================================================
  // CERRAR MODAL
  // =====================================================

  const cerrarModal = () => {
    vestidor.reiniciar();
    setMostrarModal(false);
    setModoEdicion(false);
    setVariantesEliminar([]);
    setErroresVariantes({});
    setErrorTallasGeneral("");
    setPendienteCategoria(null);
    setConfirmarEdicion(false);
  };

  // =====================================================
  // CERRAR DETALLE
  // =====================================================

  const cerrarDetalle = () => {
    setMostrarDetalle(false);
    setProductoSeleccionado(null);
  };

  // =====================================================
  // RENDER
  // =====================================================

  return (
    <div className="productos-page">

      {/* =================================================
          ENCABEZADO
      ================================================= */}

      <div className="productos-header">

        <div className="productos-title">
          <h2>Productos</h2>

          <p>
            Gestiona el inventario y la información
            de los productos de la tienda.
          </p>
        </div>

        <div className="productos-actions">

          {/* BUSCADOR */}

          {puedeConsultar && (
            <div className="productos-search">
              <Search size={18} />

              <input
                type="text"
                placeholder="Buscar productos..."
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setPaginaActual(1);
                }}
              />
            </div>
          )}

          {/* AGREGAR */}

          {puedeCrear && (
            <button
              type="button"
              className="productos-add-button"
              onClick={abrirAgregar}
            >
              <Plus size={18} />
              Registrar producto
            </button>
          )}

        </div>
      </div>

      {/* =================================================
          ALERTA DE STOCK
      ================================================= */}

      {productos.some(
        (producto) =>
          producto.stock <= STOCK_MINIMO &&
          producto.estado === "Activo"
      ) && (
        <div className="productos-stock-alert">
          <AlertTriangle size={18} />

          <span>
            Hay productos con stock mínimo
            o por agotarse.
          </span>
        </div>
      )}

      {/* =================================================
          TABLA
      ================================================= */}

      <div className="productos-table-container">

        <table className="productos-table">

          <thead>
            <tr>
              <th>IMAGEN</th>
              <th>CÓDIGO</th>
              <th>NOMBRE</th>
              <th>PRECIO</th>
              <th>STOCK</th>
              <th>ESTADO</th>
              <th>ACCIONES</th>
            </tr>
          </thead>

          <tbody>

            {productosPaginados.map((producto) => (
              <tr key={producto.id}>

                <td>
                  <div className="producto-image-wrap">
                    {urlImagen(producto.imagen) ? (
                      <img
                        className="producto-image"
                        src={urlImagen(producto.imagen, { ancho: 200 })}
                        alt={producto.nombre}
                        loading="lazy"
                      />
                    ) : (
                      <div className="producto-image producto-image-empty"></div>
                    )}
                    {Array.isArray(producto.imagenes) && producto.imagenes.length > 1 && (
                      <span className="producto-image-count">+{producto.imagenes.length - 1}</span>
                    )}
                  </div>
                </td>

                <td>
                  <strong className="producto-id">
                    {producto.codigo || "—"}
                  </strong>
                </td>

                <td>
                  <span className="producto-nombre">
                    {producto.nombre}
                  </span>
                </td>

                <td>
                  <span className="producto-price">
                    {formatearPrecio(producto.precio)}
                  </span>
                </td>

                <td>
                  <span
                    className={
                      producto.stock <= STOCK_MINIMO
                        ? "producto-stock low"
                        : "producto-stock"
                    }
                  >
                    {producto.stock}
                  </span>
                </td>

                {/* =================================================
                    ESTADO — TOGGLE ACTIVO / INACTIVO
                ================================================= */}

                <td>
                  <div className="producto-estado-control">

                    {puedeCambiarEstado && (
                      <Tooltip texto={producto.estado === "Activo" ? "Desactivar producto" : "Activar producto"}>
                        <button
                          type="button"
                          className={
                            producto.estado === "Activo"
                              ? "estado-toggle activo"
                              : "estado-toggle inactivo"
                          }
                          onClick={() =>
                            cambiarEstado(producto)
                          }
                          aria-label={
                            producto.estado === "Activo"
                              ? "Desactivar producto"
                              : "Activar producto"
                          }
                        >
                          <span className="estado-toggle-circle"></span>
                        </button>
                      </Tooltip>
                    )}

                    <span
                      className={
                        producto.estado === "Activo"
                          ? "estado-label activo"
                          : "estado-label inactivo"
                      }
                    >
                      {producto.estado.toUpperCase()}
                    </span>

                  </div>
                </td>

                {/* ACCIONES */}

                <td>
                  <div className="producto-actions">

                    {puedeConsultar && (
                      <Tooltip texto="Ver producto">
                        <button
                          type="button"
                          onClick={() =>
                            verDetalle(producto)
                          }
                        >
                          <Eye size={18} />
                        </button>
                      </Tooltip>
                    )}

                    {puedeActualizar && (
                      <Tooltip texto="Actualizar producto">
                        <button
                          type="button"
                          disabled={cargandoProducto}
                          onClick={() =>
                            abrirEditar(producto)
                          }
                        >
                          <Pencil size={18} />
                        </button>
                      </Tooltip>
                    )}

                    {puedeEliminar && (
                      <Tooltip texto="Eliminar producto">
                        <button
                          type="button"
                          onClick={() =>
                            eliminarProducto(producto)
                          }
                        >
                          <Trash2 size={18} />
                        </button>
                      </Tooltip>
                    )}

                  </div>
                </td>

              </tr>
            ))}

            {productosFiltrados.length === 0 && (
              <tr>
                <td
                  colSpan="7"
                  className="productos-empty"
                >
                  Producto no encontrado en el sistema.
                </td>
              </tr>
            )}

          </tbody>

        </table>

        <Pagination
          currentPage={paginaActualVisible}
          totalPages={totalPaginas}
          onPageChange={setPaginaActual}
        />

      </div>

      {/* =================================================
          MODAL AGREGAR / EDITAR
      ================================================= */}

      {mostrarModal && (
        <div className="producto-modal-overlay">

          <div className="producto-modal producto-modal-form">

            <div className="producto-modal-header">

              <h3>
                {modoEdicion
                  ? "Editar Producto"
                  : "Registrar Producto"}
              </h3>

              <Tooltip texto="Cerrar">
                <button
                  type="button"
                  className="producto-modal-close"
                  onClick={cerrarModal}
                  disabled={guardando}
                >
                  <X size={21} />
                </button>
              </Tooltip>

            </div>

            <div className="producto-modal-body">

              <div className="producto-form-group producto-estado-group">
                <label>ESTADO</label>
                <div className="producto-estado-select-wrap">
                  <span
                    className={
                      formulario.estado === "Activo"
                        ? "producto-estado-dot activo"
                        : "producto-estado-dot inactivo"
                    }
                  />
                  <select
                    value={formulario.estado}
                    disabled={guardando}
                    onChange={(e) => cambiarCampo("estado", e.target.value)}
                  >
                    <option value="Activo">Activo</option>
                    <option value="Inactivo">Inactivo</option>
                  </select>
                </div>
              </div>

              <div className="producto-form-group">
                <label>NOMBRE DEL PRODUCTO *</label>
                <input
                  type="text"
                  id="campo-nombre"
                  placeholder="Nombre del producto"
                  maxLength={150}
                  value={formulario.nombre}
                  disabled={guardando}
                  className={`input ${errores.nombre ? "input-error" : ""}`}
                  onChange={(e) =>
                    cambiarCampo(
                      "nombre",
                      e.target.value.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ'\s0-9]/g, "")
                    )
                  }
                  onBlur={() => manejarBlur("nombre", formulario.nombre, formulario)}
                />
                {errores.nombre && <span className="error-text">{errores.nombre}</span>}
              </div>

              <div className="producto-form-row">
                <div className="producto-form-group">
                  <label>CATEGORÍA *</label>
                  <select
                    id="campo-categoria"
                    value={formulario.categoria}
                    disabled={guardando}
                    className={`input ${errores.categoria ? "input-error" : ""}`}
                    onChange={(e) => cambiarCampo("categoria", e.target.value)}
                    onBlur={() => manejarBlur("categoria", formulario.categoria, formulario)}
                  >
                    <option value="">Seleccionar categoría</option>
                    {categorias.map((categoria) => (
                      <option key={categoria.id} value={categoria.nombre}>
                        {categoria.nombre}
                      </option>
                    ))}
                  </select>
                  {errores.categoria && <span className="error-text">{errores.categoria}</span>}
                </div>

                <div className="producto-form-group">
                  <label>GÉNERO</label>
                  <select
                    value={formulario.genero}
                    disabled={guardando || Boolean(generoFijo(formulario.categoria))}
                    onChange={(e) => cambiarCampo("genero", e.target.value)}
                  >
                    <option value="">Seleccionar género</option>
                    {opcionesGenero
                      .filter(
                        (genero) =>
                          !generoFijo(formulario.categoria) ||
                          genero === generoFijo(formulario.categoria)
                      )
                      .map((genero) => (
                        <option key={genero} value={genero}>
                          {genero.charAt(0).toUpperCase() + genero.slice(1)}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="producto-form-row">
                <div className="producto-form-group">
                  <label>PRECIO DE VENTA (COP)</label>
                  <input
                    type="number"
                    id="campo-precio"
                    min="0"
                    value={formulario.precio}
                    disabled={guardando}
                    className={`input ${errores.precio ? "input-error" : ""}`}
                    onChange={(e) =>
                      cambiarCampo(
                        "precio",
                        e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1")
                      )
                    }
                    onBlur={() => manejarBlur("precio", formulario.precio, formulario)}
                  />
                  {errores.precio && <span className="error-text">{errores.precio}</span>}
                </div>
                <div className="producto-form-group" />
              </div>

              <div className="producto-fotos-sections">
                <AgregadorFotos
                  titulo="FOTOS DEL PRODUCTO"
                  color="general"
                  fotos={formulario.imagenes}
                  onChange={(fotos) => setFormulario((actual) => ({ ...actual, imagenes: fotos, imagen: fotos[0] || "" }))}
                  categoria={formulario.categoria}
                  producto={formulario.nombre}
                  disabled={guardando}
                  galleryKey="general"
                  onUploadingChange={informarSubidaFotos}
                />
                <div className="producto-fotos-por-color">
                  <h4>FOTOS POR COLOR</h4>
                  {coloresGaleriasRender.map((color) => {
                    const visible = coloresVariantesActuales.some((actual) => normalizarClaveColor(actual) === normalizarClaveColor(color));
                    return [
                      <AgregadorFotos
                        key={normalizarClaveColor(color)}
                        titulo={`Color: ${color}`}
                        color={color}
                        fotos={fotosPorColor(color)}
                        onChange={(fotos) => cambiarFotosPorColor(color, fotos)}
                        categoria={formulario.categoria}
                        producto={formulario.nombre}
                        disabled={guardando}
                        visible={visible}
                        galleryKey={`color:${normalizarClaveColor(color)}`}
                        onUploadingChange={informarSubidaFotos}
                        onArchivosSeleccionados={(archivos) => vestidor.analizar(color, archivos)}
                      />,
                      // MI VESTIDOR: estado de la prenda virtual de este color.
                      vestidor.compatible && visible ? (
                        <EstadoVestidorColor
                          key={`vestidor:${normalizarClaveColor(color)}`}
                          color={color}
                          estado={vestidor.estadoDe(color)}
                          onQuitar={vestidor.quitar}
                          disabled={guardando}
                        />
                      ) : null,
                    ];
                  })}
                  {coloresVariantesActuales.length === 0 && <p className="producto-fotos-empty">Agrega variantes con color para organizar fotos por color.</p>}
                </div>
              </div>
              <div className="producto-tallas-card">
                <button
                  type="button"
                  className="producto-tallas-toggle"
                  onClick={() => setSeccionTallasAbierta((v) => !v)}
                >
                  <span className="producto-tallas-icon"><Shirt size={16} /></span>
                  <span className="producto-tallas-heading">
                    <strong>Tallas y variantes</strong>
                    <span>Define las combinaciones de talla y color del producto</span>
                  </span>
                  <span className="producto-tallas-chevron">
                    {seccionTallasAbierta ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </span>
                </button>

                {seccionTallasAbierta && (
                  <div className="producto-tallas-content">
                    {formulario.variantes.map((variante) => {
                      const err = erroresVariantes[variante.clave] || {};
                      const colorObj = colores.find((c) => (typeof c === "string" ? c : c?.nombre) === variante.color);
                      const colorHex = typeof colorObj === "string" ? null : (colorObj?.hex || null);
                      return (
                        <div key={variante.clave}>
                          <div className="producto-talla-row">
                            <div className="producto-talla-control producto-talla-select-control">
                              <select
                                id={`campo-variante-${variante.clave}-talla`}
                                value={tipoTallaActual === "ninguna" ? "" : (variante.talla || "")}
                                disabled={guardando || tipoTallaActual === "ninguna"}
                                onChange={(e) => {
                                  const talla = e.target.value;
                                  setFormulario((actual) => ({
                                    ...actual,
                                    variantes: actual.variantes.map((v) =>
                                      v.clave === variante.clave ? { ...v, talla } : v
                                    ),
                                  }));
                                }}
                              >
                                <option value="">{tipoTallaActual === "ninguna" ? "Sin talla" : "Talla *"}</option>
                                {tipoTallaActual !== "ninguna" && tallasVisibles.map((t) => (
                                  <option key={t.nombre} value={t.nombre}>{t.nombre}</option>
                                ))}
                              </select>
                              {err.talla && <span className="error-text">{err.talla}</span>}
                            </div>

                            <div className="producto-talla-control producto-talla-color-control">
                              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                <span
                                  aria-hidden="true"
                                  style={{
                                    width: "18px",
                                    height: "18px",
                                    borderRadius: "999px",
                                    border: "1px solid #d1d5db",
                                    background: colorHex || "#f3f4f6",
                                    flex: "0 0 18px",
                                  }}
                                />
                                <select
                                  id={`campo-variante-${variante.clave}-color`}
                                  value={variante.color || ""}
                                  disabled={guardando}
                                  onChange={(e) => {
                                    const color = e.target.value;
                                    setFormulario((actual) => ({
                                      ...actual,
                                      variantes: actual.variantes.map((v) =>
                                        v.clave === variante.clave ? { ...v, color } : v
                                      ),
                                    }));
                                  }}
                                  style={{ flex: 1 }}
                                >
                                  <option value="">Color *</option>
                                  {colores.map((c) => {
                                    const nombre = typeof c === "string" ? c : c?.nombre;
                                    return <option key={nombre} value={nombre}>{nombre}</option>;
                                  })}
                                </select>
                              </div>
                              {err.color && <span className="error-text">{err.color}</span>}
                            </div>

                            <div className="producto-talla-control producto-talla-stock-control">
                              {modoEdicion ? (
                                <div
                                  className="producto-stock-readonly"
                                  aria-label="Stock"
                                >
                                  {Number.isInteger(Number(variante.stock)) && Number(variante.stock) >= 0
                                    ? Number(variante.stock)
                                    : 0}
                                </div>
                              ) : (
                                <input
                                  id={`campo-variante-${variante.clave}-stock`}
                                  type="number"
                                  min="0"
                                  step="1"
                                  inputMode="numeric"
                                  value={variante.stock ?? 0}
                                  disabled={guardando}
                                  className={err.stock ? "input-error" : ""}
                                  onChange={(e) => {
                                    const valor = e.target.value;
                                    setFormulario((actual) => ({
                                      ...actual,
                                      variantes: actual.variantes.map((v) =>
                                        v.clave === variante.clave ? { ...v, stock: valor } : v
                                      ),
                                    }));
                                    setErroresVariantes((actuales) => {
                                      if (!actuales[variante.clave]?.stock) return actuales;
                                      return {
                                        ...actuales,
                                        [variante.clave]: {
                                          ...actuales[variante.clave],
                                          stock: ""
                                        }
                                      };
                                    });
                                  }}
                                />
                              )}
                              {err.stock && <span className="error-text">{err.stock}</span>}
                            </div>

                            <Tooltip texto="Eliminar fila">
                              <button
                                type="button"
                                className="producto-talla-delete"
                                aria-label="Eliminar fila"
                                disabled={guardando}
                                onClick={() => {
                                  if (variante.id_variante != null) registrarVariantesEliminar([variante]);
                                  setFormulario((actual) => ({
                                    ...actual,
                                    variantes: actual.variantes.filter((v) => v.clave !== variante.clave),
                                  }));
                                }}
                              >
                                <Trash2 size={16} />
                              </button>
                            </Tooltip>
                          </div>
                        </div>
                      );
                    })}

                    {formulario.variantes.length === 0 && (
                      <p className="producto-tallas-empty">Agrega al menos una variante.</p>
                    )}

                    {errorTallasGeneral && <span className="error-text">{errorTallasGeneral}</span>}

                    <div className="producto-tallas-footer">
                      <button
                        type="button"
                        className="producto-add-talla"
                        disabled={guardando}
                        onClick={() => {
                          setFormulario((actual) => ({
                            ...actual,
                            variantes: [
                              ...actual.variantes,
                              {
                                clave: `nueva-${Date.now()}-${Math.random()}`,
                                id_variante: null,
                                talla: "",
                                color: "",
                                stock: 0,
                              },
                            ],
                          }));
                          setErrorTallasGeneral("");
                        }}
                      >
                        <Plus size={14} /> Agregar variante
                      </button>

                      <span className="producto-tallas-total">
                        Total: <strong>{totalUnidades} {totalUnidades === 1 ? "unidad" : "unidades"}</strong>
                      </span>
                    </div>
                  </div>
                )}
              </div>

            </div>



            <div className="producto-modal-footer">

              <button
                type="button"
                className="producto-cancel-button"
                onClick={cerrarModal}
                disabled={guardando || haySubidasFotosEnCurso}
              >
                Cancelar
              </button>

              <button
                type="button"
                className="producto-create-button"
                onClick={guardarProducto}
                disabled={guardando || haySubidasFotosEnCurso}
              >
                {guardando
                  ? "Guardando..."
                  : modoEdicion
                    ? "Guardar cambios"
                    : "Crear producto"}
              </button>

            </div>

          </div>

        </div>
      )}

      <ConfirmDialog
        abierto={pendienteCategoria !== null}
        titulo="Cambiar categoría"
        mensaje="Al cambiar la categoría se ajustarán las tallas y el stock que ya no apliquen. ¿Deseas continuar?"
        textoConfirmar="Cambiar categoría"
        textoCancelar="Cancelar"
        variante="info"
        onConfirmar={() => {
          aplicarCambioCategoria(pendienteCategoria);
          setPendienteCategoria(null);
        }}
        onCancelar={() => setPendienteCategoria(null)}
      />

      {/* =================================================
          MODAL DETALLE
      ================================================= */}

      {mostrarDetalle &&
        productoSeleccionado && (
          <DetalleModal
            titulo="Detalle del Producto"
            onCerrar={cerrarDetalle}
            pie={
              <>
                {/* Estado: mismo interruptor de siempre (si hay permiso) */}
                {puedeCambiarEstado && (
                  <Tooltip texto="Cambiar estado">
                    <button
                      type="button"
                      className={
                        productoSeleccionado.estado === "Activo"
                          ? "estado-toggle activo"
                          : "estado-toggle inactivo"
                      }
                      onClick={() => {
                        cambiarEstado(productoSeleccionado);
                      }}
                    >
                      <span className="estado-toggle-circle"></span>
                    </button>
                  </Tooltip>
                )}

                <span
                  className={
                    productoSeleccionado.estado === "Activo"
                      ? "detalle-modal-estado activo"
                      : "detalle-modal-estado inactivo"
                  }
                >
                  <span className="detalle-modal-estado-punto" aria-hidden="true" />
                  Estado: {productoSeleccionado.estado}
                </span>
              </>
            }
          >

            <div className="detalle-modal-top">

              <div className="detalle-modal-foto">
                {productoSeleccionado.imagen ? (
                  <img
                    src={urlImagen(productoSeleccionado.imagen, { ancho: 1000 })}
                    alt={productoSeleccionado.nombre}
                  />
                ) : (
                  <ImageOff size={40} strokeWidth={1.5} aria-hidden="true" />
                )}
              </div>

              <div className="detalle-modal-resumen">

                <h4 className="detalle-modal-nombre">
                  {productoSeleccionado.nombre}
                </h4>

                <span className="detalle-modal-codigo">
                  <Barcode size={15} aria-hidden="true" />
                  {productoSeleccionado.codigo || "—"}
                </span>

                <div className="detalle-modal-grid">

                  <div className="detalle-modal-dato">
                    <span className="detalle-modal-dato-icono">
                      <LayoutGrid size={17} aria-hidden="true" />
                    </span>
                    <div className="detalle-modal-dato-texto">
                      <span className="detalle-modal-dato-etiqueta">Categoría</span>
                      <span className="detalle-modal-dato-valor">
                        {productoSeleccionado.categoria || "—"}
                      </span>
                    </div>
                  </div>

                  <div className="detalle-modal-dato">
                    <span className="detalle-modal-dato-icono">
                      <Users size={17} aria-hidden="true" />
                    </span>
                    <div className="detalle-modal-dato-texto">
                      <span className="detalle-modal-dato-etiqueta">Género</span>
                      <span className="detalle-modal-dato-valor">
                        {productoSeleccionado.genero ||
                          generoFijo(productoSeleccionado.categoria) ||
                          "—"}
                      </span>
                    </div>
                  </div>

                </div>

              </div>

            </div>

            <section className="detalle-modal-seccion">

              <h4 className="detalle-modal-seccion-titulo">Variantes</h4>

              {Array.isArray(productoSeleccionado.variantes) && productoSeleccionado.variantes.length > 0 ? (
                <div className="detalle-modal-tabla-wrap">
                  <table className="detalle-modal-tabla">
                    <thead>
                      <tr>
                        <th>
                          <span className="detalle-modal-th">
                            <Ruler size={13} aria-hidden="true" /> TALLA
                          </span>
                        </th>
                        <th>
                          <span className="detalle-modal-th">
                            <Palette size={13} aria-hidden="true" /> COLOR
                          </span>
                        </th>
                        <th>
                          <span className="detalle-modal-th">
                            <Boxes size={13} aria-hidden="true" /> STOCK
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {productoSeleccionado.variantes.map((variante) => {
                        const colorObj = colores.find(
                          (c) => (typeof c === "string" ? c : c?.nombre) === variante.color
                        );
                        const colorHex =
                          typeof colorObj === "string" ? null : colorObj?.hex || null;
                        const hexNormal = String(colorHex || "").trim().toLowerCase();
                        const esClaro =
                          !colorHex ||
                          ["#fff", "#ffffff", "#fefefe", "#fafafa", "#f5f5f5"].includes(hexNormal) ||
                          /blanco/i.test(variante.color || "");
                        const stock = Number(variante.stock) || 0;

                        return (
                          <tr key={variante.id_variante ?? `${variante.talla || "sin-talla"}-${variante.color || "sin-color"}`}>
                            <td>{variante.talla || "—"}</td>
                            <td>
                              <span className="detalle-modal-color">
                                <span
                                  aria-hidden="true"
                                  className={`detalle-modal-color-punto${esClaro ? " claro" : ""}`}
                                  style={{ background: colorHex || "#f3f4f6" }}
                                />
                                <span>{variante.color || "—"}</span>
                              </span>
                            </td>
                            <td className={stock === 0 ? "detalle-modal-stock-cero" : undefined}>
                              {stock}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="detalle-modal-vacio">Sin variantes</div>
              )}

            </section>

            <div className="detalle-modal-grid">

              <div className="detalle-modal-dato grande detalle-modal-tarjeta--destacada">
                <span className="detalle-modal-dato-icono">
                  <Tag size={20} aria-hidden="true" />
                </span>
                <div className="detalle-modal-dato-texto">
                  <span className="detalle-modal-dato-etiqueta">Precio de venta</span>
                  <span className="detalle-modal-dato-valor">
                    {formatearPrecio(productoSeleccionado.precio)}
                  </span>
                </div>
              </div>

              <div className="detalle-modal-dato grande detalle-modal-tarjeta--destacada">
                <span className="detalle-modal-dato-icono">
                  <Package size={20} aria-hidden="true" />
                </span>
                <div className="detalle-modal-dato-texto">
                  <span className="detalle-modal-dato-etiqueta">Stock disponible</span>
                  <span className="detalle-modal-dato-valor">
                    {productoSeleccionado.stock}
                    {productoSeleccionado.stock <= STOCK_MINIMO && (
                      <span className="detalle-modal-aviso">Stock mínimo</span>
                    )}
                  </span>
                </div>
              </div>

            </div>

          </DetalleModal>
        )}

        {productoEliminar && (
          <ConfirmDialog
            abierto={productoEliminar !== null}
            titulo="Eliminar producto"
            mensaje={
              <>¿Deseas eliminar el producto "
                <strong>{productoEliminar.nombre}</strong>"?
                Esta acción no se puede deshacer.</>
            }
            textoConfirmar="Eliminar"
            textoCancelar="Cancelar"
            variante="peligro"
            onConfirmar={confirmarEliminarProducto}
            onCancelar={() =>
              setProductoEliminar(null)
            }
          />
        )}

        <Toast toast={toast} />

        <ConfirmDialog
          abierto={Boolean(avisoVestidor)}
          titulo="MI VESTIDOR"
          mensaje={avisoVestidor}
          textoConfirmar="Entendido"
          textoCancelar="Cerrar"
          variante="info"
          onConfirmar={() => setAvisoVestidor("")}
          onCancelar={() => setAvisoVestidor("")}
        />

        <ConfirmDialog
          abierto={confirmarEdicion}
          titulo="Confirmar cambios"
          mensaje={
            <>¿Deseas guardar los cambios realizados en el producto "
              <strong>{formulario.nombre.trim()}</strong>"?</>
          }
          textoConfirmar="Guardar cambios"
          textoCancelar="Cancelar"
          variante="info"
          onConfirmar={confirmarEdicionProducto}
          onCancelar={() => setConfirmarEdicion(false)}
        />

    </div>
  );
}
