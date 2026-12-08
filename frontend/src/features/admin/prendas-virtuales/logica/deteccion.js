// Ejecuta la propuesta automática de puntos (E2) en un Web Worker; si el
// navegador no puede crear el worker, la ejecuta en el hilo principal.

import { proponerPuntosPrenda } from "../../../mi-vestidor/procesado/proponerPuntos.js";

let siguienteId = 1;

/**
 * @param idTipo   tipo de prenda registrado ("camiseta").
 * @param pixeles  ImageData (al worker se envía una copia).
 * @returns Promise del resultado de proponerPuntosPrenda.
 */
export function detectarPuntos(idTipo, pixeles) {
  let trabajador;
  try {
    trabajador = new Worker(new URL("../../../mi-vestidor/procesado/trabajadorDeteccion.js", import.meta.url), { type: "module" });
  } catch {
    return Promise.resolve().then(() => proponerPuntosPrenda(idTipo, pixeles));
  }
  const id = siguienteId++;
  return new Promise((resolver, rechazar) => {
    const terminar = () => trabajador.terminate();
    trabajador.onmessage = ({ data }) => {
      if (data?.id !== id) return;
      terminar();
      if (data.error) rechazar(new Error(data.error));
      else resolver(data.resultado);
    };
    trabajador.onerror = (evento) => {
      evento.preventDefault?.();
      terminar();
      // Respaldo: mismo detector en el hilo principal.
      try {
        resolver(proponerPuntosPrenda(idTipo, pixeles));
      } catch (error) {
        rechazar(error);
      }
    };
    const { width, height, data } = pixeles;
    const copia = data.slice().buffer; // el original queda para el respaldo
    trabajador.postMessage({ id, tipo: idTipo, width, height, buffer: copia }, [copia]);
  });
}
