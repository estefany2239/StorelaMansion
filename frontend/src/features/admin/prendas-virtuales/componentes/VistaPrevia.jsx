import { useEffect, useRef, useState } from "react";
import { crearCapaCamiseta, ESTADO_CAPA } from "../../../mi-vestidor/render/capaCamiseta.js";
import { FORMAS_ABDOMEN, valorFormaAbdomen } from "../../../mi-vestidor/utils/configCamiseta.js";
import { dibujarEsqueleto } from "../../../mi-vestidor/utils/dibujarPuntos.js";
import { crearFuenteVistaPrevia, crearReproductor, leerRegistroReferencia } from "../logica/fuenteVistaPrevia.js";

// Conexiones del esqueleto de referencia (hombros, brazos, torso, piernas).
const CONEXIONES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28],
].map(([start, end]) => ({ start, end }));

const RETRASO_ACTUALIZACION = 400; // ms tras la última edición

/**
 * Vista previa de la camiseta en edición sobre los registros de referencia,
 * con la capa y el renderizador reales de MI VESTIDOR (sin modificarlos).
 */
export default function VistaPrevia({ anclajes, foto }) {
  const escenaRef = useRef(null);
  const capaContenedorRef = useRef(null);
  const esqueletoRef = useRef(null);
  const capaRef = useRef(null);
  const reproductorRef = useRef(null);
  const reproduciendoRef = useRef(true);
  const [registros, setRegistros] = useState([]);
  const [indice, setIndice] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(true);
  const [abdomen, setAbdomen] = useState("recta");
  const [estadoCapa, setEstadoCapa] = useState(null);
  const [error, setError] = useState(null);
  const [anclajesVista, setAnclajesVista] = useState(anclajes);
  const registro = registros[indice] ?? null;
  const abdomenRef = useRef(abdomen);

  // Los cambios de puntos se aplican tras una pausa breve (no en cada píxel).
  const claveAnclajes = anclajes ? JSON.stringify(anclajes) : null;
  useEffect(() => {
    const espera = setTimeout(() => setAnclajesVista(claveAnclajes ? JSON.parse(claveAnclajes) : null), RETRASO_ACTUALIZACION);
    return () => clearTimeout(espera);
  }, [claveAnclajes]);

  useEffect(() => {
    reproduciendoRef.current = reproduciendo;
    if (!reproduciendo) reproductorRef.current?.pausar();
  }, [reproduciendo]);

  useEffect(() => {
    abdomenRef.current = abdomen;
    capaRef.current?.establecerAbdomen(valorFormaAbdomen(abdomen));
  }, [abdomen]);

  // Capa real + reproductor del registro elegido.
  useEffect(() => {
    const contenedor = capaContenedorRef.current;
    if (!anclajesVista || !foto || !registro || !contenedor) return undefined;
    const { prenda, fetch } = crearFuenteVistaPrevia({ anclajes: anclajesVista, foto });
    const capa = crearCapaCamiseta({
      contenedor,
      prenda,
      fetch,
      abdomen: valorFormaAbdomen(abdomenRef.current),
      alCambiarEstado: (nuevo) => setEstadoCapa(nuevo),
    });
    capaRef.current = capa;
    const reproductor = crearReproductor(registro, capa);
    reproductorRef.current = reproductor;
    const lienzo = esqueletoRef.current;
    let cuadro = 0;
    const ciclo = (ahora) => {
      if (reproduciendoRef.current && capa.estado.estado === ESTADO_CAPA.LISTA) {
        const r = reproductor.avanzar(ahora);
        if (r && lienzo) {
          if (lienzo.width !== r.ancho || lienzo.height !== r.alto) {
            lienzo.width = r.ancho;
            lienzo.height = r.alto;
          }
          dibujarEsqueleto(lienzo.getContext("2d"), r.puntos, CONEXIONES, { ancho: r.ancho, alto: r.alto });
        }
      }
      cuadro = requestAnimationFrame(ciclo);
    };
    cuadro = requestAnimationFrame(ciclo);
    return () => {
      cancelAnimationFrame(cuadro);
      capa.destruir();
      capaRef.current = null;
      reproductorRef.current = null;
    };
  }, [anclajesVista, foto, registro]);

  const cargarRegistros = async (evento) => {
    const archivos = [...(evento.target.files ?? [])];
    evento.target.value = "";
    const nuevos = [];
    const errores = [];
    for (const archivo of archivos) {
      try {
        nuevos.push(leerRegistroReferencia(await archivo.text(), archivo.name));
      } catch (e) {
        errores.push(e.message);
      }
    }
    setError(errores.length ? errores.join(" ") : null);
    if (nuevos.length) {
      setRegistros((previos) => {
        const nombres = new Set(previos.map((r) => r.nombre));
        return [...previos, ...nuevos.filter((r) => !nombres.has(r.nombre))].sort((a, b) => a.nombre.localeCompare(b.nombre));
      });
    }
  };

  const proporcion = registro ? `${registro.ancho} / ${registro.alto}` : "4 / 3";

  return (
    <section className="pp-vista" aria-labelledby="pp-vista-titulo">
      <h2 id="pp-vista-titulo">Vista previa en movimiento</h2>
      <p className="pp-nota">
        Usa el mismo dibujo de MI VESTIDOR sobre registros de referencia (puntos del cuerpo grabados, sin video).
      </p>

      <label className="pp-boton pp-boton--archivo">
        Cargar registros (.mvreg.json)
        <input type="file" accept=".json,application/json" multiple onChange={cargarRegistros} />
      </label>
      {error && <p className="pp-error" role="alert">{error}</p>}

      {registros.length > 0 && (
        <div className="pp-segmentos" role="group" aria-label="Registro de referencia">
          {registros.map((r, i) => (
            <button key={r.nombre} type="button" aria-pressed={i === indice} onClick={() => setIndice(i)}>
              {r.nombre}
            </button>
          ))}
        </div>
      )}

      <div className="pp-escena" ref={escenaRef} style={{ aspectRatio: proporcion }}>
        {!anclajes && <p className="pp-escena-mensaje">Completa y corrige los puntos para ver la vista previa.</p>}
        {anclajes && !registro && <p className="pp-escena-mensaje">Carga uno o varios registros de referencia (S01 a S05).</p>}
        <canvas ref={esqueletoRef} className="pp-escena-esqueleto" aria-hidden="true" />
        <div ref={capaContenedorRef} className="pp-escena-capa" aria-hidden="true" />
      </div>
      {estadoCapa?.estado === ESTADO_CAPA.ERROR && <p className="pp-error" role="alert">{estadoCapa.mensaje}</p>}

      {registro && (
        <div className="pp-vista-controles">
          <button type="button" className="pp-boton" onClick={() => setReproduciendo((v) => !v)}>
            {reproduciendo ? "Pausar" : "Reproducir"}
          </button>
          <label className="pp-campo-linea">
            Abdomen
            <select value={abdomen} onChange={(e) => setAbdomen(e.target.value)}>
              {FORMAS_ABDOMEN.map((f) => (
                <option key={f.id} value={f.id}>{f.etiqueta}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      <p className="pp-nota">
        Se dibuja la foto completa: el interior del cuello y el bajo traseros aún se ven, porque la imagen frontal con
        transparencia se generará en una etapa posterior.
      </p>
    </section>
  );
}
