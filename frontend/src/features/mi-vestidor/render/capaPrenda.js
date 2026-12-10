import { crearCapaCamiseta } from "./capaCamiseta.js";
import { crearCapaBuzo } from "./capaBuzo.js";
import { crearCapaCamisetaClasica } from "./capaCamisetaClasica.js";
import { crearCapaVestido } from "./capaVestido.js";
import { crearCapaPantalon } from "./capaPantalon.js";

// Selección de la capa de render según el TIPO de la prenda virtual
// (prenda.tipo, validado contra tipos/registroTipos.js al crear la prenda).
// La camiseta conserva exactamente su capa (crearCapaCamiseta).
export const CAPAS_POR_TIPO = Object.freeze({
  camiseta: crearCapaCamiseta,
  buzo: crearCapaBuzo,
  "camiseta-clasica": crearCapaCamisetaClasica,
  vestido: crearCapaVestido,
  "pantalon-jogger": crearCapaPantalon,
});

/** Crea la capa del tipo de la prenda. Lanza Error si el tipo no tiene capa. */
export function crearCapaPrenda(opciones) {
  const tipo = opciones?.prenda?.tipo;
  const crear = Object.hasOwn(CAPAS_POR_TIPO, tipo) ? CAPAS_POR_TIPO[tipo] : null;
  if (!crear) throw new Error(`El tipo de prenda «${tipo}» no tiene capa de render.`);
  return crear(opciones);
}
