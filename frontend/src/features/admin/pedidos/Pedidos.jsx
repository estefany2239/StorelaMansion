import { useState, useEffect, useRef, useCallback, useMemo } from "react";

import {
  Plus,
  Search,
  Eye,
  ChevronDown,
  Pencil,
  X,
  Receipt,
  FileText,
  FileImage,
  ZoomIn,
  ImageOff,
  Loader2,
  ShoppingBag,
  Calendar,
  Clock,
  Upload,
  CheckCircle
} from "lucide-react";

import "./Pedidos.css";
import "./RegistroPedido.css";

import Pagination from "../components/Pagination";
import ConfirmDialog from "../shared/ConfirmDialog";
import Toast from "../components/Toast";
import useToast from "../hooks/useToast";
import usePaginacionBackend from "../hooks/usePaginacionBackend";
import HistorialAbonos from "../abonos/HistorialAbonos";
import DetallePedido from "./DetallePedido";
import { puedeAvanzarEstado } from "../../../shared/utils/reglaComprobantePedido";
import FormularioAbono from "./FormularioAbono";
import FilaProductoPedido from "./FilaProductoPedido";

import { tienePermiso } from "../utils/permisos";
import { formatoCliente } from "../utils/ids";
import { tallaVisible } from "../../../shared/utils/catalogo";

import {
  obtenerPedidos,
  cambiarEstadoPedido as cambiarEstadoPedidoApi,
  confirmarPagoPedido,
  rechazarPagoPedido,
  obtenerComprobantesPedido,
  obtenerArchivoComprobantePedido,
  aprobarComprobantePedido,
  rechazarComprobantePedido,
  solicitarCorreccionComprobantePedido,
  obtenerAbonosPedido,
  registrarAbonoPedido,
  obtenerConfiguracionAbonos,
  crearPedidoPanel,
  crearVentaAdicional,
  subirComprobantePedido,
  obtenerPedido,
  obtenerTarifaEnvio
} from "../../../shared/services/api";
import DIVIPOLA from "../../../shared/data/divipola.json";
import { esValleAburra } from "../../../shared/utils/envio";
import {
  calcularTotales,
  formatearPorcentajeIva,
  sumarLineas
} from "../../../shared/utils/totales";
import { useIvaPorcentaje } from "../../../shared/hooks/useIvaPorcentaje";
import "../../../shared/styles/totales.css";
import {
  validarComprobante,
  TIPOS_COMPROBANTE_PERMITIDOS,
  MAX_BYTES_COMPROBANTE
} from "../../store/data/pedidosCliente";
import Tooltip from "../../../shared/components/tooltip/Tooltip";

// Mismos medios que acepta el backend para pagos registrados por el personal
// (formulario de abonos).
const METODOS_PAGO_NUEVA_VENTA = ["Efectivo", "Transferencia", "Nequi", "Bancolombia", "QR"];

const OPCIONES_PAGO_NUEVA_VENTA = [
  ["ninguno", "Sin pago por ahora", Clock],
  ["comprobante", "Subir comprobante", Upload],
  ["aprobado", "Aprobar pago ahora", CheckCircle]
];

// Texto de formatos permitidos derivado de lo que valida validarComprobante.
const FORMATOS_COMPROBANTE_TEXTO = (() => {
  const nombres = TIPOS_COMPROBANTE_PERMITIDOS.map((tipo) => tipo.split("/")[1].toUpperCase());
  const lista = nombres.length > 1
    ? `${nombres.slice(0, -1).join(", ")} o ${nombres[nombres.length - 1]}`
    : nombres[0];
  return `${lista} · máximo ${MAX_BYTES_COMPROBANTE / (1024 * 1024)} MB`;
})();

const formatearTamanoArchivo = (bytes) => {
  const valor = Number(bytes) || 0;
  if (valor < 1024 * 1024) return `${Math.max(1, Math.round(valor / 1024))} KB`;
  return `${(valor / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
};


const SIGUIENTE_ESTADO = {
  "Registrado": "En preparación",
  "En preparación": "Despachado",
  "Despachado": "Entregado"
};

// Texto del bloqueo por comprobante (tooltip y toast).
const textoSinComprobante = (pedido) =>
  pedido?.reglaComprobante?.hayPendiente
    ? "Aprueba primero el comprobante de pago. Hay un comprobante pendiente de revisión."
    : "Aprueba primero el comprobante de pago";

// El backend solo persiste el campo `estado` (PATCH /api/pedidos/:id/estado).
// Mientras esté en false, el modal de edición deja editable SOLO el estado y
// muestra el resto de campos en solo lectura, para no ofrecer cambios que el
// servidor ignora. Ponlo en true para reactivar la edición completa.
const EDICION_COMPLETA_PEDIDO = false;

// Etiqueta visible de la modalidad, igual que el checkout del cliente
// ("Transferencia" / "Contra entrega"). Solo presentación: el valor que se
// envía y se guarda sigue siendo "Pago anticipado".
const etiquetaModalidad = (modalidad) =>
  modalidad === "Pago anticipado" ? "Transferencia" : modalidad || "—";

// "LA ESTRELLA" -> "La Estrella" (los nombres DIVIPOLA vienen en mayúsculas).
const nombreUbicacionVisible = (nombre) =>
  String(nombre || "")
    .toLocaleLowerCase("es-CO")
    .split(" ")
    .map((palabra, indice) =>
      indice > 0 && ["de", "del", "la", "las", "los", "y", "el"].includes(palabra)
        ? palabra
        : palabra.charAt(0).toLocaleUpperCase("es-CO") + palabra.slice(1)
    )
    .join(" ");

const buscarClientesPedido = async (texto) => {
  const params = new URLSearchParams({ q: texto });
  const apiUrl = import.meta.env.VITE_API_URL || "http://localhost:3000";
  const respuesta = await fetch(`${apiUrl}/api/pedidos/panel/clientes?${params}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` }
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(datos?.error || "No se pudieron buscar los clientes");
  return Array.isArray(datos) ? datos : [];
};



// Convierte un pedido del backend a la forma que usa esta pantalla.
// `pagos` trae el historial real (todas las filas de la tabla pago); el
// fallback a monto_pagado solo cubre respuestas antiguas sin pagos.
const mapearPedidoBackend = (pedido) => {
  const pagos =
    Array.isArray(pedido.pagos) && pedido.pagos.length > 0
      ? pedido.pagos
      : Number(pedido.monto_pagado) > 0
        ? [
            {
              fecha: pedido.fecha,
              monto: Number(pedido.monto_pagado),
              metodo: pedido.metodo_pago,
              banco: null
            }
          ]
        : [];

  const abonos = [...(pagos || [])].reverse().map((pago) => ({
    fecha: pago.fecha || pedido.fecha,
    valor: Number(pago.monto) || 0,
    metodoPago: pago.metodo || "",
    banco: pago.banco || null
  }));

  const total = Number(pedido.total) || 0;
  const totalAbonado = Number(pedido.total_abonado);
  const totalPagado = Number.isFinite(totalAbonado)
    ? totalAbonado
    : (abonos || []).reduce((suma, abono) => suma + abono.valor, 0);
  const saldoBackend = Number(pedido.saldo_pendiente);
  const saldo = Number.isFinite(saldoBackend)
    ? saldoBackend
    : Math.max(0, total - totalPagado);

  return {
    id: String(pedido.id),
    idCliente: formatoCliente(pedido.id_usuario),
    cliente: pedido.cliente,
    clienteCorreo: pedido.cliente_correo,
    tipoDocumento: pedido.tipo_documento || "",
    documento: pedido.documento || "",
    telefono: pedido.telefono || "",
    vendedor_id: undefined,
    fecha: pedido.fecha,
    // Desglose guardado por el servidor (pedidos antiguos: IVA 0).
    subtotal: Number(pedido.subtotal) || 0,
    valorIva: Number(pedido.valor_iva ?? pedido.iva) || 0,
    ivaPorcentaje: Number(pedido.iva_porcentaje) || 0,
    total,
    estado: pedido.estado,
    estadoPago: pedido.estado_pago || "No aplica",
    // Regla del comprobante aprobado (misma que el backend): sin un
    // comprobante Aprobado/Parcial no sale de "Registrado".
    reglaComprobante: puedeAvanzarEstado(
      {
        estado: pedido.estado,
        estado_pago: pedido.estado_pago,
        metodo_pago: pedido.metodo_pago,
      },
      pedido.estados_comprobante || []
    ),
    estadoPagoEtiqueta: pedido.estado_pago_etiqueta || (saldo <= 0 ? "Pagado" : totalPagado > 0 ? "Pago parcial" : "Pendiente"),
    modalidad: pedido.modalidad || (pedido.es_contra_entrega ? "Contra entrega" : "Pago anticipado"),
    metodoPago: pedido.metodo_pago || "—",
    banco:
      pagos[0]?.banco ||
      (String(pedido.metodo_pago || "").includes("QR") ? "QR" : ""),
    metodoEnvio: pedido.metodo_envio || "Domicilio",
    costoEnvio:
      pedido.costo_envio === null || pedido.costo_envio === undefined
        ? null
        : Number(pedido.costo_envio) || 0,
    costoEnvioPendiente: Boolean(pedido.costo_envio_pendiente),
    direccion: pedido.direccion || "",
    departamento: pedido.departamento || "",
    municipio: pedido.municipio || "",
    barrio: pedido.barrio || "",
    nombreDestinatario: pedido.nombre_destinatario || "",
    telefonoDestinatario: pedido.telefono_destinatario || "",
    productos: (pedido.items || []).map((item) => ({
      nombre: item.nombre,
      cantidad: item.cantidad,
      talla: tallaVisible(item.talla),
      color: item.color || "-",
      precio: Number(item.precio_unitario) || 0
    })),
    abonos,
    totalPagado,
    saldo,
    // Monto que debe quedar abonado para confirmar el pago (lo calcula el
    // backend con la misma regla de la aprobación de comprobantes).
    montoRequerido: Number.isFinite(Number(pedido.monto_requerido))
      ? Number(pedido.monto_requerido)
      : null,
    // Ventas adicionales enlazadas (productos agregados después). Solo
    // informativo: no cambian total, abonado ni saldo del pedido.
    ventasAdicionales: (Array.isArray(pedido.ventas_adicionales) ? pedido.ventas_adicionales : []).map((venta) => ({
      idVenta: venta.id_venta,
      codigo: venta.codigo || `V-${String(venta.id_venta).padStart(5, "0")}`,
      subtotal: Number(venta.subtotal ?? venta.total) || 0,
      valorIva: Number(venta.valor_iva) || 0,
      ivaPorcentaje: Number(venta.iva_porcentaje) || 0,
      total: Number(venta.total) || 0,
      estado: venta.estado || "",
      estadoPago: venta.estado_pago || "Pendiente",
      tieneComprobantePendiente: Boolean(venta.tiene_comprobante_pendiente),
      productos: (venta.items || []).map((item) => ({
        nombre: item.nombre,
        cantidad: item.cantidad,
        talla: tallaVisible(item.talla),
        color: item.color || "-",
        precio: Number(item.precio_unitario) || 0
      }))
    })),
    totalGeneral: Number.isFinite(Number(pedido.total_general))
      ? Number(pedido.total_general)
      : total
  };
};


const claseEstadoPago = (estadoPago) => {
  const valor = String(estadoPago || "No aplica").toLowerCase();
  if (valor.includes("confirmado")) return "confirmado";
  if (valor.includes("rechazado")) return "rechazado";
  if (valor.includes("pendiente")) return "pendiente";
  return "no-aplica";
};

const etiquetaEstadoPago = (estadoPago) =>
  estadoPago === "Pendiente de verificación" ? "Pendiente" : estadoPago;

const fechaHoyBogota = () => {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const parte = (tipo) => partes.find((item) => item.type === tipo)?.value;
  return `${parte("year")}-${parte("month")}-${parte("day")}`;
};

// Pedido cerrado: ya salió de 'Registrado' y no tiene saldo pendiente
// (abonado >= total). Solo se puede consultar y avanzar su estado.
const esPedidoCerrado = (pedido) => {
  if (!pedido || pedido.estado === "Registrado") return false;
  const total = Number(pedido.total) || 0;
  const abonado = Number(pedido.totalPagado) || 0;
  return abonado >= total;
};

const TEXTO_PEDIDO_CERRADO = "Pedido cerrado";

const claseEstadoPagoMonto = (estadoPago) => {
  const valor = String(estadoPago || "").toLowerCase();
  if (valor.includes("parcial")) return "parcial";
  if (valor.includes("pagado")) return "pagado";
  return "pendiente";
};

const claseEstadoComprobante = (estado) => {
  const valor = String(estado || "").toLowerCase();
  if (valor === "aprobado") return "aprobado";
  if (valor === "rechazado") return "rechazado";
  if (valor === "parcial") return "parcial";
  if (valor === "corrección solicitada") return "correccion";
  return "pendiente";
};

const ESTADO_CORRECCION = "Corrección solicitada";

const formatearPesos = (valor) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  }).format(Number(valor) || 0);

// Texto del badge: un comprobante aprobado parcialmente muestra el monto.
const etiquetaEstadoComprobante = (comprobante) =>
  comprobante?.estado === "Parcial"
    ? `Parcial · ${formatearPesos(comprobante.monto_aprobado)}`
    : comprobante?.estado === ESTADO_CORRECCION && Number(comprobante.monto_aprobado) > 0
      ? `${ESTADO_CORRECCION} · abono ${formatearPesos(comprobante.monto_aprobado)}`
      : comprobante?.estado || "";

// Requerido / ya abonado / falta para el formulario de aprobación parcial.
const resumenPagoRequerido = (pedido) => {
  if (!pedido) return { requerido: 0, abonado: 0, falta: 0 };

  const requerido =
    pedido.montoRequerido !== null && pedido.montoRequerido !== undefined
      ? pedido.montoRequerido
      : montoPagoEsperado(pedido);
  const abonado = Number(pedido.totalPagado) || 0;
  const saldo = Math.max(0, Number(pedido.saldo) || 0);
  const falta = Math.max(0, Math.min(requerido - abonado, saldo));

  return { requerido, abonado, falta };
};

const montoPagoEsperado = (pedido) => {
  if (!pedido) return 0;

  return String(pedido.metodoPago || "").startsWith("Contra entrega")
    ? Math.round((Number(pedido.total) || 0) * 0.5)
    : Number(pedido.total) || 0;
};


const claseEstado = (estado) => {

  switch (estado) {

    case "Entregado":
      return "entregado";

    case "Despachado":
      return "despachado";

    case "En preparación":
      return "preparacion";

    case "Cancelado":
      return "cancelado";

    default:
      return "registrado";

  }

};



const esTipoImagen = (tipo) =>
  String(tipo || "")
    .toLowerCase()
    .startsWith("image/");


// Miniatura perezosa de un comprobante. Descarga el archivo con el token
// cuando entra en pantalla y libera el object URL al desmontarse (al cerrar
// el modal).
function ComprobanteMiniatura({ pedidoId, comprobante, onAbrir }) {

  const contenedorRef = useRef(null);
  const urlRef = useRef("");

  const [estado, setEstado] =
    useState("cargando");

  const [archivo, setArchivo] =
    useState(null);

  useEffect(() => {

    const nodo = contenedorRef.current;

    if (!nodo) return undefined;

    let activo = true;
    let observador = null;

    const cargar = async () => {

      if (!activo) return;

      setEstado("cargando");

      try {

        const blob =
          await obtenerArchivoComprobantePedido(
            pedidoId,
            comprobante.id
          );

        if (!activo) return;

        const url = URL.createObjectURL(blob);

        if (urlRef.current) {
          URL.revokeObjectURL(urlRef.current);
        }

        urlRef.current = url;

        setArchivo({
          url,
          tipo:
            comprobante.tipo_mime ||
            blob.type ||
            ""
        });

        setEstado("listo");

      } catch {

        if (activo) {
          setEstado("error");
        }

      }

    };

    if (typeof IntersectionObserver === "undefined") {

      cargar();

    } else {

      observador = new IntersectionObserver(
        (entradas) => {
          if (
            entradas.some(
              (entrada) => entrada.isIntersecting
            )
          ) {
            observador.disconnect();
            observador = null;
            cargar();
          }
        },
        { rootMargin: "120px" }
      );

      observador.observe(nodo);

    }

    return () => {

      activo = false;

      if (observador) {
        observador.disconnect();
      }

      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = "";
      }

    };

  }, [pedidoId, comprobante.id, comprobante.tipo_mime]);

  const esImagen =
    estado === "listo" &&
    esTipoImagen(archivo?.tipo);

  return (

    <div
      className="pedido-comprobante-miniatura"
      ref={contenedorRef}
    >

      {estado === "cargando" && (

        <div className="pedido-comprobante-miniatura-cargando">

          <Loader2
            size={22}
            className="pedido-comprobante-spinner"
          />

          <span>Cargando...</span>

        </div>

      )}

      {estado === "error" && (

        <Tooltip texto="No se pudo cargar el archivo">
          <div
            className="pedido-comprobante-miniatura-error"
          >

            <ImageOff size={26} />

            <span>Error</span>

          </div>
        </Tooltip>

      )}

      {esImagen && (

        <Tooltip texto="Ampliar comprobante">
          <button
            type="button"
            className="pedido-comprobante-miniatura-boton"
            onClick={() =>
              onAbrir({
                url: archivo.url,
                tipo: archivo.tipo,
                intento: comprobante.intento
              })
            }
          >

            <img
              src={archivo.url}
              alt={`Comprobante del intento ${comprobante.intento}`}
              loading="lazy"
            />

            <span className="pedido-comprobante-miniatura-lupa">

              <ZoomIn size={22} />

            </span>

          </button>
        </Tooltip>

      )}

      {estado === "listo" && !esImagen && (

        <div className="pedido-comprobante-miniatura-documento">

          <FileText size={30} />

          <a
            href={archivo.url}
            target="_blank"
            rel="noopener noreferrer"
            className="pedido-comprobante-miniatura-abrir"
          >
            Abrir
          </a>

        </div>

      )}

    </div>

  );

}


export default function Pedidos({ user }) {

  // =====================================================
  // PERMISOS (los botones sin permiso se ocultan)
  // =====================================================

  const puedeCrear = tienePermiso(user, "Pedidos", "Crear");
  const puedeActualizar = tienePermiso(user, "Pedidos", "Actualizar");
  const puedeCambiarEstado = tienePermiso(user, "Pedidos", "Cambiar estado");
  const puedeConsultar = tienePermiso(user, "Pedidos", "Consultar");


  // =====================================================
  // PEDIDOS
  // =====================================================

  const [pedidos, setPedidos] = useState([]);
  // Porcentaje de IVA vigente para el resumen del Registrar pedido y de la
  // venta adicional (el backend recalcula al guardar).
  const ivaPorcentaje = useIvaPorcentaje();

  // Los pedidos se cargan desde el backend (GET /api/pedidos). El mapeo a la
  // forma que usa esta pantalla se hace en `mapearPedidoBackend`.
  const [cargandoPedidos, setCargandoPedidos] = useState(true);

  const [errorPedidos, setErrorPedidos] = useState("");


  // =====================================================
  // ESTADOS
  // =====================================================


  const [mostrarModal, setMostrarModal] =
    useState(false);

  const [mostrarDetalle, setMostrarDetalle] =
    useState(false);

  const [modoEdicion, setModoEdicion] =
    useState(false);

  const [pedidoSeleccionado, setPedidoSeleccionado] =
    useState(null);

  const [confirmarEdicion, setConfirmarEdicion] =
    useState(false);

  const [pedidoACancelar, setPedidoACancelar] =
    useState(null);

  const [pedidoPagoAccion, setPedidoPagoAccion] =
    useState(null);

  const [, setPagoEnProceso] =
    useState(false);

  const { toast, mostrarToast } = useToast();

  // Con la edición completa desactivada, al editar solo el estado es editable.
  const soloEstadoEditable = modoEdicion && !EDICION_COMPLETA_PEDIDO;


  // =====================================================
  // COMPROBANTES DE PAGO
  // =====================================================

  const [mostrarComprobante, setMostrarComprobante] =
    useState(false);

  const [pedidoComprobante, setPedidoComprobante] =
    useState(null);

  const [comprobantes, setComprobantes] =
    useState([]);

  const [cargandoComprobantes, setCargandoComprobantes] =
    useState(false);

  const [errorComprobantes, setErrorComprobantes] =
    useState("");

  const [lightboxComprobante, setLightboxComprobante] =
    useState(null);

  // Existencias por pedido para habilitar/deshabilitar el icono de la tabla.
  // undefined = sin consultar, null = error, array = historial real.
  const [comprobantesPorPedido, setComprobantesPorPedido] =
    useState({});

  const [confirmarAprobarComprobante, setConfirmarAprobarComprobante] =
    useState(false);

  const [mostrarRechazoComprobante, setMostrarRechazoComprobante] =
    useState(false);

  const [motivoRechazo, setMotivoRechazo] =
    useState("");

  const [errorMotivoRechazo, setErrorMotivoRechazo] =
    useState("");

  const [comprobanteEnProceso, setComprobanteEnProceso] =
    useState(false);

  // Solicitar corrección (comprobante que no se puede validar). Reemplaza
  // a "Aprobar parcial": puede registrar un abono opcional.
  const [mostrarCorreccionComprobante, setMostrarCorreccionComprobante] =
    useState(false);

  const [motivoCorreccion, setMotivoCorreccion] =
    useState("");

  const [errorMotivoCorreccion, setErrorMotivoCorreccion] =
    useState("");

  const [registrarAbonoCorreccion, setRegistrarAbonoCorreccion] =
    useState(false);

  const [montoCorreccion, setMontoCorreccion] =
    useState("");

  const [errorMontoCorreccion, setErrorMontoCorreccion] =
    useState("");

  const [confirmarCorreccion, setConfirmarCorreccion] =
    useState(false);

  const comprobantesSolicitadosRef = useRef(
    new Set()
  );


  // =====================================================
  // CARGA DE PEDIDOS DESDE EL BACKEND
  // =====================================================

  const cargarPaginaPedidos = useCallback(
    ({ pagina, limite, busqueda }) => obtenerPedidos({ pagina, limite, busqueda }),
    []
  );
  const listaPedidos = usePaginacionBackend(
    cargarPaginaPedidos,
    {},
    { limite: 6 }
  );
  const { busqueda, setBusqueda, pagina, setPagina } = listaPedidos;
  const refrescarPedidos = listaPedidos.recargar;

  useEffect(() => {
    setPedidos((listaPedidos.datos || []).map(mapearPedidoBackend));
    setCargandoPedidos(listaPedidos.cargando);
    setErrorPedidos(listaPedidos.error?.message || "");
  }, [listaPedidos.datos, listaPedidos.cargando, listaPedidos.error]);


  // =========================================================
  // DROPDOWN CAMBIAR ESTADO
  // =========================================================

  const [estadoAbiertoId, setEstadoAbiertoId] =
    useState(null);

  const [menuPos, setMenuPos] = useState({
    top: 0,
    left: 0
  });


  // =====================================================
  // ABONOS
  // =====================================================

  const [mostrarAbonos, setMostrarAbonos] =
    useState(false);

  const [pedidoAbonos, setPedidoAbonos] =
    useState(null);

  const [abonosPedido, setAbonosPedido] = useState([]);
  const [totalesAbonosPedido, setTotalesAbonosPedido] = useState(null);
  // Corrección solicitada del último comprobante (GET /abonos -> correccion).
  const [correccionAbonosPedido, setCorreccionAbonosPedido] = useState(null);
  const [correccionDetalle, setCorreccionDetalle] = useState(null);
  const [cargandoAbonosPedido, setCargandoAbonosPedido] = useState(false);
  const [errorAbonosPedido, setErrorAbonosPedido] = useState("");

  // Historial real de pagos del pedido en el detalle
  // (GET /api/pedidos/:id/abonos, el más reciente primero).
  const [pagosDetalle, setPagosDetalle] =
    useState([]);

  const [cargandoPagos, setCargandoPagos] =
    useState(false);

  const [errorPagos, setErrorPagos] =
    useState("");

  const [mostrarFormularioAbono, setMostrarFormularioAbono] =
    useState(false);

  // "abonos" (modal "Abonos del pedido") o "detalle" (vista de detalle).
  const [origenFormularioAbono, setOrigenFormularioAbono] =
    useState("abonos");

  const [formularioAbono, setFormularioAbono] =
    useState({
      monto: "",
      metodo: "Efectivo",
      referencia: "",
      observacion: ""
    });

  const [erroresAbono, setErroresAbono] =
    useState({});

  const [enviandoAbono, setEnviandoAbono] =
    useState(false);

  const [montoMinimoAbono, setMontoMinimoAbono] =
    useState(1);


  // =====================================================
  // FORMULARIO
  // =====================================================

  const [formulario, setFormulario] = useState({
    id: "",
    idCliente: "",
    cliente: "",
    fecha: fechaHoyBogota(),
    estado: "Registrado",
    metodoPago: "Transferencia",
    direccion: "",
    modalidad: "Pago anticipado",
    entrega: "",
    departamentoCodigo: "",
    municipioCodigo: "",
    barrio: "",
    abono: "0",
    productos: []
  });

  const [errores, setErrores] = useState({});

  // Última respuesta de GET /api/envio/tarifa del Registrar pedido, ligada a
  // la ubicación y subtotal con los que se pidió (si no coincide: cargando).
  const [tarifaRegistro, setTarifaRegistro] = useState({ clave: "", estado: "", datos: null });
  const [reintentoTarifaRegistro, setReintentoTarifaRegistro] = useState(0);

  // Editar pedido = agregar productos que forman una VENTA ADICIONAL
  // enlazada al pedido (el pedido original no cambia).
  const [productosNuevos, setProductosNuevos] = useState([]);
  const [pagoNuevaVenta, setPagoNuevaVenta] = useState("ninguno");
  const [metodoPagoNuevaVenta, setMetodoPagoNuevaVenta] = useState(METODOS_PAGO_NUEVA_VENTA[0]);
  const [archivoNuevaVenta, setArchivoNuevaVenta] = useState(null);
  const [errorArchivoNuevaVenta, setErrorArchivoNuevaVenta] = useState("");
  const [guardandoNuevaVenta, setGuardandoNuevaVenta] = useState(false);
  const [arrastrandoNuevaVenta, setArrastrandoNuevaVenta] = useState(false);
  // Miniatura del comprobante elegido (solo imágenes). Se libera al cambiar
  // o quitar el archivo y al desmontar; cerrar el modal lo deja en null.
  const miniaturaNuevaVenta = useMemo(
    () => (archivoNuevaVenta && String(archivoNuevaVenta.type).startsWith("image/")
      ? URL.createObjectURL(archivoNuevaVenta)
      : ""),
    [archivoNuevaVenta]
  );
  useEffect(() => () => {
    if (miniaturaNuevaVenta) URL.revokeObjectURL(miniaturaNuevaVenta);
  }, [miniaturaNuevaVenta]);
  // Al cambiar, las filas nuevas vuelven a consultar las existencias.
  const [versionStockNuevos, setVersionStockNuevos] = useState(0);
  const guardandoNuevaVentaRef = useRef(false);

  const reiniciarVentaAdicional = () => {
    setProductosNuevos([]);
    setPagoNuevaVenta("ninguno");
    setMetodoPagoNuevaVenta(METODOS_PAGO_NUEVA_VENTA[0]);
    setArchivoNuevaVenta(null);
    setErrorArchivoNuevaVenta("");
  };

  const [consultaCliente, setConsultaCliente] = useState("");
  const [clienteSeleccionado, setClienteSeleccionado] = useState(null);
  const [resultadosClientes, setResultadosClientes] = useState([]);
  const [buscandoClientes, setBuscandoClientes] = useState(false);
  const [errorBusquedaClientes, setErrorBusquedaClientes] = useState("");
  const [selectorClienteAbierto, setSelectorClienteAbierto] = useState(false);
  const [indiceClienteActivo, setIndiceClienteActivo] = useState(-1);
  const contenedorSelectorCliente = useRef(null);
  const secuenciaBusquedaClientes = useRef(0);

  useEffect(() => {
    if (!mostrarModal || modoEdicion) return undefined;
    const texto = consultaCliente.trim();
    const secuencia = ++secuenciaBusquedaClientes.current;
    if (texto.length < 2) {
      setResultadosClientes([]);
      setBuscandoClientes(false);
      setErrorBusquedaClientes("");
      return undefined;
    }
    setBuscandoClientes(true);
    setErrorBusquedaClientes("");
    const temporizador = setTimeout(async () => {
      try {
        const filas = await buscarClientesPedido(texto);
        if (secuencia !== secuenciaBusquedaClientes.current) return;
        setResultadosClientes(filas);
        setIndiceClienteActivo(-1);
      } catch (error) {
        if (secuencia !== secuenciaBusquedaClientes.current) return;
        setResultadosClientes([]);
        setErrorBusquedaClientes(error?.message || "No se pudieron buscar los clientes");
      } finally {
        if (secuencia === secuenciaBusquedaClientes.current) setBuscandoClientes(false);
      }
    }, 250);
    return () => clearTimeout(temporizador);
  }, [consultaCliente, mostrarModal, modoEdicion]);

  useEffect(() => {
    const cerrarFuera = (evento) => {
      if (!contenedorSelectorCliente.current?.contains(evento.target)) {
        setSelectorClienteAbierto(false);
      }
    };
    document.addEventListener("mousedown", cerrarFuera);
    return () => document.removeEventListener("mousedown", cerrarFuera);
  }, []);

  const seleccionarClientePedido = (cliente) => {
    setClienteSeleccionado(cliente);
    setFormulario((actual) => ({
      ...actual,
      idCliente: String(cliente.id),
      cliente: cliente.nombre || ""
    }));
    setConsultaCliente(cliente.nombre || "");
    setSelectorClienteAbierto(false);
    setIndiceClienteActivo(-1);
    setErrores((actuales) => {
      const siguientes = { ...actuales };
      delete siguientes.idCliente;
      delete siguientes.cliente;
      return siguientes;
    });
  };

  const manejarTecladoCliente = (evento) => {
    if (evento.key === "Escape") {
      setSelectorClienteAbierto(false);
      return;
    }
    if (evento.key === "ArrowDown" && resultadosClientes.length) {
      evento.preventDefault();
      setSelectorClienteAbierto(true);
      setIndiceClienteActivo((actual) => (actual + 1) % resultadosClientes.length);
    } else if (evento.key === "ArrowUp" && resultadosClientes.length) {
      evento.preventDefault();
      setSelectorClienteAbierto(true);
      setIndiceClienteActivo((actual) => (actual <= 0 ? resultadosClientes.length - 1 : actual - 1));
    } else if (evento.key === "Enter" && selectorClienteAbierto && indiceClienteActivo >= 0) {
      evento.preventDefault();
      seleccionarClientePedido(resultadosClientes[indiceClienteActivo]);
    }
  };

  const productosValidos = formulario.productos.length > 0 && formulario.productos.every((producto, indice) => {
    if (!producto.id_variante) return false;
    const cantidad = Number(producto.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > Number(producto.stock)) return false;
    const varianteDuplicada = formulario.productos.slice(0, indice).some(
      (fila) => String(fila.id_variante) === String(producto.id_variante)
    );
    const totalVariante = (formulario.productos || [])
      .filter((fila) => String(fila.id_variante) === String(producto.id_variante))
      .reduce((suma, fila) => suma + (Number(fila.cantidad) || 0), 0);
    return !varianteDuplicada && totalVariante <= Number(producto.stock);
  });

  const unidadesPedido = (formulario.productos || []).reduce(
    (suma, producto) => suma + (Number(producto.cantidad) || 0), 0
  );
  const subtotalPedido = sumarLineas(
    (formulario.productos || []).map((producto) => ({
      precio: Number(producto.precio) || 0,
      cantidad: Number(producto.cantidad) || 0,
    }))
  );
  // ---------------------------------------------------------
  // Envío del Registrar pedido (mismos catálogo y endpoint que el
  // checkout). Solo informa: el backend lo recalcula en POST /panel.
  // ---------------------------------------------------------
  const departamentoEntrega = DIVIPOLA.departamentos.find(
    (d) => d.codigo === formulario.departamentoCodigo
  );
  const municipiosEntrega = departamentoEntrega?.municipios ?? [];
  const municipioEntrega = municipiosEntrega.find(
    (m) => m.codigo === formulario.municipioCodigo
  );
  const ubicacionEntregaCompleta = Boolean(departamentoEntrega && municipioEntrega);
  const entregaEnValle = ubicacionEntregaCompleta && esValleAburra(municipioEntrega.codigo);
  const metodoEnvioRegistro = !ubicacionEntregaCompleta
    ? null
    : entregaEnValle ? "Domicilio" : "Transportadora";

  const claveTarifaRegistro = mostrarModal && !modoEdicion && ubicacionEntregaCompleta
    ? `${departamentoEntrega.codigo}|${municipioEntrega.codigo}|${subtotalPedido}|${reintentoTarifaRegistro}`
    : "";
  const estadoTarifaRegistro = !claveTarifaRegistro
    ? ""
    : tarifaRegistro.clave === claveTarifaRegistro ? tarifaRegistro.estado : "cargando";
  const datosTarifaRegistro = estadoTarifaRegistro === "ok" ? tarifaRegistro.datos : null;
  const esDomicilioRegistro = metodoEnvioRegistro === "Domicilio";
  const tarifaDomicilioRegistro =
    esDomicilioRegistro && datosTarifaRegistro?.tipo === "domicilio" ? datosTarifaRegistro : null;
  const envioRegistroCargando = esDomicilioRegistro && estadoTarifaRegistro === "cargando";
  const envioRegistroError = esDomicilioRegistro && estadoTarifaRegistro === "error";
  const costoEnvioRegistro = tarifaDomicilioRegistro ? Number(tarifaDomicilioRegistro.valor) || 0 : 0;
  const textoEnvioRegistro = !ubicacionEntregaCompleta
    ? "Elige la ubicación"
    : metodoEnvioRegistro === "Transportadora"
      ? "Por transportadora · se cotiza"
      : envioRegistroCargando
        ? "Calculando…"
        : envioRegistroError
          ? "No disponible"
          : tarifaDomicilioRegistro?.gratis
            ? "Gratis"
            : tarifaDomicilioRegistro
              ? `$${costoEnvioRegistro.toLocaleString("es-CO")} · ${tarifaDomicilioRegistro.zona}`
              : "Por confirmar";
  // Misma fórmula que el servidor (shared/utils/totales.js): IVA solo sobre
  // productos; el envío pendiente no suma. Informativo: POST /panel recalcula.
  const totalesRegistro = calcularTotales({
    subtotal: subtotalPedido,
    costoEnvio: costoEnvioRegistro,
    ivaPorcentaje,
  });
  const montoTotalRegistro = totalesRegistro.total;
  // Misma regla que montoRequerido() del backend: 50 % redondeado a pesos.
  const abonoRequeridoRegistro = Math.round(montoTotalRegistro * 0.5);

  const departamentoTarifaNombre = departamentoEntrega?.nombre || "";
  const municipioTarifaNombre = municipioEntrega?.nombre || "";

  useEffect(() => {
    if (!claveTarifaRegistro) return undefined;
    const controlador = new AbortController();
    obtenerTarifaEnvio(
      {
        departamento: departamentoTarifaNombre,
        ciudad: municipioTarifaNombre,
        subtotal: subtotalPedido
      },
      { signal: controlador.signal }
    )
      .then((datos) => setTarifaRegistro({ clave: claveTarifaRegistro, estado: "ok", datos }))
      .catch((error) => {
        if (error?.name === "AbortError") return;
        setTarifaRegistro({ clave: claveTarifaRegistro, estado: "error", datos: null });
      });
    return () => controlador.abort();
  }, [claveTarifaRegistro, departamentoTarifaNombre, municipioTarifaNombre, subtotalPedido]);

  // Venta adicional: Σ precio × cantidad de las filas nuevas + IVA, sin envío
  // (referencial; el backend recalcula el precio desde la variante).
  const totalesNuevaVenta = calcularTotales({
    subtotal: sumarLineas(
      (productosNuevos || []).map((producto) => ({
        precio: Number(producto.precio) || 0,
        cantidad: Number(producto.cantidad) || 0,
      }))
    ),
    costoEnvio: 0,
    ivaPorcentaje,
  });
  const valorNuevaVenta = totalesNuevaVenta.total;
  // Lo que se paga ahora en la venta adicional (solo para mostrar).
  const abonadoNuevaVenta = pagoNuevaVenta === "aprobado" ? valorNuevaVenta : 0;
  const pedidoAdmiteAgregar = modoEdicion && formulario.estado === "Registrado";
  // Todas las filas nuevas deben estar completas: variante elegida, cantidad
  // entera dentro del stock y sin repetir variante entre filas nuevas.
  const productosNuevosValidos = (productosNuevos || []).length > 0 &&
    (productosNuevos || []).every((producto) => {
      if (!producto.id_variante) return false;
      const cantidad = Number(producto.cantidad);
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > Number(producto.stock)) return false;
      return (productosNuevos || []).filter(
        (fila) => String(fila.id_variante) === String(producto.id_variante)
      ).length === 1;
    });
  const comprobanteNuevaVentaValido =
    pagoNuevaVenta !== "comprobante" || (Boolean(archivoNuevaVenta) && !errorArchivoNuevaVenta);
  const puedeGuardarNuevaVenta =
    pedidoAdmiteAgregar && productosNuevosValidos && comprobanteNuevaVentaValido && !guardandoNuevaVenta;

  const limpiarErrorProductos = () => setErrores((actuales) => {
    if (!actuales.productos) return actuales;
    const siguientes = { ...actuales };
    delete siguientes.productos;
    return siguientes;
  });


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


  // =====================================================
  // FORMATEAR FECHA Y HORA
  // =====================================================

  const formatearFechaHora = (fecha) => {

    if (!fecha) return "—";

    const valor = new Date(fecha);

    if (Number.isNaN(valor.getTime())) {
      return String(fecha);
    }

    return valor.toLocaleString("es-CO", {
      dateStyle: "short",
      timeStyle: "short"
    });

  };


  // =====================================================
  // CLIENTES DISPONIBLES
  // =====================================================

  const clientesDisponibles = [
    ...new Map(
      pedidos.map((pedido) => [
        pedido.idCliente,
        {
          id: pedido.idCliente,
          nombre: pedido.cliente
        }
      ])
    ).values()
  ];


  // =====================================================
  // FILTRAR PEDIDOS
  // =====================================================

  const pedidosFiltrados = pedidos;


  // =====================================================
  // PAGINACIÓN DE LA TABLA
  // =====================================================

  const pedidosPaginados = pedidosFiltrados;


  // =========================================================
  // PRECARGA DE COMPROBANTES DE LOS PEDIDOS VISIBLES
  // =========================================================

  // GET /api/pedidos no incluye si hay comprobante, así que se consulta el
  // historial de las filas de la página para habilitar el icono correctamente.
  useEffect(() => {

    const pendientes = pedidosPaginados
      .map((pedido) => pedido.id)
      .filter(
        (id) =>
          comprobantesPorPedido[id] === undefined &&
          !comprobantesSolicitadosRef.current.has(id)
      );

    if (pendientes.length === 0) return undefined;

    let activo = true;

    for (const id of pendientes) {
      comprobantesSolicitadosRef.current.add(id);
    }

    Promise.all(
      pendientes.map(async (id) => {
        try {
          const historial =
            await obtenerComprobantesPedido(id);

          return [
            id,
            Array.isArray(historial) ? historial : []
          ];
        } catch {
          return [id, null];
        }
      })
    ).then((resultados) => {

      if (!activo) return;

      setComprobantesPorPedido((actual) => {

        const siguiente = { ...actual };

        for (const [id, historial] of resultados) {
          if (siguiente[id] === undefined) {
            siguiente[id] = historial;
          }
        }

        return siguiente;

      });

    });

    return () => {
      activo = false;
    };

  }, [pedidosPaginados, comprobantesPorPedido]);


  // Cierra el lightbox del comprobante con Esc.
  useEffect(() => {

    if (!lightboxComprobante) return undefined;

    const cerrarConEsc = (evento) => {

      if (evento.key === "Escape") {
        setLightboxComprobante(null);
      }

    };

    document.addEventListener("keydown", cerrarConEsc);

    return () => {
      document.removeEventListener("keydown", cerrarConEsc);
    };

  }, [lightboxComprobante]);


  // =========================================================
  // CERRAR DROPDOWN AL CLIC FUERA O AL HACER SCROLL
  // =========================================================

  useEffect(() => {

    const manejarClicFuera = (evento) => {

      if (
        evento.target.closest &&
        evento.target.closest(".pedido-estado-dropdown")
      ) {
        return;
      }

      setEstadoAbiertoId(null);

    };

    const cerrarPorScroll = () => {
      setEstadoAbiertoId(null);
    };

    document.addEventListener("click", manejarClicFuera);

    window.addEventListener("scroll", cerrarPorScroll, true);

    window.addEventListener("resize", cerrarPorScroll);

    return () => {

      document.removeEventListener("click", manejarClicFuera);

      window.removeEventListener("scroll", cerrarPorScroll, true);

      window.removeEventListener("resize", cerrarPorScroll);

    };

  }, []);


  // =====================================================
  // ABRIR AGREGAR
  // =====================================================

  const abrirAgregar = () => {

    setConsultaCliente("");
    setClienteSeleccionado(null);
    setResultadosClientes([]);
    setSelectorClienteAbierto(false);
    setErrorBusquedaClientes("");

    const numero =
      String(
        pedidos.length + 1
      ).padStart(3, "0");


    setFormulario({

      id: `PED-${numero}`,

      idCliente: "",

      cliente: "",

      fecha: fechaHoyBogota(),

      estado: "Registrado",

      metodoPago: "Transferencia",

      direccion: "",

      modalidad: "Pago anticipado",

      entrega: "",

      departamentoCodigo: "",

      municipioCodigo: "",

      barrio: "",

      abono: "0",

      productos: []

    });

    reiniciarVentaAdicional();


    setErrores({});

    setModoEdicion(false);

    setMostrarModal(true);

  };


  // =====================================================
  // ABRIR EDITAR
  // =====================================================

  const abrirEditar = (pedido) => {

    if (pedido.estado === "Entregado") {

      mostrarToast(
        "Los pedidos en estado Entregado no pueden ser modificados.",
        "error"
      );

      return;

    }

    if (esPedidoCerrado(pedido)) {
      mostrarToast(TEXTO_PEDIDO_CERRADO, "error");
      return;
    }


    setFormulario({

      id: pedido.id,

      idCliente: pedido.idCliente,

      cliente: pedido.cliente,

      fecha: pedido.fecha,

      estado: pedido.estado,

      metodoPago: pedido.metodoPago,

      direccion: pedido.direccion,

      modalidad: pedido.modalidad || "Pago anticipado",

      entrega: pedido.direccion || "",

      abono: "0",

      productos: pedido.productos

    });

    reiniciarVentaAdicional();


    setErrores({});

    setModoEdicion(true);

    setMostrarModal(true);

  };


  // =====================================================
  // CAMBIAR CAMPO
  // =====================================================

  const cambiarCampo = (
    campo,
    valor
  ) => {

    setFormulario(
      (actual) => ({
        ...actual,
        [campo]: valor
      })
    );

    if (String(valor).trim()) {
      setErrores(
        (actuales) => {
          if (!actuales[campo]) {
            return actuales;
          }

          const nuevos = { ...actuales };
          delete nuevos[campo];
          return nuevos;
        }
      );
    }

  };


  const agregarProducto = () => {
    limpiarErrorProductos();
    const idFila = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setFormulario((actual) => ({
      ...actual,
      productos: [...actual.productos, {
        id_fila: idFila,
        id_producto: null,
        id_variante: null,
        nombre: "",
        codigo: "",
        categoria: "",
        cantidad: "1",
        talla: "",
        color: "",
        precio: 0,
        stock: 0
      }]
    }));
  };


  const agregarProductoNuevo = () => {
    limpiarErrorProductos();
    const idFila = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setProductosNuevos((actuales) => [
      ...(actuales || []),
      {
        id_fila: idFila,
        id_producto: null,
        id_variante: null,
        nombre: "",
        codigo: "",
        categoria: "",
        cantidad: "1",
        talla: "",
        color: "",
        precio: 0,
        stock: 0
      }
    ]);
  };

  const eliminarProductoNuevo = (idFila) => {
    limpiarErrorProductos();
    setProductosNuevos((actuales) =>
      (actuales || []).filter((producto) => producto.id_fila !== idFila)
    );
  };

  const reemplazarProductoNuevo = (idFila, actualizado) => {
    limpiarErrorProductos();
    setProductosNuevos((actuales) =>
      (actuales || []).map((producto) =>
        producto.id_fila === idFila ? actualizado : producto
      )
    );
  };

  // Un archivo que no pasa validarComprobante no se queda seleccionado.
  const aplicarArchivoNuevaVenta = (archivo) => {
    if (!archivo) return;
    const error = validarComprobante(archivo);
    setArchivoNuevaVenta(error ? null : archivo);
    setErrorArchivoNuevaVenta(error);
  };

  const seleccionarArchivoNuevaVenta = (evento) => {
    aplicarArchivoNuevaVenta(evento.target.files?.[0] || null);
    // Permite volver a elegir el mismo archivo después de quitarlo.
    evento.target.value = "";
  };

  const quitarArchivoNuevaVenta = () => {
    setArchivoNuevaVenta(null);
    setErrorArchivoNuevaVenta("");
  };

  const soltarArchivoNuevaVenta = (evento) => {
    evento.preventDefault();
    setArrastrandoNuevaVenta(false);
    if (guardandoNuevaVenta) return;
    aplicarArchivoNuevaVenta(evento.dataTransfer?.files?.[0] || null);
  };

  // =====================================================
  // ACTUALIZAR PRODUCTO
  // =====================================================



  // =====================================================
  // ELIMINAR PRODUCTO
  // =====================================================

  const eliminarProducto = (index) => {
    limpiarErrorProductos();

    setFormulario(
      (actual) => ({
        ...actual,

        productos:
          actual.productos.filter(
            (_, i) => i !== index
          )

      })
    );

  };


  // =====================================================
  // GUARDAR PEDIDO
  // =====================================================

  // Crea la VENTA ADICIONAL con las filas nuevas. Solo se envían variante y
  // cantidad (el precio lo pone el backend). El backend no tiene clave de
  // idempotencia: el ref + el botón bloqueado evitan el doble clic.
  const agregarProductosEdit = async () => {
    if (guardandoNuevaVentaRef.current || !formulario.id || !puedeGuardarNuevaVenta) {
      return;
    }
    const items = (productosNuevos || []).map(({ id_variante, cantidad }) => ({
      id_variante: Number(id_variante),
      cantidad: Number(cantidad)
    }));
    const idPedido = formulario.id;
    const modoPago = pagoNuevaVenta;
    const archivo = archivoNuevaVenta;

    guardandoNuevaVentaRef.current = true;
    setGuardandoNuevaVenta(true);
    try {
      const respuesta = await crearVentaAdicional(idPedido, {
        items,
        pago: modoPago === "aprobado" ? "aprobado" : "ninguno",
        metodoPago: metodoPagoNuevaVenta
      });
      const venta = respuesta?.venta || {};
      const codigo = venta.codigo || (venta.id_venta ? `V-${String(venta.id_venta).padStart(5, "0")}` : "");

      // La venta ya existe: un fallo del comprobante solo se avisa.
      let comprobanteFallo = false;
      if (modoPago === "comprobante" && archivo && venta.id_venta) {
        try {
          await subirComprobantePedido(idPedido, archivo, { idVenta: venta.id_venta });
        } catch {
          comprobanteFallo = true;
        }
      }

      if (comprobanteFallo) {
        mostrarToast("La venta se creó, pero no se pudo subir el comprobante", "error");
      } else {
        mostrarToast(`Productos agregados al pedido${codigo ? ` (venta ${codigo})` : ""}`);
      }

      reiniciarVentaAdicional();
      cerrarModal();

      try {
        await refrescarPedidos();
      } catch {
        // La venta ya quedó guardada; un fallo de recarga no la revierte.
      }

      if (mostrarDetalle && pedidoSeleccionado?.id === String(idPedido)) {
        try {
          const actualizado = await obtenerPedido(idPedido);
          setPedidoSeleccionado(mapearPedidoBackend(actualizado));
        } catch {
          // El detalle se actualiza al volver a abrirlo.
        }
      }
    } catch (error) {
      // El modal queda abierto con las filas intactas; las filas vuelven a
      // consultar las existencias por si el stock cambió.
      mostrarToast(error?.message || "No se pudieron agregar los productos", "error");
      setVersionStockNuevos((actual) => actual + 1);
    } finally {
      guardandoNuevaVentaRef.current = false;
      setGuardandoNuevaVenta(false);
    }
  };

  const guardarPedido = async () => {

    const nuevosErrores = {};

    // Con la edición completa desactivada solo se cambia el estado: no se
    // validan (ni se envían) el resto de campos, que están en solo lectura.
    if (!soloEstadoEditable) {

      if (!formulario.idCliente) {
        nuevosErrores.idCliente = "Selecciona un cliente.";
      }

      if (!formulario.cliente) {
        nuevosErrores.cliente = "Selecciona un cliente válido.";
      }

      if (!formulario.entrega.trim()) {
        nuevosErrores.direccion = "Este campo es obligatorio.";
      }

      // Registrar: la ubicación decide el envío (Domicilio en el Valle de
      // Aburrá, con barrio obligatorio como en el checkout; fuera,
      // Transportadora).
      if (!modoEdicion) {
        if (!departamentoEntrega) {
          nuevosErrores.departamento = "Selecciona un departamento.";
        }
        if (!municipioEntrega) {
          nuevosErrores.municipio = "Selecciona una ciudad o municipio.";
        }
        if (entregaEnValle && !String(formulario.barrio || "").trim()) {
          nuevosErrores.barrio = "Este campo es obligatorio.";
        }
      }

      if (formulario.productos.length === 0) {
        nuevosErrores.productos = "Agrega al menos un producto al pedido.";
      }

    }

    setErrores(nuevosErrores);

    if (
      Object.keys(nuevosErrores).length > 0
    ) {

      return;

    }


    if (modoEdicion) {

      setConfirmarEdicion(true);

      return;

    } else {
      // Sin tarifa confirmada no se registra un pedido a domicilio.
      if (envioRegistroCargando || envioRegistroError) {
        mostrarToast(
          envioRegistroCargando
            ? "Estamos calculando el costo de envío. Espera un momento."
            : "No se pudo calcular el costo de envío. Reintenta antes de crear el pedido.",
          "error"
        );
        return;
      }
      const claveIdempotencia = typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        await crearPedidoPanel({
          id_cliente: Number(formulario.idCliente),
          modalidad: formulario.modalidad,
          // Mismo formato que espera POST /panel (validarEntrega): el
          // servidor valida la zona por código DANE y recalcula el envío.
          entrega: {
            nombre_entrega: formulario.cliente,
            telefono_entrega: clienteSeleccionado?.telefono || "",
            departamento_codigo: formulario.departamentoCodigo,
            municipio_codigo: formulario.municipioCodigo,
            direccion: formulario.entrega.trim(),
            ...(entregaEnValle ? { barrio: String(formulario.barrio || "").trim() } : {}),
            metodo_envio: metodoEnvioRegistro
          },
          abono: Number(formulario.abono) || 0,
          items: (formulario.productos || []).map(({ id_variante, cantidad }) => ({
            id_variante: Number(id_variante),
            cantidad: Number(cantidad)
          })),
          clave_idempotencia: claveIdempotencia
        });
        await refrescarPedidos();
        mostrarToast("Pedido creado con éxito");
        setFormulario((actual) => ({ ...actual, fecha: fechaHoyBogota() }));
        cerrarModal();
      } catch (error) {
        if (error?.status === 409) {
          setErrores({ productos: error.message || "El stock cambió. Revisa las cantidades del pedido." });
        }
        // Campo de entrega señalado por el backend -> bajo su input.
        const campoEntrega = {
          departamento_codigo: "departamento",
          municipio_codigo: "municipio",
          barrio: "barrio",
          direccion: "direccion"
        }[error?.campo];
        if (campoEntrega) {
          setErrores((actuales) => ({ ...actuales, [campoEntrega]: error.message }));
        }
        mostrarToast(error?.message || "No se pudo crear el pedido", "error");
      }
      return;
    }

  };


  const confirmarEdicionPedido = async () => {

    // Solo el estado es persistible en el backend. Si el estado no cambió no
    // se llama a la API; si cambió se actualiza y se refresca la fila.
    if (!EDICION_COMPLETA_PEDIDO) {

      const pedidoActual = pedidos.find(
        (pedido) => pedido.id === formulario.id
      );

      setConfirmarEdicion(false);

      if (pedidoActual && formulario.estado !== pedidoActual.estado) {
        await aplicarEstadoBackend(pedidoActual, formulario.estado);
      }

      cerrarModal();

      return;

    }

    const total =
      (formulario.productos || []).reduce(
        (suma, producto) =>
          suma +
          Number(producto.precio) *
          Number(producto.cantidad),
        0
      );

    setPedidos(
      (actuales) =>
        actuales.map(
          (pedido) =>
            pedido.id === formulario.id
              ? {
                  ...pedido,
                  idCliente:
                    formulario.idCliente,
                  cliente:
                    formulario.cliente,
                  fecha:
                    formulario.fecha,
                  estado:
                    formulario.estado,
                  metodoPago:
                    formulario.metodoPago,
                  direccion:
                    formulario.direccion,
                  productos:
                    formulario.productos,
                  total:
                    total ||
                    pedido.total
                }
              : pedido
        )
    );

    setConfirmarEdicion(false);

    cerrarModal();

  };


  // =====================================================
  // AVANZAR ESTADO
  // =====================================================

  // Persiste el nuevo estado en el backend y refresca la fila.
  const aplicarEstadoBackend = async (
    pedido,
    nuevoEstado,
    mensajeExito = "Estado actualizado con éxito"
  ) => {

    try {

      const actualizado = await cambiarEstadoPedidoApi(
        pedido.id,
        nuevoEstado
      );

      setPedidos((prev) =>
        prev.map((item) =>
          item.id === pedido.id
            ? mapearPedidoBackend(actualizado)
            : item
        )
      );

      mostrarToast(mensajeExito);

    } catch (error) {

      mostrarToast(
        error?.message || "No se pudo cambiar el estado",
        "error"
      );

    }

  };


  const actualizarPedidoEnPantalla = (actualizado) => {
    const mapeado = mapearPedidoBackend(actualizado);

    setPedidos((prev) =>
      prev.map((item) =>
        item.id === mapeado.id ? mapeado : item
      )
    );

    setPedidoSeleccionado((prev) =>
      prev && prev.id === mapeado.id ? mapeado : prev
    );

    setPedidoAbonos((prev) =>
      prev && prev.id === mapeado.id ? mapeado : prev
    );
  };


  const ejecutarAccionPago = async () => {
    if (!pedidoPagoAccion) return;

    const { pedido, accion } = pedidoPagoAccion;

    setPedidoPagoAccion(null);

    if (esPedidoCerrado(pedido)) {
      mostrarToast(TEXTO_PEDIDO_CERRADO, "error");
      return;
    }
    setPagoEnProceso(true);

    try {
      const actualizado =
        accion === "confirmar"
          ? await confirmarPagoPedido(pedido.id)
          : await rechazarPagoPedido(pedido.id);

      actualizarPedidoEnPantalla(actualizado);

      mostrarToast(
        accion === "confirmar"
          ? "Pago confirmado con éxito"
          : "Pago rechazado"
      );
    } catch (error) {
      mostrarToast(
        error?.message || "No se pudo actualizar el pago",
        "error"
      );
    } finally {
      setPagoEnProceso(false);
    }
  };


  // =========================================================
  // CANCELAR PEDIDO
  // =========================================================

  const cancelarPedido = (pedido) => {

    if (pedido.estado === "Entregado" || pedido.estado === "Cancelado") {
      mostrarToast(
        pedido.estado === "Cancelado"
          ? "Este pedido ya está cancelado."
          : "No se puede cancelar un pedido que ya fue entregado.",
        "error"
      );
      return;
    }
    setPedidoACancelar(pedido);
  };


  // Ejecuta la cancelación real cuando el usuario confirma en la tarjeta.
  const confirmarCancelarPedido = async () => {
    if (!pedidoACancelar) return;

    const pedido = pedidoACancelar;

    setPedidoACancelar(null);

    await aplicarEstadoBackend(
      pedido,
      "Cancelado",
      "Pedido cancelado correctamente."
    );
  };


  // =========================================================
  // ABRIR DROPDOWN CAMBIAR ESTADO
  // =========================================================

  const abrirCambiarEstado = (pedido, evento) => {

    evento.stopPropagation();

    if (estadoAbiertoId === pedido.id) {

      setEstadoAbiertoId(null);

      return;

    }

    const rect =
      evento.currentTarget.getBoundingClientRect();

    setMenuPos({
      top: rect.bottom + 6,
      left: Math.max(10, rect.right - 170)
    });

    setEstadoAbiertoId(pedido.id);

  };


  // =========================================================
  // CAMBIAR ESTADO DESDE EL DROPDOWN
  // =========================================================

  const cambiarEstadoPedido = (pedido, nuevoEstado) => {

    setEstadoAbiertoId(null);

    if (nuevoEstado === pedido.estado) {

      return;

    }

    if (nuevoEstado === "Cancelado") {

      cancelarPedido(pedido);

      return;

    }

    // Sin comprobante aprobado no se avanza (el backend también responde 409).
    if (pedido.reglaComprobante && !pedido.reglaComprobante.permitido) {

      mostrarToast(textoSinComprobante(pedido), "error");

      return;

    }

    aplicarEstadoBackend(pedido, nuevoEstado);

  };


  // =========================================================
  // COMPROBANTES DE PAGO
  // =========================================================

  const pedidoTieneComprobante = (id) => {
    const historial = comprobantesPorPedido[id];

    return (
      Array.isArray(historial) &&
      historial.length > 0
    );
  };


  const comprobanteConsultado = (id) =>
    comprobantesPorPedido[id] !== undefined;


  const abrirComprobante = async (pedido) => {

    if (lightboxComprobante?.url) {
      URL.revokeObjectURL(lightboxComprobante.url);
    }

    setLightboxComprobante(null);
    setMostrarComprobante(true);
    setPedidoComprobante(pedido);
    setComprobantes([]);
    setErrorComprobantes("");
    setConfirmarAprobarComprobante(false);
    setMostrarRechazoComprobante(false);
    setMotivoRechazo("");
    setErrorMotivoRechazo("");
    limpiarCorreccion();
    setCargandoComprobantes(true);

    try {

      const historial =
        await obtenerComprobantesPedido(pedido.id);

      const lista = Array.isArray(historial)
        ? historial
        : [];

      setComprobantes(lista);

      setComprobantesPorPedido((actual) => ({
        ...actual,
        [pedido.id]: lista
      }));

    } catch (error) {

      setErrorComprobantes(
        error?.message ||
          "No se pudo cargar el historial de comprobantes"
      );

      setComprobantesPorPedido((actual) => ({
        ...actual,
        [pedido.id]: null
      }));

    } finally {

      setCargandoComprobantes(false);

    }

  };


  const cerrarComprobante = () => {

    if (lightboxComprobante?.url) {
      URL.revokeObjectURL(lightboxComprobante.url);
    }

    setMostrarComprobante(false);
    setPedidoComprobante(null);
    setComprobantes([]);
    setErrorComprobantes("");
    setConfirmarAprobarComprobante(false);
    setMostrarRechazoComprobante(false);
    setMotivoRechazo("");
    setErrorMotivoRechazo("");
    limpiarCorreccion();
    setLightboxComprobante(null);

  };


  const mensajeErrorComprobante = (error) => {

    if (error?.status === 403) {
      return "No tienes permisos para revisar comprobantes.";
    }

    if (error?.status === 409) {
      return (
        error?.message ||
        "El comprobante ya fue revisado por otro usuario."
      );
    }

    return (
      error?.message ||
      "No se pudo procesar el comprobante."
    );

  };


  const quitarComprobantesDelPedido = (pedidoId) => {

    comprobantesSolicitadosRef.current.delete(pedidoId);

    setComprobantesPorPedido((actual) => {

      const siguiente = { ...actual };

      delete siguiente[pedidoId];

      return siguiente;

    });

  };


  const ejecutarAprobarComprobante = async () => {

    if (!pedidoComprobante || esPedidoCerrado(pedidoComprobante)) return;

    const comprobante = comprobantes[0];

    if (!comprobante || comprobante.estado !== "Pendiente") {
      return;
    }

    const pedidoId = pedidoComprobante.id;

    setConfirmarAprobarComprobante(false);
    setComprobanteEnProceso(true);

    try {

      const respuesta =
        await aprobarComprobantePedido(
          pedidoId,
          comprobante.id
        );

      try {
        await refrescarPedidos();
      } catch {
        // La decisión ya quedó guardada; el fallo de recarga no la revierte.
      }

      quitarComprobantesDelPedido(pedidoId);

      cerrarComprobante();

      if (respuesta?.correo_enviado === false) {
        mostrarToast(
          "Comprobante aprobado. La acción se guardó, pero el correo al cliente no salió.",
          "advertencia"
        );
      } else {
        mostrarToast("Comprobante aprobado con éxito");
      }

    } catch (error) {

      mostrarToast(
        mensajeErrorComprobante(error),
        "error"
      );

    } finally {

      setComprobanteEnProceso(false);

    }

  };


  const abrirRechazoComprobante = () => {

    if (esPedidoCerrado(pedidoComprobante)) return;

    limpiarCorreccion();
    setMostrarRechazoComprobante(true);
    setMotivoRechazo("");
    setErrorMotivoRechazo("");

  };


  function limpiarCorreccion() {
    setMostrarCorreccionComprobante(false);
    setMotivoCorreccion("");
    setErrorMotivoCorreccion("");
    setRegistrarAbonoCorreccion(false);
    setMontoCorreccion("");
    setErrorMontoCorreccion("");
    setConfirmarCorreccion(false);
  }


  const abrirCorreccionComprobante = () => {

    if (esPedidoCerrado(pedidoComprobante)) return;

    setMostrarRechazoComprobante(false);
    limpiarCorreccion();
    setMostrarCorreccionComprobante(true);

  };


  // Valida el formulario en el cliente; devuelve los datos listos para
  // enviar o null si hay errores (que quedan visibles en el formulario).
  const validarCorreccion = () => {

    const motivo = motivoCorreccion.trim();
    let valido = true;

    if (motivo.length < 10 || motivo.length > 500) {
      setErrorMotivoCorreccion(
        "El motivo debe tener entre 10 y 500 caracteres."
      );
      valido = false;
    }

    let monto = null;

    if (registrarAbonoCorreccion) {
      const { falta } = resumenPagoRequerido(pedidoComprobante);
      monto = Number(String(montoCorreccion).replace(/[^\d]/g, ""));

      if (!Number.isFinite(monto) || monto <= 0) {
        setErrorMontoCorreccion("Indica el monto recibido (mayor que 0).");
        valido = false;
      } else if (falta <= 0) {
        setErrorMontoCorreccion(
          "El pedido ya cubre el monto requerido: no hace falta registrar un abono."
        );
        valido = false;
      } else if (monto >= falta) {
        setErrorMontoCorreccion(
          `El monto debe ser menor a lo que falta (${formatearPesos(falta)}). Si cubre lo que falta, usa "Aprobar".`
        );
        valido = false;
      }
    }

    return valido
      ? { motivo, registrarAbono: registrarAbonoCorreccion, monto }
      : null;

  };


  const pedirConfirmacionCorreccion = () => {

    if (!pedidoComprobante || esPedidoCerrado(pedidoComprobante)) return;

    if (validarCorreccion()) {
      setConfirmarCorreccion(true);
    }

  };


  const ejecutarCorreccionComprobante = async () => {

    setConfirmarCorreccion(false);

    if (!pedidoComprobante || esPedidoCerrado(pedidoComprobante)) return;

    const comprobante = comprobantes[0];

    if (!comprobante || comprobante.estado !== "Pendiente") {
      return;
    }

    const datos = validarCorreccion();

    if (!datos) return;

    const pedidoId = pedidoComprobante.id;

    setComprobanteEnProceso(true);

    try {

      const respuesta =
        await solicitarCorreccionComprobantePedido(
          pedidoId,
          comprobante.id,
          datos
        );

      try {
        await refrescarPedidos();
      } catch {
        // La decisión ya quedó guardada; el fallo de recarga no la revierte.
      }

      quitarComprobantesDelPedido(pedidoId);

      cerrarComprobante();

      const textoAbono = respuesta?.abono_registrado
        ? ` y se registró un abono de ${formatearPesos(respuesta?.monto_abonado ?? datos.monto)}`
        : "";

      if (respuesta?.correo_enviado === false) {
        mostrarToast(
          `Corrección solicitada${textoAbono}. La acción se guardó, pero el correo al cliente no salió.`,
          "advertencia"
        );
      } else {
        mostrarToast(
          `Corrección solicitada${textoAbono}. Se avisó al cliente por correo.`
        );
      }

    } catch (error) {

      if (error?.campo === "motivo") {
        setErrorMotivoCorreccion(
          error?.message || "El motivo no es válido."
        );
      } else if (error?.campo === "monto") {
        setErrorMontoCorreccion(
          error?.message || "El monto no es válido."
        );
      } else {
        mostrarToast(
          mensajeErrorComprobante(error),
          "error"
        );
      }

    } finally {

      setComprobanteEnProceso(false);

    }

  };


  const ejecutarRechazarComprobante = async () => {

    if (!pedidoComprobante || esPedidoCerrado(pedidoComprobante)) return;

    const comprobante = comprobantes[0];

    if (!comprobante || comprobante.estado !== "Pendiente") {
      return;
    }

    const motivo = motivoRechazo.trim();

    if (motivo.length < 5 || motivo.length > 300) {

      setErrorMotivoRechazo(
        "El motivo debe tener entre 5 y 300 caracteres."
      );

      return;

    }

    const pedidoId = pedidoComprobante.id;

    setComprobanteEnProceso(true);

    try {

      const respuesta =
        await rechazarComprobantePedido(
          pedidoId,
          comprobante.id,
          motivo
        );

      try {
        await refrescarPedidos();
      } catch {
        // La decisión ya quedó guardada; el fallo de recarga no la revierte.
      }

      quitarComprobantesDelPedido(pedidoId);

      cerrarComprobante();

      if (respuesta?.correo_enviado === false) {
        mostrarToast(
          "Comprobante rechazado. La acción se guardó, pero el correo al cliente no salió.",
          "advertencia"
        );
      } else {
        mostrarToast("Comprobante rechazado");
      }

    } catch (error) {

      if (error?.campo === "motivo") {
        setErrorMotivoRechazo(
          error?.message ||
            "El motivo del rechazo no es válido."
        );
      } else {
        mostrarToast(
          mensajeErrorComprobante(error),
          "error"
        );
      }

    } finally {

      setComprobanteEnProceso(false);

    }

  };


  // =====================================================
  // VER DETALLE
  // =====================================================

  // Elemento que abrió la vista de detalle (ícono de ojo): recibe el foco
  // al volver a la lista.
  const disparadorDetalleRef = useRef(null);

  const verDetalle = (pedido) => {

    disparadorDetalleRef.current =
      typeof document !== "undefined" ? document.activeElement : null;

    setPedidoSeleccionado(pedido);

    setPagosDetalle([]);
    setCorreccionDetalle(null);
    setErrorPagos("");
    setCargandoPagos(true);

    setMostrarDetalle(true);

  };


  // =====================================================
  // REGISTRAR ABONO (modal "Abonos del pedido" o vista de detalle)
  // =====================================================

  // Saldo que muestra el modal de abonos (totales del backend o, mientras
  // cargan, el de la fila del pedido).
  const saldoModalAbonos = Number(
    totalesAbonosPedido?.saldo_pendiente ?? pedidoAbonos?.saldo
  ) || 0;
  const totalModalAbonos = Number(
    totalesAbonosPedido?.total ?? pedidoAbonos?.total
  ) || 0;
  const abonadoModalAbonos = Number(
    totalesAbonosPedido?.total_abonado ?? pedidoAbonos?.totalPagado
  ) || 0;
  // Barra "N% abonado" con los mismos valores que muestran las tarjetas.
  const porcentajeModalAbonos = totalModalAbonos > 0
    ? Math.min(100, Math.max(0, Math.round((abonadoModalAbonos / totalModalAbonos) * 100)))
    : 0;

  // Mismas condiciones que tenía el botón en "Ver detalle".
  const puedeRegistrarAbono = tienePermiso(user, "Abonos", "Crear");
  const motivoSinAbonoDe = (pedido, saldo) =>
    !pedido
      ? ""
      : pedido.estado === "Cancelado"
        ? "El pedido está cancelado"
        : saldo <= 0
          ? "Pedido pagado por completo"
          : "";
  const motivoSinAbono = motivoSinAbonoDe(pedidoAbonos, saldoModalAbonos);
  const saldoDetalle = Number(pedidoSeleccionado?.saldo) || 0;
  const motivoSinAbonoDetalle = motivoSinAbonoDe(pedidoSeleccionado, saldoDetalle);

  // Desde dónde se abrió el formulario: "abonos" (modal) o "detalle"
  // (vista de pantalla completa). Define el pedido y el saldo a validar.
  const desdeDetalle = origenFormularioAbono === "detalle";
  const pedidoFormularioAbono = desdeDetalle ? pedidoSeleccionado : pedidoAbonos;
  const saldoFormularioAbono = desdeDetalle ? saldoDetalle : saldoModalAbonos;

  const reiniciarFormularioAbono = (monto = "") => {
    setFormularioAbono({
      monto,
      metodo: "Efectivo",
      referencia: "",
      observacion: ""
    });
    setErroresAbono({});
    setEnviandoAbono(false);
  };

  const abrirFormularioAbono = (origen = "abonos") => {
    const enDetalle = origen === "detalle";
    if (enDetalle ? motivoSinAbonoDetalle : motivoSinAbono) return;

    // Monto inicial = saldo pendiente.
    reiniciarFormularioAbono(String(enDetalle ? saldoDetalle : saldoModalAbonos));
    setOrigenFormularioAbono(origen);
    setMostrarFormularioAbono(true);

    obtenerConfiguracionAbonos()
      .then((respuesta) => {
        setMontoMinimoAbono(
          Number(
            respuesta?.monto_minimo ??
              respuesta?.montoMinimo ??
              1
          ) || 1
        );
      })
      .catch(() => {});
  };


  const generarClaveIdempotenciaAbono = () => {
    if (crypto?.randomUUID) {
      return crypto.randomUUID().slice(0, 80);
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  };

  const parsearMontoAbono = (valor) => {
    const numero = Number(String(valor).replace(",", "."));
    return Number.isFinite(numero) ? numero : 0;
  };

  // Misma validación y misma llamada que tenía "Ver detalle"; sobre el
  // pedido desde el que se abrió el formulario.
  const enviarAbono = async () => {
    if (enviandoAbono || !pedidoFormularioAbono) return;

    const idPedido = pedidoFormularioAbono.id;
    const monto = parsearMontoAbono(formularioAbono.monto);
    const nuevosErrores = {};

    if (!monto || monto <= 0) {
      nuevosErrores.monto = "Escribe el monto del abono.";
    } else if (montoMinimoAbono > 0 && monto < montoMinimoAbono) {
      nuevosErrores.monto = `El monto debe ser al menos ${formatearPrecio(montoMinimoAbono)}.`;
    } else if (monto > saldoFormularioAbono) {
      nuevosErrores.monto = `El abono no puede superar el saldo pendiente (${formatearPrecio(saldoFormularioAbono)}).`;
    }

    setErroresAbono(nuevosErrores);

    if (Object.keys(nuevosErrores).length > 0) return;

    setEnviandoAbono(true);

    try {
      const respuesta = await registrarAbonoPedido(idPedido, {
        monto,
        metodo: formularioAbono.metodo,
        referencia: formularioAbono.referencia.trim(),
        observacion: formularioAbono.observacion.trim(),
        claveIdempotencia: generarClaveIdempotenciaAbono()
      });

      mostrarToast("Abono registrado con éxito");

      setMostrarFormularioAbono(false);
      setFormularioAbono({
        monto: "",
        metodo: "Efectivo",
        referencia: "",
        observacion: ""
      });
      setErroresAbono({});

      const totales = respuesta?.pedido || null;
      const totalAbonado = Number(totales?.total_abonado);
      const saldoPendiente = Number(totales?.saldo_pendiente);
      const estadoMontoCrudo = totales?.estado_monto;
      const estadoMonto = estadoMontoCrudo
        ? ({
            "Pendiente de pago": "Pendiente",
            "Abono parcial": "Pago parcial",
            Pagado: "Pagado"
          }[estadoMontoCrudo] || estadoMontoCrudo)
        : respuesta?.saldo_pendiente <= 0
          ? "Pagado"
          : "Pago parcial";

      const actualizarPagos = (actual) => {
        if (!actual) return actual;
        return {
          ...actual,
          totalPagado: Number.isFinite(totalAbonado)
            ? totalAbonado
            : actual.totalPagado,
          saldo: Number.isFinite(saldoPendiente)
            ? saldoPendiente
            : Math.max(0, actual.total - actual.totalPagado),
          estadoPagoEtiqueta: estadoMonto
        };
      };

      // Resumen del modal al instante con los totales que devuelve el POST.
      const modalAbierto = pedidoAbonos?.id !== undefined &&
        String(pedidoAbonos.id) === String(idPedido);
      if (totales && modalAbierto) {
        setTotalesAbonosPedido((actual) => ({ ...(actual || {}), ...totales, estado_monto: estadoMonto }));
      }

      // Detalle abierto debajo del modal (si es el mismo pedido).
      const detalleAbierto = pedidoSeleccionado?.id !== undefined &&
        String(pedidoSeleccionado.id) === String(idPedido);
      if (detalleAbierto) {
        setPedidoSeleccionado(actualizarPagos);
      }

      setPedidos((actuales) =>
        actuales.map((pedido) =>
          pedido.id === String(idPedido)
            ? {
                ...pedido,
                totalPagado: Number.isFinite(totalAbonado)
                  ? totalAbonado
                  : pedido.totalPagado,
                saldo: Number.isFinite(saldoPendiente)
                  ? saldoPendiente
                  : pedido.saldo,
                estadoPagoEtiqueta: estadoMonto
              }
            : pedido
        )
      );

      // Refresca tabla, resumen y barra del modal (y el historial del
      // detalle si está abierto) sin recargar la página.
      try {
        const historial = await obtenerAbonosPedido(idPedido);
        const abonos = Array.isArray(historial?.abonos) ? historial.abonos : [];
        if (modalAbierto) {
          setAbonosPedido(abonos);
          if (historial?.totales) setTotalesAbonosPedido(historial.totales);
          setCorreccionAbonosPedido(historial?.correccion || null);
        }
        if (detalleAbierto) {
          setPagosDetalle(abonos);
          setCorreccionDetalle(historial?.correccion || null);
        }
      } catch {
        // El abono ya quedó guardado; el fallo de recarga no lo revierte.
      }
    } catch (error) {
      mostrarToast(
        error?.message || "No se pudo registrar el abono",
        "error"
      );
    } finally {
      setEnviandoAbono(false);
    }
  };

  /* =====================================================
     CARGAR PAGOS DEL PEDIDO EN EL DETALLE
     ===================================================== */

  useEffect(() => {

    if (!mostrarDetalle || !pedidoSeleccionado?.id) {
      return undefined;
    }

    let activo = true;

    obtenerAbonosPedido(pedidoSeleccionado.id)
      .then((respuesta) => {
        if (!activo) return;
        setPagosDetalle(
          Array.isArray(respuesta?.abonos) ? respuesta.abonos : []
        );
        setCorreccionDetalle(respuesta?.correccion || null);
        setCargandoPagos(false);
      })
      .catch((error) => {
        if (!activo) return;
        setPagosDetalle([]);
        setCorreccionDetalle(null);
        setErrorPagos(
          error?.message || "No se pudo cargar el historial de pagos"
        );
        setCargandoPagos(false);
      });

    return () => {
      activo = false;
    };

  }, [mostrarDetalle, pedidoSeleccionado]);


  // =====================================================
  // CERRAR MODAL
  // =====================================================

  const cerrarModal = () => {

    setMostrarModal(false);

    setModoEdicion(false);

  };


  // =====================================================
  // CERRAR DETALLE
  // =====================================================

  const cerrarDetalle = () => {

    if (enviandoAbono) return;

    setMostrarDetalle(false);

    setPedidoSeleccionado(null);

    if (origenFormularioAbono === "detalle") setMostrarFormularioAbono(false);

    // Devuelve el foco al ícono de ojo (si sigue en la lista).
    const disparador = disparadorDetalleRef.current;
    disparadorDetalleRef.current = null;
    requestAnimationFrame(() => {
      if (disparador?.isConnected) disparador.focus?.();
    });

  };


  // =====================================================
  // VER ABONOS
  // =====================================================

  const verAbonos = (pedido) => {
    setPedidoAbonos(pedido);
    setAbonosPedido([]);
    setTotalesAbonosPedido(null);
    setCorreccionAbonosPedido(null);
    setErrorAbonosPedido("");
    setMostrarFormularioAbono(false);
    reiniciarFormularioAbono();
    setMostrarAbonos(true);
  };


  // =====================================================
  // CERRAR ABONOS
  // =====================================================

  const cerrarAbonos = () => {
    // No se cierra a mitad de un guardado.
    if (enviandoAbono) return;
    setMostrarAbonos(false);
    setPedidoAbonos(null);
    setMostrarFormularioAbono(false);
  };

  useEffect(() => {
    if (!mostrarAbonos || !pedidoAbonos?.id) return undefined;
    let activo = true;
    setCargandoAbonosPedido(true);
    setErrorAbonosPedido("");
    obtenerAbonosPedido(pedidoAbonos.id)
      .then((respuesta) => {
        if (activo) {
          setAbonosPedido(Array.isArray(respuesta?.abonos) ? respuesta.abonos : []);
          setTotalesAbonosPedido(respuesta?.totales || null);
          setCorreccionAbonosPedido(respuesta?.correccion || null);
        }
      })
      .catch((error) => {
        if (!activo) return;
        const mensaje = error?.message || "No se pudo cargar el historial de abonos";
        setErrorAbonosPedido(mensaje);
        mostrarToast(mensaje, "error");
      })
      .finally(() => {
        if (activo) setCargandoAbonosPedido(false);
      });
    return () => { activo = false; };
  }, [mostrarAbonos, pedidoAbonos, mostrarToast]);

  useEffect(() => {
    if (!mostrarAbonos) return undefined;
    // Mismo efecto que cerrarAbonos; no cierra a mitad de un guardado.
    const cerrarConEscape = (evento) => {
      if (evento.key !== "Escape" || enviandoAbono) return;
      setMostrarAbonos(false);
      setPedidoAbonos(null);
      setMostrarFormularioAbono(false);
    };
    window.addEventListener("keydown", cerrarConEscape);
    return () => window.removeEventListener("keydown", cerrarConEscape);
  }, [mostrarAbonos, enviandoAbono]);


  // =====================================================
  // RENDER
  // =====================================================

  const ultimoComprobante = comprobantes[0] || null;

  const comprobantePendiente =
    ultimoComprobante?.estado === "Pendiente";


  return (

    <div className="pedidos-page">


      {/* =================================================
          ENCABEZADO
      ================================================= */}

      <div className="pedidos-header">

        <div className="pedidos-title">

          <h2>
            Pedidos
          </h2>

          <p>
            Gestiona y controla los pedidos realizados por los clientes.
          </p>

        </div>


        <div className="pedidos-actions">


          {/* BUSCADOR */}

          {puedeConsultar && (

          <div className="pedidos-search">

            <Search size={18} />

            <input
              type="text"
              placeholder="Buscar pedidos..."
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
              }}
            />

          </div>

          )}


          {/* AGREGAR */}

          {puedeCrear && (

          <button
            type="button"
            className="pedidos-add-button"
            onClick={abrirAgregar}
          >

            <Plus size={18} />

            Registrar pedido

          </button>

          )}

        </div>

      </div>


      {/* =================================================
          TABLA
      ================================================= */}

      <div className="pedidos-table-container">

        <table className="pedidos-table">

          <thead>

            <tr>

              <th>CÓDIGO</th>

              <th>CLIENTE</th>

              <th>MODALIDAD</th>

              <th>TOTAL</th>

              <th>ABONADO</th>

              <th>SALDO</th>

              <th>ESTADO</th>

              <th>ESTADO DEL PAGO</th>

              <th>ACCIONES</th>

            </tr>

          </thead>


          <tbody>

            {pedidosPaginados.map(
              (pedido) => (

                <tr key={pedido.id}>


                  <td>

                    <strong className="pedido-id">

                      {pedido.id}

                    </strong>

                  </td>


                  <td>

                    <span className="pedido-cliente">

                      {pedido.cliente}

                    </span>

                  </td>


                  <td>

                    <span className="pedido-modalidad">

                      {etiquetaModalidad(pedido.modalidad)}

                    </span>

                  </td>


                  <td>

                    <div className="pedido-total-cell">

                      <strong className="pedido-total">

                        {formatearPrecio(
                          pedido.total
                        )}

                      </strong>

                      {pedido.estadoPago !== "No aplica" && (
                        <span
                          className={`pedido-pago-badge ${claseEstadoPago(
                            pedido.estadoPago
                          )}`}
                        >
                          {etiquetaEstadoPago(pedido.estadoPago)}
                        </span>
                      )}

                    </div>

                  </td>


                  <td>

                    <strong className="pedido-abonado">

                      {formatearPrecio(
                        pedido.totalPagado
                      )}

                    </strong>

                  </td>


                  <td>

                    <strong className="pedido-saldo">

                      {formatearPrecio(
                        pedido.saldo
                      )}

                    </strong>

                  </td>


                  <td>

                    <div
                      className="pedido-estado-cell"
                    >

                      <span
                        className={
                          pedido.estado ===
                          "Entregado"

                            ? "pedido-estado entregado"

                            : pedido.estado ===
                              "Despachado"

                            ? "pedido-estado despachado"

                            : pedido.estado ===
                              "En preparación"

                            ? "pedido-estado preparacion"

                            : pedido.estado ===
                              "Cancelado"

                            ? "pedido-estado cancelado"

                            : "pedido-estado registrado"
                        }
                      >

                        {pedido.estado}

                      </span>


                      {puedeCambiarEstado &&
                        SIGUIENTE_ESTADO[pedido.estado] && (

                        <Tooltip
                          texto={
                            pedido.reglaComprobante &&
                            !pedido.reglaComprobante.permitido
                              ? textoSinComprobante(pedido)
                              : "Siguiente estado"
                          }
                        >
                          <button
                            type="button"
                            className={
                              "pedido-estado-toggle" +
                              (estadoAbiertoId ===
                              pedido.id
                                ? " abierto"
                                : "")
                            }
                            onClick={(evento) =>
                              abrirCambiarEstado(
                                pedido,
                                evento
                              )
                            }
                          >

                            <ChevronDown size={14} />

                          </button>
                        </Tooltip>

                        )}


                      {(puedeCambiarEstado &&
                        SIGUIENTE_ESTADO[pedido.estado]) &&
                        estadoAbiertoId ===
                        pedido.id && (

                        <div
                          className="pedido-estado-dropdown"
                          style={{
                            top: menuPos.top,
                            left: menuPos.left
                          }}
                        >

                          {[
                            pedido.estado,
                            SIGUIENTE_ESTADO[pedido.estado]
                          ].map(
                            (estado) => {
                              const bloqueado =
                                estado !== pedido.estado &&
                                pedido.reglaComprobante &&
                                !pedido.reglaComprobante.permitido;

                              const boton = (
                                <button
                                  key={estado}
                                  type="button"
                                  className={
                                    "pedido-estado-option " +
                                    claseEstado(estado) +
                                    (estado ===
                                    pedido.estado
                                      ? " activo"
                                      : "") +
                                    (bloqueado ? " bloqueado" : "")
                                  }
                                  disabled={bloqueado}
                                  aria-disabled={bloqueado || undefined}
                                  onClick={() =>
                                    cambiarEstadoPedido(
                                      pedido,
                                      estado
                                    )
                                  }
                                >

                                  {estado}

                                </button>
                              );

                              return bloqueado ? (
                                <Tooltip
                                  key={estado}
                                  texto={textoSinComprobante(pedido)}
                                >
                                  {boton}
                                </Tooltip>
                              ) : (
                                boton
                              );
                            }
                          )}

                          {pedido.reglaComprobante &&
                            !pedido.reglaComprobante.permitido && (
                            <p className="pedido-estado-aviso" role="note">
                              {textoSinComprobante(pedido)}
                            </p>
                          )}

                        </div>

                      )}

                    </div>

                  </td>


                  <td>

                    <span
                      className={`pedido-estado-pago ${claseEstadoPagoMonto(
                        pedido.estadoPagoEtiqueta
                      )}`}
                    >
                      {etiquetaEstadoPago(pedido.estadoPagoEtiqueta)}
                    </span>

                  </td>


                  <td>

                    <div className="pedido-actions">


                      {/* VER */}

                      {puedeConsultar && (

                      <Tooltip texto="Ver pedido">
                        <button
                          type="button"
                          onClick={() =>
                            verDetalle(
                              pedido
                            )
                          }
                        >

                          <Eye size={18} />

                        </button>
                      </Tooltip>

                      )}


                      {/* COMPROBANTE */}

                      {puedeConsultar && (

                      <Tooltip texto={!comprobanteConsultado( pedido.id ) ? "Comprobando comprobante..." : pedidoTieneComprobante( pedido.id ) ? "Ver comprobante" : "Sin comprobante"}>
                        <button
                          type="button"
                          className={
                            pedidoTieneComprobante(
                              pedido.id
                            )
                              ? ""
                              : "disabled"
                          }
                          onClick={() => {
                            if (
                              pedidoTieneComprobante(
                                pedido.id
                              )
                            ) {
                              abrirComprobante(
                                pedido
                              );
                            } else {
                              mostrarToast(
                                "Este pedido aún no tiene un comprobante adjunto",
                                "error"
                              );
                            }
                          }}
                        >

                          <FileImage size={18} />

                        </button>
                      </Tooltip>

                      )}


                      {/* ABONOS */}

                      {puedeConsultar && (

                      <Tooltip texto="Ver abonos">
                        <button
                          type="button"
                          onClick={() =>
                            verAbonos(
                              pedido
                            )
                          }
                        >

                          <Receipt size={18} />

                        </button>
                      </Tooltip>

                      )}


                      {/* EDITAR */}

                        {puedeActualizar && (

                        <Tooltip texto={pedido.estado === "Entregado" ? "Pedido entregado: no se puede modificar" : esPedidoCerrado(pedido) ? TEXTO_PEDIDO_CERRADO : "Actualizar pedido"}>
                          <button
                            type="button"
                            aria-disabled={
                              pedido.estado === "Entregado" ||
                              esPedidoCerrado(pedido)
                            }
                            className={
                              pedido.estado ===
                              "Entregado" ||
                              esPedidoCerrado(pedido)
                                ? "disabled"
                                : ""
                            }
                            onClick={() =>
                              abrirEditar(
                                pedido
                              )
                            }
                          >

                            <Pencil size={18} />

                          </button>
                        </Tooltip>

                        )}


                      {/* CANCELAR */}

                        {puedeCambiarEstado && (

                        <Tooltip texto={pedido.estado === "Entregado" ? "Pedido entregado: no se puede cancelar" : pedido.estado === "Cancelado" ? "Este pedido ya está cancelado" : "Cancelar pedido"}>
                          <button
                            type="button"
                            className={
                              pedido.estado ===
                              "Entregado" ||
                              pedido.estado ===
                              "Cancelado"
                                ? "pedido-cancel-button disabled"
                                : "pedido-cancel-button"
                            }
                            onClick={() =>
                              cancelarPedido(
                                pedido
                              )
                            }
                          >

                            <X size={18} />

                          </button>
                        </Tooltip>

                        )}


                    </div>

                  </td>

                </tr>

              )
            )}


            {pedidosFiltrados.length === 0 && (

              <tr>

                <td
                  colSpan="5"
                  className="pedidos-empty"
                >

                  {cargandoPedidos
                    ? "Cargando pedidos..."
                    : errorPedidos
                      ? errorPedidos
                      : "Pedido no encontrado en el sistema."}

                </td>

              </tr>

            )}

          </tbody>

        </table>

        {listaPedidos.paginacion.totalPaginas > 1 && (
          <Pagination
            currentPage={pagina}
            totalPages={listaPedidos.paginacion.totalPaginas}
            onPageChange={setPagina}
          />
        )}

      </div>


      {/* =================================================
          MODAL AGREGAR / EDITAR
      ================================================= */}

       {mostrarModal && (

        <div className="pedido-modal-overlay pedido-modal-overlay--registro pedido-registro-overlay">

          <div className={`pedido-modal pedido-modal--registro pedido-registro-modal${modoEdicion ? "" : " pedido-registro-modal--nuevo"}`}>


            <div className="pedido-modal-header pedido-registro-header">

              <div className="pedido-registro-title">
                <span className="pedido-registro-title-icon"><ShoppingBag size={19} /></span>
                <h3>

                {modoEdicion
                  ? `Editar pedido #${formulario.id}`
                  : "Registrar pedido"}

                </h3>
              </div>


              <Tooltip texto="Cerrar">
                <button
                  type="button"
                  className="pedido-modal-close"
                  onClick={cerrarModal}
                >

                  <X size={19} />

                </button>
              </Tooltip>

            </div>


            <div className="pedido-modal-body pedido-registro-body">

              {/* Registrar: sin campo Estado; el backend siempre crea el
                  pedido como 'Registrado'. */}
              <div className="pedido-registro-franja">


              {/* CLIENTE */}
              {modoEdicion ? (
                <div className="pedido-form-row">
                  <div className="pedido-form-group">

                  <label>
                    CÓDIGO DEL CLIENTE
                  </label>

                    <select
                    value={
                      formulario.idCliente
                    }
                    className={`input ${errores.idCliente ? "input-error" : ""}`}
                    disabled={soloEstadoEditable}
                    onChange={(e) => {

                      const cliente =
                        clientesDisponibles.find(
                          (item) =>
                            item.id ===
                            e.target.value
                        );

                      setFormulario(
                        (actual) => ({
                          ...actual,

                          idCliente:
                            e.target.value,

                          cliente:
                            cliente
                              ? cliente.nombre
                              : ""
                        })
                      );

                      setErrores(
                        (actuales) => {
                          const nuevos = { ...actuales };
                          delete nuevos.idCliente;
                          delete nuevos.cliente;
                          return nuevos;
                        }
                      );

                    }}
                  >

                    <option value="">
                      Seleccionar cliente
                    </option>

                    {clientesDisponibles.map(
                      (cliente) => (

                        <option
                          key={cliente.id}
                          value={cliente.id}
                        >

                          {cliente.id}

                        </option>

                      )
                    )}

                    </select>

                  {errores.idCliente && (
                    <span className="error-text">
                      {errores.idCliente}
                    </span>
                  )}

                  </div>

                  <div className="pedido-form-group">

                  <label>
                    CLIENTE
                  </label>

                  <input
                    type="text"
                    value={
                      formulario.cliente
                    }
                    readOnly
                    placeholder="Cliente"
                    className={`input ${errores.cliente ? "input-error" : ""}`}
                  />

                  {errores.cliente && (
                    <span className="error-text">
                      {errores.cliente}
                    </span>
                  )}

                  </div>
                </div>
              ) : (
                <div className="pedido-form-group pedido-registro-cliente" ref={contenedorSelectorCliente}>
                  <label htmlFor="pedido-registro-cliente">CLIENTE</label>
                  {formulario.idCliente ? (
                    <div className="pedido-registro-cliente-seleccionado">
                      <input id="pedido-registro-cliente" type="text" value={formulario.cliente} readOnly />
                      <Tooltip texto="Cambiar cliente">
                        <button
                          type="button"
                          className="pedido-registro-cliente-cambiar"
                          aria-label="Cambiar cliente"
                          onClick={() => {
                            setFormulario((actual) => ({ ...actual, idCliente: "", cliente: "" }));
                            setClienteSeleccionado(null);
                            setConsultaCliente("");
                            setResultadosClientes([]);
                            setSelectorClienteAbierto(false);
                          }}
                        >
                          <X size={16} />
                        </button>
                      </Tooltip>
                    </div>
                  ) : (
                    <input
                      id="pedido-registro-cliente"
                      type="text"
                      value={consultaCliente}
                      autoComplete="off"
                      placeholder="Buscar por nombre, documento o correo"
                      className={errores.idCliente || errores.cliente ? "input-error" : ""}
                      aria-expanded={selectorClienteAbierto}
                      aria-controls="pedido-registro-clientes-resultados"
                      onChange={(evento) => {
                        setConsultaCliente(evento.target.value);
                        setSelectorClienteAbierto(evento.target.value.trim().length >= 2);
                        setIndiceClienteActivo(-1);
                      }}
                      onFocus={() => {
                        if (consultaCliente.trim().length >= 2) setSelectorClienteAbierto(true);
                      }}
                      onKeyDown={manejarTecladoCliente}
                    />
                  )}
                  {formulario.idCliente ? (
                    <small className="pedido-registro-cliente-meta">
                      {[clienteSeleccionado?.documento && `Documento: ${clienteSeleccionado.tipo_documento || ""} ${clienteSeleccionado.documento}`,
                        clienteSeleccionado?.correo && `Correo: ${clienteSeleccionado.correo}`].filter(Boolean).join(" · ")}
                    </small>
                  ) : (
                    selectorClienteAbierto && (
                      <div id="pedido-registro-clientes-resultados" className="pedido-registro-clientes-resultados" role="listbox">
                        {buscandoClientes ? (
                          <div className="pedido-registro-cliente-estado">Buscando…</div>
                        ) : errorBusquedaClientes ? (
                          <div className="pedido-registro-cliente-estado error">{errorBusquedaClientes}</div>
                        ) : consultaCliente.trim().length < 2 ? (
                          <div className="pedido-registro-cliente-estado">Escribe al menos 2 caracteres.</div>
                        ) : resultadosClientes.length === 0 ? (
                          <div className="pedido-registro-cliente-estado">Sin resultados</div>
                        ) : resultadosClientes.map((cliente, indice) => (
                          <button
                            type="button"
                            role="option"
                            aria-selected={indice === indiceClienteActivo}
                            className={`pedido-registro-cliente-resultado${indice === indiceClienteActivo ? " activo" : ""}`}
                            key={cliente.id}
                            onMouseDown={(evento) => evento.preventDefault()}
                            onMouseEnter={() => setIndiceClienteActivo(indice)}
                            onClick={() => seleccionarClientePedido(cliente)}
                          >
                            <strong>{cliente.nombre}</strong>
                            <small>{[cliente.documento && `${cliente.tipo_documento || "Documento"} ${cliente.documento}`, cliente.correo].filter(Boolean).join(" · ")}</small>
                          </button>
                        ))}
                      </div>
                    )
                  )}
                  {(errores.idCliente || errores.cliente) && (
                    <span className="error-text">{errores.idCliente || errores.cliente}</span>
                  )}
                </div>
              )}


              {/* FECHA + MÉTODO */}

              <div className="pedido-form-row">

                <div className="pedido-form-group">

                  <label>
                    FECHA
                  </label>

                  <div className="pedido-registro-date">
                    <Calendar size={16} />
                    {/* Fecha fija: hoy en Bogotá al registrar; la del pedido al editar. */}
                    <input
                      type="text"
                      value={formatearFecha(
                        modoEdicion ? formulario.fecha : fechaHoyBogota()
                      )}
                      className="input"
                      readOnly
                      disabled
                      aria-readonly="true"
                    />
                  </div>

                  {errores.fecha && (
                    <span className="error-text">
                      {errores.fecha}
                    </span>
                  )}

                </div>


                <div className="pedido-form-group">

                  <label>
                    MODALIDAD
                  </label>

                  <select
                    value={
                      formulario.modalidad
                    }
                    disabled={soloEstadoEditable}
                    onChange={(e) =>
                      cambiarCampo(
                        "modalidad",
                        e.target.value
                      )
                    }
                  >

                    <option value="Pago anticipado">
                      {etiquetaModalidad("Pago anticipado")}
                    </option>

                    <option value="Contra entrega">
                      Contra entrega
                    </option>

                  </select>

                </div>

              </div>


              {/* UBICACIÓN (solo Registrar): mismos selects que el checkout */}

              {!modoEdicion && (
                <>
                  <div className="pedido-form-group">
                    <label htmlFor="pedido-registro-departamento">DEPARTAMENTO</label>
                    <select
                      id="pedido-registro-departamento"
                      value={formulario.departamentoCodigo || ""}
                      className={errores.departamento ? "input-error" : ""}
                      onChange={(e) => {
                        const codigo = e.target.value;
                        setFormulario((actual) => ({
                          ...actual,
                          departamentoCodigo: codigo,
                          municipioCodigo: "",
                          barrio: ""
                        }));
                        setErrores((actuales) => {
                          const nuevos = { ...actuales };
                          delete nuevos.departamento;
                          delete nuevos.municipio;
                          delete nuevos.barrio;
                          return nuevos;
                        });
                      }}
                    >
                      <option value="">Selecciona un departamento</option>
                      {DIVIPOLA.departamentos.map((dep) => (
                        <option key={dep.codigo} value={dep.codigo}>
                          {nombreUbicacionVisible(dep.nombre)}
                        </option>
                      ))}
                    </select>
                    {errores.departamento && (
                      <span className="error-text">{errores.departamento}</span>
                    )}
                  </div>

                  <div className="pedido-form-group">
                    <label htmlFor="pedido-registro-municipio">CIUDAD O MUNICIPIO</label>
                    <select
                      id="pedido-registro-municipio"
                      value={formulario.municipioCodigo || ""}
                      disabled={!departamentoEntrega}
                      className={errores.municipio ? "input-error" : ""}
                      onChange={(e) => {
                        const codigo = e.target.value;
                        setFormulario((actual) => ({ ...actual, municipioCodigo: codigo, barrio: "" }));
                        setErrores((actuales) => {
                          const nuevos = { ...actuales };
                          delete nuevos.municipio;
                          delete nuevos.barrio;
                          return nuevos;
                        });
                      }}
                    >
                      <option value="">
                        {departamentoEntrega ? "Selecciona una ciudad o municipio" : "Primero elige un departamento"}
                      </option>
                      {municipiosEntrega.map((mun) => (
                        <option key={mun.codigo} value={mun.codigo}>
                          {nombreUbicacionVisible(mun.nombre)}
                        </option>
                      ))}
                    </select>
                    {errores.municipio && (
                      <span className="error-text">{errores.municipio}</span>
                    )}
                  </div>

                  {entregaEnValle && (
                    <div className="pedido-form-group">
                      <label htmlFor="pedido-registro-barrio">BARRIO</label>
                      <input
                        id="pedido-registro-barrio"
                        type="text"
                        maxLength={100}
                        placeholder="Barrio"
                        value={formulario.barrio || ""}
                        className={`input ${errores.barrio ? "input-error" : ""}`}
                        onChange={(e) => cambiarCampo("barrio", e.target.value)}
                      />
                      {errores.barrio && (
                        <span className="error-text">{errores.barrio}</span>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* DIRECCIÓN */}

              <div className="pedido-form-group">

                <label>
                  {modoEdicion ? "DIRECCIÓN DE ENTREGA" : "DIRECCIÓN"}
                </label>

                <input
                  type="text"
                  placeholder={modoEdicion ? "Dirección completa" : "Calle y número"}
                  maxLength={modoEdicion ? undefined : 255}
                  value={
                    formulario.entrega
                  }
                  className={`input ${errores.direccion ? "input-error" : ""}`}
                  readOnly={soloEstadoEditable}
                  onChange={(e) => {
                    cambiarCampo(
                      "entrega",
                      e.target.value
                    );
                    if (e.target.value.trim()) {
                      setErrores((actuales) => {
                        if (!actuales.direccion) return actuales;
                        const nuevos = { ...actuales };
                        delete nuevos.direccion;
                        return nuevos;
                      });
                    }
                  }}
                />

                {errores.direccion && (
                  <span className="error-text">
                    {errores.direccion}
                  </span>
                )}

              </div>


              {!modoEdicion && (
                <div className="pedido-form-group">
                  <label>ABONO (COP)</label>
                  <input
                    type="number"
                    min="0"
                    className="input"
                    value={formulario.abono}
                    onChange={(e) => cambiarCampo("abono", e.target.value.replace(/[^0-9]/g, ""))}
                    aria-describedby="pedido-registro-abono-ayuda"
                  />
                  {/* Solo informativo: la validación del abono no cambia. */}
                  <small className="pedido-registro-abono-ayuda" id="pedido-registro-abono-ayuda">
                    {formulario.modalidad === "Contra entrega"
                      ? `Abono requerido (50 %): ${formatearPrecio(abonoRequeridoRegistro)}`
                      : `Pago total: ${formatearPrecio(montoTotalRegistro)}`}
                  </small>
                </div>
              )}

              </div>


              {/* DETALLES */}

              <div className="pedido-registro-resumen-grid">
              <section className="pedido-registro-card">
              <div className="pedido-details-header pedido-registro-card-head">

                 <div className="pedido-registro-card-title">
                   <ShoppingBag size={17} />
                   <h4>PRODUCTOS DEL PEDIDO</h4>
                 </div>

                 {!modoEdicion && (
                   <button
                     type="button"
                      className="pedido-add-product pedido-registro-add-product" 
                      onClick={modoEdicion ? agregarProductoNuevo : agregarProducto}
                   >
                     Agregar producto
                   </button>
                 )}

              </div>


              {errores.productos && (
                <span className="error-text">
                  {errores.productos}
                </span>
              )}

              {modoEdicion ? (
                <>
                  {!pedidoAdmiteAgregar && (
                    <div className="pedido-registro-aviso">
                      Este pedido ya no admite agregar productos
                    </div>
                  )}

                  {/* Productos que ya tiene el pedido: solo lectura */}
                  {(formulario.productos || []).length === 0 ? (
                    <div className="pedido-no-products">Este pedido no tiene productos.</div>
                  ) : (
                    <div className="pedido-products-list">
                      {(formulario.productos || []).map((producto, index) => (
                        <article
                          className="pedido-product-edit pedido-registro-linea pedido-registro-linea-existente"
                          key={`existente-${index}`}
                        >
                          <div className="pedido-registro-product-thumb" aria-hidden="true">
                            {producto.imagen ? (
                              <img src={producto.imagen} alt="" loading="lazy" />
                            ) : (
                              <ShoppingBag size={22} />
                            )}
                          </div>
                          <div className="pedido-registro-linea-content">
                            <div className="pedido-product-edit-head pedido-registro-linea-head">
                              <span className="pedido-product-edit-number">{producto.nombre}</span>
                            </div>
                            <div className="pedido-registro-existente-meta">
                              <span>Talla: <strong>{producto.talla || "-"}</strong></span>
                              <span>Color: <strong>{producto.color || "-"}</strong></span>
                              <span>Cantidad: <strong>{producto.cantidad}</strong></span>
                              <span>Precio: <strong>{formatearPrecio(Number(producto.precio) || 0)}</strong></span>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}

                  {pedidoAdmiteAgregar && (
                    <div className="pedido-registro-nuevos">
                      <div className="pedido-details-header pedido-registro-card-head">
                        <div className="pedido-registro-card-title">
                          <Plus size={17} />
                          <h4>PRODUCTOS AGREGADOS (NUEVA VENTA)</h4>
                        </div>
                        <button
                          type="button"
                          className="pedido-add-product pedido-registro-add-product"
                          onClick={agregarProductoNuevo}
                          disabled={guardandoNuevaVenta}
                        >
                          Agregar producto
                        </button>
                      </div>

                      {(productosNuevos || []).length > 0 && (
                        <div className="pedido-products-list">
                          {(productosNuevos || []).map((producto, index) => (
                            <FilaProductoPedido
                              key={producto.id_fila}
                              producto={producto}
                              productos={productosNuevos || []}
                              indice={index}
                              versionStock={versionStockNuevos}
                              onChange={(actualizado) => reemplazarProductoNuevo(producto.id_fila, actualizado)}
                              onRemove={() => eliminarProductoNuevo(producto.id_fila)}
                              onToast={mostrarToast}
                            />
                          ))}
                        </div>
                      )}

                      {/* Pago opcional de la nueva venta */}
                      <div className="pedido-registro-pago-nueva">
                        <div className="pedido-registro-pago-encabezado">
                          <span className="pedido-registro-pago-titulo" id="pedido-nueva-venta-pago-titulo">PAGO DE LA NUEVA VENTA</span>
                          <small className="pedido-registro-pago-aviso">
                            Se creará una venta nueva con su propio código, enlazada al pedido #{formulario.id}. El total del pedido no cambia.
                          </small>
                        </div>
                        <div
                          className="pedido-registro-pago-opciones"
                          role="radiogroup"
                          aria-labelledby="pedido-nueva-venta-pago-titulo"
                        >
                          {OPCIONES_PAGO_NUEVA_VENTA.map(([valor, etiqueta, Icono]) => (
                            <label
                              className={`pedido-registro-pago-opcion${pagoNuevaVenta === valor ? " activa" : ""}${guardandoNuevaVenta ? " deshabilitada" : ""}`}
                              key={valor}
                            >
                              <input
                                className="pedido-registro-oculto"
                                type="radio"
                                name="pago-nueva-venta"
                                value={valor}
                                checked={pagoNuevaVenta === valor}
                                disabled={guardandoNuevaVenta}
                                onChange={() => setPagoNuevaVenta(valor)}
                              />
                              <Icono size={16} aria-hidden="true" />
                              <span>{etiqueta}</span>
                            </label>
                          ))}
                        </div>

                        {pagoNuevaVenta === "comprobante" && (
                          <div className="pedido-form-group pedido-registro-comprobante">
                            <label htmlFor="pedido-nueva-venta-comprobante">COMPROBANTE</label>
                            <div
                              className={`pedido-registro-dropzone${arrastrandoNuevaVenta ? " arrastrando" : ""}${archivoNuevaVenta ? " con-archivo" : ""}${errorArchivoNuevaVenta ? " con-error" : ""}${guardandoNuevaVenta ? " deshabilitada" : ""}`}
                              onDragOver={(evento) => {
                                evento.preventDefault();
                                if (!guardandoNuevaVenta) setArrastrandoNuevaVenta(true);
                              }}
                              onDragLeave={(evento) => {
                                if (!evento.currentTarget.contains(evento.relatedTarget)) setArrastrandoNuevaVenta(false);
                              }}
                              onDrop={soltarArchivoNuevaVenta}
                            >
                              <input
                                id="pedido-nueva-venta-comprobante"
                                className="pedido-registro-oculto"
                                type="file"
                                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                                disabled={guardandoNuevaVenta}
                                onChange={seleccionarArchivoNuevaVenta}
                                aria-describedby="pedido-nueva-venta-formatos"
                              />
                              {archivoNuevaVenta ? (
                                <div className="pedido-registro-archivo">
                                  {miniaturaNuevaVenta ? (
                                    <img className="pedido-registro-archivo-miniatura" src={miniaturaNuevaVenta} alt="" />
                                  ) : (
                                    <span className="pedido-registro-archivo-icono" aria-hidden="true">
                                      {String(archivoNuevaVenta.type).startsWith("image/")
                                        ? <FileImage size={20} />
                                        : <FileText size={20} />}
                                    </span>
                                  )}
                                  <div className="pedido-registro-archivo-info">
                                    <Tooltip texto={archivoNuevaVenta.name} soloSiRecortado><strong>{archivoNuevaVenta.name}</strong></Tooltip>
                                    <small>{formatearTamanoArchivo(archivoNuevaVenta.size)}</small>
                                  </div>
                                  <Tooltip texto="Quitar comprobante">
                                    <button
                                      type="button"
                                      className="pedido-registro-archivo-quitar"
                                      onClick={quitarArchivoNuevaVenta}
                                      disabled={guardandoNuevaVenta}
                                      aria-label="Quitar comprobante"
                                    >
                                      <X size={16} />
                                    </button>
                                  </Tooltip>
                                </div>
                              ) : (
                                <label className="pedido-registro-dropzone-area" htmlFor="pedido-nueva-venta-comprobante">
                                  <span className="pedido-registro-dropzone-icono" aria-hidden="true">
                                    <Upload size={20} />
                                  </span>
                                  <span className="pedido-registro-dropzone-texto">Haz clic para elegir el comprobante</span>
                                  <span className="pedido-registro-dropzone-boton" aria-hidden="true">Seleccionar archivo</span>
                                </label>
                              )}
                            </div>
                            <small className="pedido-registro-nota" id="pedido-nueva-venta-formatos">
                              {FORMATOS_COMPROBANTE_TEXTO}
                            </small>
                            {errorArchivoNuevaVenta && (
                              <span className="error-text pedido-registro-comprobante-error" role="alert">{errorArchivoNuevaVenta}</span>
                            )}
                          </div>
                        )}

                        {pagoNuevaVenta === "aprobado" && (
                          <div className="pedido-form-group pedido-registro-pago-metodo">
                            <label htmlFor="pedido-nueva-venta-metodo">MÉTODO DE PAGO</label>
                            <select
                              id="pedido-nueva-venta-metodo"
                              value={metodoPagoNuevaVenta}
                              disabled={guardandoNuevaVenta}
                              onChange={(e) => setMetodoPagoNuevaVenta(e.target.value)}
                            >
                              {METODOS_PAGO_NUEVA_VENTA.map((metodo) => (
                                <option key={metodo} value={metodo}>{metodo}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="pedido-products-list">
                  {formulario.productos.length === 0 ? (
                    <div className="pedido-no-products">Sin detalles. Agrega un producto.</div>
                  ) : formulario.productos.map((producto, index) => (
                    <FilaProductoPedido
                      key={producto.id_fila}
                      producto={producto}
                      productos={formulario.productos}
                      indice={index}
                      onChange={(actualizado) => {
                        limpiarErrorProductos();
                        setFormulario((actual) => ({
                          ...actual,
                          productos: (actual.productos || []).map((fila, posicion) => posicion === index ? actualizado : fila)
                        }));
                      }}
                      onRemove={() => eliminarProducto(index)}
                      onToast={mostrarToast}
                    />
                  ))}
                </div>
              )}

              </section>


              {modoEdicion ? (
              <aside className="pedido-registro-card pedido-registro-resumen">
                <div className="pedido-registro-card-title pedido-registro-resumen-title">
                  <FileText size={17} />
                  <h4>Resumen</h4>
                </div>
                <div className="pedido-registro-resumen-rows">
                  <div><span>Subtotal</span><strong>{formatearPrecio(totalesNuevaVenta.subtotal)}</strong></div>
                  {totalesNuevaVenta.valorIva > 0 && (
                    <div className="fila-total-iva">
                      <span>IVA ({formatearPorcentajeIva(totalesNuevaVenta.ivaPorcentaje)}%)</span>
                      <strong>{formatearPrecio(totalesNuevaVenta.valorIva)}</strong>
                    </div>
                  )}
                  <div>
                    <span>Monto total</span>
                    <strong className="valor-total-dorado">{formatearPrecio(valorNuevaVenta)}</strong>
                  </div>
                  <div><span>Abonado</span><strong>{formatearPrecio(abonadoNuevaVenta)}</strong></div>
                </div>
              </aside>
              ) : (
              <aside className="pedido-registro-card pedido-registro-resumen">
                <div className="pedido-registro-card-title pedido-registro-resumen-title">
                  <FileText size={17} />
                  <h4>Resumen del pedido</h4>
                </div>
                <div className="pedido-registro-resumen-rows">
                  <div><span>Productos</span><strong>{unidadesPedido}</strong></div>
                  <div><span>Subtotal</span><strong>{formatearPrecio(subtotalPedido)}</strong></div>
                  {/* Valor informativo de GET /api/envio/tarifa; el backend lo
                      recalcula al registrar el pedido. */}
                  <div className="pedido-registro-resumen-envio">
                    <span>Envío</span>
                    <strong
                      className={tarifaDomicilioRegistro?.gratis ? "pedido-registro-envio-gratis" : undefined}
                      aria-live="polite"
                    >
                      {textoEnvioRegistro}
                    </strong>
                  </div>
                  {totalesRegistro.valorIva > 0 && (
                    <div className="fila-total-iva">
                      <span>IVA ({formatearPorcentajeIva(totalesRegistro.ivaPorcentaje)}%)</span>
                      <strong>{formatearPrecio(totalesRegistro.valorIva)}</strong>
                    </div>
                  )}
                </div>
                {envioRegistroError && (
                  <div className="pedido-registro-envio-error" role="alert">
                    <span>No se pudo calcular el costo de envío.</span>
                    <button type="button" onClick={() => setReintentoTarifaRegistro((n) => n + 1)}>
                      Reintentar
                    </button>
                  </div>
                )}
                <div className="pedido-registro-total">
                  <span>MONTO TOTAL</span>
                  <strong className="valor-total-dorado">{formatearPrecio(montoTotalRegistro)}</strong>
                </div>
                <small className="pedido-registro-nota">
                  El IVA se suma sobre los productos; el envío no lleva IVA.
                  {metodoEnvioRegistro === "Transportadora" && " El envío por transportadora se cotiza aparte y no está incluido."}
                </small>
              </aside>
              )}
              </div>


            </div>


            {/* FOOTER */}

            <div className="pedido-modal-footer pedido-registro-footer">

              <button
                type="button"
                className="pedido-cancel-button pedido-registro-cancel-button"
                onClick={cerrarModal}
                disabled={modoEdicion && guardandoNuevaVenta}
              >

                {modoEdicion && !pedidoAdmiteAgregar ? "Cerrar" : "Cancelar"}

              </button>


              {modoEdicion ? (
                pedidoAdmiteAgregar && (
                  <button
                    type="button"
                    className="pedido-create-button pedido-registro-create-button"
                    onClick={agregarProductosEdit}
                    disabled={!puedeGuardarNuevaVenta}
                  >
                    {guardandoNuevaVenta ? "Guardando…" : "Agregar productos"}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  className="pedido-create-button pedido-registro-create-button"
                  onClick={guardarPedido}
                  disabled={!productosValidos || envioRegistroCargando || envioRegistroError}
                >
                  Crear pedido
                </button>
              )}

            </div>

          </div>

        </div>

      )}


      {/* =================================================
          VISTA DE DETALLE (pantalla completa sobre la lista)
      ================================================= */}

      {mostrarDetalle &&
        pedidoSeleccionado && (
          <DetallePedido
            pedidoSeleccionado={pedidoSeleccionado}
            pagosDetalle={pagosDetalle}
            correccionDetalle={correccionDetalle}
            puedeCambiarEstado={puedeCambiarEstado}
            cerrarDetalle={cerrarDetalle}
            setPedidoPagoAccion={setPedidoPagoAccion}
            cargandoPagos={cargandoPagos}
            errorPagos={errorPagos}
            puedeRegistrarAbono={puedeRegistrarAbono}
            motivoSinAbono={motivoSinAbonoDetalle}
            onRegistrarAbono={() => abrirFormularioAbono("detalle")}
            formularioAbonoAbierto={mostrarFormularioAbono && desdeDetalle}
            onCerrarFormularioAbono={() => {
              if (!enviandoAbono) setMostrarFormularioAbono(false);
            }}
            formularioAbono={
              <FormularioAbono
                formulario={formularioAbono}
                setFormulario={setFormularioAbono}
                errores={erroresAbono}
                enviando={enviandoAbono}
                montoMinimo={montoMinimoAbono}
                saldo={saldoDetalle}
                formatearPrecio={formatearPrecio}
                onCancelar={() => setMostrarFormularioAbono(false)}
                onGuardar={enviarAbono}
                mostrarTitulo={false}
                className="pedido-abono-form--submodal"
              />
            }
            enviandoAbono={enviandoAbono}
            bloquearEscape={mostrarAbonos || Boolean(pedidoPagoAccion)}
            formatearPrecio={formatearPrecio}
            formatearFecha={formatearFecha}
            claseEstadoPago={claseEstadoPago}
            etiquetaEstadoPago={etiquetaEstadoPago}
            montoPagoEsperado={montoPagoEsperado}
            pedidoCerrado={esPedidoCerrado(pedidoSeleccionado)}
            textoPedidoCerrado={TEXTO_PEDIDO_CERRADO}
          />
        )}

      {mostrarAbonos && pedidoAbonos && (
        <div
          className="am-overlay pedido-abonos-overlay"
          onClick={(evento) => { if (evento.target === evento.currentTarget) cerrarAbonos(); }}
        >
          <section className="am-modal pedido-abonos-modal" role="dialog" aria-modal="true" aria-labelledby="pedido-abonos-title">
            <header className="am-header pedido-abonos-header">
              <h3 id="pedido-abonos-title">Abonos del pedido #{pedidoAbonos.id}</h3>
              <Tooltip texto="Cerrar">
                <button type="button" className="am-close" onClick={cerrarAbonos} disabled={enviandoAbono}>
                  <X size={21} />
                </button>
              </Tooltip>
            </header>

            <div className="am-body pedido-abonos-body">
              <div className="pedido-abonos-resumen">
                <div className="pedido-abonos-tarjeta">
                  <span>Total del pedido</span>
                  <strong>{formatearPrecio(totalModalAbonos)}</strong>
                  {Number(pedidoAbonos.valorIva) > 0 && (
                    <small className="fila-total-iva">
                      Incluye IVA ({formatearPorcentajeIva(pedidoAbonos.ivaPorcentaje)}%): {formatearPrecio(pedidoAbonos.valorIva)}
                    </small>
                  )}
                </div>
                <div className="pedido-abonos-tarjeta">
                  <span>Total abonado</span>
                  <strong>{formatearPrecio(abonadoModalAbonos)}</strong>
                </div>
                <div className="pedido-abonos-tarjeta">
                  <span>Saldo pendiente</span>
                  {saldoModalAbonos > 0 ? (
                    <strong className="pedido-abonos-saldo">{formatearPrecio(saldoModalAbonos)}</strong>
                  ) : (
                    <strong className="pedido-abonos-saldo pagado">
                      <CheckCircle size={18} aria-hidden="true" />
                      Pagado
                    </strong>
                  )}
                </div>
              </div>

              <div className="pedido-abonos-progreso">
                <div
                  className="pedido-abonos-progreso-barra"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={porcentajeModalAbonos}
                  aria-label="Porcentaje abonado"
                >
                  <span style={{ width: `${porcentajeModalAbonos}%` }} />
                </div>
                <span className="pedido-abonos-progreso-texto">{porcentajeModalAbonos}% abonado</span>
              </div>

              {mostrarFormularioAbono && !desdeDetalle && !motivoSinAbono && (
                <FormularioAbono
                  formulario={formularioAbono}
                  setFormulario={setFormularioAbono}
                  errores={erroresAbono}
                  enviando={enviandoAbono}
                  montoMinimo={montoMinimoAbono}
                  saldo={saldoModalAbonos}
                  formatearPrecio={formatearPrecio}
                  onCancelar={() => setMostrarFormularioAbono(false)}
                  onGuardar={enviarAbono}
                />
              )}

              <div className="am-section-title">Movimientos</div>
              {cargandoAbonosPedido ? (
                <p className="pedido-abonos-estado">Cargando...</p>
              ) : errorAbonosPedido ? (
                <p className="pedido-abonos-estado pedido-abonos-error">{errorAbonosPedido}</p>
              ) : (
                <HistorialAbonos
                  abonos={abonosPedido}
                  correccion={correccionAbonosPedido}
                  className="pedido-abonos-historial"
                />
              )}
            </div>

            <footer className="am-footer am-footer--between pedido-abonos-footer">
              {puedeRegistrarAbono ? (
                <Tooltip texto={motivoSinAbono || undefined}>
                  <button
                    type="button"
                    className="am-btn-gold pedido-abonos-registrar"
                    onClick={() => abrirFormularioAbono("abonos")}
                    disabled={Boolean(motivoSinAbono) || mostrarFormularioAbono}
                  >
                    <Plus size={17} aria-hidden="true" />
                    Registrar abono
                  </button>
                </Tooltip>
              ) : (
                <span />
              )}
              <button
                type="button"
                className="am-btn-ghost pedido-abonos-cerrar"
                onClick={cerrarAbonos}
                disabled={enviandoAbono}
              >
                Cerrar
              </button>
            </footer>
          </section>
        </div>
      )}
      {/* =================================================
          MODAL COMPROBANTE DE PAGO
      ================================================= */}

      {mostrarComprobante &&
        pedidoComprobante && (

        <div className="pedido-modal-overlay">

          <div className="pedido-modal pedido-comprobante-modal">

            <div className="pedido-modal-header">

              <h3>
                Comprobante de pago
              </h3>


              <Tooltip texto="Cerrar">
                <button
                  type="button"
                  className="pedido-modal-close"
                  onClick={cerrarComprobante}
                >

                  <X size={21} />

                </button>
              </Tooltip>

            </div>


            <div className="pedido-modal-body">


              {/* INFO DEL PEDIDO */}

              <div className="pedido-form-row">

                <div className="pedido-info-group">

                  <label>
                    CLIENTE
                  </label>

                  <div className="pedido-info-value">
                    {pedidoComprobante.cliente}
                  </div>

                </div>


                <div className="pedido-info-group">

                  <label>
                    NÚMERO DE PEDIDO
                  </label>

                  <div className="pedido-info-value">
                    {pedidoComprobante.id}
                  </div>

                </div>

              </div>


              <div className="pedido-form-row">

                <div className="pedido-info-group">

                  <label>
                    VALOR A PAGAR
                  </label>

                  <div className="pedido-info-value">
                    {formatearPrecio(
                      montoPagoEsperado(
                        pedidoComprobante
                      )
                    )}
                  </div>

                </div>


                <div className="pedido-info-group">

                  <label>
                    MÉTODO DE PAGO
                  </label>

                  <div className="pedido-info-value">
                    {pedidoComprobante.metodoPago}
                  </div>

                </div>

              </div>


              <div className="pedido-form-row">

                <div className="pedido-info-group">

                  <label>
                    FECHA DE CARGA
                  </label>

                  <div className="pedido-info-value">
                    {ultimoComprobante
                      ? formatearFechaHora(
                          ultimoComprobante.fecha_carga
                        )
                      : "—"}
                  </div>

                </div>


                <div className="pedido-info-group">

                  <label>
                    ESTADO DEL COMPROBANTE
                  </label>

                  <div className="pedido-info-value">

                    {ultimoComprobante ? (

                      <span
                        className={`pedido-comprobante-badge ${claseEstadoComprobante(
                          ultimoComprobante.estado
                        )}`}
                      >
                        {etiquetaEstadoComprobante(ultimoComprobante)}
                      </span>

                    ) : (
                      "—"
                    )}

                  </div>

                </div>

              </div>


              {/* ACCIONES */}

              {puedeActualizar &&
                comprobantePendiente && (() => {

                const cerrado = esPedidoCerrado(pedidoComprobante);
                const propsCerrado = cerrado
                  ? { "aria-disabled": true, title: TEXTO_PEDIDO_CERRADO }
                  : {};
                const claseCerrado = cerrado ? " pedido-accion-cerrada" : "";

                return (

                <div className="pedido-comprobante-actions">

                  <button
                    type="button"
                    className={"pedido-payment-confirm" + claseCerrado}
                    disabled={comprobanteEnProceso}
                    {...propsCerrado}
                    onClick={() => {
                      if (cerrado) return;
                      setConfirmarAprobarComprobante(
                        true
                      );
                    }}
                  >
                    Aprobar comprobante
                  </button>

                  {!ultimoComprobante?.id_venta && (
                    <button
                      type="button"
                      className={"pedido-payment-partial" + claseCerrado}
                      disabled={comprobanteEnProceso}
                      {...propsCerrado}
                      onClick={() => {
                        if (cerrado) return;
                        abrirCorreccionComprobante();
                      }}
                    >
                      Solicitar corrección
                    </button>
                  )}

                  <button
                    type="button"
                    className={"pedido-payment-reject" + claseCerrado}
                    disabled={comprobanteEnProceso}
                    {...propsCerrado}
                    onClick={abrirRechazoComprobante}
                  >
                    Rechazar comprobante
                  </button>

                </div>

                );

              })()}


              {mostrarCorreccionComprobante && (() => {

                const resumenPago =
                  resumenPagoRequerido(pedidoComprobante);

                return (

                  <div className="pedido-comprobante-parcial pedido-comprobante-correccion">

                    <label htmlFor="motivo-correccion-comprobante">
                      MOTIVO DE LA CORRECCIÓN
                    </label>

                    <textarea
                      id="motivo-correccion-comprobante"
                      value={motivoCorreccion}
                      maxLength={500}
                      aria-invalid={Boolean(errorMotivoCorreccion)}
                      placeholder="Explica al cliente qué debe corregir: comprobante ilegible, monto o datos que no coinciden, archivo equivocado... (10 a 500 caracteres)."
                      onChange={(evento) => {
                        setMotivoCorreccion(evento.target.value);

                        if (errorMotivoCorreccion) {
                          setErrorMotivoCorreccion("");
                        }
                      }}
                    />

                    <div className="pedido-comprobante-rechazo-footer">
                      <span className="pedido-comprobante-contador">
                        {motivoCorreccion.trim().length}/500
                      </span>

                      {errorMotivoCorreccion && (
                        <span className="error-text">
                          {errorMotivoCorreccion}
                        </span>
                      )}
                    </div>

                    <label className="pedido-comprobante-correccion-check">
                      <input
                        type="checkbox"
                        checked={registrarAbonoCorreccion}
                        onChange={(evento) => {
                          setRegistrarAbonoCorreccion(evento.target.checked);
                          setMontoCorreccion("");
                          setErrorMontoCorreccion("");
                        }}
                      />
                      Registrar un monto recibido como abono
                    </label>

                    {registrarAbonoCorreccion && (
                      <>
                        <div className="pedido-comprobante-parcial-resumen">
                          <div>
                            <span>Requerido</span>
                            <strong>{formatearPesos(resumenPago.requerido)}</strong>
                          </div>
                          <div>
                            <span>Ya abonado</span>
                            <strong>{formatearPesos(resumenPago.abonado)}</strong>
                          </div>
                          <div>
                            <span>Falta</span>
                            <strong>{formatearPesos(resumenPago.falta)}</strong>
                          </div>
                        </div>

                        <label htmlFor="monto-correccion-comprobante">
                          MONTO RECIBIDO
                        </label>

                        <input
                          id="monto-correccion-comprobante"
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="$ 0"
                          aria-invalid={Boolean(errorMontoCorreccion)}
                          value={
                            montoCorreccion
                              ? formatearPesos(montoCorreccion)
                              : ""
                          }
                          onChange={(evento) => {
                            setMontoCorreccion(
                              evento.target.value.replace(/[^\d]/g, "")
                            );

                            if (errorMontoCorreccion) {
                              setErrorMontoCorreccion("");
                            }
                          }}
                        />

                        {errorMontoCorreccion && (
                          <span className="error-text">
                            {errorMontoCorreccion}
                          </span>
                        )}
                      </>
                    )}

                    <div className="pedido-comprobante-rechazo-footer">

                      <button
                        type="button"
                        className="pedido-cancel-button"
                        disabled={comprobanteEnProceso}
                        onClick={limpiarCorreccion}
                      >
                        Cancelar
                      </button>

                      <button
                        type="button"
                        className="pedido-payment-partial"
                        disabled={comprobanteEnProceso}
                        onClick={pedirConfirmacionCorreccion}
                      >
                        Solicitar corrección
                      </button>

                    </div>

                  </div>

                );

              })()}


              {mostrarRechazoComprobante && (

                <div className="pedido-comprobante-rechazo">

                  <label htmlFor="motivo-rechazo-comprobante">
                    MOTIVO DEL RECHAZO
                  </label>

                  <textarea
                    id="motivo-rechazo-comprobante"
                    value={motivoRechazo}
                    maxLength={300}
                    placeholder="Explica al cliente por qué se rechaza el comprobante (5 a 300 caracteres)."
                    onChange={(evento) => {
                      setMotivoRechazo(
                        evento.target.value
                      );

                      if (errorMotivoRechazo) {
                        setErrorMotivoRechazo("");
                      }
                    }}
                  />

                  <div className="pedido-comprobante-rechazo-footer">

                    <span className="pedido-comprobante-contador">
                      {motivoRechazo.trim().length}/300
                    </span>

                    {errorMotivoRechazo && (
                      <span className="error-text">
                        {errorMotivoRechazo}
                      </span>
                    )}

                    <button
                      type="button"
                      className="pedido-cancel-button"
                      disabled={comprobanteEnProceso}
                      onClick={() => {
                        setMostrarRechazoComprobante(
                          false
                        );
                        setErrorMotivoRechazo("");
                      }}
                    >
                      Cancelar
                    </button>

                    <button
                      type="button"
                      className="pedido-payment-reject"
                      disabled={comprobanteEnProceso}
                      onClick={
                        ejecutarRechazarComprobante
                      }
                    >
                      Confirmar rechazo
                    </button>

                  </div>

                </div>

              )}


              {/* HISTORIAL */}

              <div className="pedido-detail-products">

                <label>
                  HISTORIAL DE COMPROBANTES
                </label>


                {cargandoComprobantes ? (

                  <div className="pedido-no-products">
                    Cargando historial...
                  </div>

                ) : errorComprobantes ? (

                  <div className="pedido-comprobante-error">
                    {errorComprobantes}
                  </div>

                ) : comprobantes.length === 0 ? (

                  <div className="pedido-no-products">
                    Sin comprobantes registrados.
                  </div>

                ) : (

                  <div className="pedido-comprobantes-list">

                    {comprobantes.map(
                      (comprobante) => (

                        <div
                          className="pedido-comprobante-item"
                          key={comprobante.id}
                        >

                          <ComprobanteMiniatura
                            pedidoId={pedidoComprobante.id}
                            comprobante={comprobante}
                            onAbrir={setLightboxComprobante}
                          />

                          <div className="pedido-comprobante-item-info">

                            <div className="pedido-comprobante-item-head">

                              <span
                                className={`pedido-comprobante-badge ${claseEstadoComprobante(
                                  comprobante.estado
                                )}`}
                              >
                                {etiquetaEstadoComprobante(comprobante)}
                              </span>

                              <strong>
                                Intento {comprobante.intento}
                              </strong>

                            </div>

                            <span>
                              {formatearFechaHora(
                                comprobante.fecha_carga
                              )}
                            </span>

                            {comprobante.motivo_rechazo && (
                              <p className="pedido-comprobante-motivo">
                                Motivo:{" "}
                                {comprobante.motivo_rechazo}
                              </p>
                            )}

                            {comprobante.estado === "Parcial" &&
                              comprobante.nota_revision && (
                              <p className="pedido-comprobante-motivo">
                                Nota:{" "}
                                {comprobante.nota_revision}
                              </p>
                            )}

                            {comprobante.estado === ESTADO_CORRECCION &&
                              comprobante.nota_revision && (
                              <p className="pedido-comprobante-motivo">
                                Corrección solicitada:{" "}
                                {comprobante.nota_revision}
                              </p>
                            )}

                          </div>

                        </div>

                      )
                    )}

                  </div>

                )}

              </div>

            </div>


            <div className="pedido-modal-footer">

              <button
                type="button"
                className="pedido-cancel-button detail-cerrar-button"
                onClick={cerrarComprobante}
              >

                Cerrar

              </button>

            </div>

          </div>

        </div>

      )}


      {/* =================================================
          LIGHTBOX DEL COMPROBANTE
      ================================================= */}

      {lightboxComprobante && (

        <div
          className="pedido-lightbox-overlay"
          onClick={() => setLightboxComprobante(null)}
        >

          <div
            className="pedido-lightbox"
            onClick={(evento) => evento.stopPropagation()}
          >

            <Tooltip texto="Cerrar">
              <button
                type="button"
                className="pedido-lightbox-close"
                onClick={() => setLightboxComprobante(null)}
              >

                <X size={22} />

              </button>
            </Tooltip>

            <img
              src={lightboxComprobante.url}
              alt={`Comprobante del intento ${lightboxComprobante.intento}`}
            />

          </div>

        </div>

      )}


      <ConfirmDialog
        abierto={confirmarEdicion}
        titulo="Confirmar cambios"
        mensaje={
          <>¿Deseas guardar los cambios realizados en el pedido "
            <strong>{formulario.id}</strong>"?</>
        }
        textoConfirmar="Guardar cambios"
        textoCancelar="Cancelar"
        variante="info"
        onConfirmar={confirmarEdicionPedido}
        onCancelar={() => setConfirmarEdicion(false)}
      />

      <ConfirmDialog
        abierto={!!pedidoACancelar}
        titulo="Cancelar pedido"
        mensaje={
          <>¿Deseas cancelar el pedido "
            <strong>{pedidoACancelar?.id}</strong>"? Se
            devolverá el stock de sus productos.</>
        }
        textoConfirmar="Sí, cancelar"
        textoCancelar="Volver"
        variante="peligro"
        onConfirmar={confirmarCancelarPedido}
        onCancelar={() => setPedidoACancelar(null)}
      />

      <ConfirmDialog
        abierto={!!pedidoPagoAccion}
        titulo={
          pedidoPagoAccion?.accion === "confirmar"
            ? "Confirmar pago"
            : "Rechazar pago"
        }
        mensaje={
          pedidoPagoAccion?.accion === "confirmar" ? (
            <>¿Confirmas que recibiste el pago del pedido{" "}
              <strong>{pedidoPagoAccion?.pedido.id}</strong> por{" "}
              <strong>
                {formatearPrecio(
                  montoPagoEsperado(pedidoPagoAccion?.pedido)
                )}
              </strong>? Se registrará en el historial del pedido.</>
          ) : (
            <>¿Deseas rechazar el pago del pedido{" "}
              <strong>{pedidoPagoAccion?.pedido.id}</strong>? No se
              registrará ningún pago.</>
          )
        }
        textoConfirmar={
          pedidoPagoAccion?.accion === "confirmar"
            ? "Sí, confirmar pago"
            : "Sí, rechazar pago"
        }
        textoCancelar="Volver"
        variante={
          pedidoPagoAccion?.accion === "confirmar"
            ? "info"
            : "peligro"
        }
        onConfirmar={ejecutarAccionPago}
        onCancelar={() => setPedidoPagoAccion(null)}
      />

      <ConfirmDialog
        abierto={confirmarAprobarComprobante}
        titulo="Aprobar comprobante"
        mensaje={
          <>¿Confirmas que el comprobante del pedido{" "}
            <strong>{pedidoComprobante?.id}</strong> es válido
            por{" "}
            <strong>
              {formatearPrecio(
                montoPagoEsperado(pedidoComprobante)
              )}
            </strong>
            ? Se registrará el pago y se avisará al cliente.</>
        }
        textoConfirmar="Sí, aprobar"
        textoCancelar="Volver"
        variante="info"
        onConfirmar={ejecutarAprobarComprobante}
        onCancelar={() =>
          setConfirmarAprobarComprobante(false)
        }
      />

      <ConfirmDialog
        abierto={confirmarCorreccion}
        titulo="Solicitar corrección"
        mensaje={
          registrarAbonoCorreccion ? (
            <>¿Solicitar al cliente la corrección del comprobante del
              pedido <strong>{pedidoComprobante?.id}</strong> y registrar
              un abono de{" "}
              <strong>
                {formatearPesos(
                  String(montoCorreccion).replace(/[^\d]/g, "")
                )}
              </strong>
              ? Se avisará al cliente por correo.</>
          ) : (
            <>¿Solicitar al cliente la corrección del comprobante del
              pedido <strong>{pedidoComprobante?.id}</strong>? No se
              registrará ningún pago y se avisará al cliente por correo.</>
          )
        }
        textoConfirmar="Sí, solicitar corrección"
        textoCancelar="Volver"
        variante="info"
        onConfirmar={ejecutarCorreccionComprobante}
        onCancelar={() => setConfirmarCorreccion(false)}
      />

      <Toast toast={toast} />

    </div>

  );

}
