import { useState, useEffect } from "react";

import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  X,
  Shield,
  CheckCircle,
  AlertCircle,
  Check,
  XCircle,
  Circle,
  Hash,
  BadgeCheck,
  Users,
  KeyRound,
  LayoutGrid,
} from "lucide-react";

import { tienePermiso } from "../utils/permisos";

import {
  listarRolesAdmin,
  obtenerCatalogoPermisosAdmin,
  crearRolAdmin,
  actualizarRolAdmin,
  cambiarEstadoRolAdmin,
  eliminarRolAdmin,
} from "../../../shared/services/api";

import "./Roles.css";

import Pagination from "../components/Pagination";
import ConfirmDialog from "../shared/ConfirmDialog";
import DetalleModal, { DetalleDato, DetalleEstado, DetalleSeccion, tonoEstado } from "../shared/DetalleModal";
import useValidacionFormulario from "../../../shared/hooks/useValidacionFormulario";
import Tooltip from "../../../shared/components/tooltip/Tooltip";

/* =====================================================
   NIVEL 3 DE SEGURIDAD
   Rol -> Permiso (módulo) -> Privilegio (acción CRUD)
   ===================================================== */

const MODULOS = [
  "Dashboard",
  "Roles",
  "Usuarios",
  "Productos",
  "Categorías",
  "Tallas",
  "Colores",
  "Ventas",
  "Clientes",
  "Pedidos",
  "Abonos",
  "Domicilios",
  "Proveedores",
  "Compras",
];

const PRIVILEGIOS = [
  "Crear",
  "Consultar",
  "Actualizar",
  "Eliminar",
];

/* Orden de las acciones que no son CRUD (las desconocidas
   van al final, en orden alfabético) */

const ORDEN_EXTRAS = [
  "Cambiar estado",
  "Confirmar",
  "Registrar pago",
  "Registrar recepcion",
  "Aplicar saldo",
  "Cerrar",
  "Anular",
];

const posicionExtra = (privilegio) => {
  const indice = ORDEN_EXTRAS.indexOf(privilegio);
  return indice === -1 ? ORDEN_EXTRAS.length : indice;
};

/* El rol Administrador siempre tiene acceso total
   (el backend lo garantiza y no deja quitarle permisos) */

const ROL_ADMINISTRADOR = "Administrador";

const esRolAdministrador = (rol) =>
  String(rol?.nombre || "").trim() === ROL_ADMINISTRADOR;

const NOTA_ADMIN_ACCESO_TOTAL =
  "El rol Administrador siempre tiene acceso total: sus permisos no se pueden modificar.";

/* Privilegio marcado por defecto al activar un módulo */

const PRIVILEGIO_POR_DEFECTO = "Consultar";

const REGISTROS_POR_PAGINA = 6;

/* Privilegios de la columna de detalle. Se usa
   como respaldo si el catálogo aún no cargó;
   incluye "Cambiar estado" (existe en todo módulo
   con estado, no en Dashboard según el catálogo). */

const COLUMNAS_DETALLE = [...PRIVILEGIOS, "Cambiar estado"];

/* Roles que no se editan ni se cambian de estado
   desde la interfaz (Administrador es intocable
   también en el backend) */

const ROLES_PROTEGIDOS = ["Administrador", "Cliente"];

const esRolProtegido = (rol) =>
  ROLES_PROTEGIDOS.includes(rol?.nombre);

/* Aviso del interruptor bloqueado: tooltip y lectores de pantalla */
const MENSAJE_ROL_SISTEMA =
  "Rol del sistema: no se puede desactivar";

const MENSAJE_SIN_PERMISOS =
  "Selecciona al menos un permiso para este rol.";

const formatearIdRol = (id) => {
  if (id === null || id === undefined || id === "") {
    return "—";
  }
  return `ROL-${String(id).padStart(3, "0")}`;
};

/* =====================================================
   HELPERS DE ESTRUCTURA
   ===================================================== */

/* Mantiene los privilegios en el orden canónico
   (Crear, Consultar, Actualizar, Eliminar) y
   conserva los extraños al catálogo (Cambiar estado) */

const ordenarPrivilegios = (privilegios = []) => {
  const ordenados = PRIVILEGIOS.filter((privilegio) =>
    privilegios.includes(privilegio)
  );
  const extras = privilegios
    .filter((privilegio) => !PRIVILEGIOS.includes(privilegio))
    .sort(
      (a, b) =>
        posicionExtra(a) - posicionExtra(b) ||
        String(a).localeCompare(String(b), "es")
    );
  return [...ordenados, ...extras];
};

/* Ordena módulos según el orden canónico y deja
   los desconocidos al final */

const ordenarModulos = (nombres = []) => [
  ...MODULOS.filter((modulo) => nombres.includes(modulo)),
  ...nombres.filter((modulo) => !MODULOS.includes(modulo)),
];

/* API -> UI: lista plana ["Ventas:Crear"]
   a estructura [{ modulo, privilegios }] */

const estructuraDesdeLista = (lista = []) => {
  const agrupados = new Map();

  (Array.isArray(lista) ? lista : []).forEach((nombre) => {
    const texto = String(nombre).trim();
    if (!texto) return;

    const [modulo, ...resto] = texto.split(":");
    const privilegio = resto.join(":");
    if (!modulo || !privilegio) return;

    if (!agrupados.has(modulo)) {
      agrupados.set(modulo, []);
    }

    const privilegios = agrupados.get(modulo);
    if (!privilegios.includes(privilegio)) {
      privilegios.push(privilegio);
    }
  });

  return ordenarModulos([...agrupados.keys()]).map(
    (modulo) => ({
      modulo,
      privilegios: ordenarPrivilegios(agrupados.get(modulo)),
    })
  );
};

/* UI -> API: estructura [{ modulo, privilegios }]
   a lista plana ["Ventas:Crear"] */

const listaDesdeEstructura = (estructura = []) =>
  (Array.isArray(estructura) ? estructura : []).flatMap(
    (permiso) =>
      (permiso.privilegios || []).map(
        (privilegio) => `${permiso.modulo}:${privilegio}`
      )
  );

const desdeApi = (rol) => ({
  ...rol,
  permisos: estructuraDesdeLista(rol.permisos),
});


export default function Roles({ user }) {
  const [roles, setRoles] = useState([]);

  const [catalogo, setCatalogo] = useState(null);

  const [busqueda, setBusqueda] = useState("");

  const [modal, setModal] = useState(null);

  const [toast, setToast] = useState(null);

  const [rolEliminar, setRolEliminar] = useState(null);

  const [confirmarEdicion, setConfirmarEdicion] = useState(false);

  const [rolForm, setRolForm] = useState({
    id: "",
    nombre: "",
    permisos: [],
  });

  // Reglas alineadas con el backend (rolesAdmin.js): nombre obligatorio
  // y sin duplicados; y al menos un permiso (regla del formulario).
  const REGLAS_ROL = {
    nombre: (valor) => {
      const nombre = String(valor || "").trim();
      if (!nombre) return "Este campo es obligatorio.";

      const yaExiste = roles.some(
        (item) =>
          item.nombre.trim().toLowerCase() === nombre.toLowerCase() &&
          (modal !== "editar" || item.id !== rolForm.id)
      );
      if (yaExiste) return "Ya existe un registro con este nombre.";

      if (nombre.length > 20) {
        return "El nombre no puede superar los 20 caracteres.";
      }

      return "";
    },
    // Cuenta privilegios reales (un módulo sin privilegios no vale) y no
    // aplica al rol Administrador, que siempre tiene acceso total.
    permisos: (valor) =>
      formularioEsAdministrador ||
      listaDesdeEstructura(valor).length > 0
        ? ""
        : MENSAJE_SIN_PERMISOS,
  };

  const {
    errores,
    tocados,
    manejarBlur,
    revisarCampo,
    validarTodo,
    limpiarValidacion,
    setErrores,
  } = useValidacionFormulario(REGLAS_ROL);

  /* =====================================================
     NOTIFICACIÓN
     ===================================================== */

  const mostrarToast = (mensaje, tipo = "exito") => {
    setToast({ mensaje, tipo });

    setTimeout(() => {
      setToast(null);
    }, 3000);
  };

  /* =====================================================
     CATÁLOGO DE MÓDULOS Y PRIVILEGIOS (API)
     ===================================================== */

  const modulosFormulario =
    catalogo?.modulos?.length > 0
      ? ordenarModulos(
          catalogo.modulos.map((item) => item.nombre)
        )
      : MODULOS;

  const privilegiosDisponibles = (modulo) => {
    const delCatalogo = catalogo?.modulos?.find(
      (item) => item.nombre === modulo
    )?.privilegios;

    if (!delCatalogo?.length) {
      return PRIVILEGIOS;
    }

    return ordenarPrivilegios(delCatalogo);
  };

  /* Un privilegio existe para el módulo según el
     catálogo de la BD; sin catálogo no se juzga
     (se muestra el check normal de asignado/no) */

  const privilegioExisteEnModulo = (modulo, privilegio) => {
    if (!catalogo?.modulos?.length) return true;

    return privilegiosDisponibles(modulo).includes(privilegio);
  };

  /* Columnas del detalle: unión de privilegios del
     catálogo (lo que diga la BD); respaldo fijo
     si no hay catálogo */

  const privilegiosCatalogo = (catalogo?.modulos || []).flatMap(
    (item) => item.privilegios || []
  );

  const columnasBase =
    privilegiosCatalogo.length > 0
      ? [...new Set(privilegiosCatalogo)]
      : COLUMNAS_DETALLE;

  /* Matriz del detalle: filas = módulos del catálogo + los del
     rol; columnas = acciones del catálogo + las del rol (así un
     permiso asignado nunca queda fuera de la tabla y el total
     coincide con las marcas visibles) */

  const matrizDetalle = (rol) => {
    const permisosRol = rol?.permisos || [];

    const filas = ordenarModulos([
      ...new Set([
        ...(catalogo?.modulos || []).map((item) => item.nombre),
        ...permisosRol.map((permiso) => permiso.modulo),
      ]),
    ]);

    const columnas = ordenarPrivilegios([
      ...new Set([
        ...columnasBase,
        ...permisosRol.flatMap((permiso) => permiso.privilegios || []),
      ]),
    ]);

    const privilegiosDe = (modulo) =>
      permisosRol.find((permiso) => permiso.modulo === modulo)
        ?.privilegios || [];

    const marcas = filas.reduce(
      (total, modulo) =>
        total +
        columnas.filter((privilegio) =>
          privilegiosDe(modulo).includes(privilegio)
        ).length,
      0
    );

    return { filas, columnas, privilegiosDe, marcas };
  };

  /* En edición: ¿el rol del formulario es el Administrador? */

  const formularioEsAdministrador =
    modal === "editar" &&
    esRolAdministrador(
      roles.find((rol) => rol.id === rolForm.id)
    );

  /* =====================================================
     CARGA INICIAL (API)
     ===================================================== */

  useEffect(() => {
    if (!tienePermiso(user, "Roles", "Consultar")) return;

    const cargarDatos = async () => {
      try {
        const lista = await listarRolesAdmin();
        setRoles((Array.isArray(lista) ? lista : []).map(desdeApi));
      } catch (error) {
        mostrarToast(error.message, "error");
      }

      try {
        const permisos = await obtenerCatalogoPermisosAdmin();
        setCatalogo(permisos);
      } catch (error) {
        mostrarToast(error.message, "error");
      }
    };

    cargarDatos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* =====================================================
     FILTRADO
     ===================================================== */

  const filtrarRoles = (lista, textoBusqueda) => {
    const texto = textoBusqueda.toLowerCase();

    return lista.filter((rol) => {
      const coincideBusqueda =
        rol.nombre
          .toLowerCase()
          .includes(texto) ||
        formatearIdRol(rol.id)
          .toLowerCase()
          .includes(texto) ||
        rol.estado
          .toLowerCase()
          .includes(texto) ||
        rol.permisos.some(
          (permiso) =>
            permiso.modulo
              .toLowerCase()
              .includes(texto) ||
            (permiso.privilegios || []).some(
              (privilegio) =>
                privilegio
                  .toLowerCase()
                  .includes(texto)
            )
        );

      return coincideBusqueda;
    });
  };

  const rolesFiltrados = filtrarRoles(roles, busqueda);

  const manejarBusqueda = (valor) => {
    setPaginaSolicitada(1);
    setBusqueda(valor);

    if (
      valor.trim() &&
      filtrarRoles(roles, valor).length === 0
    ) {
      mostrarToast("Rol no encontrado en el sistema", "error");
    }
  };

  /* =====================================================
     PAGINACIÓN DE LA TABLA
     ===================================================== */

  const [paginaSolicitada, setPaginaSolicitada] = useState(1);

  const totalPaginas = Math.max(
    1,
    Math.ceil(rolesFiltrados.length / REGISTROS_POR_PAGINA)
  );

  const paginaActual = Math.min(paginaSolicitada, totalPaginas);
  const inicio =
    (paginaActual - 1) * REGISTROS_POR_PAGINA;
  const rolesPaginados = rolesFiltrados.slice(
    inicio,
    inicio + REGISTROS_POR_PAGINA
  );

  /* =====================================================
     ABRIR CREAR
     ===================================================== */

  const abrirCrear = () => {
    setRolForm({
      id: "",
      nombre: "",
      permisos: [],
    });

    limpiarValidacion();
    setModal("crear");
  };

  /* =====================================================
     ABRIR EDITAR
     ===================================================== */

  const abrirEditar = (rol) => {
    if (esRolProtegido(rol)) {
      mostrarToast(
        "Este rol está protegido y no se puede editar.",
        "error"
      );
      return;
    }

    if (rol.estado !== "Activo") {
      mostrarToast(
        "No se puede editar un rol inactivo",
        "error"
      );
      return;
    }

    setRolForm({
      id: rol.id,
      nombre: rol.nombre,
      permisos: Array.isArray(rol.permisos)
        ? rol.permisos.map((p) => ({
            modulo: p.modulo,
            privilegios: ordenarPrivilegios(
              p.privilegios || []
            ),
          }))
        : [],
    });

    limpiarValidacion();
    setModal("editar");
  };

  /* =====================================================
     VER DETALLE
     ===================================================== */

  const abrirDetalle = (rol) => {
    setModal({
      tipo: "detalle",
      rol,
    });
  };

  /* =====================================================
     CERRAR MODAL
     ===================================================== */

  const cerrarModal = () => {
    setModal(null);
  };

  /* =====================================================
     MANEJAR CAMPOS
     ===================================================== */

  const manejarCambio = (e) => {
    const { name, value } = e.target;

    const valorFiltrado =
      name === "nombre"
        ? value.replace(
            /[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g,
            ""
          )
        : value;

    const siguiente = {
      ...rolForm,
      [name]: valorFiltrado,
    };

    setRolForm(siguiente);

    // Si el campo ya fue tocado, su error se recalcula al instante.
    revisarCampo(name, valorFiltrado, siguiente);
  };

  /* =====================================================
      MANEJAR PERMISOS (NIVEL 3)
      Cada módulo puede tener privilegios CRUD
      ===================================================== */

  const obtenerPrivilegiosModulo = (modulo) =>
    rolForm.permisos.find(
      (permiso) => permiso.modulo === modulo
    )?.privilegios || [];

  const moduloTieneAcceso = (modulo) =>
    obtenerPrivilegiosModulo(modulo).length > 0;

  /* Al tocar los permisos se limpia su error (igual que antes) */
  const limpiarErrorPermisos = () => {
    setErrores((prev) => {
      if (!prev.permisos) return prev;

      const nuevos = { ...prev };
      delete nuevos.permisos;
      return nuevos;
    });
  };

  const manejarPrivilegio = (modulo, privilegio) => {
    limpiarErrorPermisos();

    setRolForm((prev) => {
      const permisosActuales = Array.isArray(prev.permisos)
        ? prev.permisos
        : [];

      const yaExisteModulo = permisosActuales.some(
        (permiso) => permiso.modulo === modulo
      );

      if (!yaExisteModulo) {
        /* Si no tiene acceso, lo activamos con este privilegio */
        return {
          ...prev,
          permisos: [
            ...permisosActuales,
            {
              modulo,
              privilegios: ordenarPrivilegios([
                PRIVILEGIO_POR_DEFECTO,
                privilegio,
              ]).filter(
                (p, i, arr) => arr.indexOf(p) === i
              ),
            },
          ],
        };
      }

      /* Actualiza privilegios del módulo existente */
      return {
        ...prev,
        permisos: permisosActuales.map((permiso) => {
          if (permiso.modulo !== modulo) {
            return permiso;
          }

          const privilegiosActuales =
            permiso.privilegios || [];

          const yaTiene = privilegiosActuales.includes(
            privilegio
          );

          const nuevosPrivilegios = yaTiene
            ? privilegiosActuales.filter(
                (p) => p !== privilegio
              )
            : [
                ...privilegiosActuales,
                privilegio,
              ];

          /* Ordena según orden canónico */
          return {
            ...permiso,
            privilegios: ordenarPrivilegios(
              nuevosPrivilegios
            ),
          };
        }),
      };
    });
  };


  /* Seleccionar todo / Quitar todo: usa los mismos privilegios
     disponibles de cada módulo (catálogo o respaldo). */

  const modulosConPermisos = modulosFormulario.filter(
    (modulo) => moduloTieneAcceso(modulo)
  ).length;

  const todoSeleccionado = modulosFormulario.every((modulo) =>
    privilegiosDisponibles(modulo).every((privilegio) =>
      obtenerPrivilegiosModulo(modulo).includes(privilegio)
    )
  );

  const alternarTodo = () => {
    limpiarErrorPermisos();

    setRolForm((prev) => ({
      ...prev,
      permisos: todoSeleccionado
        ? []
        : modulosFormulario.map((modulo) => ({
            modulo,
            privilegios: ordenarPrivilegios(
              privilegiosDisponibles(modulo)
            ),
          })),
    }));
  };

  /* El aviso de permisos se muestra solo tras el primer intento de
     guardar y desaparece en cuanto hay al menos un permiso. */
  const errorPermisosVisible =
    Boolean(tocados.permisos) &&
    !formularioEsAdministrador &&
    listaDesdeEstructura(rolForm.permisos).length === 0;

  /* =====================================================
     GUARDAR ROL
     ===================================================== */

  const guardarRol = async (e) => {
    e.preventDefault();

    // Valida todo el formulario (nombre y permisos) y, si hay
    // errores, enfoca el primer campo inválido.
    if (!validarTodo(rolForm)) {
      if (REGLAS_ROL.permisos(rolForm.permisos)) {
        mostrarToast(MENSAJE_SIN_PERMISOS, "error");
      }
      return;
    }

    if (modal === "editar") {
      setConfirmarEdicion(true);
      return;
    }

    if (modal === "crear") {
      try {
        const rolCreado = await crearRolAdmin({
          nombre: rolForm.nombre.trim(),
          permisos: listaDesdeEstructura(rolForm.permisos),
        });

        setRoles((prev) => [desdeApi(rolCreado), ...prev]);
        setBusqueda("");
        setPaginaSolicitada(1);

        mostrarToast("Rol creado con éxito");

        cerrarModal();
      } catch (error) {
        /* El backend responde 409 si el nombre ya existe */
        mostrarToast(error.message, "error");
      }
    }
  };

  const confirmarEdicionRol = async () => {
    try {
      const rolActualizado = await actualizarRolAdmin(
        rolForm.id,
        {
          nombre: rolForm.nombre.trim(),
          permisos: listaDesdeEstructura(rolForm.permisos),
        }
      );

      setRoles((prev) =>
        prev.map((rol) =>
          rol.id === rolForm.id
            ? desdeApi(rolActualizado)
            : rol
        )
      );

      mostrarToast("Rol editado con éxito");

      setConfirmarEdicion(false);
      cerrarModal();
    } catch (error) {
      /* 403 (rol protegido) o 409 (nombre duplicado) */
      setConfirmarEdicion(false);
      mostrarToast(error.message, "error");
    }
  };

  /* =====================================================
     CAMBIAR ESTADO
     ===================================================== */

  const cambiarEstado = async (rol) => {
    if (esRolProtegido(rol)) {
      mostrarToast(
        "Este rol está protegido y no se puede cambiar su estado.",
        "error"
      );
      return;
    }

    const nuevoEstado =
      rol.estado === "Activo" ? "Inactivo" : "Activo";

    try {
      const rolActualizado = await cambiarEstadoRolAdmin(
        rol.id,
        nuevoEstado
      );

      setRoles((prev) =>
        prev.map((item) =>
          item.id === rol.id
            ? desdeApi(rolActualizado)
            : item
        )
      );
    } catch (error) {
      /* 409: no se desactiva un rol con usuarios */
      mostrarToast(error.message, "error");
    }
  };

  /* =====================================================
     ELIMINAR ROL
     ===================================================== */

  const eliminarRol = (rol) => {
    if (esRolProtegido(rol)) {
      mostrarToast(
        "Este rol está protegido y no se puede eliminar.",
        "error"
      );
      return;
    }

    if (rol.estado !== "Inactivo") {
      mostrarToast(
        "No se puede eliminar el rol porque solo se permiten eliminar roles inactivos.",
        "error"
      );
      return;
    }

    setRolEliminar(rol);
  };

  const confirmarEliminar = async () => {
    try {
      await eliminarRolAdmin(rolEliminar.id);

      setRoles((actuales) =>
        actuales.filter((item) => item.id !== rolEliminar.id)
      );

      setRolEliminar(null);

      mostrarToast("Rol eliminado con éxito");
    } catch (error) {
      /* 403 (rol protegido) o 409 (usuarios asignados) */
      setRolEliminar(null);
      mostrarToast(error.message, "error");
    }
  };

  if (
    !tienePermiso(user, "Roles", "Consultar")
  ) {
    return (
      <div className="roles-page">
        <div className="roles-header">
          <div className="roles-title">
            <h2>Roles</h2>
            <p>No tienes permisos para acceder a este módulo.</p>
          </div>
        </div>
      </div>
    );
  }


  return (
    <div className="roles-page">

      {/* =================================================
          ENCABEZADO
          ================================================= */}

      <div className="roles-header">

        <div className="roles-title">
          <h2>Roles</h2>

          <p>
            Gestiona los roles y los permisos de acceso al sistema.
          </p>
        </div>

        <div className="roles-actions">

          {/* BUSCADOR */}

          <div className="roles-search">

            <Search size={20} />

            <input
              type="text"
              placeholder="Buscar por nombre, permiso o estado..."
              value={busqueda}
              onChange={(e) =>
                manejarBusqueda(e.target.value)
              }
            />

          </div>

          {/* AGREGAR */}

          {(tienePermiso(
            user,
            "Roles",
            "Crear"
          )) && (
            <button
              type="button"
              className="roles-add-button"
              onClick={abrirCrear}
            >
              <Plus size={19} />
              Registrar rol
            </button>
          )}

        </div>
      </div>

      {/* =================================================
          TABLA
          ================================================= */}

      <div className="roles-table-container">

        <table className="roles-table">

          <thead>
            <tr>
              <th>CÓDIGO</th>
              <th>NOMBRE</th>
              <th>USUARIOS</th>
              <th>ESTADO</th>
              <th>ACCIONES</th>
            </tr>
          </thead>

          <tbody>

            {rolesFiltrados.length > 0 ? (

              rolesPaginados.map((rol) => (

                <tr key={rol.id}>

                  <td>
                    <span className="rol-id">
                      {formatearIdRol(rol.id)}
                    </span>
                  </td>

                  <td>
                    <span className="rol-nombre">
                      {rol.nombre}
                    </span>
                  </td>

                  <td>
                    <span className="rol-usuarios">
                      {rol.usuarios}
                    </span>
                  </td>

                  {/* =====================================
                      SWITCH ACTIVO / INACTIVO
                      ===================================== */}

                  <td>

                    {(() => {

                      const bloqueado = esRolProtegido(rol);

                      const puedeCambiarEstado = tienePermiso(
                        user,
                        "Roles",
                        "Cambiar estado"
                      );

                      return (

                        <Tooltip texto={puedeCambiarEstado ? (bloqueado ? MENSAJE_ROL_SISTEMA : "Cambiar estado") : undefined}>
                          <label
                            className={`switch-usuario-estado ${
                              puedeCambiarEstado && bloqueado
                                ? "bloqueado"
                                : ""
                            }`}
                          >

                            {puedeCambiarEstado && (
                              <input
                                type="checkbox"
                                checked={rol.estado === "Activo"}
                                disabled={bloqueado}
                                aria-disabled={bloqueado}
                                aria-label={
                                  bloqueado
                                    ? MENSAJE_ROL_SISTEMA
                                    : undefined
                                }
                                onChange={() =>
                                  cambiarEstado(rol)
                                }
                              />
                            )}

                            {puedeCambiarEstado && (
                              <span className="slider-usuario"></span>
                            )}

                            <span
                              className={`estado-usuario-texto ${
                                rol.estado === "Activo"
                                  ? "activo"
                                  : "inactivo"
                              }`}
                            >
                              {rol.estado.toUpperCase()}
                            </span>

                          </label>
                        </Tooltip>

                      );

                    })()}

                  </td>

                  {/* =====================================
                      ACCIONES
                      ===================================== */}

                  <td>

                    <div className="rol-actions">

                      <Tooltip texto="Ver rol">
                        <button
                          type="button"
                          onClick={() =>
                            abrirDetalle(rol)
                          }
                        >
                          <Eye size={18} />
                        </button>
                      </Tooltip>

                      {tienePermiso(
                        user,
                        "Roles",
                        "Actualizar"
                      ) && !esRolProtegido(rol) && (
                        <Tooltip texto={rol.estado !== "Activo" ? "No se puede actualizar un rol inactivo" : "Actualizar rol"}>
                          <button
                            type="button"
                            className={
                              rol.estado !== "Activo"
                                ? "disabled"
                                : ""
                            }
                            onClick={() =>
                              abrirEditar(rol)
                            }
                          >
                            <Pencil size={18} />
                          </button>
                        </Tooltip>
                      )}

                      {tienePermiso(
                        user,
                        "Roles",
                        "Eliminar"
                      ) && !esRolProtegido(rol) && (
                        <Tooltip texto={rol.estado !== "Inactivo" ? "Solo se pueden eliminar roles inactivos" : "Eliminar rol"}>
                          <button
                            type="button"
                            className={
                              rol.estado !== "Inactivo"
                                ? "disabled"
                                : ""
                            }
                            onClick={() =>
                              eliminarRol(rol)
                            }
                          >
                            <Trash2 size={18} />
                          </button>
                        </Tooltip>
                      )}

                    </div>

                  </td>

                </tr>

              ))

            ) : (

              <tr>

                <td
                  colSpan="5"
                  className="roles-empty"
                >
                  Rol no encontrado en el sistema.
                </td>

              </tr>

            )}

          </tbody>

        </table>

        <Pagination
          currentPage={paginaActual}
          totalPages={totalPaginas}
          onPageChange={setPaginaSolicitada}
        />

      </div>

      {/* =================================================
          MODAL CREAR / EDITAR
          ================================================= */}

      {(modal === "crear" ||
        modal === "editar") && (

        <div
          className="am-overlay rolf-overlay"
          onClick={cerrarModal}
        >

          <div
            className="am-modal rolf-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rolf-titulo"
            onClick={(e) =>
              e.stopPropagation()
            }
          >

            <div className="am-header modal-encabezado">

              <h3 id="rolf-titulo">
                {modal === "crear"
                  ? "Registrar Rol"
                  : "Actualizar Rol"}
              </h3>

              <Tooltip texto="Cerrar">
                <button
                  type="button"
                  className="am-close"
                  aria-label="Cerrar"
                  onClick={cerrarModal}
                >
                  <X size={20} />
                </button>
              </Tooltip>

            </div>

            <form className="am-form-wrap" onSubmit={guardarRol} noValidate>

              <div className="am-body rolf-body">

                {/* DATOS DEL ROL */}

                <section className="modal-seccion rolf-datos-seccion">

                  <h4 className="modal-seccion-titulo">Datos del rol</h4>

                  <div className="rolf-datos">

                    <div className="modal-campo rolf-campo">

                      <label htmlFor="campo-nombre">
                        Nombre del rol
                        <span className="modal-campo-requerido" aria-hidden="true">*</span>
                      </label>

                      <input
                        type="text"
                        id="campo-nombre"
                        name="nombre"
                        placeholder="Ej. Vendedor"
                        maxLength={20}
                        value={rolForm.nombre}
                        onChange={manejarCambio}
                        onBlur={() =>
                          manejarBlur("nombre", rolForm.nombre, rolForm)
                        }
                        aria-invalid={Boolean(errores.nombre)}
                        aria-describedby="rolf-error-nombre"
                        className={`modal-control${errores.nombre ? " rolf-control-error" : ""}`}
                      />

                      {/* Franja fija: el mensaje no mueve el diseño */}
                      <span
                        id="rolf-error-nombre"
                        className="rolf-campo-error"
                        role={errores.nombre ? "alert" : undefined}
                      >
                        {errores.nombre || ""}
                      </span>

                    </div>

                    {formularioEsAdministrador && (
                      <p className="modal-nota rolf-admin-nota" role="note">
                        <KeyRound size={16} aria-hidden="true" />
                        {NOTA_ADMIN_ACCESO_TOTAL}
                      </p>
                    )}

                  </div>

                </section>

                {/* PERMISOS POR MÓDULO */}

                <section
                  className={`rolf-permisos${errorPermisosVisible ? " rolf-permisos--error" : ""}`}
                  id="campo-permisos"
                  tabIndex={-1}
                  aria-labelledby="rolf-permisos-titulo"
                  aria-describedby="rolf-permisos-aviso"
                >

                  <div className="rolf-permisos-cabecera">

                    <h4 id="rolf-permisos-titulo" className="modal-seccion-titulo rolf-permisos-titulo">
                      Permisos por módulo
                    </h4>

                    {/* Aviso en la misma fila del título: no mueve la
                        cuadrícula al aparecer o desaparecer */}
                    <p
                      id="rolf-permisos-aviso"
                      className="rolf-aviso"
                      role="alert"
                    >
                      {errorPermisosVisible && (
                        <>
                          <AlertCircle size={16} aria-hidden="true" />
                          {MENSAJE_SIN_PERMISOS}
                        </>
                      )}
                    </p>

                    <span
                      className={`rolf-contador${errorPermisosVisible ? " rolf-contador--error" : ""}`}
                      aria-live="polite"
                    >
                      {modulosConPermisos} de {modulosFormulario.length} módulos con permisos
                    </span>

                    {!formularioEsAdministrador && (
                      <button
                        type="button"
                        className="rolf-todo"
                        onClick={alternarTodo}
                      >
                        {todoSeleccionado ? "Quitar todo" : "Seleccionar todo"}
                      </button>
                    )}

                  </div>

                  {/* Dos columnas independientes (la mitad de los módulos en
                      cada una, en orden): una fila alta no estira a su
                      vecina. En < 1100px se apilan en una sola columna. */}
                  <div className="rolf-scroll">
                    <div className="rolf-grid">
                    {[
                      modulosFormulario.slice(0, Math.ceil(modulosFormulario.length / 2)),
                      modulosFormulario.slice(Math.ceil(modulosFormulario.length / 2)),
                    ].map((columna, indiceColumna) => (
                    <ul className="rolf-columna" key={indiceColumna}>
                      {columna.map((modulo) => {
                        const privilegiosModulo =
                          obtenerPrivilegiosModulo(modulo);
                        const disponibles =
                          privilegiosDisponibles(modulo);
                        const completo =
                          disponibles.length > 0 &&
                          disponibles.every((privilegio) =>
                            privilegiosModulo.includes(privilegio)
                          );

                        return (
                          <li
                            key={modulo}
                            className={`rolf-modulo${completo ? " rolf-modulo--completo" : ""}${privilegiosModulo.length > 0 ? " rolf-modulo--activo" : ""}`}
                          >
                            <Tooltip texto={modulo} soloSiRecortado>
                              <span className="rolf-modulo-nombre">
                                {modulo}
                              </span>
                            </Tooltip>

                            <div
                              className="rolf-chips"
                              role="group"
                              aria-label={`Permisos de ${modulo}`}
                            >
                              {disponibles.map((privilegio) => {
                                const activo =
                                  privilegiosModulo.includes(privilegio);

                                return (
                                  <Tooltip key={`${modulo}-${privilegio}`} texto={formularioEsAdministrador ? NOTA_ADMIN_ACCESO_TOTAL : undefined}>
                                    <button
                                      type="button"
                                      className={`rolf-chip${activo ? " rolf-chip--activo" : ""}`}
                                      aria-pressed={activo}
                                      aria-label={`${privilegio} en ${modulo}`}
                                      disabled={formularioEsAdministrador}
                                      onClick={() =>
                                        manejarPrivilegio(modulo, privilegio)
                                      }
                                    >
                                      {activo && (
                                        <Check size={12} strokeWidth={3} aria-hidden="true" />
                                      )}
                                      {privilegio}
                                    </button>
                                  </Tooltip>
                                );
                              })}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    ))}
                    </div>
                  </div>

                </section>

              </div>

              <div className="am-footer modal-pie">

                <button
                  type="button"
                  className="am-btn-ghost"
                  onClick={cerrarModal}
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  className="am-btn-gold"
                >
                  {modal === "crear"
                    ? "Crear rol"
                    : "Guardar cambios"}
                </button>

              </div>

            </form>

          </div>

        </div>

      )}

      {/* =================================================
          MODAL DETALLE
          ================================================= */}

      {modal?.tipo === "detalle" && (() => {

        const esAdmin = esRolAdministrador(modal.rol);
        const { filas, columnas, privilegiosDe, marcas } =
          matrizDetalle(modal.rol);

        return (

        <DetalleModal
          titulo="Detalle del rol"
          onCerrar={cerrarModal}
          ancho="lg"
          pie={<DetalleEstado estado={modal.rol.estado} />}
        >

          <div className="detalle-modal-top sin-foto">
            <div className="detalle-modal-avatar" aria-hidden="true">
              <Shield size={30} />
            </div>
            <div className="detalle-modal-resumen">
              <h4 className="detalle-modal-nombre">{modal.rol.nombre}</h4>
              <div className="detalle-modal-chips">
                <span className="detalle-modal-codigo">
                  <Hash size={14} aria-hidden="true" />
                  {formatearIdRol(modal.rol.id)}
                </span>
                {esAdmin && (
                  <Tooltip texto={NOTA_ADMIN_ACCESO_TOTAL}>
                    <span
                      className="detalle-modal-chip dorado rol-acceso-total"
                    >
                      <KeyRound size={13} aria-hidden="true" />
                      Acceso total
                    </span>
                  </Tooltip>
                )}
              </div>
            </div>
          </div>

          <div className="detalle-modal-grid">
            <DetalleDato icono={Shield} etiqueta="Nombre">
              {modal.rol.nombre}
            </DetalleDato>
            <DetalleDato icono={BadgeCheck} etiqueta="Estado">
              <span className={`detalle-modal-chip ${tonoEstado(modal.rol.estado)}`}>
                {modal.rol.estado}
              </span>
            </DetalleDato>
            <DetalleDato icono={Users} etiqueta="Usuarios asignados" grande>
              {modal.rol.usuarios}
            </DetalleDato>
            <DetalleDato icono={KeyRound} etiqueta="Total permisos" grande destacada>
              {marcas}
            </DetalleDato>
          </div>

          <DetalleSeccion titulo="Permisos asignados">
            <div className="rol-matriz-leyenda" aria-hidden="true">
              <span><CheckCircle size={14} className="priv-check activo" /> Asignado</span>
              <span><Circle size={14} className="priv-check inactivo" /> No asignado</span>
              <span><span className="priv-check na">—</span> No existe en el módulo</span>
            </div>
            <div className="detalle-modal-tabla-wrap rol-matriz-wrap">
              <table className="detalle-modal-tabla rol-matriz">
                <thead>
                  <tr>
                    <th scope="col" className="rol-matriz-modulo">
                      <span className="detalle-modal-th">
                        <LayoutGrid size={13} aria-hidden="true" /> MÓDULO
                      </span>
                    </th>
                    {columnas.map((privilegio) => (
                      <Tooltip key={privilegio} texto={privilegio}>
                        <th
                          scope="col"
                          className="rol-matriz-accion"
                        >
                          {String(privilegio).toUpperCase()}
                        </th>
                      </Tooltip>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((modulo) => {
                    const privilegios = privilegiosDe(modulo);

                    return (
                      <tr key={modulo}>
                        <th scope="row" className="rol-matriz-modulo">
                          {modulo}
                        </th>
                        {columnas.map((privilegio) => (
                          <td
                            key={`${modulo}-${privilegio}`}
                            className="rol-matriz-celda"
                          >
                            {privilegios.includes(privilegio) ? (
                              <CheckCircle
                                size={18}
                                className="priv-check activo"
                                aria-label={`${privilegio}: asignado`}
                              />
                            ) : privilegioExisteEnModulo(
                                modulo,
                                privilegio
                              ) ? (
                              <Circle
                                size={18}
                                className="priv-check inactivo"
                                aria-label={`${privilegio}: no asignado`}
                              />
                            ) : (
                              <Tooltip texto="Esta acción no existe para el módulo">
                                <span
                                  className="priv-check na"
                                >
                                  —
                                </span>
                              </Tooltip>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DetalleSeccion>

        </DetalleModal>

        );
      })()}

      {/* =================================================
          CONFIRMACIÓN DE ELIMINACIÓN
          ================================================= */}

      {rolEliminar && (
        <ConfirmDialog
          abierto={rolEliminar !== null}
          titulo="Eliminar rol"
          mensaje={
            <>¿Deseas eliminar el rol "
              <strong>{rolEliminar.nombre}</strong>"? Esta
              acción no se puede deshacer.</>
          }
          textoConfirmar="Eliminar"
          textoCancelar="Cancelar"
          variante="peligro"
          onConfirmar={confirmarEliminar}
          onCancelar={() =>
            setRolEliminar(null)
          }
        />
      )}

      <ConfirmDialog
        abierto={confirmarEdicion}
        titulo="Confirmar cambios"
        mensaje={
          <>¿Deseas guardar los cambios realizados en el rol "
            <strong>{rolForm.nombre.trim()}</strong>"?</>
        }
        textoConfirmar="Guardar cambios"
        textoCancelar="Cancelar"
        variante="info"
        onConfirmar={confirmarEdicionRol}
        onCancelar={() => setConfirmarEdicion(false)}
      />

      {/* =================================================
          NOTIFICACIÓN
          ================================================= */}

      {toast && (
        <div
          className={`rol-toast ${
            toast.tipo === "error"
              ? "rol-toast-error"
              : ""
          }`}
        >
          {toast.tipo === "error" ? (
            <XCircle size={20} />
          ) : (
            <CheckCircle size={20} />
          )}
          <span>{toast.mensaje}</span>
        </div>
      )}

    </div>
  );
}