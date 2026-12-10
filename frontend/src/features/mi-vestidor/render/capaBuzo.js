import { CONFIG_BUZO } from "../utils/configBuzo.js";
import { normalizarAnclajesBuzo } from "../utils/anclajesBuzo.js";
import { crearDeformadorBuzo } from "../utils/mallaBuzo.js";
import { crearSeguidorBrazosBuzo } from "../utils/brazosBuzo.js";
import { crearCapaCamiseta } from "./capaCamiseta.js";

// Capa del BUZO virtual (manga larga).
//
// Usa el MISMO ciclo de vida que la capa de la camiseta (carga de anclajes,
// Three.js, textura, estados, errores y destrucción) y el mismo
// renderizador; solo cambian las tres piezas propias del tipo:
//   anclajes (anclajesBuzo) → malla (mallaBuzo) → brazos (codos y muñecas).
// La camiseta no se ve afectada: crearCapaCamiseta usa sus piezas por
// defecto cuando no recibe otras.
export function crearCapaBuzo(opciones) {
  return crearCapaCamiseta({
    config: CONFIG_BUZO,
    ...opciones,
    piezas: {
      normalizarAnclajes: normalizarAnclajesBuzo,
      crearDeformador: crearDeformadorBuzo,
      crearSeguidorBrazos: crearSeguidorBrazosBuzo,
    },
  });
}
