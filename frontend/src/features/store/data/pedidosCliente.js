// =========================================================
// PEDIDOS DEL CLIENTE - STORE LA MANSIÓN
// =========================================================
// Datos MOCK iniciales de "Mis pedidos" para el cliente autenticado.
// Son independientes del panel administrativo (Pedidos.jsx).
// Este array se usa como valor inicial del estado en StoreDashboard;
// los pedidos nuevos generados desde el checkout se guardan en
// localStorage y se mezclan con estos al cargar la app.

export const pedidosClienteIniciales = [
  {
    id: "PED-1025",
    clienteEmail: "cliente@storelamansion.com",
    fecha: "2025-05-14",
    estado: "En camino",
    mensajeEstado: "Tu pedido está en camino",
    estimadoEntrega: "Llegará entre el 18 y 20 de mayo",
    productos: [
      {
        nombre: "Camiseta Clásica",
        imagen: new URL("../../../assets/img/camisa.png", import.meta.url).href,
        cantidad: 1,
        talla: "M",
        color: "Negro",
        precio: 120000
      },
      {
        nombre: "Tenis Urban Classic",
        imagen: new URL("../../../assets/img/roj.png", import.meta.url).href,
        cantidad: 1,
        talla: "39",
        color: "Blanco",
        precio: 185000
      },
      {
        nombre: "Gorra Tone",
        imagen: new URL("../../../assets/img/gor.png", import.meta.url).href,
        cantidad: 1,
        talla: "Única",
        color: "Negro",
        precio: 115000
      }
    ],
    total: 420000,
    abonos: [
      { fecha: "2025-05-10", valor: 120000, metodoPago: "Nequi" }
    ]
  },
  {
    id: "PED-1026",
    clienteEmail: "cliente@storelamansion.com",
    fecha: "2025-05-20",
    estado: "En proceso",
    mensajeEstado: "Tu pedido está siendo preparado",
    estimadoEntrega: "Se despachará dentro de 2 días hábiles",
    productos: [
      {
        nombre: "Blazer Estructurado Beige",
        imagen: new URL("../../../assets/img/tar.png", import.meta.url).href,
        cantidad: 1,
        talla: "S",
        color: "Beige",
        precio: 310000
      }
    ],
    total: 310000,
    abonos: []
  },
  {
    id: "PED-1024",
    clienteEmail: "cliente@storelamansion.com",
    fecha: "2025-04-25",
    estado: "Entregado",
    mensajeEstado: "Tu pedido fue entregado",
    estimadoEntrega: "Entregado el 5 de mayo",
    productos: [
      {
        nombre: "Top Satén Escote Halter",
        imagen: new URL("../../../assets/img/suda.png", import.meta.url).href,
        cantidad: 1,
        talla: "M",
        color: "Champagne",
        precio: 135000
      },
      {
        nombre: "Pantalón Tiro Alto Palazzo",
        imagen: new URL("../../../assets/img/crop.png", import.meta.url).href,
        cantidad: 1,
        talla: "S",
        color: "Crema",
        precio: 155000
      }
    ],
    total: 290000,
    abonos: [
      { fecha: "2025-04-28", valor: 200000, metodoPago: "Nequi" },
      { fecha: "2025-05-02", valor: 90000, metodoPago: "Bancolombia" }
    ]
  },
  {
    id: "PED-1023",
    clienteEmail: "cliente@storelamansion.com",
    fecha: "2025-04-13",
    estado: "Cancelado",
    mensajeEstado: "Tu pedido fue cancelado",
    estimadoEntrega: "El reembolso se verá reflejado en 5 días hábiles",
    productos: [
      {
        nombre: "Traje Slim Fit Marrón",
        imagen: new URL("../../../assets/img/jeta.png", import.meta.url).href,
        cantidad: 1,
        talla: "42",
        color: "Marrón",
        precio: 420000
      },
      {
        nombre: "Camisa de Lino Blanca",
        imagen: new URL("../../../assets/img/saco.png", import.meta.url).href,
        cantidad: 1,
        talla: "M",
        color: "Blanco",
        precio: 165000
      }
    ],
    total: 585000,
    abonos: [
      { fecha: "2025-04-15", valor: 200000, metodoPago: "Nequi" }
    ]
  },
  {
    id: "PED-1027",
    clienteEmail: "cliente@storelamansion.com",
    fecha: "2025-06-08",
    estado: "Entregado",
    mensajeEstado: "Tu pedido fue entregado",
    estimadoEntrega: "Entregado el 14 de junio",
    productos: [
      {
        nombre: "Tenis Sport Low",
        imagen: new URL("../../../assets/img/oso.png", import.meta.url).href,
        cantidad: 1,
        talla: "36",
        color: "Negro",
        precio: 190000
      },
      {
        nombre: "Sudadera Oversize",
        imagen: new URL("../../../assets/img/sud.png", import.meta.url).href,
        cantidad: 1,
        talla: "M",
        color: "Gris",
        precio: 175000
      }
    ],
    total: 365000,
    abonos: [
      { fecha: "2025-06-10", valor: 365000, metodoPago: "Tarjeta" }
    ]
  },
  {
    id: "PED-1028",
    clienteEmail: "cliente@storelamansion.com",
    fecha: "2025-06-18",
    estado: "En proceso",
    mensajeEstado: "Tu pedido está en proceso de preparación",
    estimadoEntrega: "Llegará entre el 28 y 30 de junio",
    productos: [
      {
        nombre: "Gorra Dad Cap",
        imagen: new URL("../../../assets/img/gorra.png", import.meta.url).href,
        cantidad: 1,
        talla: "Única",
        color: "Negro",
        precio: 120000
      },
      {
        nombre: "Reloj Minimalista Dorado",
        imagen: new URL("../../../assets/img/lone.png", import.meta.url).href,
        cantidad: 1,
        talla: "Única",
        color: "Dorado",
        precio: 180000
      }
    ],
    total: 300000,
    abonos: [
      { fecha: "2025-06-20", valor: 100000, metodoPago: "Nequi" }
    ]
  },
  {
    id: "PED-1029",
    clienteEmail: "cliente@storelamansion.com",
    fecha: "2025-06-30",
    estado: "En camino",
    mensajeEstado: "Tu pedido está en camino",
    estimadoEntrega: "Llegará entre el 6 y 8 de julio",
    productos: [
      {
        nombre: "Buzo Deportivo Premium",
        imagen: new URL("../../../assets/img/buso.png", import.meta.url).href,
        cantidad: 1,
        talla: "L",
        color: "Negro",
        precio: 210000
      },
      {
        nombre: "Jogger Cargo Beige",
        imagen: new URL("../../../assets/img/panta.png", import.meta.url).href,
        cantidad: 1,
        talla: "32",
        color: "Beige",
        precio: 170000
      }
    ],
    total: 380000,
    abonos: [
      { fecha: "2025-07-02", valor: 380000, metodoPago: "Bancolombia" }
    ]
  },
  {
    id: "PED-1030",
    clienteEmail: "cliente@storelamansion.com",
    fecha: "2025-07-10",
    estado: "En proceso",
    mensajeEstado: "Tu pedido está siendo preparado",
    estimadoEntrega: "Se despachará dentro de 3 días hábiles",
    productos: [
      {
        nombre: "Camisa de Lino Blanca",
        imagen: new URL("../../../assets/img/saco.png", import.meta.url).href,
        cantidad: 1,
        talla: "M",
        color: "Blanco",
        precio: 165000
      },
      {
        nombre: "Pantalón Chino Beige",
        imagen: new URL("../../../assets/img/gor.png", import.meta.url).href,
        cantidad: 1,
        talla: "32",
        color: "Beige",
        precio: 190000
      }
    ],
    total: 355000,
    abonos: []
  }
];

export const MAX_BYTES_COMPROBANTE = 2 * 1024 * 1024;
export const MAX_INTENTOS_COMPROBANTE = 3;
export const TIPOS_COMPROBANTE_PERMITIDOS = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf"
];

export const ETIQUETAS_ESTADO_COMPROBANTE = {
  Pendiente: "Pendiente de revisión",
  Aprobado: "Aprobado",
  Rechazado: "Rechazado",
  Parcial: "Pago parcial",
  "Corrección solicitada": "Corrección solicitada"
};

export const CLASES_ESTADO_COMPROBANTE = {
  Pendiente: "pendiente",
  Aprobado: "confirmado",
  Rechazado: "rechazado",
  Parcial: "pendiente",
  "Corrección solicitada": "correccion"
};

export const ESTADO_CORRECCION = "Corrección solicitada";

// Estados del pedido en los que se acepta el complemento de un pago parcial
// (mismo criterio que el backend).
const ESTADOS_COMPLEMENTO = ["Registrado", "En preparación", "Despachado"];

export const validarComprobante = (archivo) => {
  if (!archivo) return "Selecciona un comprobante.";
  if (!archivo.size) return "El archivo está vacío.";

  const tipo = String(archivo.type || "").toLowerCase();
  if (!TIPOS_COMPROBANTE_PERMITIDOS.includes(tipo)) {
    return "El comprobante debe ser una imagen JPEG, PNG o WEBP, o un PDF.";
  }

  if (archivo.size > MAX_BYTES_COMPROBANTE) {
    return "El comprobante supera el tamaño máximo de 2 MB.";
  }

  return "";
};

export const normalizarComprobante = (comprobante = {}) => ({
  id: comprobante.id,
  estado: comprobante.estado || "",
  intento: Number(comprobante.intento) || 0,
  motivoRechazo: comprobante.motivo_rechazo || "",
  montoAprobado: Number(comprobante.monto_aprobado) || 0,
  notaRevision: comprobante.nota_revision || "",
  fechaCarga: comprobante.fecha_carga || "",
  fechaRevision: comprobante.fecha_revision || "",
  nombreOriginal: comprobante.nombre_original || "",
  tipoMime: comprobante.tipo_mime || "",
  tamano: Number(comprobante.tamano_bytes) || 0
});

const fechaComprobante = (comprobante) => {
  const fecha = new Date(comprobante.fechaCarga).getTime();
  return Number.isNaN(fecha) ? 0 : fecha;
};

export const normalizarHistorialComprobantes = (historial) => {
  if (!Array.isArray(historial)) return [];

  return historial
    .map((comprobante) => normalizarComprobante(comprobante))
    .sort(
      (a, b) =>
        fechaComprobante(b) - fechaComprobante(a) || b.intento - a.intento
    );
};

export const permiteNuevoComprobante = (estadoBackend, historial) => {
  const lista = Array.isArray(historial) ? historial : [];
  const ultimo = lista[0];
  if (!ultimo) return false;

  // Tras un rechazo: solo con el pedido Registrado. Tras un pago parcial se
  // acepta el complemento mientras el pedido no esté Entregado ni Cancelado.
  if (ultimo.estado === "Rechazado") {
    if (estadoBackend !== "Registrado") return false;
  } else if (
    ultimo.estado === "Parcial" ||
    ultimo.estado === ESTADO_CORRECCION
  ) {
    // Corrección solicitada: el cliente sube el comprobante corregido con
    // el mismo criterio que el complemento de un pago parcial.
    if (!ESTADOS_COMPLEMENTO.includes(estadoBackend)) return false;
  } else {
    return false;
  }

  const tienePendienteOAprobado = lista.some(
    (comprobante) =>
      comprobante.estado === "Pendiente" ||
      comprobante.estado === "Aprobado"
  );
  if (tienePendienteOAprobado) return false;

  // Los comprobantes 'Parcial' fueron pagos válidos y una 'Corrección
  // solicitada' pide un comprobante nuevo: ninguno consume intentos.
  const intentos = lista.filter(
    (comprobante) =>
      comprobante.estado !== "Parcial" &&
      comprobante.estado !== ESTADO_CORRECCION
  ).length;

  // Tope absoluto del número de intento (mismo que el backend).
  const intentoMaximo = Math.max(
    0,
    ...lista.map((comprobante) => Number(comprobante.intento) || 0)
  );

  return intentos < MAX_INTENTOS_COMPROBANTE && intentoMaximo < 10;
};

export const getTotalAbonado = (pedido) =>
  pedido.abonos.reduce((acc, a) => acc + a.valor, 0);

export const getSaldoPendiente = (pedido) =>
  pedido.total - getTotalAbonado(pedido);

// Solo los pedidos hechos por el cliente logueado
export const pedidosDeCliente = (pedidos, email) =>
  pedidos.filter((pedido) => pedido.clienteEmail === email);

// =========================================================
// PRECIO (mismo criterio que usa el checkout)
// =========================================================

export const obtenerPrecio = (precio) => {
  if (typeof precio === "number") return precio;

  if (!precio) return 0;

  const limpio = String(precio)
    .replace(/\$/g, "")
    .replace(/COP/gi, "")
    .replace(/\./g, "")
    .replace(/,/g, "")
    .replace(/\s/g, "")
    .trim();

  const numero = Number(limpio);

  return Number.isNaN(numero) ? 0 : numero;
};

// =========================================================
// CREAR PEDIDO DESDE EL CARRITO
// =========================================================
// Devuelve el objeto que se guarda en la lista de pedidos
// del cliente (la misma que lee MisPedidos.jsx). El pedido
// nuevo se inserta AL INICIO de la lista para que aparezca
// primero en "Mis pedidos".

export const crearPedido = ({
  clienteEmail,
  cart,
  direccion = "",
  paymentMethod = "",
  transferenciaTipo = "",
  tipoPago = "completo",
  montoAbono = ""
}) => {
  const total = cart.reduce(
    (acumulado, item) =>
      acumulado +
      obtenerPrecio(item.price) * (Number(item.quantity) || 1),
    0
  );

  const montoNum = Number(montoAbono);
  const abonoValido =
    tipoPago === "parcial" &&
    !Number.isNaN(montoNum) &&
    montoNum > 0 &&
    montoNum <= total;

  const valorAbonado =
    tipoPago === "parcial" && abonoValido ? montoNum : total;

  const metodoPagoLabel =
    paymentMethod === "transferencia"
      ? transferenciaTipo === "nequi"
        ? "Transferencia (Nequi)"
        : "Transferencia (Bancolombia)"
      : {
          efectivo: "Efectivo"
        }[paymentMethod] || "—";

  const fecha = new Date().toISOString().split("T")[0];

  return {
    id: `PED-${Date.now()}`,
    clienteEmail,
    fecha,
    estado: "En proceso",
    mensajeEstado: "Estamos preparando tu pedido.",
    estimadoEntrega: "Nos comunicaremos contigo pronto.",
    direccion,
    productos: cart.map((item) => ({
      nombre: item.name || item.title,
      imagen: item.image,
      cantidad: Number(item.quantity) || 1,
      talla: item.talla || item.size || "-",
      color: item.color || "-",
      precio: obtenerPrecio(item.price),
    })),
    total,
    abonos: [
      { fecha, valor: valorAbonado, metodoPago: metodoPagoLabel }
    ]
  };
};