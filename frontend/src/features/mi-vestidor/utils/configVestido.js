// Configuración del VESTIDO de MI VESTIDOR (Vestido casual, producto 236).
//
// Solo datos (la lógica está en anclajesVestido.js y mallaVestido.js). No
// parte de la configuración de la camiseta ni del buzo: el vestido tiene
// geometría propia. Son valores INICIALES razonados con la anatomía y con
// las fotos de K1; se calibran con la cámara.
//
// Notación (todas las medidas del cuerpo, en px del cuadro de cámara):
//   S = distancia entre los puntos de los hombros de MediaPipe.
//   L = largo del torso (centro de hombros → centro de caderas).
// Medidas de la FOTO (px de la foto, por color): ver anclajesVestido.js.

import { CONFIG_BUZO } from "./configBuzo.js";

export const CONFIG_VESTIDO = Object.freeze({
  // Mismo criterio que la camiseta: el lado izquierdo de la IMAGEN va sobre
  // el lado izquierdo de la PERSONA (el espejo CSS deja el logo legible).
  invertirTexturaU: true,

  malla: Object.freeze({
    // Rejilla uniforme sobre el rectángulo de la prenda. La forma la da la
    // textura frontal (fondo y tela trasera transparentes); las celdas que
    // quedan enteras fuera de la silueta (± margen) no se crean.
    columnas: 28,
    filas: 72,
    margenPx: 6, // px de la FOTO alrededor de la silueta (borde suave)
  }),

  cuerpo: Object.freeze({
    // Ancho del cuerpo a la altura de las axilas = anchoPecho × S. Con él se
    // fija la escala horizontal kx = anchoPecho·S / ancho de axilas de la foto.
    anchoPecho: 0.95,
    // Arriba de los tirantes (pliegue del hombro): esta fracción de S por
    // ENCIMA de la línea de los puntos de los hombros (son articulaciones;
    // el tirante descansa más arriba, en la pendiente del hombro).
    // Fase 1 de la corrección: en S (antes 0,06·L). Valor inicial: se
    // calibra con la cámara (?mv-apoyo=…).
    alturaTirante: 0.1,
    // Centro del ESCOTE: esta fracción de S por DEBAJO de la línea de los
    // hombros (objetivo corporal: la parte superior del busto). El tramo de
    // los tirantes (extremo → escote) se escala para llegar exactamente ahí:
    // vista de frente, la parte del tirante que pasa sobre el hombro casi no
    // se ve, por eso su largo en plano no sirve.
    // null = deducido de la foto (comportamiento de la fase 1).
    // SIN CALIBRAR: se fija solo tras probarlo con la cámara real
    // (parámetro de desarrollo ?mv-escote=…, ver capaVestido.js).
    alturaEscote: null,
    // Separación entre los extremos de los tirantes, en fracción de S. Se
    // desvanece hasta la axila (la sisa y el cuerpo conservan su ancho).
    // null = proporción de la foto. SIN CALIBRAR (?mv-tirantes=…).
    separacionTirantes: null,
    // Escala vertical del CORPIÑO (escote → axila) respecto a la horizontal
    // (1 = proporciones de la foto; < 1 si el tejido, estirado a lo ancho,
    // encoge a lo largo). Sin alturaEscote, también la del tramo de los
    // tirantes. SIN CALIBRAR (?mv-corpino=…).
    escalaVerticalCuerpo: 1,
    // Tramo axila → cadera: su escala media (ky) se limita a
    // [transicionMin, transicionMax]·kx. Con un torso muy largo o muy corto
    // la cadera del vestido no se fuerza sobre la de MediaPipe.
    transicionMin: 0.85,
    transicionMax: 1.6,
    // Falda: su escala vertical es la media del cuerpo (tirantes → cadera),
    // limitada a [1/anisotropiaFaldaMax, anisotropiaFaldaMax]·kx (el mismo
    // límite que tenía antes la escala única): el largo sigue al torso sin
    // deformar el acanalado ni el logo.
    anisotropiaFaldaMax: 1.35,
    // El nivel de la «cadera» de la foto (apertura máxima del costado) va a
    // esta fracción de L por debajo del centro de las caderas de MediaPipe.
    // Sin cambios en la fase 1 (la adaptación de cintura, abdomen y cadera
    // es la fase 2).
    nivelCadera: 0,
    // Escala de la falda: ancho de cadera visible ≈ anchoCadera × distancia
    // entre los puntos de cadera (articulaciones). kxCad = anchoCadera ×
    // caderas / ancho de la foto en la apertura máxima, limitado a
    // [cadera.min, cadera.max] × kx para no deformar la prenda.
    anchoCadera: 1.75,
    caderaMin: 0.9,
    caderaMax: 1.3,
    // Variación máxima de cada escala por cuadro (evita saltos).
    variacionEscalaMax: 0.12,
  }),

  tirantes: Object.freeze({
    // Cada tirante sigue a SU hombro solo en vertical (persona inclinada o
    // un hombro más alto), con este límite (fracción de L). El efecto se
    // desvanece hasta la axila: el cuerpo del vestido no se tuerce.
    desplazamientoMax: 0.06,
  }),

  // Brazos elevados (los tirantes NO son mangas): MediaPipe sube y junta
  // los puntos de los hombros al levantar los brazos, lo que cambiaría S y
  // L. Mientras un codo está elevado, las escalas se congelan (se conserva
  // la del cuerpo en reposo); el vestido está anclado a las caderas, que no
  // se mueven al levantar los brazos.
  congelarEscalas: Object.freeze({
    // Ángulo del brazo (hombro → codo) respecto al eje del torso hacia abajo:
    // desde `inicio` empieza a congelar; en `pleno` está congelado del todo.
    inicio: 55,
    pleno: 85,
  }),

  falda: Object.freeze({
    // Sin rodillas fiables el largo de la falda es PROPORCIONAL: la distancia
    // de la foto entre la cadera y el bajo × la escala vertical del torso.
    //
    // Con rodillas fiables (seguimientoVestido.js), la falda las sigue:
    // - Largo: el proporcional × (muslo medido / muslo esperado), donde el
    //   muslo esperado = proporcionMuslo × L de referencia (la del torso
    //   en reposo, coherente con la escala vertical; no la de un cuadro con
    //   los brazos arriba). El factor se limita a [largoMin, largoMax]: el
    //   vestido no se estira ni se encoge más que eso.
    proporcionMuslo: 0.9,
    largoMin: 0.85,
    largoMax: 1.15,
    // Dirección: de la cadera hacia el centro de las rodillas, con un
    // ángulo máximo respecto al eje del torso (grados). Un vestido ajustado
    // apenas se inclina al cargar el peso en una pierna (con 25° la falda se
    // curvaba de forma poco natural en la revisión visual del paso 3).
    anguloMax: 12,
    // Ancho del bajo: si las piernas se separan, el bajo se ensancha para
    // cubrirlas (separación de las rodillas proyectada al bajo + el ancho de
    // una pierna, anchoPierna × S de referencia), hasta factorAnchoMax.
    anchoPierna: 0.3,
    factorAnchoMax: 1.35,
  }),

  // Brazos: el seguidor de codos y muñecas del buzo, SIN modificarlo, con
  // sus mismos valores (filtro, retención, extrapolación). El vestido solo
  // usa los codos para congelar las escalas (y, en el paso 4, codos,
  // muñecas y manos para la máscara).
  brazos: CONFIG_BUZO.brazos,

  // Rodillas (puntos 25 y 26 de MediaPipe), leídas por la pieza propia del
  // vestido (seguimientoVestido.js); el seguimiento compartido no cambia.
  rodillas: Object.freeze({
    // Una rodilla es fiable en un cuadro si: visibilidad ≥ umbral, está
    // dentro del cuadro (margen en fracción del cuadro), su distancia a la
    // cadera de su lado está en [distanciaMin, distanciaMax] × L y queda
    // por debajo de la cadera (proyección sobre el eje del torso ≥
    // bajadaMin × L).
    umbralVisibilidad: 0.65,
    margenCuadro: 0.01,
    distanciaMin: 0.5,
    distanciaMax: 1.4,
    bajadaMin: 0.4,
    // Histéresis: hacen falta `cuadrosConfirmacion` cuadros seguidos con
    // AMBAS rodillas fiables para usarlas; se mantienen las últimas durante
    // `cuadrosRetencion` cuadros sin ellas antes de volver a la proporción.
    cuadrosConfirmacion: 5,
    cuadrosRetencion: 8,
    // Paso gradual entre la falda proporcional y la de rodillas (ms).
    transicionMs: 300,
    // Suavizado (One Euro, px del cuadro): rodillas más quietas que las
    // manos; se prioriza la estabilidad del bajo.
    suavizado: Object.freeze({ minCorte: 1.0, beta: 0.01, corteDerivada: 1.0 }),
  }),

  // Máscara PROPIA de brazos y manos (mascaraBrazosVestido.js): deja ver
  // el brazo de la cámara por delante del vestido. No usa la segmentación
  // de MediaPipe: se construye con los puntos de hombros, codos, muñecas y
  // manos. Medidas relativas al ancho de hombros de referencia (S).
  mascara: Object.freeze({
    // Radios de cada tramo (× S). Algo menores que el brazo real: ante la
    // duda se ve el vestido, no un hueco.
    radios: Object.freeze({ brazo: 0.14, antebrazo: 0.105, mano: 0.12 }),
    // Fracción exterior del radio con borde suave (alfa 1 → 0).
    borde: 0.35,
    // Mano: sin puntos de mano visibles, se prolonga el antebrazo esta
    // fracción de su largo, con menos peso.
    prolongacionMano: 0.35,
    pesoManoEstimada: 0.8,
    visibilidadMano: 0.5,
    // Profundidad (z de MediaPipe, si llega): si la muñeca está claramente
    // DETRÁS del hombro (z mayor en `umbralDetras`), antebrazo y mano no
    // recortan el vestido (brazo por detrás de la espalda).
    umbralDetras: 0.25,
    // Protección de los tirantes: el tramo del BRAZO (hombro → codo) no
    // recorta la zona de cada tirante (sí lo hacen el antebrazo y la mano:
    // una mano sobre el hombro sí tapa el tirante).
    tirantes: Object.freeze({
      // Ancho del tirante en la foto (× ancho de axilas) y margen del radio
      // protegido; transición suave hasta `bordeProteccion` × radio.
      anchoRelativo: 0.075,
      margen: 1.25,
      bordeProteccion: 1.4,
    }),
    // Resolución de la malla de cada tramo (a lo largo × a lo ancho).
    malla: Object.freeze({ largo: 10, ancho: 6 }),
  }),

  sombreado: Object.freeze({
    activo: true,
    // Oscurecimiento suave de los costados (cuerpo redondo): factor = 1 −
    // intensidad × (distancia al centro / semiancho)^exponente.
    intensidad: 0.18,
    exponente: 4,
  }),
});
