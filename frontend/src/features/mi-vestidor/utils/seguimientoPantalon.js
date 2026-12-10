import { CONFIG_PANTALON } from "./configPantalon.js";
import { crearSeguidorBrazosBuzo } from "./brazosBuzo.js";
import { crearFiltroUnEuro } from "./suavizado.js";

// Seguimiento propio del PANTALÓN de MI VESTIDOR (pieza «crearSeguidorBrazos»
// de la capa, igual que los demás tipos).
//
// La capa le entrega, en cada cuadro, los 33 puntos de MediaPipe tal como
// salen de la detección compartida (no se modifican), la marca de tiempo y
// el marco del cuerpo. Devuelve:
//   { izq, der,    brazos: el seguidor del buzo SIN modificarlo (codo,
//                  muñeca, pesos, modo). La capa solo lee izq.modo/der.modo;
//                  el pantalón los usa para la máscara de manos y para
//                  congelar las escalas con los brazos arriba.
//     piernas: { izq, der } }  (lados de la PERSONA), cada una:
//       { rodilla: {x,y} | null, pesoRodilla (0 … 1), modoRodilla,
//         bajo: {x,y} | null,    pesoBajo (0 … 1),    modoBajo,
//         fuenteBajo: "tobillo" | "talon" | "punta" | null }   (px sin espejo)
//
// Cada PIERNA y cada PUNTO se siguen por separado (una pierna puede salir
// del cuadro sin afectar a la otra):
// - Rodilla (25 izquierda / 26 derecha): fiable si es visible, está dentro
//   del cuadro, a una distancia plausible de su cadera y no muy por encima
//   de ella.
// - Bajo del puño: del tobillo (27/28), desplazado hacia el talón (29/30)
//   si se ve; sin tobillo, el talón; sin ambos, la punta del pie (31/32) a
//   lo largo del segmento rodilla → punta. Plausible respecto a su rodilla.
// - Durante el seguimiento continuo, un punto que salta más de saltoMax·L
//   en un cuadro se descarta (ruido); si el salto persiste más de
//   cuadrosRetencion cuadros, se acepta.
// - Histéresis: hace falta `cuadrosConfirmacion` cuadros fiables seguidos
//   para usar un punto; al perderlo se retiene el último `cuadrosRetencion`
//   cuadros. El peso pasa de 0 a 1 (y al revés) en `transicionMs`: la
//   malla mezcla lo seguido con lo proporcional sin saltos.
// - Suavizado: filtro One Euro compartido (solo se importa).

export const MODO_PUNTO = Object.freeze({
  SIN_DATOS: "sin-datos",
  CONFIRMANDO: "confirmando",
  SEGUIDO: "seguido",
  RETENIDO: "retenido",
});

export const INDICES_PIERNA = Object.freeze({
  izq: Object.freeze({ cadera: 23, rodilla: 25, tobillo: 27, talon: 29, punta: 31 }),
  der: Object.freeze({ cadera: 24, rodilla: 26, tobillo: 28, talon: 30, punta: 32 }),
});

const esNumero = (n) => typeof n === "number" && Number.isFinite(n);

/** Landmark → px del cuadro si es visible y está dentro del cuadro; si no, null. */
export function puntoFiable(p, marco, config = CONFIG_PANTALON.seguimiento) {
  if (!p || !esNumero(p.x) || !esNumero(p.y)) return null;
  if (!((p.visibility ?? 0) >= config.umbralVisibilidad)) return null;
  const m = config.margenCuadro;
  if (p.x < m || p.x > 1 - m || p.y < m || p.y > 1 - m) return null;
  return { x: p.x * marco.ancho, y: p.y * marco.alto };
}

/** ¿La rodilla (px) es plausible respecto a su cadera (px)? */
export function rodillaPlausible(rodilla, cadera, marco, config = CONFIG_PANTALON.seguimiento) {
  if (!rodilla || !cadera) return false;
  const L = marco.largoTorso;
  const d = Math.hypot(rodilla.x - cadera.x, rodilla.y - cadera.y);
  if (d < config.rodilla.distanciaMin * L || d > config.rodilla.distanciaMax * L) return false;
  const abajo = marco.abajoPelvis ?? marco.abajo;
  const bajada = (rodilla.x - cadera.x) * abajo.x + (rodilla.y - cadera.y) * abajo.y;
  return bajada >= -config.rodilla.subidaMax * L;
}

/**
 * Bajo del puño de un cuadro (sin filtrar) a partir de tobillo, talón y
 * punta fiables (px o null) y la rodilla de referencia (px o null).
 * Devuelve { punto, fuente } o null.
 */
export function bajoDesdePie({ tobillo, talon, punta }, rodilla, marco, config = CONFIG_PANTALON) {
  const cs = config.seguimiento;
  const L = marco.largoTorso;
  const plausible = (q) => {
    if (!rodilla) return true;
    const d = Math.hypot(q.x - rodilla.x, q.y - rodilla.y);
    return d >= cs.bajo.distanciaMin * L && d <= cs.bajo.distanciaMax * L;
  };
  if (tobillo && plausible(tobillo)) {
    const t = config.piernas.bajoTalon;
    const q = talon ? { x: tobillo.x + (talon.x - tobillo.x) * t, y: tobillo.y + (talon.y - tobillo.y) * t } : tobillo;
    return { punto: q, fuente: "tobillo" };
  }
  if (talon && plausible(talon)) return { punto: talon, fuente: "talon" };
  if (punta && rodilla) {
    const f = config.piernas.respaldoPunta;
    const q = { x: rodilla.x + (punta.x - rodilla.x) * f, y: rodilla.y + (punta.y - rodilla.y) * f };
    if (plausible(q)) return { punto: q, fuente: "punta" };
  }
  return null;
}

/**
 * Seguidor de UN punto: descarte de saltos, histéresis, retención,
 * suavizado y peso gradual.
 */
export function crearSeguidorPuntoPierna(config = CONFIG_PANTALON.seguimiento) {
  const fx = crearFiltroUnEuro(config.suavizado);
  const fy = crearFiltroUnEuro(config.suavizado);
  let modo = MODO_PUNTO.SIN_DATOS;
  let seguidos = 0;
  let sinVer = 0;
  let saltos = 0;
  let ultimo = null;
  let peso = 0;
  let tiempoPrevio = null;

  const reiniciarFiltros = () => {
    fx.reiniciar();
    fy.reiniciar();
  };

  return {
    /**
     * @param crudo  {x,y} px fiable en este cuadro, o null.
     * @param L      largo del torso (px) para el umbral de salto.
     */
    actualizar(crudo, marcaTiempo, L) {
      let valido = Boolean(crudo);
      // Salto brusco respecto al último filtrado durante el seguimiento
      // continuo: ruido, salvo que persista (entonces el filtro lo alcanza
      // de forma suave, sin reiniciarse).
      const continuo = modo === MODO_PUNTO.SEGUIDO || (modo === MODO_PUNTO.RETENIDO && saltos > 0);
      if (valido && continuo && ultimo && esNumero(L) && Math.hypot(crudo.x - ultimo.x, crudo.y - ultimo.y) > config.saltoMax * L) {
        saltos += 1;
        if (saltos <= config.cuadrosRetencion) valido = false;
      } else if (valido) {
        saltos = 0;
      }

      if (valido) {
        seguidos += 1;
        sinVer = 0;
        ultimo = { x: fx.filtrar(crudo.x, marcaTiempo), y: fy.filtrar(crudo.y, marcaTiempo) };
        if (modo !== MODO_PUNTO.SEGUIDO && modo !== MODO_PUNTO.RETENIDO) {
          modo = seguidos >= config.cuadrosConfirmacion ? MODO_PUNTO.SEGUIDO : MODO_PUNTO.CONFIRMANDO;
        } else {
          modo = MODO_PUNTO.SEGUIDO;
        }
      } else {
        seguidos = 0;
        if (modo === MODO_PUNTO.SEGUIDO || modo === MODO_PUNTO.RETENIDO) {
          sinVer += 1;
          modo = sinVer > config.cuadrosRetencion ? MODO_PUNTO.SIN_DATOS : MODO_PUNTO.RETENIDO;
        } else {
          modo = MODO_PUNTO.SIN_DATOS;
        }
      }

      // Peso gradual hacia 1 (seguido o retenido) o 0.
      let paso = 1 / 8; // respaldo: ~250 ms a 30 FPS
      if (esNumero(marcaTiempo) && esNumero(tiempoPrevio) && marcaTiempo > tiempoPrevio) paso = (marcaTiempo - tiempoPrevio) / config.transicionMs;
      if (esNumero(marcaTiempo)) tiempoPrevio = marcaTiempo;
      const objetivo = (modo === MODO_PUNTO.SEGUIDO || modo === MODO_PUNTO.RETENIDO) && ultimo ? 1 : 0;
      peso = objetivo > peso ? Math.min(1, peso + paso) : Math.max(0, peso - paso);
      // Sin datos y sin peso: se olvida el último punto (al volver, empieza de cero).
      if (modo === MODO_PUNTO.SIN_DATOS && peso === 0) {
        ultimo = null;
        saltos = 0;
        reiniciarFiltros();
      }
      return { punto: ultimo && peso > 0 ? { ...ultimo } : null, peso: ultimo ? peso : 0, modo };
    },
    reiniciar() {
      modo = MODO_PUNTO.SIN_DATOS;
      seguidos = 0;
      sinVer = 0;
      saltos = 0;
      ultimo = null;
      peso = 0;
      tiempoPrevio = null;
      reiniciarFiltros();
    },
  };
}

/** Seguidor de las DOS piernas (independientes). */
export function crearSeguidorPiernas(config = CONFIG_PANTALON) {
  const lados = Object.fromEntries(
    ["izq", "der"].map((lado) => [lado, { rodilla: crearSeguidorPuntoPierna(config.seguimiento), bajo: crearSeguidorPuntoPierna(config.seguimiento) }]),
  );
  return {
    actualizar(puntos, marcaTiempo, marco) {
      const resultado = {};
      for (const lado of ["izq", "der"]) {
        const ind = INDICES_PIERNA[lado];
        const lm = (i) => (Array.isArray(puntos) && marco ? puntoFiable(puntos[i], marco, config.seguimiento) : null);
        const cadera = marco ? (lado === "izq" ? marco.caderaIzq : marco.caderaDer) : null;
        const rodillaCruda = lm(ind.rodilla);
        const rodilla = rodillaPlausible(rodillaCruda, cadera, marco, config.seguimiento) ? rodillaCruda : null;
        const L = marco?.largoTorso;
        const r = lados[lado].rodilla.actualizar(rodilla, marcaTiempo, L);
        // El bajo se valida con la rodilla del cuadro (o, sin ella, la filtrada).
        const pie = marco ? bajoDesdePie({ tobillo: lm(ind.tobillo), talon: lm(ind.talon), punta: lm(ind.punta) }, rodilla ?? r.punto, marco, config) : null;
        const b = lados[lado].bajo.actualizar(pie?.punto ?? null, marcaTiempo, L);
        resultado[lado] = {
          rodilla: r.punto,
          pesoRodilla: r.peso,
          modoRodilla: r.modo,
          bajo: b.punto,
          pesoBajo: b.peso,
          modoBajo: b.modo,
          fuenteBajo: pie?.fuente ?? null,
        };
      }
      return resultado;
    },
    reiniciar() {
      for (const lado of Object.values(lados)) {
        lado.rodilla.reiniciar();
        lado.bajo.reiniciar();
      }
    },
  };
}

/**
 * Seguidor completo del pantalón (la pieza que recibe la capa). La capa lo
 * crea con `crearSeguidorBrazos(config.brazos)`: el argumento se ignora y se
 * usa la configuración completa del pantalón (render/capaPantalon.js la
 * pasa por cierre).
 */
export function crearSeguidorPantalon(config = CONFIG_PANTALON) {
  const brazos = crearSeguidorBrazosBuzo(config.brazos);
  const piernas = crearSeguidorPiernas(config);
  return {
    actualizar(puntos, marcaTiempo, marco) {
      const b = brazos.actualizar(puntos, marcaTiempo, marco);
      return { izq: b.izq, der: b.der, piernas: piernas.actualizar(puntos, marcaTiempo, marco) };
    },
    reiniciar() {
      brazos.reiniciar();
      piernas.reiniciar();
    },
  };
}
