import { useState, useEffect, useRef, useCallback } from "react";

import {
  Plus,
  Search,
  Eye,
  Pencil,
  ChevronRight,
  Loader2,
  X,
  Hash,
  BadgeCheck,
  ShoppingBag,
  User,
  UserCheck,
  MapPin,
  Phone,
  Truck,
  Wallet,
  CalendarClock,
  CalendarCheck,
  ChevronDown,
  HandCoins
} from "lucide-react";

import "./Domicilios.css";

import Pagination from "../components/Pagination";
import ConfirmDialog from "../shared/ConfirmDialog";
import DetalleModal, {
  DetalleColor,
  DetalleDato,
  DetalleEstado,
  DetalleMiniatura,
  DetalleSeccion
} from "../shared/DetalleModal";
import Toast from "../components/Toast";
import useToast from "../hooks/useToast";
import useValidacionFormulario from "../../../shared/hooks/useValidacionFormulario";
import { tienePermiso } from "../utils/permisos";
import { tallaVisible } from "../../../shared/utils/catalogo";
import {
  obtenerDomicilios,
  obtenerDomicilio,
  actualizarDomicilio,
  cambiarEstadoDomicilio,
  crearDomicilio,
  definirCostoEnvioDomicilio,
  obtenerPedidosTodos
} from "../../../shared/services/api";
import Tooltip from "../../../shared/components/tooltip/Tooltip";
import RegistrarPagoEntregaModal from "./RegistrarPagoEntregaModal";
import DesgloseTotales from "../../../shared/components/totales/DesgloseTotales";
import { calcularTotales } from "../../../shared/utils/totales";
import { puedeAvanzarEstado } from "../../../shared/utils/reglaComprobantePedido";

const REGISTROS_POR_PAGINA = 6;

// Avance en orden estricto (sin retrocesos ni saltos): la flecha junto a la
// píldora aplica directamente el siguiente estado y el backend rechaza con
// 409 cualquier otra transición (Pendiente -> En camino -> Entregado).
const SIGUIENTE_ESTADO = {
  "Pendiente": "En camino",
  "En camino": "Entregado"
};

const ESTADO_CERRADO = (estado) =>
  estado === "Entregado" || estado === "Cancelado";

const claseEstado = (estado) => {

  switch (estado) {

    case "Entregado":
      return "entregado";

    case "En camino":
      return "camino";

    case "Cancelado":
      return "cancelado";

    default:
      return "pendiente";

  }

};

// El backend entrega el id numérico; con el prefijo se ve igual que el
// código DOM-00001 que llega en la fila del domicilio.
const formatoPedido = (id) => {
  const digitos = String(id ?? "").replace(/\D/g, "");

  if (!digitos) {
    return "";
  }

  return `PED-${digitos.padStart(5, "0")}`;
};

// Convierte la fila del backend a la forma que usa esta pantalla.
const mapearDomicilio = (domicilio) => ({
  id: domicilio.id,
  codigo:
    domicilio.codigo ||
    `DOM-${String(domicilio.id ?? "").padStart(5, "0")}`,
  idPedido: domicilio.id_pedido,
  pedido: formatoPedido(domicilio.id_pedido),
  estadoPedido: domicilio.estado_pedido || "",
  metodoEnvio: domicilio.metodo_envio || "",
  cliente: domicilio.cliente || "",
  destinatario: domicilio.destinatario || "",
  telefono: domicilio.telefono || "",
  direccion: domicilio.direccion || "",
  barrio: domicilio.barrio || "",
  municipio: domicilio.municipio || "",
  departamento: domicilio.departamento || "",
  responsable: domicilio.responsable || "",
  costoEnvio:
    domicilio.costo_envio === null ||
    domicilio.costo_envio === undefined
      ? null
      : Number(domicilio.costo_envio) || 0,
  costoEnvioPendiente: Boolean(domicilio.costo_envio_pendiente),
  totalPedido: Number(domicilio.total_pedido) || 0,
  subtotal: Number(domicilio.subtotal) || 0,
  valorIva: Number(domicilio.valor_iva) || 0,
  ivaPorcentaje: Number(domicilio.iva_porcentaje) || 0,
  totalAbonado: Number(domicilio.total_abonado) || 0,
  saldoPendiente: Number(domicilio.saldo_pendiente) || 0,
  metodoPago: domicilio.metodo_pago || "",
  estadoPago: domicilio.estado_pago || "",
  // Regla del comprobante aprobado (misma que el backend): si el pedido
  // sigue "Registrado" sin comprobante aprobado, no se puede despachar.
  reglaComprobante: puedeAvanzarEstado(
    {
      estado: domicilio.estado_pedido,
      estado_pago: domicilio.estado_pago,
      metodo_pago: domicilio.metodo_pago,
    },
    domicilio.estados_comprobante || []
  ),
  fechaProgramada: domicilio.fecha_programada || "",
  fechaEntrega: domicilio.fecha_entrega || "",
  observaciones: domicilio.observaciones || "",
  estado: domicilio.estado || "Pendiente",
  fechaPedido: domicilio.fecha_pedido || "",
  productos: (domicilio.items || []).map((item) => ({
    nombre: item.nombre,
    cantidad: Number(item.cantidad) || 0,
    talla: tallaVisible(item.talla),
    color: item.color || "",
    precio: Number(item.precio_unitario) || 0
  }))
});

// Reglas compartidas por ambos modos del modal. El modo viaja dentro del
// formulario para que una sola definición estable sirva para
// "registrar" (pedido, método y dirección) y "editar"
// (responsable, fecha y observaciones).
const REGLAS_DOMICILIO = {
  idPedido: (valor, formulario) => {
    if (formulario.modo !== "registrar") return "";
    return String(valor || "").trim()
      ? ""
      : "Selecciona un pedido.";
  },
  metodoEnvio: (valor, formulario) => {
    if (formulario.modo !== "registrar") return "";
    return String(valor || "").trim()
      ? ""
      : "Selecciona el método de envío.";
  },
  direccion: (valor, formulario) => {
    if (formulario.modo !== "registrar") return "";
    if (formulario.metodoEnvio === "Recoger en tienda") return "";
    return String(valor || "").trim()
      ? ""
      : "Este campo es obligatorio.";
  },
  responsable: (valor, formulario) => {
    if (formulario.modo !== "editar") return "";
    const responsable = String(valor || "").trim();
    if (!responsable) return "Este campo es obligatorio.";
    if (responsable.length > 20) {
      return "El nombre del responsable no puede superar los 20 caracteres.";
    }
    return "";
  },
  fechaProgramada: (valor, formulario) => {
    if (formulario.modo !== "editar") return "";
    const fecha = String(valor || "").trim();
    if (!fecha) return "Este campo es obligatorio.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha))) {
      return "La fecha programada no es válida.";
    }
    return "";
  },
  observaciones: (valor, formulario) => {
    if (formulario.modo !== "editar") return "";
    return String(valor || "").length > 500
      ? "Las observaciones no pueden superar los 500 caracteres."
      : "";
  },
  costoEnvio: (valor, formulario) => {
    if (formulario.modo !== "editar") return "";
    const crudo = String(valor ?? "").trim();
    if (crudo === "") return "";
    const costo = Number(crudo);
    if (!Number.isFinite(costo) || costo < 0 || costo > 999999999) {
      return "El costo de envío debe ser un monto entre 0 y 999999999.";
    }
    return "";
  }
};

// Campos del backend (snake_case) equivalentes en el formulario para
// mostrar el error 400 bajo el input correcto.
const CAMPO_BACKEND = {
  id_pedido: "idPedido",
  metodo_envio: "metodoEnvio",
  direccion: "direccion",
  responsable: "responsable",
  fecha_programada: "fechaProgramada",
  observaciones: "observaciones",
  costo: "costoEnvio"
};

const METODOS_ENVIO = [
  "Domicilio",
  "Recoger en tienda",
  "Transportadora"
];


export default function Domicilios({ user }) {

  // =====================================================
  // PERMISOS (los botones sin permiso se ocultan)
  // =====================================================

  const puedeCrear = tienePermiso(user, "Domicilios", "Crear");
  const puedeActualizar = tienePermiso(user, "Domicilios", "Actualizar");
  const puedeCambiarEstado = tienePermiso(user, "Domicilios", "Cambiar estado");
  const puedeConsultar = tienePermiso(user, "Domicilios", "Consultar");
  // Cobro al entregar: quien registra abonos o quien puede marcar
  // "Entregado" (el backend exige lo mismo en /pagos-entrega).
  const puedeRegistrarPago =
    tienePermiso(user, "Abonos", "Crear") || puedeCambiarEstado;

  // =====================================================
  // LISTA DE DOMICILIOS (GET /api/domicilios)
  // =====================================================

  const [domicilios, setDomicilios] = useState([]);

  const [cargando, setCargando] = useState(true);

  const [errorLista, setErrorLista] = useState("");

  const [totalPaginas, setTotalPaginas] = useState(1);

  const [busqueda, setBusqueda] = useState("");

  const [paginaActual, setPaginaActual] = useState(1);

  const { toast, mostrarToast } = useToast();

  const cargarDomicilios = useCallback(async (pagina, texto) => {

    setCargando(true);
    setErrorLista("");

    try {

      const respuesta = await obtenerDomicilios({
        q: texto,
        pagina,
        porPagina: REGISTROS_POR_PAGINA
      });

      setDomicilios((respuesta?.domicilios || []).map(mapearDomicilio));
      setTotalPaginas(respuesta?.totalPaginas || 1);

    } catch (error) {

      setErrorLista(
        error?.message || "No se pudieron cargar los domicilios"
      );

    } finally {

      setCargando(false);

    }

  }, []);

  // Única fuente de carga: al montar (retardo 0) y con cada cambio del
  // buscador con retardo de 300 ms para no pedir por cada tecla. Las
  // páginas se cambian desde los controles, sin pasar por aquí.
  const primerMontajeRef = useRef(true);

  useEffect(() => {

    const retardo = primerMontajeRef.current
      ? 0
      : 300;

    primerMontajeRef.current = false;

    const temporizador = setTimeout(() => {
      setPaginaActual(1);
      cargarDomicilios(1, busqueda.trim());
    }, retardo);

    return () => clearTimeout(temporizador);

  }, [busqueda, cargarDomicilios]);

  const cambiarPagina = (pagina) => {
    setPaginaActual(pagina);
    cargarDomicilios(pagina, busqueda.trim());
  };

  const refrescarLista = () => {
    setBusqueda("");
    setPaginaActual(1);
    cargarDomicilios(1, "");
  };

  // =====================================================
  // REGISTRAR PAGO AL ENTREGAR (pago dividido)
  // =====================================================

  const [pagoEntrega, setPagoEntrega] = useState(null);

  // Motivo por el que no se puede cobrar (o "" si se puede). Mismas
  // reglas que valida el backend en POST /api/pedidos/:id/pagos-entrega.
  const motivoSinPago = (domicilio) => {
    if (domicilio.estado === "Cancelado" || domicilio.estadoPedido === "Cancelado") {
      return "El pedido está cancelado";
    }
    if (!String(domicilio.metodoPago || "").startsWith("Contra entrega")) {
      return "Solo aplica a pedidos contra entrega";
    }
    return "";
  };

  const alRegistrarPago = async (_respuesta, resumen) => {
    const domicilio = pagoEntrega;
    setPagoEntrega(null);
    mostrarToast(resumen);

    // Refresca solo la fila (saldo y abonado nuevos) sin recargar la página.
    try {
      const actualizado = await obtenerDomicilio(domicilio.id);
      actualizarDomicilioEnLista(actualizado);
    } catch {
      cargarDomicilios(paginaActual, busqueda.trim());
    }
  };

  const actualizarDomicilioEnLista = (respuesta) => {
    const mapeado = mapearDomicilio(
      respuesta?.domicilio ? respuesta.domicilio : respuesta
    );

    setDomicilios((prev) =>
      prev.map((item) =>
        item.id === mapeado.id ? mapeado : item
      )
    );

    // El detalle abierto debe reflejar los datos nuevos.
    setDomicilioSeleccionado((prev) =>
      prev && prev.id === mapeado.id ? mapeado : prev
    );
  };

  // =====================================================
  // ESTADOS DE LOS MODALES
  // =====================================================

  const [mostrarModal, setMostrarModal] =
    useState(false);

  const [mostrarDetalle, setMostrarDetalle] =
    useState(false);

  const [modoEdicion, setModoEdicion] =
    useState(false);

  const [domicilioSeleccionado, setDomicilioSeleccionado] =
    useState(null);

  const [detalleEnProceso, setDetalleEnProceso] = useState(false);

  const [detalleError, setDetalleError] = useState("");

  const [confirmarEdicion, setConfirmarEdicion] =
    useState(false);

  const [guardando, setGuardando] = useState(false);

  const [creando, setCreando] = useState(false);

  const [estadoEnProcesoId, setEstadoEnProcesoId] = useState(null);


  // =====================================================
  // FORMULARIO
  // =====================================================

  const formularioVacio = {
    modo: "registrar",
    id: null,
    idPedido: "",
    pedidoSeleccionado: null,
    metodoEnvio: "Domicilio",
    direccion: "",
    responsable: "",
    fechaProgramada: "",
    observaciones: "",
    costoEnvio: "",
    costoEnvioPendiente: false,
    totalPedido: 0
  };

  const [formulario, setFormulario] = useState(formularioVacio);

  const {
    errores,
    setErrores,
    manejarBlur,
    revisarCampo,
    validarTodo,
    limpiarValidacion,
  } = useValidacionFormulario(REGLAS_DOMICILIO);

  const cambiarCampo = (campo, valor) => {

    const siguiente = {
      ...formulario,
      [campo]: valor
    };

    setFormulario(siguiente);

    // Si el campo ya fue tocado, su error se recalcula al instante.
    revisarCampo(campo, valor, siguiente);
    revisarCampo("direccion", siguiente.direccion, siguiente);

  };


  // =====================================================
  // FORMATEAR PRECIO
  // =====================================================

  const formatearPrecio = (valor) => {

    return new Intl.NumberFormat(
      "es-CO",
      {
        style: "currency",
        currency: "COP",
        maximumFractionDigits: 0
      }
    ).format(valor);

  };


  // =====================================================
  // FORMATEAR FECHA
  // =====================================================

  const formatearFecha = (fecha) => {

    if (!fecha) return "";

    const partes = fecha.split("-");

    if (partes.length !== 3) {
      return fecha;
    }

    return `${partes[2]}/${partes[1]}/${partes[0]}`;

  };

  const mensajeErrorApi = (error, respaldo) =>
    error?.message || respaldo;


  // =====================================================
  // VER DETALLE (GET /api/domicilios/:id)
  // =====================================================

  const verDetalle = async (domicilio) => {

    setDomicilioSeleccionado(domicilio);
    setDetalleError("");
    setDetalleEnProceso(true);
    setMostrarDetalle(true);

    try {

      const detalle = await obtenerDomicilio(domicilio.id);

      setDomicilioSeleccionado(mapearDomicilio(detalle));

    } catch (error) {

      setDetalleError(
        mensajeErrorApi(error, "No se pudo cargar el detalle del domicilio")
      );

    } finally {

      setDetalleEnProceso(false);

    }

  };


  const cerrarDetalle = () => {

    setMostrarDetalle(false);

    setDomicilioSeleccionado(null);

    setDetalleError("");

    setDetalleEnProceso(false);

  };


  // =====================================================
  // ABRIR EDITAR (responsable, fecha y observaciones)
  // =====================================================

  const abrirEditar = (domicilio) => {

    if (ESTADO_CERRADO(domicilio.estado)) {
      mostrarToast(
        `Un domicilio en estado "${domicilio.estado}" no se puede modificar.`,
        "error"
      );
      return;
    }

    setFormulario({
      modo: "editar",
      id: domicilio.id,
      codigo: domicilio.codigo,
      pedido: domicilio.pedido,
      cliente: domicilio.cliente,
      responsable: domicilio.responsable,
      fechaProgramada: domicilio.fechaProgramada || "",
      observaciones: domicilio.observaciones,
      costoEnvio: "",
      costoEnvioPendiente: domicilio.costoEnvioPendiente,
      costoEnvioActual: domicilio.costoEnvio,
      totalPedido: domicilio.totalPedido,
      subtotal: domicilio.subtotal,
      valorIva: domicilio.valorIva
    });

    limpiarValidacion();

    setModoEdicion(true);

    setMostrarModal(true);

  };


  // =====================================================
  // REGISTRAR DOMICILIO (POST /api/domicilios)
  // =====================================================

  const [pedidosDisponibles, setPedidosDisponibles] = useState([]);

  const [cargandoPedidos, setCargandoPedidos] = useState(false);

  const [errorPedidos, setErrorPedidos] = useState("");

  const abrirRegistrar = () => {

    setFormulario(formularioVacio);

    limpiarValidacion();

    setModoEdicion(false);

    setMostrarModal(true);

    setPedidosDisponibles([]);
    setErrorPedidos("");
    setCargandoPedidos(true);

    obtenerPedidosTodos()
      .then((respuesta) => {
        // Solo pedidos que aún NO tienen domicilio: cuando existe una
        // fila en domicilio, `metodo_envio` del listado viene cargado.
        const disponibles = (respuesta || [])
          .filter((pedido) => !pedido.metodo_envio)
          .map((pedido) => ({
            id: pedido.id,
            pedido: formatoPedido(pedido.id),
            cliente: pedido.cliente || "",
            telefono: pedido.telefono || "",
            estado: pedido.estado || "",
            fecha: pedido.fecha || "",
            total: Number(pedido.total) || 0
          }));
        setPedidosDisponibles(disponibles);
        setErrorPedidos("");
      })
      .catch((error) => {
        setErrorPedidos(
          mensajeErrorApi(error, "No se pudieron cargar los pedidos")
        );
      })
      .finally(() => {
        setCargandoPedidos(false);
      });

  };

  const seleccionarPedido = (idPedido) => {

    const pedido =
      pedidosDisponibles.find(
        (item) => String(item.id) === String(idPedido)
      );

    const siguiente = {
      ...formulario,
      idPedido,
      pedidoSeleccionado: pedido || null
    };

    setFormulario(siguiente);

    ["idPedido"].forEach((campo) =>
      revisarCampo(campo, siguiente[campo], siguiente)
    );

  };


  // =====================================================
  // CAMBIAR CAMPOS DEL MODAL DE REGISTRO
  // =====================================================

  const cambiarCampoRegistrar = (campo, valor) => {

    const siguiente = {
      ...formulario,
      [campo]: valor
    };

    setFormulario(siguiente);

    revisarCampo(campo, valor, siguiente);
    revisarCampo("direccion", siguiente.direccion, siguiente);

  };


  // =====================================================
  // GUARDAR
  // =====================================================

  const guardarDomicilio = () => {

    // Valida todo el formulario y, si hay errores,
    // enfoca el primer campo inválido.
    if (!validarTodo(formulario)) {
      return;
    }

    if (modoEdicion) {
      setConfirmarEdicion(true);
      return;
    }

    registrarDomicilio();

  };

  const registrarDomicilio = async () => {

    setCreando(true);

    const cuerpo = {
      id_pedido: formulario.idPedido,
      metodo_envio: formulario.metodoEnvio
    };

    if (formulario.metodoEnvio !== "Recoger en tienda") {
      cuerpo.direccion = formulario.direccion.trim();
    }

    try {

      const creado = await crearDomicilio(cuerpo);

      setMostrarModal(false);

      refrescarLista();

      mostrarToast(
        `Domicilio registrado para el pedido ${formatoPedido(creado?.id_pedido || formulario.idPedido)}`
      );

    } catch (error) {

      // 400 con `campo`: se muestra bajo el input correspondiente.
      const campo = CAMPO_BACKEND[error?.campo];

      if (campo) {
        setErrores({ [campo]: error.message });
      }

      mostrarToast(
        mensajeErrorApi(error, "No se pudo registrar el domicilio"),
        "error"
      );

    } finally {

      setCreando(false);

    }

  };

  const confirmarEdicionDomicilio = () => {
    setConfirmarEdicion(false);
    ejecutarGuardarEdicion();
  };

  const ejecutarGuardarEdicion = async () => {

    setGuardando(true);

    // Requiere el campo de costo solo si el usuario escribió algo.
    if (formulario.costoEnvioPendiente && formulario.costoEnvio !== "") {
      if (!validarTodo(formulario)) {
        setGuardando(false);
        return;
      }
    }

    try {

      let respuesta = await actualizarDomicilio(
        formulario.id,
        {
          responsable: formulario.responsable.trim(),
          fecha_programada: formulario.fechaProgramada,
          observaciones: formulario.observaciones.trim()
        }
      );

      // El costo de envío pendiente se define en una llamada aparte
      // (PATCH /:id/costo-envio), que recalcula el total del pedido.
      const defineCosto =
        formulario.costoEnvioPendiente &&
        String(formulario.costoEnvio).trim() !== "";

      if (defineCosto) {
        respuesta = await definirCostoEnvioDomicilio(
          formulario.id,
          Number(formulario.costoEnvio)
        );
      }

      actualizarDomicilioEnLista(respuesta);

      setMostrarModal(false);

      mostrarToast(
        defineCosto
          ? `Domicilio actualizado y costo de envío definido. El total del pedido es ${formatearPrecio(respuesta?.pedido?.total ?? 0)}.`
          : "Domicilio actualizado con éxito"
      );

    } catch (error) {

      // 400 con `campo` y 409 ("ya definido", menor a lo abonado, etc.) caen
      // en el toast; 401 y 500 reservan su mensaje genérico.
      const campo = CAMPO_BACKEND[error?.campo];

      if (campo) {
        setErrores({ [campo]: error.message });
      }

      mostrarToast(
        mensajeErrorApi(error, "No se pudo actualizar el domicilio"),
        "error"
      );

    } finally {

      setGuardando(false);

    }

  };

  const cerrarModal = () => {

    setMostrarModal(false);

    setModoEdicion(false);

  };


  // =====================================================
  // CAMBIAR ESTADO (PATCH /:id/estado)
  // Un solo control: la flecha junto a la píldora aplica
  // directamente el siguiente estado.
  // =====================================================

  const avanzarEstado = async (domicilio) => {

    const destino = SIGUIENTE_ESTADO[domicilio.estado];

    if (!destino) return;

    // Pasar a "En camino" exige responsable (ya registrado o al enviarlo).
    if (destino === "En camino" && !domicilio.responsable) {
      mostrarToast(
        "El domicilio necesita un responsable para pasar a En camino. Edítalo y asígnalo.",
        "error"
      );
      return;
    }

    setEstadoEnProcesoId(domicilio.id);

    try {

      const actualizado = await cambiarEstadoDomicilio(
        domicilio.id,
        destino
      );

      actualizarDomicilioEnLista(actualizado);

      mostrarToast(
        destino === "Entregado"
          ? "Domicilio entregado. El pedido quedó Entregado."
          : "Domicilio en camino. El pedido quedó Despachado."
      );

    } catch (error) {

      // 403 (sin permiso), 409 (salto/retroceso o sin responsable) y
      // 400 llegan con el mensaje exacto del backend.
      mostrarToast(
        mensajeErrorApi(error, "No se pudo cambiar el estado del domicilio"),
        "error"
      );

    } finally {

      setEstadoEnProcesoId(null);

    }

  };


  // =====================================================
  // RENDER
  // =====================================================

  return (

    <div className="domicilios-page">


      {/* =================================================
          ENCABEZADO
      ================================================= */}

      <div className="domicilios-header">

        <div className="domicilios-title">

          <h2>
            Domicilios
          </h2>

          <p>
            Gestiona y controla las entregas a domicilio.
          </p>

        </div>


        <div className="domicilios-actions">


          {/* BUSCADOR */}

          {puedeConsultar && (
            <div className="domicilios-search">

              <Search size={18} />

              <input
                type="text"
                placeholder="Buscar por código, pedido, cliente o dirección..."
                value={busqueda}
                onChange={(e) =>
                  setBusqueda(
                    e.target.value
                  )
                }
              />

            </div>
          )}


          {/* REGISTRAR */}

          {puedeCrear && (
            <button
              type="button"
              className="domicilios-add-button"
              onClick={abrirRegistrar}
            >

              <Plus size={18} />

              Registrar domicilio

            </button>
          )}

        </div>

      </div>


      {/* =================================================
          TABLA
      ================================================= */}

      <div className="domicilios-table-container">

        <table className="domicilios-table">

          <thead>

            <tr>

              <th>
                CÓDIGO
              </th>

              <th>
                PEDIDO
              </th>

              <th>
                CLIENTE
              </th>

              <th>
                DIRECCIÓN
              </th>

              <th>
                TELÉFONO
              </th>

              <th>
                RESPONSABLE
              </th>

              <th>
                COSTO DE ENVÍO
              </th>

              <th>
                FECHA
              </th>

              <th>
                ESTADO
              </th>

              <th>
                ACCIONES
              </th>

            </tr>

          </thead>


          <tbody>

            {domicilios.map(
              (domicilio) => {

                const siguienteEstado =
                  SIGUIENTE_ESTADO[domicilio.estado];

                const cerrado =
                  ESTADO_CERRADO(domicilio.estado);

                // Pedido "Registrado" sin comprobante aprobado: el
                // domicilio no puede avanzar (el backend responde 409).
                const sinComprobante =
                  siguienteEstado === "En camino" &&
                  domicilio.reglaComprobante &&
                  !domicilio.reglaComprobante.permitido;

                const textoSinComprobante =
                  domicilio.reglaComprobante?.hayPendiente
                    ? "Aprueba primero el comprobante de pago. Hay un comprobante pendiente de revisión."
                    : "Aprueba primero el comprobante de pago";

                return (

                  <tr
                    key={domicilio.id}
                  >

                    <td>

                      <strong className="domicilio-id">
                        {domicilio.codigo}
                      </strong>

                    </td>


                    <td>

                      <span className="domicilio-id-relacion">
                        {domicilio.pedido}
                      </span>

                    </td>


                    <td>

                      <Tooltip texto={domicilio.cliente} soloSiRecortado>
                        <span className="domicilio-cliente">
                          {domicilio.cliente}
                        </span>
                      </Tooltip>

                    </td>


                    <td>

                      <div className="domicilio-entrega">
                        <Tooltip texto={domicilio.direccion} soloSiRecortado>
                          <span
                            className="domicilio-direccion"
                          >
                            {domicilio.direccion || "—"}
                          </span>
                        </Tooltip>

                        <Tooltip texto={[domicilio.barrio, domicilio.municipio].filter(Boolean).join(" — ")} soloSiRecortado>
                          <span
                            className="domicilio-ciudad"
                          >
                            {[
                              domicilio.barrio,
                              domicilio.municipio
                            ].filter(Boolean).join(" — ") || "—"}
                          </span>
                        </Tooltip>
                      </div>

                    </td>


                    <td>

                      <span className="domicilio-telefono">
                        {domicilio.telefono || "—"}
                      </span>

                    </td>


                    <td>

                      <span className="domicilio-responsable">
                        {domicilio.responsable || "Sin asignar"}
                      </span>

                    </td>


                    <td>

                      {domicilio.costoEnvioPendiente ? (

                        <span className="domicilio-costo-pendiente">
                          Por definir
                        </span>

                      ) : (

                        <span className="domicilio-costo">
                          {formatearPrecio(domicilio.costoEnvio)}
                        </span>

                      )}

                    </td>


                    <td>

                      <span className="domicilio-fecha">
                        {formatearFecha(domicilio.fechaProgramada) || "—"}
                      </span>

                    </td>


                    <td>

                      <div className="domicilio-estado-cell">

                        <span
                          className={`domicilio-estado ${claseEstado(domicilio.estado)}`}
                        >

                          {domicilio.estado}

                        </span>

                        {puedeCambiarEstado && siguienteEstado && (

                          <Tooltip texto={sinComprobante ? textoSinComprobante : siguienteEstado === "En camino" && !domicilio.responsable ? "Asigna un responsable con el lápiz primero" : `Cambiar a ${siguienteEstado}`}>
                            <button
                              type="button"
                              className="domicilio-estado-toggle"
                              disabled={
                                estadoEnProcesoId === domicilio.id ||
                                sinComprobante ||
                                (siguienteEstado === "En camino" &&
                                  !domicilio.responsable)
                              }
                              onClick={() =>
                                avanzarEstado(domicilio)
                              }
                            >

                              {estadoEnProcesoId === domicilio.id ? (
                                <Loader2
                                  size={14}
                                  className="domicilio-spinner"
                                />
                              ) : (
                                <ChevronRight size={16} />
                              )}

                            </button>
                          </Tooltip>

                        )}

                      </div>

                    </td>


                    <td>

                      <div className="domicilio-actions">


                        {puedeConsultar && (
                          <Tooltip texto="Ver detalle">
                            <button
                              type="button"
                              onClick={() =>
                                verDetalle(
                                  domicilio
                                )
                              }
                            >

                              <Eye size={18} />

                            </button>
                          </Tooltip>
                        )}


                        {puedeActualizar && (
                          <Tooltip texto={cerrado ? "No se puede modificar" : "Editar entrega"}>
                            <button
                              type="button"
                              className={
                                cerrado
                                  ? "disabled"
                                  : ""
                              }
                              disabled={cerrado}
                              onClick={() =>
                                abrirEditar(
                                  domicilio
                                )
                              }
                            >

                              <Pencil size={18} />

                            </button>
                          </Tooltip>
                        )}


                        {puedeRegistrarPago && domicilio.saldoPendiente > 0 && (() => {
                          const motivo = motivoSinPago(domicilio);
                          return (
                            <Tooltip texto={motivo || "Registrar pago"}>
                              <button
                                type="button"
                                className={motivo ? "disabled" : ""}
                                aria-label="Registrar pago"
                                disabled={Boolean(motivo)}
                                onClick={() => setPagoEntrega(domicilio)}
                              >
                                <HandCoins size={18} />
                              </button>
                            </Tooltip>
                          );
                        })()}

                      </div>

                    </td>

                  </tr>

                );

              }
            )}


            {domicilios.length === 0 && (

              <tr>

                <td
                  colSpan="10"
                  className="domicilios-empty"
                >

                  {cargando
                    ? "Cargando domicilios..."
                    : errorLista
                      ? errorLista
                      : "Domicilio no encontrado en el sistema."}

                </td>

              </tr>

            )}

          </tbody>

        </table>

        <Pagination
          currentPage={paginaActual}
          totalPages={totalPaginas}
          onPageChange={cambiarPagina}
        />

      </div>


      {/* =================================================
          MODAL AGREGAR / EDITAR
      ================================================= */}

      {mostrarModal && (

        <div className="domicilio-modal-overlay am-overlay">

          <div className="domicilio-modal am-modal am-modal--lg">


            <div className="am-header modal-encabezado">

              <h3>

                {modoEdicion
                  ? `Actualizar Domicilio ${formulario.codigo || ""}`
                  : "Registrar Domicilio"}

              </h3>


              <Tooltip texto="Cerrar">
                <button
                  type="button"
                  className="am-close"
                  aria-label="Cerrar"
                  onClick={cerrarModal}
                >

                  <X size={21} />

                </button>
              </Tooltip>

            </div>


            <form className="am-form-wrap">
            <div className="domicilio-modal-body am-body">


              {modoEdicion ? (


                /* ================================================
                    MODO EDICIÓN: responsable, fecha y
                    observaciones (PATCH /api/domicilios/:id)
                ================================================ */

                <>

                  <div className="modal-seccion">

                    <h4 className="modal-seccion-titulo">Responsable y fecha</h4>

                    <div className="modal-grid">

                      {/* RESPONSABLE */}

                      <div className="modal-campo modal-campo--completo">

                        <label htmlFor="campo-responsable">
                          Responsable de la entrega
                        </label>

                        <input
                          type="text"
                          id="campo-responsable"
                          placeholder="Nombre del responsable"
                          maxLength={20}
                          value={
                            formulario.responsable
                          }
                          className={`modal-control ${errores.responsable ? "input-error" : ""}`}
                          onChange={(e) =>
                            cambiarCampo(
                              "responsable",
                              e.target.value.replace(
                                /[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g,
                                ""
                              )
                            )
                          }
                          onBlur={() =>
                            manejarBlur(
                              "responsable",
                              formulario.responsable,
                              formulario
                            )
                          }
                        />

                        {errores.responsable && (
                          <span className="error-text am-error">
                            {errores.responsable}
                          </span>
                        )}

                      </div>


                      {/* FECHA PROGRAMADA */}

                      <div className="modal-campo modal-campo--completo">

                        <label htmlFor="campo-fechaProgramada">
                          Fecha programada
                        </label>

                        <input
                          type="date"
                          id="campo-fechaProgramada"
                          value={
                            formulario.fechaProgramada
                          }
                          className={`modal-control ${errores.fechaProgramada ? "input-error" : ""}`}
                          onChange={(e) =>
                            cambiarCampo(
                              "fechaProgramada",
                              e.target.value
                            )
                          }
                          onBlur={() =>
                            manejarBlur(
                              "fechaProgramada",
                              formulario.fechaProgramada,
                              formulario
                            )
                          }
                        />

                        {errores.fechaProgramada && (
                          <span className="error-text am-error">
                            {errores.fechaProgramada}
                          </span>
                        )}

                      </div>

                    </div>

                  </div>


                  {/* COSTO DE ENVÍO PENDIENTE */}

                  {formulario.costoEnvioPendiente && (

                    <div className="modal-seccion">

                      <h4 className="modal-seccion-titulo">Envío</h4>

                      <div className="modal-grid">

                        <div className="modal-campo modal-campo--completo">

                          <label htmlFor="campo-costoEnvio">
                            Costo de envío (pendiente)
                          </label>

                          <input
                            type="number"
                            id="campo-costoEnvio"
                            min="0"
                            step="0.01"
                            placeholder="Ej: 15000"
                            value={
                              formulario.costoEnvio
                            }
                            className={`modal-control ${errores.costoEnvio ? "input-error" : ""}`}
                            onChange={(e) =>
                              cambiarCampo(
                                "costoEnvio",
                                e.target.value.replace(
                                  /[^0-9.]/g,
                                  ""
                                ).replace(/(\..*)\./g, "$1")
                              )
                            }
                            onBlur={() =>
                              manejarBlur(
                                "costoEnvio",
                                formulario.costoEnvio,
                                formulario
                              )
                            }
                          />

                          {errores.costoEnvio && (
                            <span className="error-text am-error">
                              {errores.costoEnvio}
                            </span>
                          )}

                        </div>

                        <div className="domicilio-aviso-costo modal-campo--completo">

                          Este pedido todavía no tiene definido el costo de
                          envío. Si lo defines aquí, el total del pedido
                          cambiará de {formatearPrecio(formulario.totalPedido)}{" "}
                          a{" "}
                          {formatearPrecio(
                            // Misma fórmula que PATCH /costo-envio: el IVA
                            // guardado no cambia y el envío no lleva IVA.
                            calcularTotales({
                              subtotal: formulario.subtotal,
                              valorIva: formulario.valorIva,
                              costoEnvio: Number(formulario.costoEnvio) || 0
                            }).total
                          )}
                          . Deja el campo vacío para no definirlo ahora.

                        </div>

                      </div>

                    </div>

                  )}


                  {/* OBSERVACIONES */}

                  <div className="modal-seccion">

                    <h4 className="modal-seccion-titulo">Observaciones</h4>

                    <div className="modal-grid">

                      <div className="modal-campo modal-campo--completo">

                        <label htmlFor="campo-observaciones">
                          Observaciones
                        </label>

                        <textarea
                          id="campo-observaciones"
                          rows={4}
                          maxLength={500}
                          placeholder="Notas para la entrega (opcional)"
                          value={
                            formulario.observaciones
                          }
                          className={`modal-control modal-control--area ${errores.observaciones ? "input-error" : ""}`}
                          onChange={(e) =>
                            cambiarCampo(
                              "observaciones",
                              e.target.value
                            )
                          }
                          onBlur={() =>
                            manejarBlur(
                              "observaciones",
                              formulario.observaciones,
                              formulario
                            )
                          }
                        />

                        {errores.observaciones && (
                          <span className="error-text am-error">
                            {errores.observaciones}
                          </span>
                        )}

                      </div>

                    </div>

                  </div>

                </>


              ) : (


                /* ================================================
                    MODO REGISTRO: elegir un pedido que aún no
                    tenga domicilio (POST /api/domicilios)
                ================================================ */

                <>

                  <div className="modal-seccion">

                    <h4 className="modal-seccion-titulo">Pedido y destinatario</h4>

                    <div className="modal-grid">

                      {/* PEDIDO */}

                      <div className="modal-campo modal-campo--completo">

                        <label htmlFor="campo-idPedido">
                          Pedido sin domicilio
                        </label>

                        <div className="modal-select">

                          <select
                            id="campo-idPedido"
                            value={
                              formulario.idPedido
                            }
                            disabled={
                              cargandoPedidos
                            }
                            className={`modal-control ${errores.idPedido ? "input-error" : ""}`}
                            onChange={(e) =>
                              seleccionarPedido(
                                e.target.value
                              )
                            }
                            onBlur={() =>
                              manejarBlur(
                                "idPedido",
                                formulario.idPedido,
                                formulario
                              )
                            }
                          >

                            <option value="">
                              {cargandoPedidos
                                ? "Cargando pedidos..."
                                : "Seleccionar pedido"}
                            </option>

                            {pedidosDisponibles.map(
                              (pedido) => (

                                <option
                                  key={pedido.id}
                                  value={pedido.id}
                                >

                                  {`${pedido.pedido} — ${pedido.cliente}`}

                                </option>

                              )
                            )}

                          </select>

                          <ChevronDown
                            size={18}
                            className="modal-select-icono"
                            aria-hidden="true"
                          />

                        </div>

                        {errores.idPedido && (
                          <span className="error-text am-error">
                            {errores.idPedido}
                          </span>
                        )}

                        {errorPedidos && (
                          <span className="error-text am-error">
                            {errorPedidos}
                          </span>
                        )}

                      </div>


                      {/* DATOS DE ENTREGA DEL PEDIDO */}

                      {formulario.pedidoSeleccionado && (

                        <>

                          <div className="am-data-pill modal-dato">
                            <span className="am-data-label">Cliente</span>
                            <span className="am-data-value">{formulario.pedidoSeleccionado.cliente}</span>
                          </div>

                          <div className="am-data-pill modal-dato">
                            <span className="am-data-label">Teléfono</span>
                            <span className="am-data-value">{formulario.pedidoSeleccionado.telefono || "—"}</span>
                          </div>

                        </>

                      )}

                    </div>

                  </div>


                  <div className="modal-seccion">

                    <h4 className="modal-seccion-titulo">Dirección de entrega</h4>

                    {/* MÉTODO + DIRECCIÓN */}

                    <div className="modal-grid">

                      <div className="modal-campo">

                        <label htmlFor="campo-metodoEnvio">
                          Método de envío
                        </label>

                        <div className="modal-select">

                          <select
                            id="campo-metodoEnvio"
                            value={
                              formulario.metodoEnvio
                            }
                            className={`modal-control ${errores.metodoEnvio ? "input-error" : ""}`}
                            onChange={(e) =>
                              cambiarCampoRegistrar(
                                "metodoEnvio",
                                e.target.value
                              )
                            }
                            onBlur={() =>
                              manejarBlur(
                                "metodoEnvio",
                                formulario.metodoEnvio,
                                formulario
                              )
                            }
                          >

                            {METODOS_ENVIO.map(
                              (metodo) => (

                                <option
                                  key={metodo}
                                  value={metodo}
                                >

                                  {metodo}

                                </option>

                              )
                            )}

                          </select>

                          <ChevronDown
                            size={18}
                            className="modal-select-icono"
                            aria-hidden="true"
                          />

                        </div>

                        {errores.metodoEnvio && (
                          <span className="error-text am-error">
                            {errores.metodoEnvio}
                          </span>
                        )}

                      </div>


                      {formulario.metodoEnvio !==
                        "Recoger en tienda" && (

                        <div className="modal-campo">

                          <label htmlFor="campo-direccion">
                            Dirección de entrega
                          </label>

                          <input
                            type="text"
                            id="campo-direccion"
                            placeholder="Ej: Cll 72 #10-34"
                            value={
                              formulario.direccion
                            }
                            className={`modal-control ${errores.direccion ? "input-error" : ""}`}
                            onChange={(e) =>
                              cambiarCampoRegistrar(
                                "direccion",
                                e.target.value
                              )
                            }
                            onBlur={() =>
                              manejarBlur(
                                "direccion",
                                formulario.direccion,
                                formulario
                              )
                            }
                          />

                          {errores.direccion && (
                            <span className="error-text am-error">
                              {errores.direccion}
                            </span>
                          )}

                        </div>

                      )}

                    </div>


                    {errorPedidos && (
                      <div className="domicilio-aviso-costo">
                        {errorPedidos}
                      </div>
                    )}

                  </div>

                </>

              )}

            </div>


            {/* FOOTER */}

            <div className="am-footer modal-pie">

              <button
                type="button"
                className="am-btn-ghost"
                onClick={cerrarModal}
                disabled={guardando || creando}
              >

                Cancelar

              </button>


              <button
                type="button"
                className="am-btn-gold"
                onClick={guardarDomicilio}
                disabled={guardando || creando}
              >

                {(guardando || creando) ? (
                  <>
                    <Loader2
                      size={17}
                      className="domicilio-spinner"
                    />
                    Guardando...
                  </>
                ) : modoEdicion ? (
                  "Guardar cambios"
                ) : (
                  "Crear domicilio"
                )}

              </button>

            </div>
            </form>

          </div>

        </div>

      )}


      {/* =================================================
          MODAL DETALLE
      ================================================= */}

      {mostrarDetalle &&
        domicilioSeleccionado && (

        <DetalleModal
          titulo="Detalle del Domicilio"
          onCerrar={cerrarDetalle}
          ancho="lg"
          pie={<DetalleEstado estado={domicilioSeleccionado.estado} />}
        >

          {detalleEnProceso && (
            <div className="detalle-modal-vacio">
              <Loader2 size={20} className="domicilio-spinner" aria-hidden="true" />{" "}
              Cargando detalle del domicilio...
            </div>
          )}

          {!detalleEnProceso && detalleError && (
            <div className="detalle-modal-error">{detalleError}</div>
          )}

          {!detalleEnProceso && !detalleError && (
            <>
              <div className="detalle-modal-top sin-foto">
                <div className="detalle-modal-avatar" aria-hidden="true">
                  <Truck size={30} />
                </div>
                <div className="detalle-modal-resumen">
                  <h4 className="detalle-modal-nombre">Pedido {domicilioSeleccionado.pedido}</h4>
                  <p className="detalle-modal-sub">{domicilioSeleccionado.cliente || "—"}</p>
                  <div className="detalle-modal-chips">
                    <span className="detalle-modal-codigo">
                      <Hash size={14} aria-hidden="true" />
                      {domicilioSeleccionado.codigo}
                    </span>
                    <span className={`domicilio-estado ${claseEstado(domicilioSeleccionado.estado)}`}>
                      {domicilioSeleccionado.estado}
                    </span>
                  </div>
                </div>
              </div>

              <div className="detalle-modal-grid">
                <DetalleDato icono={Hash} etiqueta="Código">
                  {domicilioSeleccionado.codigo}
                </DetalleDato>
                <DetalleDato icono={BadgeCheck} etiqueta="Estado">
                  <span className={`domicilio-estado ${claseEstado(domicilioSeleccionado.estado)}`}>
                    {domicilioSeleccionado.estado}
                  </span>
                </DetalleDato>
                <DetalleDato icono={ShoppingBag} etiqueta="Pedido">
                  {`${domicilioSeleccionado.pedido}${domicilioSeleccionado.estadoPedido ? ` (${domicilioSeleccionado.estadoPedido})` : ""}`}
                </DetalleDato>
                <DetalleDato icono={User} etiqueta="Cliente">
                  {domicilioSeleccionado.cliente || "—"}
                </DetalleDato>
                <DetalleDato icono={MapPin} etiqueta="Dirección completa">
                  {[
                    domicilioSeleccionado.direccion,
                    domicilioSeleccionado.barrio,
                    domicilioSeleccionado.municipio,
                    domicilioSeleccionado.departamento
                  ]
                    .filter(Boolean)
                    .join(" — ") || "—"}
                </DetalleDato>
                <DetalleDato icono={Phone} etiqueta="Teléfono">
                  {domicilioSeleccionado.telefono || "—"}
                </DetalleDato>
                <DetalleDato icono={UserCheck} etiqueta="Responsable de la entrega">
                  {domicilioSeleccionado.responsable || "Sin asignar"}
                </DetalleDato>
                <DetalleDato icono={Truck} etiqueta="Método de envío">
                  {domicilioSeleccionado.metodoEnvio || "—"}
                </DetalleDato>
                <DetalleDato icono={CalendarClock} etiqueta="Fecha programada">
                  {formatearFecha(domicilioSeleccionado.fechaProgramada) || "—"}
                </DetalleDato>
                <DetalleDato icono={CalendarCheck} etiqueta="Fecha de entrega">
                  {formatearFecha(domicilioSeleccionado.fechaEntrega) || "—"}
                </DetalleDato>
              </div>

              <DetalleSeccion titulo="Productos del pedido">
                {domicilioSeleccionado.productos.length === 0 ? (
                  <p className="detalle-modal-vacio">El pedido no registra productos.</p>
                ) : (
                  <div className="detalle-modal-tabla-wrap">
                    <table className="detalle-modal-tabla">
                      <thead>
                        <tr>
                          <th>PRODUCTO</th>
                          <th>COLOR</th>
                          <th>TALLA</th>
                          <th className="num">CANTIDAD</th>
                          <th className="num">VALOR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {domicilioSeleccionado.productos.map((producto, indice) => (
                          <tr key={`${producto.nombre}-${indice}`}>
                            <td>
                              <span className="detalle-modal-producto">
                                <DetalleMiniatura alt={producto.nombre} />
                                <span className="detalle-modal-producto-nombre">
                                  {producto.nombre}
                                </span>
                              </span>
                            </td>
                            <td><DetalleColor nombre={producto.color} /></td>
                            <td>{producto.talla ? producto.talla : "Sin talla"}</td>
                            <td className="num">{producto.cantidad}</td>
                            <td className="num">
                              {formatearPrecio(producto.precio * producto.cantidad)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </DetalleSeccion>

              <DesgloseTotales
                className="domicilio-detalle-desglose"
                totales={{
                  subtotal: domicilioSeleccionado.subtotal,
                  ivaPorcentaje: domicilioSeleccionado.ivaPorcentaje,
                  valorIva: domicilioSeleccionado.valorIva,
                  costoEnvio: domicilioSeleccionado.costoEnvio,
                  envioPendiente: domicilioSeleccionado.costoEnvioPendiente,
                  total: domicilioSeleccionado.totalPedido,
                }}
                textoEnvioPendiente="Por definir"
                formatear={formatearPrecio}
              />

              <div className="detalle-modal-grid">
                <DetalleDato icono={Truck} etiqueta="Costo de envío" grande>
                  {domicilioSeleccionado.costoEnvioPendiente
                    ? "Por definir"
                    : formatearPrecio(domicilioSeleccionado.costoEnvio)}
                </DetalleDato>
                <DetalleDato icono={Wallet} etiqueta="Total del pedido" grande destacada>
                  {formatearPrecio(domicilioSeleccionado.totalPedido)}
                </DetalleDato>
              </div>

              <DetalleSeccion titulo="Observaciones">
                <p className="detalle-modal-texto">
                  {domicilioSeleccionado.observaciones ||
                    "Sin observaciones para esta entrega."}
                </p>
              </DetalleSeccion>

              {/* REGLA DE NEGOCIO */}
              {domicilioSeleccionado.estado === "Entregado" && (
                <div className="detalle-modal-texto">
                  Entrega confirmada. Este domicilio no puede ser modificado
                  ni avanzar nuevamente.
                </div>
              )}
            </>
          )}

        </DetalleModal>

      )}

      <ConfirmDialog
        abierto={confirmarEdicion}
        titulo="Confirmar cambios"
        mensaje={
          <>¿Deseas guardar los cambios realizados en el domicilio "
            <strong>{formulario.codigo || ""}</strong>" del pedido{" "}
            <strong>{formulario.pedido || ""}</strong>?
            {formulario.costoEnvioPendiente &&
              formulario.costoEnvio !== "" && (
                <>
                  {" "}Al definir el costo de envío también cambiará el
                  total del pedido.
                </>
              )}
          </>
        }
        textoConfirmar="Guardar cambios"
        textoCancelar="Cancelar"
        variante="info"
        onConfirmar={confirmarEdicionDomicilio}
        onCancelar={() => setConfirmarEdicion(false)}
      />

      {pagoEntrega && (
        <RegistrarPagoEntregaModal
          domicilio={pagoEntrega}
          onCerrar={() => setPagoEntrega(null)}
          onRegistrado={alRegistrarPago}
        />
      )}

      <Toast toast={toast} />

    </div>

  );

}
