import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import AvisoCamara from "./components/AvisoCamara";
import VistaCamara from "./components/VistaCamara";
import MensajeEstado from "./components/MensajeEstado";
import ControlesVestidor from "./components/ControlesVestidor";
import CapaCamiseta from "./components/CapaCamiseta";
import { useCamara } from "./hooks/useCamara";
import { useDeteccionCorporal } from "./hooks/useDeteccionCorporal";
import { useMedidasTorso } from "./hooks/useMedidasTorso";
import { useCamiseta } from "./hooks/useCamiseta";
import { FORMA_ABDOMEN_INICIAL, obtenerPrendaVirtual, valorFormaAbdomen } from "./utils/configCamiseta.js";
import { obtenerTipoPrenda } from "./tipos/registroTipos.js";
import "./MiVestidor.css";

// Grabación de puntos para pruebas (SOLO DESARROLLO). En la compilación de
// producción import.meta.env.DEV es false: la rama desaparece y el código
// del panel no se incluye. En desarrollo solo aparece con ?mv-registro en la URL.
const PanelGrabacion = import.meta.env.DEV ? lazy(() => import("./desarrollo/PanelGrabacion.jsx")) : null;
const registroSolicitado = () =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("mv-registro");
// Métricas de rendimiento (SOLO DESARROLLO, etapa 0): mismo mecanismo que el
// panel de grabación, con ?mv-metricas en la URL.
const PanelMetricas = import.meta.env.DEV ? lazy(() => import("./desarrollo/PanelMetricas.jsx")) : null;
const metricasSolicitadas = () =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("mv-metricas");

// Elementos que pueden recibir el foco con Tab dentro del panel.
const SELECTOR_ENFOCABLES =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Fase visible del probador, CALCULADA a partir de los estados de los dos
// hooks (no se guarda aparte, así no puede contradecirlos).
const calcularFase = (aceptado, camara, deteccion) => {
  if (!aceptado) return "aviso";
  if (deteccion.estado === "error") return "error-detector";
  if (camara.estado === "error") return "error-camara";
  if (camara.estado === "solicitando") return "solicitando";
  if (camara.estado === "inactiva") return "detenida";
  return deteccion.estado === "detectando" ? "activo" : "cargando-modelo";
};

/**
 * MI VESTIDOR (Espejo Mágico) — cámara en vivo y detección corporal.
 *
 * Se carga de forma diferida desde ProductDetailPage (React.lazy).
 * Flujo: aviso → (clic) solicitando permiso → cargando detector → activo
 *        → detenida (botón o pestaña oculta) | error (cámara o detector).
 *
 * Comportamiento DENTRO de la ventana: Escape, foco inicial, foco
 * atrapado y cierre por el fondo. El bloqueo del scroll y la devolución
 * del foco al botón de apertura los gestiona ProductDetailPage.
 *
 * Props (contrato ampliable: las fases siguientes agregarán props nuevas
 * sin cambiar las actuales):
 * @param {object}   props.product            Producto del detalle (solo lectura).
 * @param {string}   props.colorSeleccionado  Color elegido en el detalle (solo lectura).
 * @param {Function} props.onCerrar           Cierra el probador y vuelve al detalle.
 */
export default function MiVestidor({ product, colorSeleccionado, onCerrar }) {
  const panelRef = useRef(null);
  const botonCerrarRef = useRef(null);
  const [aceptado, setAceptado] = useState(false);
  const [pausadaPorPestana, setPausadaPorPestana] = useState(false);
  const [verPanelGrabacion] = useState(() => Boolean(PanelGrabacion) && registroSolicitado());
  const [verPanelMetricas] = useState(() => Boolean(PanelMetricas) && metricasSolicitadas());

  const camara = useCamara();
  const { detener: detenerCamara, iniciar: iniciarCamara } = camara;

  // Si MediaPipe falla, la cámara se detiene también (no queda encendida
  // sin uso).
  const alFallarDetector = useCallback(() => detenerCamara(), [detenerCamara]);
  // Prenda virtual del producto y color (solo lectura de las props). Su
  // TIPO decide si la detección calcula también la silueta de la persona
  // (hoy solo el pantalón jogger); las demás prendas no la piden.
  const prendaVirtual = obtenerPrendaVirtual(product, colorSeleccionado || product?.color);
  const segmentacion = Boolean(obtenerTipoPrenda(prendaVirtual?.tipo)?.segmentacion);
  const deteccion = useDeteccionCorporal(camara.videoRef, {
    activo: camara.estado === "activa",
    onError: alFallarDetector,
    segmentacion,
  });
  const { reiniciar: reiniciarDeteccion } = deteccion;

  const fase = calcularFase(aceptado, camara, deteccion);

  // Etapa 3: orientación frontal y medidas del torso. Se suscribe a la
  // detección sin modificarla; las medidas quedan en torso.medidasRef y en
  // torso.suscribir para las etapas siguientes.
  const torso = useMedidasTorso(deteccion.suscribir, { activo: fase === "activo" });

  // Etapa 4: camiseta virtual. Solo las prendas registradas en
  // configCamiseta (id_producto + color exacto) tienen representación; la
  // capa se suscribe a las etapas 2 y 3 sin modificarlas y, si falla, la
  // cámara sigue funcionando.
  const capaCamisetaRef = useRef(null);

  // Opciones de desarrollo (fase 6). En la experiencia normal el esqueleto
  // está oculto y la camiseta se ve con su textura; en producción estas
  // opciones no existen (import.meta.env.DEV es false y quedan fijas).
  const [opcionesDesarrollo, setOpcionesDesarrollo] = useState({ esqueleto: false, sinTextura: false, alambre: false });
  const desarrollo = import.meta.env.DEV ? opcionesDesarrollo : { esqueleto: false, sinTextura: false, alambre: false };
  const cambiarOpcionDesarrollo = useCallback(
    (clave, valor) => setOpcionesDesarrollo((previas) => ({ ...previas, [clave]: valor })),
    [],
  );
  // Forma del abdomen (etapa 2, paso 3): elección voluntaria y reversible.
  // Solo vive en este estado de React mientras MI VESTIDOR está abierto: no
  // se guarda (ni en el navegador ni en el servidor) y no se envía.
  const [formaAbdomen, setFormaAbdomen] = useState(FORMA_ABDOMEN_INICIAL);
  const camiseta = useCamiseta(capaCamisetaRef, {
    prenda: prendaVirtual,
    activo: fase === "activo",
    suscribirDeteccion: deteccion.suscribir,
    suscribirTorso: torso.suscribir,
    sinTextura: desarrollo.sinTextura,
    alambre: desarrollo.alambre,
    abdomen: valorFormaAbdomen(formaAbdomen),
  });

  // Todas las activaciones nacen de un clic de la persona.
  const activarCamara = useCallback(() => {
    setPausadaPorPestana(false);
    reiniciarDeteccion();
    iniciarCamara();
  }, [iniciarCamara, reiniciarDeteccion]);

  const aceptarAviso = () => {
    setAceptado(true);
    activarCamara();
  };

  const detenerManual = () => {
    setPausadaPorPestana(false);
    detenerCamara();
  };

  // Referencia siempre actualizada a onCerrar: así el listener de Escape
  // se registra una sola vez y no depende de que el padre memorice la función.
  const onCerrarRef = useRef(onCerrar);
  useEffect(() => {
    onCerrarRef.current = onCerrar;
  }, [onCerrar]);

  // Foco inicial en «Cerrar» y cierre con Escape.
  useEffect(() => {
    botonCerrarRef.current?.focus({ preventScroll: true });

    const manejarTecla = (evento) => {
      if (evento.key === "Escape") {
        evento.stopPropagation();
        onCerrarRef.current?.();
      }
    };
    document.addEventListener("keydown", manejarTecla);
    return () => document.removeEventListener("keydown", manejarTecla);
  }, []);

  // Si la pestaña se oculta, la cámara se detiene (CONSTITUTION 6.2.6).
  // Volver a activarla exige un clic: nunca se enciende sola.
  const estadoCamaraRef = useRef(camara.estado);
  useEffect(() => {
    estadoCamaraRef.current = camara.estado;
  }, [camara.estado]);
  useEffect(() => {
    const alCambiarVisibilidad = () => {
      if (!document.hidden) return;
      const actual = estadoCamaraRef.current;
      if (actual === "activa" || actual === "solicitando") {
        detenerCamara();
        setPausadaPorPestana(true);
      }
    };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    return () => document.removeEventListener("visibilitychange", alCambiarVisibilidad);
  }, [detenerCamara]);

  // Al cambiar de fase, el foco pasa al control principal de la nueva fase
  // (marcado con data-mv-foco, p. ej. «Detener cámara»). Si la fase no tiene
  // uno y el foco quedó fuera del panel (el botón pulsado desapareció), va a
  // «Cerrar». La fase inicial (aviso) conserva el foco en «Cerrar» como en F1.
  const faseAnteriorRef = useRef(fase);
  useEffect(() => {
    if (faseAnteriorRef.current === fase) return;
    faseAnteriorRef.current = fase;
    const panel = panelRef.current;
    if (!panel) return;
    const destino = panel.querySelector("[data-mv-foco]");
    if (destino) {
      destino.focus({ preventScroll: true });
      return;
    }
    const actual = document.activeElement;
    if (!actual || !actual.isConnected || !panel.contains(actual)) {
      botonCerrarRef.current?.focus({ preventScroll: true });
    }
  }, [fase]);

  // Foco atrapado: Tab y Shift+Tab recorren solo los controles del panel.
  const atraparFoco = (evento) => {
    if (evento.key !== "Tab" || !panelRef.current) return;
    const enfocables = panelRef.current.querySelectorAll(SELECTOR_ENFOCABLES);
    if (enfocables.length === 0) return;
    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];
    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  };

  // Un clic en el fondo oscuro (no dentro del panel) cierra el probador.
  // preventDefault evita que el navegador mueva el foco al body después
  // del mousedown, lo que anularía la devolución del foco al botón.
  const cerrarDesdeFondo = (evento) => {
    if (evento.target !== evento.currentTarget) return;
    evento.preventDefault();
    onCerrar?.();
  };

  const nombreProducto = product?.name || "Producto";
  const camaraVisible = fase === "activo" || fase === "cargando-modelo";

  const renderSobreEscenario = () => {
    switch (fase) {
      case "aviso":
        return <AvisoCamara onAceptar={aceptarAviso} onRechazar={() => onCerrar?.()} />;
      case "solicitando":
        return (
          <MensajeEstado mensaje="Esperando el permiso de la cámara… Revisa el aviso de tu navegador." />
        );
      case "cargando-modelo":
        return <MensajeEstado mensaje="Cargando la detección corporal…" />;
      case "detenida":
        return (
          <MensajeEstado
            tipo="info"
            mensaje={
              pausadaPorPestana
                ? "La cámara se detuvo porque saliste de esta pestaña."
                : "La cámara está detenida."
            }
            onAccion={activarCamara}
            textoAccion="Activar cámara de nuevo"
          />
        );
      case "error-camara":
        return (
          <MensajeEstado
            tipo="error"
            mensaje={camara.error?.mensaje}
            onAccion={camara.error?.reintentable ? activarCamara : undefined}
          />
        );
      case "error-detector":
        return (
          <MensajeEstado
            tipo="error"
            mensaje={deteccion.error?.mensaje}
            onAccion={deteccion.error?.reintentable ? activarCamara : undefined}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="mv-fondo" onMouseDown={cerrarDesdeFondo}>
      <div
        ref={panelRef}
        className="mv-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mv-titulo"
        aria-describedby={fase === "aviso" ? "mv-descripcion" : undefined}
        onKeyDown={atraparFoco}
      >
        {/* Encabezado: título, producto y cierre */}
        <div className="mv-encabezado">
          <div className="mv-encabezado-texto">
            <h2 id="mv-titulo" className="mv-titulo">MI VESTIDOR</h2>
            <p className="mv-producto">
              {nombreProducto}
              {colorSeleccionado ? <span className="mv-producto-color"> · {colorSeleccionado}</span> : null}
            </p>
          </div>
          <button
            ref={botonCerrarRef}
            type="button"
            className="mv-cerrar"
            aria-label="Cerrar MI VESTIDOR"
            onClick={() => onCerrar?.()}
          >
            <X size={20} />
          </button>
        </div>

        {/* Escenario: el video y el esqueleto siempre están montados (el
            hook necesita el <video> antes de recibir la cámara); los
            mensajes y el aviso se superponen encima. */}
        <div
          className={`mv-escenario${camaraVisible ? " is-camara" : ""}${fase === "aviso" ? " is-aviso" : ""}${
            desarrollo.esqueleto ? "" : " sin-esqueleto"
          }`}
        >
          <VistaCamara videoRef={camara.videoRef} suscribir={deteccion.suscribir} visible={camaraVisible} />
          <CapaCamiseta ref={capaCamisetaRef} />
          {fase !== "activo" && <div className="mv-superpuesto">{renderSobreEscenario()}</div>}
        </div>

        {/* Pie: controles de la cámara y aviso de simulación. */}
        <div className="mv-pie">
          {(fase === "activo" || fase === "cargando-modelo") && (
            <ControlesVestidor
              detectando={fase === "activo"}
              personaDetectada={deteccion.personaDetectada}
              estadoTorso={torso.estadoTorso}
              depuracion={torso.depuracion}
              fps={deteccion.fps}
              delegado={deteccion.delegado}
              estadoCamiseta={camiseta}
              opcionesDesarrollo={desarrollo}
              onCambiarOpcionDesarrollo={cambiarOpcionDesarrollo}
              formaAbdomen={formaAbdomen}
              onCambiarFormaAbdomen={setFormaAbdomen}
              onDetener={detenerManual}
            />
          )}
          {PanelGrabacion && aceptado && verPanelGrabacion && (
            <Suspense fallback={null}>
              <PanelGrabacion suscribir={deteccion.suscribir} delegado={deteccion.delegado} />
            </Suspense>
          )}
          {PanelMetricas && aceptado && verPanelMetricas && (
            <Suspense fallback={null}>
              <PanelMetricas videoRef={camara.videoRef} delegado={deteccion.delegado} />
            </Suspense>
          )}
          <p className="mv-aviso">
            MI VESTIDOR es una simulación visual: no garantiza la talla ni el ajuste real de la prenda. El video se
            procesa en tu dispositivo y no se graba.
          </p>
        </div>
      </div>
    </div>
  );
}
