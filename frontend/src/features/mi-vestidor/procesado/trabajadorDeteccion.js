// Web Worker de la propuesta automática de puntos (etapa E3). Ejecuta el
// detector de E2 fuera del hilo principal para que el editor no se congele.
// Recibe { id, tipo, width, height, buffer } y responde { id, resultado }
// o { id, error }. No usa red ni almacenamiento.

import { proponerPuntosPrenda } from "./proponerPuntos.js";

self.onmessage = (evento) => {
  const { id, tipo, width, height, buffer } = evento.data ?? {};
  try {
    const resultado = proponerPuntosPrenda(tipo, { width, height, data: new Uint8ClampedArray(buffer) });
    self.postMessage({ id, resultado });
  } catch (error) {
    self.postMessage({ id, error: error?.message ?? String(error) });
  }
};
