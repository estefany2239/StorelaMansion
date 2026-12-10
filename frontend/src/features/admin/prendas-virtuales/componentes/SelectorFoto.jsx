import { useState } from "react";
import { EXTENSIONES_FOTO } from "../logica/archivoFoto.js";

const formatoFecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" });

/** Paso inicial: elegir una fotografía o abrir una configuración guardada. */
export default function SelectorFoto({ guardadas, cargandoGuardadas, error, alElegirFoto, alAbrir, alEliminar }) {
  const [arrastrando, setArrastrando] = useState(false);

  const soltar = (evento) => {
    evento.preventDefault();
    setArrastrando(false);
    const archivo = evento.dataTransfer?.files?.[0];
    if (archivo) alElegirFoto(archivo);
  };

  return (
    <div className="pp-inicio">
      <section className="pp-inicio-foto" aria-labelledby="pp-inicio-titulo">
        <h2 id="pp-inicio-titulo">Elige la fotografía frontal de la camiseta</h2>
        <div
          className={`pp-zona${arrastrando ? " is-activa" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={soltar}
        >
          <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
            <path d="M17 8 L8 13 L4 24 L11 27 L13 21 L13 40 L35 40 L35 21 L37 27 L44 24 L40 13 L31 8 Q24 14 17 8 Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          <p>Arrastra la foto aquí o</p>
          <label className="pp-boton pp-boton--principal pp-boton--archivo">
            Seleccionar fotografía
            <input
              type="file"
              accept={EXTENSIONES_FOTO}
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = "";
                if (archivo) alElegirFoto(archivo);
              }}
            />
          </label>
        </div>
        {error && <p className="pp-error" role="alert">{error}</p>}
        <ul className="pp-requisitos">
          <li>Camiseta sola, de frente y extendida, con las mangas completas.</li>
          <li>Fondo transparente o de un solo color liso.</li>
          <li>JPG, PNG o WebP; mejor de 800 px de ancho o más.</li>
          <li>La foto se analiza en este equipo: no se envía a ningún servidor.</li>
        </ul>
      </section>

      <section className="pp-inicio-guardadas" aria-labelledby="pp-guardadas-titulo">
        <h2 id="pp-guardadas-titulo">Configuraciones guardadas</h2>
        <p className="pp-nota">Se guardan solo en este navegador hasta que el editor se conecte con Productos.</p>
        {cargandoGuardadas ? (
          <p className="pp-nota">Cargando…</p>
        ) : guardadas.length === 0 ? (
          <p className="pp-vacio">Todavía no hay configuraciones guardadas.</p>
        ) : (
          <ul className="pp-guardadas">
            {guardadas.map((g) => (
              <li key={g.id}>
                <div>
                  <strong>{g.nombre}</strong>
                  <span>{formatoFecha.format(new Date(g.actualizada))} · {g.nombreFoto || "fotografía"}</span>
                </div>
                <div className="pp-guardadas-acciones">
                  <button type="button" className="pp-boton" onClick={() => alAbrir(g.id)}>Editar</button>
                  <button type="button" className="pp-boton pp-boton--texto" aria-label={`Eliminar ${g.nombre}`} onClick={() => alEliminar(g)}>
                    Eliminar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
