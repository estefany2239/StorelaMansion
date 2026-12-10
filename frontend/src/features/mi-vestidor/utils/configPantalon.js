// Configuración del PANTALÓN JOGGER de MI VESTIDOR (Sudadera Clasicas,
// producto 237).
//
// Solo datos (la lógica está en anclajesPantalon.js, mallaPantalon.js y
// seguimientoPantalon.js). No parte de la configuración de ninguna otra
// prenda: el pantalón tiene geometría y seguimiento propios. Del buzo solo
// se TOMAN (sin modificarlos) los valores del seguidor de brazos, que el
// pantalón usa para la máscara de manos y para congelar escalas.
//
// Son valores INICIALES razonados con proporciones corporales relativas
// (nunca medidas físicas fijas) y con las fotos; NINGUNO está calibrado con
// una cámara real. Se calibran en desarrollo (render/capaPantalon.js).
//
// Notación (medidas del cuerpo, en px del cuadro de cámara):
//   S = distancia entre los puntos de los hombros (11–12) de MediaPipe.
//   L = largo del torso (centro de hombros → centro de caderas).
//   C = distancia entre los puntos de las caderas (23–24).

import { CONFIG_BUZO } from "./configBuzo.js";

export const CONFIG_PANTALON = Object.freeze({
  // Mismo criterio que las demás prendas: el lado izquierdo de la IMAGEN va
  // sobre el lado izquierdo de la PERSONA (la pernera izquierda de la foto
  // sigue a la pierna izquierda, puntos 23/25/27/29/31).
  invertirTexturaU: true,

  malla: Object.freeze({
    // Columnas a cada lado de la entrepierna (la pelvis tiene 2× columnas;
    // cada pernera, las de su lado, con vértices propios bajo la entrepierna
    // para que las piernas se separen sin estirar celdas entre ellas).
    columnasPorLado: 16,
    filasPelvis: 30,
    filasPiernas: 54,
    margenPx: 6, // px de la FOTO alrededor de la silueta
  }),

  cuerpo: Object.freeze({
    // Ancho VISIBLE del pantalón a la altura de la entrepierna (cadera) =
    // anchoCadera × C, limitado a [caderaMinS, caderaMaxS] × S (los puntos
    // de cadera de MediaPipe son articulaciones: la cadera visible es más
    // ancha; el límite con los hombros evita valores absurdos).
    anchoCadera: 1.55,
    caderaMinS: 0.8,
    caderaMaxS: 1.15,
    // Cintura (pretina): ancho visible = proporcionCintura × ancho visible
    // de cadera. La goma se estira sobre la cintura: su escala horizontal se
    // limita a [cinturaMin, cinturaMax] × la de la cadera.
    proporcionCintura: 0.9,
    cinturaMin: 1,
    cinturaMax: 1.6,
    // COLOCACIÓN DE LA PELVIS (calibración 2: la cintura manda).
    // - El borde superior de la cintura queda alturaCintura·L POR ENCIMA del
    //   centro de las caderas de MediaPipe: 0,15·L, bajo el ombligo
    //   (≈ 0,25–0,30·L). Con 0,36 quedaba por encima del ombligo.
    // - Del borde de la pretina a la entrepierna la escala vertical es
    //   escalaTiro × la horizontal (escorzo del tiro visto de frente): el
    //   tiro conserva la proporción de la foto y la ENTREPIERNA cae donde
    //   la prenda la pone (la de este jogger es profunda: tiro / pernera ≈
    //   0,63 en la foto frente a ≈ 0,4 de un jogger convencional).
    // - La entrepierna se mantiene entre entrepiernaMin·L y
    //   entrepiernaMax·L por debajo de las caderas. Si caería más abajo, se
    //   comprime el tiro hasta anisotropiaMin; si ni así basta, entonces (y
    //   solo entonces) sube la cintura. Si caería más arriba, se estira hasta
    //   anisotropiaMax manteniendo la cintura.
    // La pretina (goma) conserva siempre la proporción de la foto.
    alturaCintura: 0.15,
    escalaTiro: 0.9,
    entrepiernaMin: 0.25,
    entrepiernaMax: 0.5,
    anisotropiaMin: 0.75,
    anisotropiaMax: 1.3,
    // Variación máxima de las referencias del cuerpo (S, L, C) por cuadro.
    variacionEscalaMax: 0.12,
  }),

  // Envoltura cilíndrica: la foto es la prenda EN PLANO; sobre el cuerpo,
  // vista de frente, el centro conserva su escala y los costados se
  // comprimen (como un cilindro). Valor = ancho visible / ancho en plano
  // (1 = plano; 2/π ≈ 0,64 = cilindro perfecto). Así el estampado del
  // centro no se encoge y los paneles laterales se ven de lado.
  curvatura: Object.freeze({ pelvis: 0.78, piernas: 0.72 }),

  piernas: Object.freeze({
    // Rodilla de la FOTO (calibración 2): la foto no la marca, así que se
    // coloca en cada cuadro donde el ESTIRAMIENTO resulta UNIFORME en toda
    // la pernera (muslo y pierna con la misma escala): fracción del tramo
    // entrepierna → costura del puño = muslo del cuerpo / (muslo + pierna −
    // puño). Limitada a [rodillaMin, rodillaMax] para posturas extremas.
    rodillaMin: 0.25,
    rodillaMax: 0.7,
    // Sin rodillas o tobillos fiables, se estiman desde la cadera con estas
    // proporciones (× L), hacia abajo del eje de la pelvis, separadas
    // anguloReposo grados hacia fuera.
    proporcionMuslo: 0.9,
    proporcionPierna: 0.86,
    anguloReposo: 3,
    // Escala longitudinal de la pernera respecto a la horizontal: el
    // estampado se estira como mucho estiramientoMax (la foto tiene las
    // perneras más cortas que una pierna real). Si no basta, el bajo queda
    // por encima del tobillo (no se estira más la imagen).
    estiramientoMin: 0.6,
    estiramientoMax: 1.7,
    // Zona de la entrepierna (fracción del largo de la pernera en la foto):
    // de `arriba` por encima a `abajo` por debajo de la entrepierna, la tela
    // pasa gradualmente de seguir a la pelvis a seguir a cada pierna. Evita
    // deformaciones bruscas en la entrepierna al abrir las piernas.
    zonaEntrepierna: Object.freeze({ arriba: 0.03, abajo: 0.3 }),
    // Ancho (fracción del ancho de cadera de la foto) del paso de una
    // pernera a otra en la línea central, por encima de la entrepierna.
    transicionCentral: 0.04,
    // Rodilla redondeada (curva de Bézier) con este radio × semiancho
    // visible de la pernera en la rodilla: al flexionar no se pliega.
    radioRodilla: 1,
    // Límites: apertura del muslo respecto al eje de la pelvis y flexión
    // visible de la rodilla (grados).
    anguloMaxApertura: 75,
    anguloMaxRodilla: 130,
    // Bajo del puño: tobillo + bajoTalon × (talón − tobillo) (el puño cubre
    // el tobillo). Sin talón, el tobillo.
    bajoTalon: 0.35,
    // Respaldo con solo la punta del pie: el bajo queda en el segmento
    // rodilla → punta, a esta fracción.
    respaldoPunta: 0.9,
  }),

  // Seguimiento de cada pierna (seguimientoPantalon.js), independiente por
  // lado y por punto (rodilla, y «bajo» = tobillo/talón/punta).
  seguimiento: Object.freeze({
    umbralVisibilidad: 0.6,
    margenCuadro: 0.01, // fracción del cuadro
    // Plausibilidad (× L): distancia de la rodilla a su cadera y del bajo a
    // su rodilla; la rodilla no puede subir por encima de la cadera más de
    // rodillaSubidaMax·L (sí se admite levantar la rodilla).
    rodilla: Object.freeze({ distanciaMin: 0.45, distanciaMax: 1.5, subidaMax: 0.1 }),
    bajo: Object.freeze({ distanciaMin: 0.35, distanciaMax: 1.5 }),
    // Un punto que salta más de saltoMax·L en un cuadro se descarta (ruido);
    // si sigue ahí más de cuadrosRetencion cuadros, se acepta (movimiento real).
    saltoMax: 0.6,
    // Histéresis: cuadros seguidos fiables para usar un punto; cuadros que
    // se retiene el último al perderlo; paso gradual de su peso (ms).
    cuadrosConfirmacion: 4,
    cuadrosRetencion: 8,
    transicionMs: 250,
    // Suavizado (One Euro compartido, solo se importa; px del cuadro).
    suavizado: Object.freeze({ minCorte: 1.2, beta: 0.015, corteDerivada: 1.0 }),
  }),

  // Brazos: el seguidor del buzo, SIN modificarlo, con sus mismos valores.
  brazos: CONFIG_BUZO.brazos,

  // Con un brazo elevado, MediaPipe sube y junta los hombros (cambian S y
  // L): las referencias del cuerpo se congelan entre `inicio` y `pleno`
  // grados (brazo respecto al eje del torso).
  congelarEscalas: Object.freeze({ inicio: 55, pleno: 85 }),

  // Máscara de brazos y manos por delante del pantalón (la pieza del
  // vestido, mascaraBrazosVestido.js, usada SIN modificarla con estos
  // valores propios; el pantalón no tiene tirantes que proteger).
  mascara: Object.freeze({
    radios: Object.freeze({ brazo: 0.14, antebrazo: 0.105, mano: 0.12 }),
    borde: 0.35,
    prolongacionMano: 0.35,
    pesoManoEstimada: 0.8,
    visibilidadMano: 0.5,
    umbralDetras: 0.25,
    tirantes: Object.freeze({ anchoRelativo: 0, margen: 1, bordeProteccion: 1 }),
    malla: Object.freeze({ largo: 10, ancho: 6 }),
  }),

  sombreado: Object.freeze({
    activo: true,
    // Oscurecimiento suave hacia los costados de cada pernera y de la
    // pelvis: factor = 1 − intensidad × (distancia al centro / semiancho)^exponente.
    intensidad: 0.16,
    exponente: 3,
  }),

  // SILUETA de la persona (máscara de segmentación de MediaPipe Pose,
  // utils/siluetaPantalon.js). Con silueta, los anchos de cintura, cadera y
  // de cada pernera se MIDEN en el cuerpo (en vez de las proporciones fijas
  // de `cuerpo`) y la prenda se recorta fuera del cuerpo. Sin silueta, todo
  // funciona como antes. Valores iniciales: se calibran con cámara.
  silueta: Object.freeze({
    activa: true,
    umbral: 0.5, // confianza de la máscara para considerar «persona»
    hueco: 3, // px de hueco tolerado en la máscara al recorrerla
    alcance: 0.9, // × L: recorrido máximo hacia fuera
    // Brazos: cápsulas de radio radioBrazo·S que detienen la medición (con
    // los brazos pegados, la cadera termina donde empieza el brazo).
    radioBrazo: 0.11,
    visibilidadBrazo: 0.5,
    // Segunda altura de la cadera (× L bajo la línea de caderas): el volumen
    // máximo de caderas y glúteos suele estar más abajo que las articulaciones.
    nivelCaderaBaja: 0.2,
    // Holgura: la prenda, algo más ancha que la silueta (que ya incluye la
    // ropa de la persona), para cubrir sus bordes.
    holguraCintura: 1.03,
    holguraCadera: 1.06,
    holguraPierna: 1.08,
    // Cordura del ancho medido de la pelvis (× C, distancia entre caderas).
    caderaMinC: 1.1,
    caderaMaxC: 3.2,
    // Muestras de cada pernera (fracción del tramo entrepierna → costura del puño).
    muestrasPierna: Object.freeze([0.05, 0.18, 0.32, 0.46, 0.6, 0.74, 0.87, 1]),
    // Ancho de la pernera / ancho de la foto escalada: límites para que no se
    // deforme el estampado; en el puño, menos (el pie no es la pierna).
    factorMin: 0.75,
    factorMax: 1.7,
    factorMaxPuno: 1.3,
    // Desplazamiento máximo de la pernera hacia el centro medido (× ancho medido).
    desplazamientoMax: 0.3,
    // Estabilidad: variación por cuadro, retención y paso gradual del peso.
    variacionMax: 0.1,
    cuadrosRetencion: 10,
    transicionMs: 300,
    suavizado: Object.freeze({ minCorte: 0.6, beta: 0.003, corteDerivada: 1.0 }),
    // RECORTE: la prenda se borra fuera de la silueta dilatada margen·S
    // (evita tela flotando sobre el fondo, p. ej. entre las piernas).
    recorte: Object.freeze({ activo: true, margen: 0.06 }),
  }),
});
