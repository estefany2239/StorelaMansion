// =========================================================
// CONFIGURACIÓN DEL CLIENTE - STORE LA MANSIÓN
// =========================================================
// Caché inicial de la sección "Configuración" del cliente.
// Los DATOS PERSONALES se sincronizan con el backend: la tarjeta los
// carga con GET /api/auth/perfil y los guarda con PUT /api/clientes/mio;
// este objeto solo aporta los valores con los que entra la vista (y los
// últimos guardados) mientras carga o si no hay conexión. El teléfono,
// el tipo y el número de documento se conservan aquí como copia local.

export const cargarPerfilCliente = (user) => {
  const guardado = JSON.parse(localStorage.getItem("perfilCliente"));
  if (guardado) return guardado;
  return {
    nombre: user?.nombre || "",
    email: user?.email || "",
    telefono: "",
    tipoDocumento: "",
    documento: ""
  };
};

// ---------------------------------------------------------
// DIRECCIONES GUARDADAS POR EL CLIENTE (solo en este navegador)
// ---------------------------------------------------------
// Sin datos de ejemplo: si el cliente no agregó ninguna, la lista está
// vacía. Se guardan POR USUARIO (clave = id del usuario) para que un
// cliente nunca vea las direcciones de otro en el mismo navegador.
// La dirección registrada por el administrador vive en el backend
// (usuario.direccion, GET /api/auth/perfil) y no se mezcla aquí.

const CLAVE_DIRECCIONES = "direccionesClientePorUsuario";
const CLAVE_DIRECCIONES_ANTIGUA = "direccionesCliente";

// Direcciones de ejemplo que versiones anteriores guardaban por defecto.
const DIRECCIONES_DE_EJEMPLO = [
  "Calle 45 # 20-10, Copacabana, Antioquia",
  "Carrera 43A # 6S-45, El Poblado, Medellín"
];

const esDireccionDeEjemplo = (item) =>
  (item?.id === "DIR-001" || item?.id === "DIR-002") &&
  DIRECCIONES_DE_EJEMPLO.includes(item?.direccion);

const leerJson = (clave) => {
  try {
    return JSON.parse(localStorage.getItem(clave));
  } catch {
    return null;
  }
};

// { [idUsuario]: [{ id, etiqueta, direccion, predeterminada }] }
export const cargarDireccionesPorUsuario = (user) => {
  const guardado = leerJson(CLAVE_DIRECCIONES);
  const porUsuario =
    guardado && typeof guardado === "object" && !Array.isArray(guardado)
      ? guardado
      : {};

  // Migración única de la lista antigua (sin dueño): se descartan los
  // ejemplos y lo que el cliente sí agregó pasa al usuario con sesión.
  const antigua = leerJson(CLAVE_DIRECCIONES_ANTIGUA);
  // Sin sesión se deja para la próxima carga con un cliente identificado.
  const clave = user?.id != null ? String(user.id) : "";
  if (Array.isArray(antigua) && clave) {
    const propias = antigua.filter((item) => !esDireccionDeEjemplo(item));
    if (propias.length > 0 && !porUsuario[clave]) {
      porUsuario[clave] = propias;
    }
    localStorage.removeItem(CLAVE_DIRECCIONES_ANTIGUA);
  }

  // Limpia cualquier ejemplo que hubiera quedado guardado.
  return Object.fromEntries(
    Object.entries(porUsuario).map(([clave, lista]) => [
      clave,
      (Array.isArray(lista) ? lista : []).filter(
        (item) => !esDireccionDeEjemplo(item)
      )
    ])
  );
};

export const guardarDireccionesPorUsuario = (porUsuario) => {
  localStorage.setItem(CLAVE_DIRECCIONES, JSON.stringify(porUsuario));
};

export const preferenciasClienteIniciales = {
  notificacionesEmail: true
};

export const cargarPreferenciasCliente = () => {
  const guardado = JSON.parse(localStorage.getItem("preferenciasCliente"));
  const resto = { ...(guardado || {}) };
  // notificacionesSMS se eliminó junto con su interruptor: si quedó en
  // una copia vieja de localStorage se descarta al cargar.
  delete resto.notificacionesSMS;
  return {
    ...preferenciasClienteIniciales,
    ...resto
  };
};