import { CONFIG_CAMISETA_CLASICA } from "../utils/configCamisetaClasica.js";
import { normalizarAnclajesCamisetaClasica } from "../utils/anclajesCamisetaClasica.js";
import { crearDeformadorCamisetaClasica } from "../utils/mallaCamisetaClasica.js";
import { crearSeguidorBrazosBuzo } from "../utils/brazosBuzo.js";
import { crearCapaCamiseta } from "./capaCamiseta.js";

// Capa de la CAMISETA CLÁSICA (Camiseta Karl Lagerfeld Classic).
//
// Usa el MISMO ciclo de vida que la capa de la camiseta (carga de anclajes,
// Three.js, textura, estados, errores y destrucción) y el mismo
// renderizador, como el buzo; solo cambian las tres piezas propias:
//   anclajes (anclajesCamisetaClasica) → malla (mallaCamisetaClasica) →
//   brazos (seguidor de codos del buzo, sin modificarlo, con los valores de
//   CONFIG_CAMISETA_CLASICA.brazos; la malla solo usa los codos).
// Ni la camiseta ni el buzo se ven afectados.
export function crearCapaCamisetaClasica(opciones) {
  return crearCapaCamiseta({
    config: CONFIG_CAMISETA_CLASICA,
    ...opciones,
    piezas: {
      normalizarAnclajes: normalizarAnclajesCamisetaClasica,
      crearDeformador: crearDeformadorCamisetaClasica,
      crearSeguidorBrazos: crearSeguidorBrazosBuzo,
    },
  });
}
