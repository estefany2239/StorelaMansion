import { useEffect, useState } from "react";
import {
  COMPLEXIONES,
  DURACION_MAXIMA_MS,
  ESTADO_GRABADOR,
  ROPAS,
  codigoValido,
  crearGrabadorPuntos,
  nombreArchivoRegistro,
  serializarRegistro,
} from "./grabadorPuntos.js";
import { RUTA_MODELO, VERSION_MEDIAPIPE } from "../utils/configMediapipe.js";

// Cada cuánto se refresca el contador en pantalla (no en cada cuadro).
const INTERVALO_UI_MS = 250;

const ETIQUETAS_COMPLEXION = {
  delgada: "Delgada",
  media: "Media",
  "hombros-anchos": "Hombros anchos",
  "caderas-anchas": "Caderas anchas",
  "abdomen-prominente": "Abdomen prominente",
  otra: "Otra",
};

const MARCAS_RAPIDAS = ["asoma ropa propia", "bajo corto", "prenda estrecha", "prenda ancha", "mangas mal"];

/**
 * Panel de grabación de puntos corporales — SOLO DESARROLLO.
 *
 * MiVestidor.jsx lo carga de forma diferida únicamente si
 * import.meta.env.DEV es true y la URL tiene ?mv-registro: en la
 * compilación de producción ni este archivo ni grabadorPuntos.js existen.
 *
 * Se suscribe a la detección con el mismo mecanismo que la camiseta y solo
 * COPIA números (ver grabadorPuntos.js). Nunca accede al video ni a
 * imágenes, no usa la red ni el almacenamiento del navegador. El archivo
 * solo se crea si la persona pulsa «Descargar»; al cerrar MI VESTIDOR o
 * pulsar «Descartar», la grabación se borra de la memoria.
 *
 * @param {Function} props.suscribir  `suscribir` de useDeteccionCorporal.
 * @param {string}   props.delegado   'GPU' | 'CPU' | null.
 */
export default function PanelGrabacion({ suscribir, delegado }) {
  // Una sola instancia por montaje del panel (vive solo en memoria).
  const [grabador] = useState(crearGrabadorPuntos);

  const [codigo, setCodigo] = useState("");
  const [complexion, setComplexion] = useState("media");
  const [ropa, setRopa] = useState("ajustada");
  const [notas, setNotas] = useState("");
  const [consentimiento, setConsentimiento] = useState(false);
  const [marca, setMarca] = useState("");
  const [resumen, setResumen] = useState(() => grabador.resumen());
  const [mensaje, setMensaje] = useState("");

  const grabando = resumen.estado === ESTADO_GRABADOR.GRABANDO;
  const detenido = resumen.estado === ESTADO_GRABADOR.DETENIDO;

  // Al desmontar (cerrar MI VESTIDOR): la grabación se borra.
  useEffect(() => () => grabador.descartar(), [grabador]);

  // Mientras se graba: suscripción a la detección y refresco del contador.
  useEffect(() => {
    if (!grabando || !suscribir) return undefined;
    const desuscribir = suscribir((resultado) => {
      if (grabador.agregar(resultado) === "limite") setResumen(grabador.resumen());
    });
    const intervalo = setInterval(() => setResumen(grabador.resumen()), INTERVALO_UI_MS);
    return () => {
      desuscribir();
      clearInterval(intervalo);
    };
  }, [grabando, suscribir, grabador]);

  const actualizar = () => setResumen(grabador.resumen());

  const iniciar = () => {
    try {
      grabador.iniciar({
        consentimiento,
        escenario: { codigo, complexion, ropa, notas },
        entorno: { modelo: RUTA_MODELO.split("/").pop(), versionMediapipe: VERSION_MEDIAPIPE, delegado },
      });
      setMensaje("");
    } catch (error) {
      setMensaje(error.message);
    }
    actualizar();
  };

  const detener = () => {
    grabador.detener();
    actualizar();
  };

  const descartar = () => {
    grabador.descartar();
    setMensaje("Grabación descartada y borrada de la memoria.");
    actualizar();
  };

  const anotar = (texto) => {
    if (grabador.marcar(texto)) {
      setMarca("");
      actualizar();
    }
  };

  // Descarga LOCAL: el usuario elige dónde guardar (selector del sistema si
  // el navegador lo ofrece; si no, la carpeta de descargas). Sin red.
  const descargar = async () => {
    const registro = grabador.exportar();
    if (!registro) return;
    const contenido = serializarRegistro(registro);
    const nombre = nombreArchivoRegistro(registro);
    try {
      if (typeof window.showSaveFilePicker === "function") {
        const archivo = await window.showSaveFilePicker({
          suggestedName: nombre,
          types: [{ description: "Registro de MI VESTIDOR", accept: { "application/json": [".json"] } }],
        });
        const escritura = await archivo.createWritable();
        await escritura.write(contenido);
        await escritura.close();
      } else {
        const url = URL.createObjectURL(new Blob([contenido], { type: "application/json" }));
        const enlace = document.createElement("a");
        enlace.href = url;
        enlace.download = nombre;
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
      setMensaje(`Guardado como ${nombre}. Muévelo a la carpeta de registros externa al proyecto.`);
    } catch (error) {
      if (error?.name !== "AbortError") setMensaje("No se pudo guardar el archivo.");
    }
  };

  const segundos = (ms) => (ms / 1000).toFixed(1);
  const puedeGrabar = consentimiento && codigoValido(codigo) && !grabando;

  return (
    <fieldset className="mv-desarrollo" style={{ flexDirection: "column", opacity: 1 }}>
      <legend>Grabación de puntos (solo desarrollo)</legend>
      <p style={{ margin: 0 }}>
        Solo se registran números de los puntos corporales (sin imagen ni video), en la memoria de este equipo,
        máximo {DURACION_MAXIMA_MS / 1000} s. Nada se guarda si no pulsas «Descargar».
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px" }}>
        <label>
          Código anónimo
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            maxLength={12}
            placeholder="P01"
            size={6}
            disabled={grabando}
            aria-invalid={codigo !== "" && !codigoValido(codigo)}
          />
        </label>
        <label>
          Complexión
          <select value={complexion} onChange={(e) => setComplexion(e.target.value)} disabled={grabando}>
            {COMPLEXIONES.map((c) => (
              <option key={c} value={c}>
                {ETIQUETAS_COMPLEXION[c]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Ropa
          <select value={ropa} onChange={(e) => setRopa(e.target.value)} disabled={grabando}>
            {ROPAS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label>
          Notas
          <input value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={200} size={18} disabled={grabando} />
        </label>
      </div>

      <label>
        <input
          type="checkbox"
          checked={consentimiento}
          onChange={(e) => setConsentimiento(e.target.checked)}
          disabled={grabando}
        />
        La persona grabada autoriza registrar sus puntos corporales en este equipo, solo para pruebas.
      </label>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <button type="button" onClick={iniciar} disabled={!puedeGrabar}>
          {detenido ? "Grabar de nuevo" : "Grabar"}
        </button>
        <button type="button" onClick={detener} disabled={!grabando}>
          Detener
        </button>
        <button type="button" onClick={descargar} disabled={!detenido || resumen.cuadros === 0}>
          Descargar
        </button>
        <button type="button" onClick={descartar} disabled={resumen.estado === ESTADO_GRABADOR.INACTIVO}>
          Descartar
        </button>
        <span role="status" aria-live="polite">
          {grabando ? "● Grabando" : detenido ? "Detenida" : "Sin grabación"} · {resumen.cuadros} cuadros ·{" "}
          {segundos(resumen.duracionMs)} / {DURACION_MAXIMA_MS / 1000} s · {resumen.marcas} marcas
          {resumen.motivoFin && resumen.motivoFin !== "manual" ? " · se detuvo al llegar al límite" : ""}
        </span>
      </div>

      {grabando && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <span>Marcar:</span>
          {MARCAS_RAPIDAS.map((m) => (
            <button key={m} type="button" onClick={() => anotar(m)}>
              {m}
            </button>
          ))}
          <input value={marca} onChange={(e) => setMarca(e.target.value)} maxLength={80} size={16} placeholder="otra marca" />
          <button type="button" onClick={() => anotar(marca)} disabled={!marca.trim()}>
            Añadir
          </button>
        </div>
      )}

      {mensaje && <p style={{ margin: 0 }}>{mensaje}</p>}
    </fieldset>
  );
}
