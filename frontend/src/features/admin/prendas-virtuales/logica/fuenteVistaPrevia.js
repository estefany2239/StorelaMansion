// Vista previa del editor con el renderizador REAL de MI VESTIDOR (E3).
//
// No modifica la capa ni el renderizador: crearCapaCamiseta ya acepta una
// descarga inyectada (la usan las pruebas y el reproductor de registros).
// Aquí la descarga entrega los anclajes en edición y la foto local, sin red.
//
// Los registros de referencia (.mvreg.json, grabados con el grabador de
// puntos) se reproducen cuadro a cuadro como si vinieran de la cámara.

import { expandirCuadro, validarRegistro } from "../../../mi-vestidor/desarrollo/grabadorPuntos.js";
import { crearProcesadorTorso } from "../../../mi-vestidor/utils/medidasTorso.js";

export const URL_ANCLAJES_VISTA = "mv-editor://anclajes.json";
export const URL_FOTO_VISTA = "mv-editor://foto";

const cancelado = () => new DOMException("Cancelado", "AbortError");

/**
 * Prenda y descarga para crearCapaCamiseta.
 * @param anclajes JSON v1 (validado por el editor).
 * @param foto     Blob de la foto (la textura; aún sin generar la imagen frontal).
 */
export function crearFuenteVistaPrevia({ anclajes, foto }) {
  const prenda = Object.freeze({
    id: "vista-previa-editor",
    nombre: "Vista previa",
    tipo: "camiseta",
    imagen: URL_FOTO_VISTA,
    imagenFrente: null,
    anclajes: URL_ANCLAJES_VISTA,
  });
  const fetch = async (url, opciones = {}) => {
    if (opciones.signal?.aborted) throw cancelado();
    if (url === URL_ANCLAJES_VISTA) return new Response(JSON.stringify(anclajes), { headers: { "Content-Type": "application/json" } });
    if (url === URL_FOTO_VISTA) return new Response(foto);
    return new Response(null, { status: 404 });
  };
  return { prenda, fetch };
}

/**
 * Lee un registro de referencia. Lanza Error con un mensaje claro si no es válido.
 * @returns {{ nombre, duracion, ancho, alto, cuadros }}
 */
export function leerRegistroReferencia(texto, nombreArchivo = "") {
  let registro;
  try {
    registro = JSON.parse(texto);
  } catch (error) {
    throw new Error(`${nombreArchivo || "El archivo"} no es un JSON válido.`, { cause: error });
  }
  try {
    validarRegistro(registro);
  } catch (error) {
    throw new Error(`${nombreArchivo || "El archivo"} no es un registro de MI VESTIDOR: ${error.message}`, { cause: error });
  }
  const { cuadros, escenario = {} } = registro;
  const primero = cuadros[0];
  const nombre = [escenario.codigo, escenario.complexion].filter(Boolean).join(" · ") || nombreArchivo || "Registro";
  return { nombre, duracion: cuadros[cuadros.length - 1].t, ancho: primero.w, alto: primero.h, cuadros };
}

/**
 * Reproductor de un registro sobre una capa (en bucle).
 * avanzar(ms) entrega a la capa todos los cuadros hasta ese instante y
 * devuelve el último cuadro expandido (para dibujar el esqueleto).
 */
export function crearReproductor(registro, capa) {
  let procesador = crearProcesadorTorso();
  let indice = 0;
  let inicio = null; // instante (ms) que corresponde a t = 0 del registro
  let desfase = 0; // tiempo del registro ya reproducido al reanudar
  let ultimo = null;
  const reiniciar = () => {
    procesador = crearProcesadorTorso();
    indice = 0;
    inicio = null;
    desfase = 0;
    capa.pausar();
  };
  return {
    avanzar(ahora) {
      if (inicio === null) inicio = ahora - desfase;
      const t = ahora - inicio;
      if (t > registro.duracion + 300) {
        reiniciar();
        return ultimo;
      }
      while (indice < registro.cuadros.length && registro.cuadros[indice].t <= t) {
        const r = expandirCuadro(registro.cuadros[indice]);
        // Mismo orden que MI VESTIDOR: medidas del torso y luego detección.
        capa.torso(procesador.procesar(r));
        capa.deteccion(r);
        ultimo = r;
        indice += 1;
      }
      return ultimo;
    },
    /** Tras una pausa: continúa desde el último cuadro entregado. */
    pausar() {
      desfase = indice ? registro.cuadros[indice - 1].t : 0;
      inicio = null;
    },
    reiniciar,
    get indice() {
      return indice;
    },
  };
}
