// Propuesta automática de puntos de ajuste según el TIPO de prenda
// (etapa E2). Cada tipo aporta su propio detector; hoy solo «camiseta».
// No está conectado al catálogo ni al panel: lo usará el editor (etapa E3).

import { obtenerTipoPrenda } from "../tipos/registroTipos.js";
import { proponerPuntosCamiseta } from "../tipos/camiseta/proponerPuntos.js";

const DETECTORES = Object.freeze({ camiseta: proponerPuntosCamiseta });

/** Tipos de prenda que tienen detector automático. */
export const tiposConDeteccion = () => Object.keys(DETECTORES);

/**
 * Propone los puntos de ajuste de una prenda a partir de su foto frontal.
 * @param idTipo id de un tipo registrado (p. ej. "camiseta").
 * @param imagen { width, height, data } RGBA (ImageData).
 * Lanza Error si el tipo no existe o no tiene detector.
 */
export function proponerPuntosPrenda(idTipo, imagen) {
  if (!obtenerTipoPrenda(idTipo)) throw new Error(`Tipo de prenda no registrado: ${idTipo}.`);
  const detector = DETECTORES[idTipo];
  if (!detector) throw new Error(`El tipo «${idTipo}» no tiene detección automática.`);
  return detector(imagen);
}
