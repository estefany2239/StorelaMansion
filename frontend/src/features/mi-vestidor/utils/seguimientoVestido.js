import { CONFIG_VESTIDO } from "./configVestido.js";
import { crearSeguidorBrazosBuzo } from "./brazosBuzo.js";
import { crearFiltroUnEuro } from "./suavizado.js";

// Seguimiento propio del VESTIDO de MI VESTIDOR (pieza «crearSeguidorBrazos»
// de la capa, igual que los demás tipos).
//
// La capa le entrega, en cada cuadro, los 33 puntos de MediaPipe tal como
// salen de la detección compartida (no se modifican), la marca de tiempo y
// el marco del cuerpo. Devuelve:
//   { izq, der,   brazos: el seguidor del buzo SIN modificarlo (codo,
//                 muñeca, pesos, modo). La capa solo lee izq.modo/der.modo.
//     rodillas }  { modo: "rodillas" | "proporcional", peso (0 … 1),
//                 izq: {x,y} | null, der: {x,y} | null }  (px sin espejo)
//
// Rodillas (puntos 25 = izquierda y 26 = derecha de la persona):
// - Fiable en un cuadro: visibilidad, dentro del cuadro y posición
//   plausible respecto a la cadera de su lado (CONFIG_VESTIDO.rodillas).
// - Se usan cuando AMBAS son fiables `cuadrosConfirmacion` cuadros seguidos;
//   al perderlas se retienen las últimas `cuadrosRetencion` cuadros y luego
//   se vuelve a la falda proporcional. El paso entre los dos modos es
//   gradual (`peso`, en `transicionMs`).
// - Se suavizan con el filtro One Euro compartido (solo se importa).

export const MODO_RODILLAS = Object.freeze({ RODILLAS: "rodillas", PROPORCIONAL: "proporcional" });

const INDICE_RODILLA = Object.freeze({ izq: 25, der: 26 });
const esNumero = (n) => typeof n === "number" && Number.isFinite(n);

/**
 * ¿La rodilla `p` (landmark normalizado) es fiable en este cuadro?
 * @param cadera  {x,y} px de la cadera del mismo lado (marco).
 */
export function rodillaFiable(p, cadera, marco, config = CONFIG_VESTIDO.rodillas) {
  if (!p || !esNumero(p.x) || !esNumero(p.y) || !cadera) return false;
  if (!((p.visibility ?? 0) >= config.umbralVisibilidad)) return false;
  const m = config.margenCuadro;
  if (p.x < m || p.x > 1 - m || p.y < m || p.y > 1 - m) return false;
  const x = p.x * marco.ancho;
  const y = p.y * marco.alto;
  const L = marco.largoTorso;
  const d = Math.hypot(x - cadera.x, y - cadera.y);
  if (d < config.distanciaMin * L || d > config.distanciaMax * L) return false;
  const bajada = (x - cadera.x) * marco.abajo.x + (y - cadera.y) * marco.abajo.y;
  return bajada >= config.bajadaMin * L;
}

/** Seguidor de las dos rodillas (histéresis, retención, suavizado y transición). */
export function crearSeguidorRodillas(config = CONFIG_VESTIDO.rodillas) {
  const filtros = {
    izq: { x: crearFiltroUnEuro(config.suavizado), y: crearFiltroUnEuro(config.suavizado) },
    der: { x: crearFiltroUnEuro(config.suavizado), y: crearFiltroUnEuro(config.suavizado) },
  };
  let seguidos = 0; // cuadros seguidos con ambas fiables
  let sinVer = 0; // cuadros seguidos sin ellas (estando en modo rodillas)
  let modo = MODO_RODILLAS.PROPORCIONAL;
  let peso = 0;
  let ultimo = null; // { izq, der } filtradas
  let tiempoPrevio = null;

  const reiniciarFiltros = () => {
    for (const f of Object.values(filtros)) {
      f.x.reiniciar();
      f.y.reiniciar();
    }
  };

  return {
    actualizar(puntos, marcaTiempo, marco) {
      const caderas = { izq: marco?.caderaIzq, der: marco?.caderaDer };
      const crudas = {};
      let ambas = Boolean(marco) && Array.isArray(puntos);
      for (const lado of ["izq", "der"]) {
        const p = ambas ? puntos[INDICE_RODILLA[lado]] : null;
        if (ambas && rodillaFiable(p, caderas[lado], marco, config)) crudas[lado] = { x: p.x * marco.ancho, y: p.y * marco.alto };
        else ambas = false;
      }

      if (ambas) {
        seguidos += 1;
        sinVer = 0;
        if (modo === MODO_RODILLAS.PROPORCIONAL && seguidos >= config.cuadrosConfirmacion) {
          modo = MODO_RODILLAS.RODILLAS;
        }
        // Se filtran siempre que se ven (también durante la confirmación,
        // para empezar ya suavizadas).
        ultimo = {};
        for (const lado of ["izq", "der"]) {
          ultimo[lado] = {
            x: filtros[lado].x.filtrar(crudas[lado].x, marcaTiempo),
            y: filtros[lado].y.filtrar(crudas[lado].y, marcaTiempo),
          };
        }
      } else {
        seguidos = 0;
        if (modo === MODO_RODILLAS.RODILLAS) {
          sinVer += 1;
          if (sinVer > config.cuadrosRetencion) {
            modo = MODO_RODILLAS.PROPORCIONAL;
            sinVer = 0;
          }
        } else if (peso === 0) {
          // Sin rodillas y sin transición pendiente: olvidar las anteriores.
          ultimo = null;
          reiniciarFiltros();
        }
      }

      // Transición gradual del peso hacia 1 (rodillas) o 0 (proporción).
      let paso = 1 / 9; // respaldo: unos 300 ms a 30 FPS
      if (esNumero(marcaTiempo) && esNumero(tiempoPrevio) && marcaTiempo > tiempoPrevio) {
        paso = (marcaTiempo - tiempoPrevio) / config.transicionMs;
      }
      if (esNumero(marcaTiempo)) tiempoPrevio = marcaTiempo;
      const objetivo = modo === MODO_RODILLAS.RODILLAS && ultimo ? 1 : 0;
      if (objetivo > peso) peso = Math.min(1, peso + paso);
      else if (objetivo < peso) peso = Math.max(0, peso - paso);
      if (!ultimo) peso = 0;

      return {
        modo,
        peso,
        izq: ultimo ? { ...ultimo.izq } : null,
        der: ultimo ? { ...ultimo.der } : null,
      };
    },
    reiniciar() {
      seguidos = 0;
      sinVer = 0;
      modo = MODO_RODILLAS.PROPORCIONAL;
      peso = 0;
      ultimo = null;
      tiempoPrevio = null;
      reiniciarFiltros();
    },
  };
}

/**
 * Seguidor completo del vestido (la pieza que recibe la capa). La capa lo
 * crea con `crearSeguidorBrazos(config.brazos)`: el argumento se ignora y se
 * usa la configuración completa del vestido (render/capaVestido.js la
 * pasa por cierre).
 */
export function crearSeguidorVestido(config = CONFIG_VESTIDO) {
  const brazos = crearSeguidorBrazosBuzo(config.brazos);
  const rodillas = crearSeguidorRodillas(config.rodillas);
  return {
    actualizar(puntos, marcaTiempo, marco) {
      const b = brazos.actualizar(puntos, marcaTiempo, marco);
      return { izq: b.izq, der: b.der, rodillas: rodillas.actualizar(puntos, marcaTiempo, marco) };
    },
    reiniciar() {
      brazos.reiniciar();
      rodillas.reiniciar();
    },
  };
}
