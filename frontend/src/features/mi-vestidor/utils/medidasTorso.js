import { NOMBRES_PUNTOS, PUNTO, UMBRAL_VISIBILIDAD, esVisible } from "./puntosCorporales.js";
import { crearFiltroUnEuro } from "./suavizado.js";

// Etapa 3 de MI VESTIDOR: orientación frontal y medidas del torso.
//
// Todo este archivo es lógica pura (sin React ni navegador) para poder
// probarlo en Node. Nunca modifica los landmarks que recibe.
//
// Coordenadas: las de MediaPipe SIN espejo (el espejo lo aplica el CSS).
// En la imagen sin espejo, una persona de frente tiene su hombro
// IZQUIERDO (11) a la DERECHA de la imagen: x11 > x12.

export const ESTADO_TORSO = Object.freeze({
  SIN_PERSONA: "sin-persona",
  INCOMPLETO: "torso-incompleto",
  NO_FRONTAL: "no-frontal",
  FRONTAL: "frontal",
});

export const CONFIG_TORSO = Object.freeze({
  // Visibilidad mínima de hombros y caderas para medir el torso (más
  // estricta que el 0,5 general de puntosCorporales).
  umbralVisibilidad: 0.6,
  // Histéresis del giro (grados): se entra en «frontal» por debajo de
  // anguloEntrada y se sale por encima de anguloSalida. Entre ambos se
  // conserva el estado anterior, así no parpadea en el límite.
  anguloEntrada: 25,
  anguloSalida: 35,
  // Cuadros seguidos que debe repetirse un estado nuevo para aceptarlo.
  cuadrosConfirmacion: 5,
  // Solo para el cálculo 2D de respaldo (sin puntosMundo): proporción
  // aproximada ancho de hombros / largo del torso de un adulto de frente,
  // medida entre centros de articulación. Es una referencia, no una medida.
  proporcionFrontalReferencia: 0.7,
});

const INDICES_TORSO = [PUNTO.HOMBRO_IZQ, PUNTO.HOMBRO_DER, PUNTO.CADERA_IZQ, PUNTO.CADERA_DER];
const GRADOS = 180 / Math.PI;

const esNumero = (v) => typeof v === "number" && Number.isFinite(v);
const puntoValido = (p) => Boolean(p) && esNumero(p.x) && esNumero(p.y);
const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Clasifica el cuadro según los landmarks disponibles, sin mirar el giro.
 * - sin-persona: no hay 33 puntos o los hombros no se ven (mismo criterio
 *   que hayPersona, umbral 0,5).
 * - torso-incompleto: falta alguno de los 4 puntos del torso con la
 *   visibilidad exigida (lo habitual: caderas fuera del cuadro).
 * - null: torso completo, se puede evaluar el giro.
 */
export function clasificarTorso(puntos, config = CONFIG_TORSO) {
  if (!Array.isArray(puntos) || puntos.length !== NOMBRES_PUNTOS.length) return ESTADO_TORSO.SIN_PERSONA;
  if (!INDICES_TORSO.every((i) => puntoValido(puntos[i]))) return ESTADO_TORSO.SIN_PERSONA;
  if (!esVisible(puntos[PUNTO.HOMBRO_IZQ], UMBRAL_VISIBILIDAD) || !esVisible(puntos[PUNTO.HOMBRO_DER], UMBRAL_VISIBILIDAD)) {
    return ESTADO_TORSO.SIN_PERSONA;
  }
  if (!INDICES_TORSO.every((i) => esVisible(puntos[i], config.umbralVisibilidad))) return ESTADO_TORSO.INCOMPLETO;
  return null;
}

// Giro (yaw) de un par izquierda/derecha en el plano horizontal, en grados:
// 0 = la línea entre ambos puntos es paralela a la cámara.
const giroPar = (a, b) => Math.atan2(Math.abs(a.z - b.z), Math.abs(a.x - b.x)) * GRADOS;

/**
 * Estima cuánto está girada la persona respecto a la cámara (0° = de
 * frente, 90° = de perfil, 180° = de espaldas).
 *
 * - Método «3d»: con puntosMundo (metros aproximados, centrados en la
 *   cadera) se mide el giro de la línea de hombros y de la de caderas y se
 *   toma el mayor.
 * - Método «2d» (respaldo): si faltan puntosMundo, se compara la
 *   proporción hombros/torso en la imagen con la de referencia (al girar,
 *   el ancho aparente de los hombros se reduce ≈ coseno del ángulo).
 * - En ambos, si el orden izquierda/derecha está invertido (x11 < x12 o
 *   x23 < x24) la persona está de espaldas: el ángulo pasa a 180° − giro.
 */
export function estimarGiro(puntos, puntosMundo, ancho, alto, config = CONFIG_TORSO) {
  const hi = puntos[PUNTO.HOMBRO_IZQ];
  const hd = puntos[PUNTO.HOMBRO_DER];
  const ci = puntos[PUNTO.CADERA_IZQ];
  const cd = puntos[PUNTO.CADERA_DER];
  const ordenCorrecto = hi.x > hd.x && ci.x > cd.x;

  let angulo;
  let metodo;
  const mundoValido =
    Array.isArray(puntosMundo) &&
    INDICES_TORSO.every((i) => puntoValido(puntosMundo[i]) && esNumero(puntosMundo[i].z));
  if (mundoValido) {
    metodo = "3d";
    angulo = Math.max(
      giroPar(puntosMundo[PUNTO.HOMBRO_IZQ], puntosMundo[PUNTO.HOMBRO_DER]),
      giroPar(puntosMundo[PUNTO.CADERA_IZQ], puntosMundo[PUNTO.CADERA_DER]),
    );
  } else {
    metodo = "2d";
    const px = (p) => ({ x: p.x * ancho, y: p.y * alto });
    const anchoHombros = distancia(px(hi), px(hd));
    const largo = distancia(medio(px(hi), px(hd)), medio(px(ci), px(cd)));
    const coseno = largo > 0 ? anchoHombros / largo / config.proporcionFrontalReferencia : 0;
    angulo = Math.acos(Math.min(1, Math.max(0, coseno))) * GRADOS;
  }
  if (!ordenCorrecto) angulo = 180 - angulo;
  return { angulo, metodo, ordenCorrecto };
}

/**
 * Calcula posición, dimensiones e inclinación del torso a partir de los 4
 * puntos (en píxeles del cuadro, ya suavizados o no).
 *
 * Unidades de salida:
 * - posiciones: normalizadas como MediaPipe (x / ancho, y / alto), así se
 *   dibujan igual que los landmarks sobre el canvas.
 * - dimensiones: fracción de la ALTURA del cuadro (independiente de la
 *   resolución; sí depende de la distancia a la cámara).
 * - proporciones: sin unidad (independientes también de la distancia).
 * - inclinaciones: grados. hombros/caderas: ángulo de la línea derecha →
 *   izquierda respecto a la horizontal de la imagen (0 = nivelada; positivo
 *   = el lado izquierdo de la persona está más bajo). torso: ángulo del eje
 *   caderas → hombros respecto a la vertical (0 = erguido; positivo = los
 *   hombros desplazados hacia la x creciente de la imagen sin espejo).
 */
export function calcularMedidas(px, ancho, alto) {
  const { hombroIzq, hombroDer, caderaIzq, caderaDer } = px;
  const centroHombros = medio(hombroIzq, hombroDer);
  const centroCaderas = medio(caderaIzq, caderaDer);
  const centroTorso = medio(centroHombros, centroCaderas);

  const anchoHombrosPx = distancia(hombroIzq, hombroDer);
  const anchoCaderasPx = distancia(caderaIzq, caderaDer);
  const largoTorsoPx = distancia(centroHombros, centroCaderas);

  const norm = (p) => ({ x: p.x / ancho, y: p.y / alto });
  const linea = (der, izq) => Math.atan2(izq.y - der.y, izq.x - der.x) * GRADOS;

  return {
    posicion: {
      hombroIzq: norm(hombroIzq),
      hombroDer: norm(hombroDer),
      caderaIzq: norm(caderaIzq),
      caderaDer: norm(caderaDer),
      centroHombros: norm(centroHombros),
      centroCaderas: norm(centroCaderas),
      centroTorso: norm(centroTorso),
    },
    dimensiones: {
      anchoHombros: anchoHombrosPx / alto,
      anchoCaderas: anchoCaderasPx / alto,
      largoTorso: largoTorsoPx / alto,
      proporcionHombrosTorso: largoTorsoPx > 0 ? anchoHombrosPx / largoTorsoPx : 0,
      proporcionCaderasTorso: largoTorsoPx > 0 ? anchoCaderasPx / largoTorsoPx : 0,
    },
    inclinacion: {
      hombros: linea(hombroDer, hombroIzq),
      caderas: linea(caderaDer, caderaIzq),
      torso: Math.atan2(centroHombros.x - centroCaderas.x, centroCaderas.y - centroHombros.y) * GRADOS,
    },
  };
}

/**
 * Máquina de estados con histéresis y confirmación por cuadros.
 * Recibe la clasificación instantánea y devuelve el estado confirmado.
 */
export function crearEvaluadorOrientacion(config = CONFIG_TORSO) {
  let confirmado = ESTADO_TORSO.SIN_PERSONA;
  let candidato = null;
  let cuenta = 0;

  return {
    // clase: ESTADO_TORSO.SIN_PERSONA | INCOMPLETO | null (torso completo)
    evaluar(clase, angulo) {
      let instantaneo = clase;
      if (instantaneo === null) {
        const limite = confirmado === ESTADO_TORSO.FRONTAL ? config.anguloSalida : config.anguloEntrada;
        instantaneo = angulo <= limite ? ESTADO_TORSO.FRONTAL : ESTADO_TORSO.NO_FRONTAL;
      }
      if (instantaneo === confirmado) {
        candidato = null;
        cuenta = 0;
      } else {
        cuenta = instantaneo === candidato ? cuenta + 1 : 1;
        candidato = instantaneo;
        if (cuenta >= config.cuadrosConfirmacion) {
          confirmado = instantaneo;
          candidato = null;
          cuenta = 0;
        }
      }
      return { estado: confirmado, instantaneo };
    },
    reiniciar() {
      confirmado = ESTADO_TORSO.SIN_PERSONA;
      candidato = null;
      cuenta = 0;
    },
  };
}

/**
 * Procesador completo por cuadro: clasificación → giro → histéresis →
 * suavizado → medidas. Mantiene su propio estado entre cuadros.
 *
 * procesar(resultado) recibe el objeto de useDeteccionCorporal
 * ({ puntos, puntosMundo, marcaTiempo, ancho, alto }) y devuelve:
 * {
 *   estado,        // confirmado: 'frontal' | 'no-frontal' | 'torso-incompleto' | 'sin-persona'
 *   valido,        // true solo si estado === 'frontal' y hay medidas
 *   anguloGiro,    // grados del cuadro actual (null si no hay torso completo)
 *   metodoGiro,    // '3d' | '2d' | null
 *   marcaTiempo,
 *   medidas,       // null si no es válido; si no: { posicion, dimensiones,
 *                  //   inclinacion, orientacion, cuadro, marcaTiempo }
 * }
 *
 * Invalidación: en cuanto el estado confirmado deja de ser «frontal», las
 * medidas pasan a null y el suavizado se reinicia (al volver no arrastra
 * la posición antigua). Durante los cuadros de confirmación se conservan
 * las últimas medidas; si ese cuadro trae el torso completo, se actualizan.
 */
export function crearProcesadorTorso(config = CONFIG_TORSO, opcionesSuavizado) {
  const evaluador = crearEvaluadorOrientacion(config);
  // Mismo orden que INDICES_TORSO.
  const claves = ["hombroIzq", "hombroDer", "caderaIzq", "caderaDer"];
  const filtros = Object.fromEntries(
    claves.map((k) => [k, { x: crearFiltroUnEuro(opcionesSuavizado), y: crearFiltroUnEuro(opcionesSuavizado) }]),
  );
  const reiniciarFiltros = () => claves.forEach((k) => (filtros[k].x.reiniciar(), filtros[k].y.reiniciar()));
  let estadoPrevio = ESTADO_TORSO.SIN_PERSONA;
  let medidas = null;

  return {
    procesar(resultado) {
      const { puntos, puntosMundo, marcaTiempo, ancho, alto } = resultado || {};
      const cuadroValido = esNumero(ancho) && esNumero(alto) && ancho > 0 && alto > 0;
      const clase = cuadroValido ? clasificarTorso(puntos, config) : ESTADO_TORSO.SIN_PERSONA;

      let giro = null;
      if (clase === null) giro = estimarGiro(puntos, puntosMundo, ancho, alto, config);
      const { estado } = evaluador.evaluar(clase, giro?.angulo);

      if (estado !== ESTADO_TORSO.FRONTAL) {
        medidas = null;
        reiniciarFiltros();
      } else {
        if (estadoPrevio !== ESTADO_TORSO.FRONTAL) reiniciarFiltros();
        if (clase === null) {
          const px = {};
          claves.forEach((k, n) => {
            const p = puntos[INDICES_TORSO[n]];
            px[k] = {
              x: filtros[k].x.filtrar(p.x * ancho, marcaTiempo),
              y: filtros[k].y.filtrar(p.y * alto, marcaTiempo),
            };
          });
          medidas = {
            ...calcularMedidas(px, ancho, alto),
            orientacion: { estado, anguloGiro: giro.angulo, metodo: giro.metodo },
            cuadro: { ancho, alto },
            marcaTiempo,
          };
        }
      }
      estadoPrevio = estado;

      return {
        estado,
        valido: estado === ESTADO_TORSO.FRONTAL && medidas !== null,
        anguloGiro: giro ? giro.angulo : null,
        metodoGiro: giro ? giro.metodo : null,
        marcaTiempo,
        medidas,
      };
    },
    reiniciar() {
      evaluador.reiniciar();
      reiniciarFiltros();
      estadoPrevio = ESTADO_TORSO.SIN_PERSONA;
      medidas = null;
    },
  };
}
