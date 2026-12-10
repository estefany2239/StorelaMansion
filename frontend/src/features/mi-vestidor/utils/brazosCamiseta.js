import { PUNTO } from "./puntosCorporales.js";
import { crearFiltroUnEuro } from "./suavizado.js";
import { CONFIG_CAMISETA } from "./configCamiseta.js";

// Brazos de la camiseta virtual (etapa 4): ángulo y acortamiento de cada
// manga a partir de los CODOS (las muñecas no se usan en la v1).
//
// Lógica pura (sin React, Three.js ni navegador). No modifica los
// landmarks que recibe. Los codos llegan SIN suavizar desde la detección
// (la etapa 3 solo suaviza hombros y caderas): aquí se suavizan con el
// mismo filtro One Euro, en píxeles y milisegundos.

const GRADOS = 180 / Math.PI;

export const MODO_BRAZO = Object.freeze({
  CODO: "codo", // codo visible y seguido
  RETENIDO: "retenido", // codo no visible: se conserva el último unos cuadros
  REPOSO: "reposo", // sin codo: manga en pose de reposo
});

const esNumero = (v) => typeof v === "number" && Number.isFinite(v);
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Ángulo (grados) de un vector en el marco del torso:
 * 0 = hacia abajo por el eje del torso, 90 = horizontal hacia fuera,
 * 180 = hacia arriba, negativo = hacia dentro (cruzando el cuerpo).
 * `abajo` y `afuera` son vectores unitarios perpendiculares.
 */
export function anguloEnMarco(vector, abajo, afuera) {
  const alLargo = vector.x * abajo.x + vector.y * abajo.y;
  const haciaFuera = vector.x * afuera.x + vector.y * afuera.y;
  return Math.atan2(haciaFuera, alLargo) * GRADOS;
}

/**
 * Empareja la salida del torso (useMedidasTorso) y el resultado de la
 * detección (useDeteccionCorporal) del MISMO cuadro, por marcaTiempo.
 *
 * Ambos llegan dentro de la misma llamada de la detección, pero su orden
 * depende de cuándo se suscribió cada efecto. El emparejador funciona en
 * cualquier orden y llama a alEmparejar(salida, resultado) exactamente una
 * vez por cuadro. Los datos de cuadros anteriores se descartan.
 */
export function crearEmparejador(alEmparejar) {
  let torso = null;
  let deteccion = null;

  const intentar = () => {
    if (!torso || !deteccion || torso.marcaTiempo !== deteccion.marcaTiempo) return;
    const salida = torso;
    const resultado = deteccion;
    torso = null;
    deteccion = null;
    alEmparejar(salida, resultado);
  };

  return {
    torso(salida) {
      if (!salida || !esNumero(salida.marcaTiempo)) return;
      torso = salida;
      if (deteccion && deteccion.marcaTiempo < salida.marcaTiempo) deteccion = null;
      intentar();
    },
    deteccion(resultado) {
      if (!resultado || !esNumero(resultado.marcaTiempo)) return;
      deteccion = resultado;
      if (torso && torso.marcaTiempo < resultado.marcaTiempo) torso = null;
      intentar();
    },
    reiniciar() {
      torso = null;
      deteccion = null;
    },
  };
}

// Seguimiento de un brazo (un lado).
function crearSeguidorLado(config) {
  const filtroX = crearFiltroUnEuro();
  const filtroY = crearFiltroUnEuro();
  let ultimoCodo = null; // codo suavizado (px)
  let cuadrosSinVer = 0;
  let modoPrevio = null;
  let angulo = null;
  let escorzo = 1;
  let transicionRestante = 0;
  let saltosSeguidos = 0;
  let tiempoPrevio = null;

  const reiniciarFiltros = () => {
    filtroX.reiniciar();
    filtroY.reiniciar();
  };

  return {
    /**
     * @param codo     { x, y, visibility } en PÍXELES del cuadro, o null.
     * @param tiempoMs marca de tiempo del cuadro.
     * @param hombro   hombro del mismo lado (px, ya suavizado por la etapa 3).
     * @param abajo, afuera  marco del torso (unitarios).
     * @param anchoHombros   px.
     */
    actualizar(codo, tiempoMs, hombro, abajo, afuera, anchoHombros) {
      const dt = tiempoPrevio === null ? 1000 / 30 : Math.max(1, tiempoMs - tiempoPrevio);
      tiempoPrevio = tiempoMs;

      const visible =
        Boolean(codo) && esNumero(codo.x) && esNumero(codo.y) && (codo.visibility ?? 1) >= config.umbralVisibilidad;

      let modo;
      if (visible) {
        // Si venía de reposo, el filtro arranca en el codo detectado.
        if (modoPrevio !== MODO_BRAZO.CODO && modoPrevio !== MODO_BRAZO.RETENIDO) reiniciarFiltros();
        ultimoCodo = { x: filtroX.filtrar(codo.x, tiempoMs), y: filtroY.filtrar(codo.y, tiempoMs) };
        cuadrosSinVer = 0;
        modo = MODO_BRAZO.CODO;
      } else {
        cuadrosSinVer += 1;
        if (ultimoCodo && cuadrosSinVer <= config.cuadrosRetencion) {
          modo = MODO_BRAZO.RETENIDO;
        } else {
          modo = MODO_BRAZO.REPOSO;
          ultimoCodo = null;
          reiniciarFiltros();
        }
      }

      let objetivoAngulo = config.anguloReposo;
      let objetivoEscorzo = 1;
      if (modo !== MODO_BRAZO.REPOSO) {
        const vector = { x: ultimoCodo.x - hombro.x, y: ultimoCodo.y - hombro.y };
        const largo = Math.hypot(vector.x, vector.y);
        if (largo > 0 && anchoHombros > 0) {
          objetivoAngulo = anguloEnMarco(vector, abajo, afuera);
          objetivoEscorzo = limitar(largo / (anchoHombros * config.proporcionBrazo), config.escorzoMin, 1);
        }
      }
      objetivoAngulo = limitar(objetivoAngulo, config.anguloMin, config.anguloMax);

      const entraOSaleDeReposo =
        modoPrevio !== null && (modoPrevio === MODO_BRAZO.REPOSO) !== (modo === MODO_BRAZO.REPOSO);

      if (angulo === null) {
        angulo = objetivoAngulo;
        escorzo = objetivoEscorzo;
      } else {
        if (entraOSaleDeReposo) transicionRestante = config.transicionMs;
        if (transicionRestante > 0) {
          // Paso suave entre el codo y la pose de reposo.
          const alfa = 1 - Math.exp(-dt / (config.transicionMs / 3));
          angulo += (objetivoAngulo - angulo) * alfa;
          escorzo += (objetivoEscorzo - escorzo) * alfa;
          transicionRestante -= dt;
          saltosSeguidos = 0;
        } else if (Math.abs(objetivoAngulo - angulo) > config.saltoMax && saltosSeguidos < 1) {
          // Un salto enorme en un solo cuadro suele ser un error de detección:
          // se conserva el ángulo anterior una vez; si se repite, se acepta.
          saltosSeguidos += 1;
        } else {
          saltosSeguidos = 0;
          angulo = objetivoAngulo;
          escorzo = objetivoEscorzo;
        }
      }

      modoPrevio = modo;
      return { angulo, escorzo, modo };
    },
    reiniciar() {
      reiniciarFiltros();
      ultimoCodo = null;
      cuadrosSinVer = 0;
      modoPrevio = null;
      angulo = null;
      escorzo = 1;
      transicionRestante = 0;
      saltosSeguidos = 0;
      tiempoPrevio = null;
    },
  };
}

// Codo de MediaPipe (normalizado) → píxeles del cuadro.
const codoEnPixeles = (puntos, indice, ancho, alto) => {
  const p = Array.isArray(puntos) ? puntos[indice] : null;
  if (!p || !esNumero(p.x) || !esNumero(p.y)) return null;
  return { x: p.x * ancho, y: p.y * alto, visibility: p.visibility };
};

/**
 * Seguidor de ambos brazos.
 *
 * actualizar(puntos, marcaTiempo, marco) recibe los 33 landmarks del
 * cuadro (resultado.puntos) y el marco del torso de mallaCamiseta
 * (calcularMarcoCuerpo) y devuelve:
 *   { izq: { angulo, escorzo, modo }, der: { angulo, escorzo, modo } }
 * izq/der son los lados de la PERSONA (codo 13 = izquierdo, 14 = derecho).
 */
export function crearSeguidorBrazos(config = CONFIG_CAMISETA.brazos) {
  const izq = crearSeguidorLado(config);
  const der = crearSeguidorLado(config);

  return {
    actualizar(puntos, marcaTiempo, marco) {
      const { ancho, alto } = marco;
      return {
        izq: izq.actualizar(
          codoEnPixeles(puntos, PUNTO.CODO_IZQ, ancho, alto),
          marcaTiempo,
          marco.hombroIzq,
          marco.abajo,
          marco.afueraIzq,
          marco.anchoHombros,
        ),
        der: der.actualizar(
          codoEnPixeles(puntos, PUNTO.CODO_DER, ancho, alto),
          marcaTiempo,
          marco.hombroDer,
          marco.abajo,
          marco.afueraDer,
          marco.anchoHombros,
        ),
      };
    },
    reiniciar() {
      izq.reiniciar();
      der.reiniciar();
    },
  };
}
