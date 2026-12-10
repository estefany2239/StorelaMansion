import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { TIPO_CAMISETA } from "../../mi-vestidor/tipos/camiseta/definicion.js";
import { leerPuntosAjuste } from "../../mi-vestidor/tipos/registroTipos.js";
import AreaEdicion from "./componentes/AreaEdicion.jsx";
import ListaPuntos from "./componentes/ListaPuntos.jsx";
import PanelPunto from "./componentes/PanelPunto.jsx";
import SelectorFoto from "./componentes/SelectorFoto.jsx";
import VistaPrevia from "./componentes/VistaPrevia.jsx";
import { almacenNavegador } from "./logica/almacenConfiguraciones.js";
import { decodificarFoto, pixelesParaDeteccion, proporcionCoincide, validarArchivoFoto } from "./logica/archivoFoto.js";
import { detectarPuntos } from "./logica/deteccion.js";
import {
  alternarEspejo, colocarPunto, crearEstadoEditor, desplazarPunto, deshacer, iniciarCambio, marcarRevisado,
  moverPunto, puedeDeshacer, puedeRehacer, rehacer, restaurarOriginal, seleccionar, validarEditor,
} from "./logica/estadoEditor.js";
import "./PrepararPrenda.css";

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;

function reducir(estado, accion) {
  if (accion.tipo === "iniciar") return accion.estado;
  if (!estado) return estado;
  switch (accion.tipo) {
    case "seleccionar": return seleccionar(estado, accion.id);
    case "iniciarCambio": return iniciarCambio(estado);
    case "mover": return moverPunto(estado, accion.id, accion.x, accion.y, { registrar: accion.registrar });
    case "desplazar": return desplazarPunto(estado, accion.id, accion.dx, accion.dy, { registrar: accion.registrar });
    case "colocar": return colocarPunto(estado, accion.id, accion.posicion ?? null);
    case "revisado": return marcarRevisado(estado, accion.id);
    case "deshacer": return deshacer(estado);
    case "rehacer": return rehacer(estado);
    case "restaurar": return restaurarOriginal(estado);
    case "espejo": return alternarEspejo(estado);
    default: return estado;
  }
}

// Huella de los puntos y del nombre para saber si hay cambios sin guardar.
const huella = (estado, nombre) =>
  estado ? JSON.stringify([nombre.trim(), estado.tipo.puntos.map((d) => (estado.puntos[d.id] ? [estado.puntos[d.id].x, estado.puntos[d.id].y] : null))]) : null;

const nombreDesdeArchivo = (nombre) => nombre.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim().slice(0, 120) || "Camiseta";
const slug = (texto) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "prenda";

const TITULO_CALIDAD = {
  buena: "Foto adecuada para el análisis automático.",
  mejorable: "Foto utilizable. Revisa los puntos marcados.",
  "no-apta": "La foto no es apta para el análisis automático.",
};

/**
 * Editor para preparar la fotografía de una camiseta para MI VESTIDOR
 * (etapa E3). Pensado para integrarse en Productos: recibe el tipo de
 * prenda y el almacén por parámetros. Aún no publica ni usa el servidor.
 */
export default function PrepararPrenda({ tipo = TIPO_CAMISETA, almacen = almacenNavegador }) {
  const [estado, despachar] = useReducer(reducir, null);
  const [fase, setFase] = useState("inicio");
  const [foto, setFoto] = useState(null);
  const [deteccion, setDeteccion] = useState(null);
  const [nombre, setNombre] = useState("");
  const [configuracion, setConfiguracion] = useState({ id: null, creada: null });
  const [guardado, setGuardado] = useState({ huella: null, en: null });
  const [zoom, setZoom] = useState(1);
  const [guias, setGuias] = useState(true);
  const [pestana, setPestana] = useState("revision");
  const [guardadas, setGuardadas] = useState([]);
  const [cargandoGuardadas, setCargandoGuardadas] = useState(true);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [mensaje, setMensaje] = useState(null);

  const actualizarGuardadas = useCallback(async () => {
    try {
      setGuardadas(await almacen.listar());
    } catch (e) {
      setError(e.message);
    } finally {
      setCargandoGuardadas(false);
    }
  }, [almacen]);

  useEffect(() => {
    let activo = true;
    almacen
      .listar()
      .then((lista) => activo && setGuardadas(lista))
      .catch((e) => activo && setError(e.message))
      .finally(() => activo && setCargandoGuardadas(false));
    return () => {
      activo = false;
    };
  }, [almacen]);

  // La URL temporal de la foto se libera al cambiarla o al salir.
  useEffect(() => () => foto && URL.revokeObjectURL(foto.url), [foto]);

  const validacion = useMemo(() => (estado ? validarEditor(estado) : null), [estado]);
  const sinGuardar = estado ? huella(estado, nombre) !== guardado.huella : false;

  // Atajos: Ctrl+Z, Ctrl+Mayús+Z / Ctrl+Y.
  useEffect(() => {
    if (fase !== "editando") return undefined;
    const alTeclear = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.target.closest?.("input, select, textarea")) return;
      const tecla = e.key.toLowerCase();
      if (tecla === "z" && !e.shiftKey) { e.preventDefault(); despachar({ tipo: "deshacer" }); }
      else if (tecla === "y" || (tecla === "z" && e.shiftKey)) { e.preventDefault(); despachar({ tipo: "rehacer" }); }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [fase]);

  const preguntarSiHayCambios = () => !sinGuardar || window.confirm("Hay cambios sin guardar. ¿Quieres descartarlos?");

  const prepararFoto = async (blob, nombreArchivo) => {
    const { bitmap, ancho, alto } = await decodificarFoto(blob);
    return { bitmap, datos: { blob, url: URL.createObjectURL(blob), nombre: nombreArchivo, ancho, alto } };
  };

  const elegirFoto = async (archivo) => {
    setError(null);
    setMensaje(null);
    const revision = validarArchivoFoto(archivo);
    if (!revision.valido) {
      setError(revision.mensaje);
      return;
    }
    setAviso(revision.aviso);
    setFase("analizando");
    try {
      const { bitmap, datos } = await prepararFoto(archivo, archivo.name);
      const pixeles = pixelesParaDeteccion(bitmap);
      bitmap.close();
      const resultado = await detectarPuntos(tipo.id, pixeles);
      setFoto(datos);
      setDeteccion({ calidad: resultado.calidad, motivos: resultado.motivos });
      setNombre(nombreDesdeArchivo(archivo.name));
      setConfiguracion({ id: null, creada: null });
      setGuardado({ huella: null, en: null });
      despachar({ tipo: "iniciar", estado: crearEstadoEditor({ tipo, imagen: { ancho: datos.ancho, alto: datos.alto }, puntos: resultado.puntos, origen: "deteccion" }) });
      setZoom(1);
      setFase("editando");
    } catch (e) {
      setError(e.message);
      setFase("inicio");
    }
  };

  const abrirGuardada = async (id) => {
    setError(null);
    setMensaje(null);
    setFase("analizando");
    try {
      const registro = await almacen.obtener(id);
      if (!registro) throw new Error("No se encontró la configuración.");
      const { bitmap, datos } = await prepararFoto(registro.foto, registro.nombreFoto);
      bitmap.close();
      const leidos = leerPuntosAjuste(tipo, registro.anclajes);
      const puntos = Object.fromEntries(Object.entries(leidos).map(([k, p]) => [k, { ...p, origen: "guardado" }]));
      const nuevo = crearEstadoEditor({ tipo, imagen: { ancho: datos.ancho, alto: datos.alto }, puntos, base: registro.anclajes, origen: "guardado" });
      setFoto(datos);
      setDeteccion(null);
      setAviso(null);
      setNombre(registro.nombre);
      setConfiguracion({ id: registro.id, creada: registro.creada });
      setGuardado({ huella: huella(nuevo, registro.nombre), en: new Date(registro.actualizada) });
      despachar({ tipo: "iniciar", estado: nuevo });
      setZoom(1);
      setFase("editando");
    } catch (e) {
      setError(e.message);
      setFase("inicio");
    }
  };

  const eliminarGuardada = async (g) => {
    if (!window.confirm(`¿Eliminar «${g.nombre}» de este navegador?`)) return;
    try {
      await almacen.eliminar(g.id);
      await actualizarGuardadas();
    } catch (e) {
      setError(e.message);
    }
  };

  const volverAlInicio = () => {
    if (!preguntarSiHayCambios()) return;
    despachar({ tipo: "iniciar", estado: null });
    setFoto(null);
    setDeteccion(null);
    setAviso(null);
    setMensaje(null);
    setFase("inicio");
    actualizarGuardadas();
  };

  const guardar = async () => {
    if (!validacion?.valido) return;
    if (!nombre.trim()) {
      setMensaje({ tipo: "error", texto: "Escribe un nombre para la prenda." });
      return;
    }
    try {
      const registro = await almacen.guardar({
        id: configuracion.id ?? undefined,
        creada: configuracion.creada ?? undefined,
        nombre,
        tipo: tipo.id,
        anclajes: validacion.anclajes,
        foto: foto.blob,
        nombreFoto: foto.nombre,
      });
      setConfiguracion({ id: registro.id, creada: registro.creada });
      setGuardado({ huella: huella(estado, nombre), en: new Date(registro.actualizada) });
      setMensaje({ tipo: "ok", texto: "Configuración guardada en este navegador." });
    } catch (e) {
      setMensaje({ tipo: "error", texto: e.message });
    }
  };

  const exportar = () => {
    if (!validacion?.anclajes) return;
    const blob = new Blob([`${JSON.stringify(validacion.anclajes, null, 2)}\n`], { type: "application/json" });
    const enlace = document.createElement("a");
    enlace.href = URL.createObjectURL(blob);
    enlace.download = `anclajes-${slug(nombre)}.json`;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
  };

  const importar = async (evento) => {
    const archivo = evento.target.files?.[0];
    evento.target.value = "";
    if (!archivo || !preguntarSiHayCambios()) return;
    try {
      const json = JSON.parse(await archivo.text());
      tipo.normalizarAnclajes(json);
      if (!proporcionCoincide(json.imagen, foto.ancho, foto.alto)) {
        throw new Error(`Los puntos son de una foto de ${json.imagen.ancho} × ${json.imagen.alto} px y esta mide ${foto.ancho} × ${foto.alto} px.`);
      }
      const puntos = Object.fromEntries(Object.entries(leerPuntosAjuste(tipo, json)).map(([k, p]) => [k, { ...p, origen: "guardado" }]));
      const nuevo = crearEstadoEditor({ tipo, imagen: { ancho: foto.ancho, alto: foto.alto }, puntos, base: json, origen: "importado" });
      setDeteccion(null);
      despachar({ tipo: "iniciar", estado: nuevo });
      setMensaje({ tipo: "ok", texto: `Puntos abiertos desde ${archivo.name}.` });
    } catch (e) {
      setMensaje({ tipo: "error", texto: e instanceof SyntaxError ? "El archivo no es un JSON válido." : e.message });
    }
  };

  const cambiarZoom = (factor) => setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * factor * 100) / 100)));
  const seleccionarPrimero = (ids) => ids?.[0] && despachar({ tipo: "seleccionar", id: ids[0] });

  return (
    <div className="pp-raiz">
      <header className="pp-cabecera">
        <div className="pp-cabecera-titulo">
          <span className="pp-migas">Productos › MI VESTIDOR</span>
          <h1>Preparar prenda para MI VESTIDOR</h1>
        </div>
        {fase === "editando" && (
          <div className="pp-cabecera-prenda">
            <label className="pp-campo">
              <span>Nombre de la prenda</span>
              <input value={nombre} maxLength={120} onChange={(e) => setNombre(e.target.value)} />
            </label>
            <span className={`pp-estado-guardado${sinGuardar ? " is-pendiente" : ""}`} role="status">
              {sinGuardar ? "Cambios sin guardar" : guardado.en ? `Guardado ${guardado.en.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}` : ""}
            </span>
          </div>
        )}
      </header>

      {fase === "inicio" && (
        <SelectorFoto
          guardadas={guardadas}
          cargandoGuardadas={cargandoGuardadas}
          error={error}
          alElegirFoto={elegirFoto}
          alAbrir={abrirGuardada}
          alEliminar={eliminarGuardada}
        />
      )}

      {fase === "analizando" && (
        <div className="pp-analizando" role="status">
          <span className="pp-giro" aria-hidden="true" />
          Analizando la fotografía y buscando los 13 puntos…
        </div>
      )}

      {fase === "editando" && estado && (
        <>
          {(deteccion || aviso) && (
            <div className={`pp-calidad pp-calidad--${deteccion?.calidad.nivel ?? "mejorable"}`}>
              {deteccion && <strong>{TITULO_CALIDAD[deteccion.calidad.nivel]}</strong>}
              <ul>
                {deteccion?.calidad.problemas.map((p) => <li key={p.codigo}>{p.mensaje}</li>)}
                {aviso && <li>{aviso}</li>}
                {deteccion && <li>Los puntos son una propuesta automática: revísalos todos sobre la foto antes de guardar.</li>}
              </ul>
            </div>
          )}

          <div className="pp-herramientas" role="toolbar" aria-label="Herramientas del editor">
            <div className="pp-grupo">
              <button type="button" className="pp-boton pp-boton--icono" aria-label="Reducir" onClick={() => cambiarZoom(1 / 1.25)} disabled={zoom <= ZOOM_MIN}>−</button>
              <span className="pp-zoom" aria-live="polite">{Math.round(zoom * 100)} %</span>
              <button type="button" className="pp-boton pp-boton--icono" aria-label="Ampliar" onClick={() => cambiarZoom(1.25)} disabled={zoom >= ZOOM_MAX}>+</button>
              <button type="button" className="pp-boton" onClick={() => setZoom(1)}>Ajustar</button>
            </div>
            <div className="pp-grupo">
              <button type="button" className="pp-boton" onClick={() => despachar({ tipo: "deshacer" })} disabled={!puedeDeshacer(estado)} title="Ctrl+Z">Deshacer</button>
              <button type="button" className="pp-boton" onClick={() => despachar({ tipo: "rehacer" })} disabled={!puedeRehacer(estado)} title="Ctrl+Y">Rehacer</button>
              <button type="button" className="pp-boton" onClick={() => despachar({ tipo: "restaurar" })}>
                {estado.origen === "deteccion" ? "Restaurar detección" : "Restaurar puntos abiertos"}
              </button>
            </div>
            <div className="pp-grupo">
              <label className="pp-interruptor">
                <input type="checkbox" checked={estado.espejo} onChange={() => despachar({ tipo: "espejo" })} />
                Mover en espejo
              </label>
              <label className="pp-interruptor">
                <input type="checkbox" checked={guias} onChange={() => setGuias((v) => !v)} />
                Contorno
              </label>
            </div>
            <div className="pp-grupo pp-grupo--final">
              <label className="pp-boton pp-boton--archivo">
                Abrir puntos (JSON)
                <input type="file" accept=".json,application/json" onChange={importar} />
              </label>
              <button type="button" className="pp-boton pp-boton--texto" onClick={volverAlInicio}>Cambiar foto</button>
            </div>
          </div>

          <div className="pp-editor">
            <ListaPuntos estado={estado} despachar={despachar} />
            <AreaEdicion fotoUrl={foto.url} nombreFoto={foto.nombre} estado={estado} zoom={zoom} guias={guias} despachar={despachar} />
            <aside className="pp-lateral">
              <div className="pp-pestanas" role="tablist" aria-label="Panel lateral">
                <button type="button" role="tab" id="pp-tab-revision" aria-controls="pp-panel-revision" aria-selected={pestana === "revision"} onClick={() => setPestana("revision")}>Revisión</button>
                <button type="button" role="tab" id="pp-tab-vista" aria-controls="pp-panel-vista" aria-selected={pestana === "vista"} onClick={() => setPestana("vista")}>Vista previa</button>
              </div>

              <div id="pp-panel-revision" role="tabpanel" aria-labelledby="pp-tab-revision" hidden={pestana !== "revision"} className="pp-panel">
                <PanelPunto estado={estado} motivos={deteccion?.motivos} despachar={despachar} />

                <section className="pp-validacion" aria-labelledby="pp-validacion-titulo">
                  <h2 id="pp-validacion-titulo">Validación</h2>
                  <ul>
                    {validacion.errores.map((e) => (
                      <li key={e.mensaje} className="pp-aviso pp-aviso--error">
                        <button type="button" onClick={() => seleccionarPrimero(e.puntos)}>{e.mensaje}</button>
                      </li>
                    ))}
                    {validacion.avisos.map((a) => (
                      <li key={a.mensaje} className="pp-aviso pp-aviso--advertencia">
                        <button type="button" onClick={() => seleccionarPrimero(a.puntos)}>{a.mensaje}</button>
                      </li>
                    ))}
                    {validacion.valido && !validacion.avisos.length && (
                      <li className="pp-aviso pp-aviso--ok">Los 13 puntos están completos y son coherentes.</li>
                    )}
                  </ul>
                </section>

                <div className="pp-acciones">
                  <button type="button" className="pp-boton pp-boton--principal" disabled={!validacion.valido} onClick={guardar}>
                    Guardar configuración
                  </button>
                  <button type="button" className="pp-boton" disabled={!validacion.valido} onClick={exportar}>Exportar JSON</button>
                  {!validacion.valido && <p className="pp-nota">Corrige los errores para poder guardar.</p>}
                  {mensaje && <p className={mensaje.tipo === "ok" ? "pp-exito" : "pp-error"} role="status">{mensaje.texto}</p>}
                </div>
              </div>

              <div id="pp-panel-vista" role="tabpanel" aria-labelledby="pp-tab-vista" hidden={pestana !== "vista"} className="pp-panel">
                {pestana === "vista" && <VistaPrevia anclajes={validacion.anclajes} foto={foto.blob} />}
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
