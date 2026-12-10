import { CONFIG_CAMISETA } from "./configCamiseta.js";

// Configuración de la CAMISETA CLÁSICA de MI VESTIDOR (Camiseta Karl
// Lagerfeld Classic, producto 94): camiseta recta de manga corta, hasta la
// cadera, con la manga casi triangular (el bajo de la manga termina en la
// axila).
//
// Solo datos. Parte de una COPIA de la configuración de la camiseta (no la
// modifica: CONFIG_CAMISETA sigue congelada e intacta). Igual que en la
// camiseta y el buzo, son valores INICIALES: se calibran con la cámara.
// La lógica está en anclajesCamisetaClasica.js y mallaCamisetaClasica.js.

export const CONFIG_CAMISETA_CLASICA = Object.freeze({
  ...CONFIG_CAMISETA,

  cuerpo: Object.freeze({
    ...CONFIG_CAMISETA.cuerpo,
    // Largo (fracción del tramo hombros → caderas de MediaPipe) en el que
    // queda el bajo. Los puntos de cadera de MediaPipe son el CENTRO de la
    // articulación (más altos que la cadera visible): una camiseta clásica
    // termina bastante por debajo. Además, con este valor la prenda conserva
    // las proporciones de su foto (1152 px de hombro a bajo por 808 px de
    // hombros): con el 0,78 de la camiseta corta el logo se aplastaría ≈ 25 %.
    largoPrenda: 1.25,
    // Costura del hombro: algo más afuera de la articulación (igual que la
    // camiseta Clemont).
    ensancheHombro: 0.15,
    // Caderas. Los puntos de cadera son las ARTICULACIONES: el ancho visible
    // de la cadera es ≈ 1,7–1,8 veces su distancia. Como el bajo llega a la
    // cadera, su ancho debe seguirla (la camiseta corta, que termina en la
    // cintura, usa 1,3 y la mitad de influencia).
    anchoCadera: 1.9,
    influenciaCaderas: 0.9,
    // El logo Karl Lagerfeld ocupa el pecho: la prenda no puede ser más de
    // 1,1 veces «más alta» ni «más ancha» que su foto (Clemont: 1,2 y 1,6).
    // Con un torso corto o unos hombros anchos la camiseta queda más larga
    // (el bajo hasta ≈ 0,5 torsos bajo la articulación de la cadera) en vez
    // de aplastar el logo (con 1,6 llegaba a ×1,36; con 1,1, ≤ ×1,17 en los
    // cuerpos sintéticos de las pruebas).
    anisotropiaMax: 1.1,
    anisotropiaMin: 1.1,
    // Caderas anchas: como el bajo llega a la cadera (no a la cintura), la
    // amplitud extra empieza en las axilas (Clemont: un 25 % más abajo),
    // desde una relación caderas/hombros de 1,0 (Clemont: 1,1) y llega al
    // 60 % (Clemont: 40 %).
    limiteCaderasAmplias: 0.6,
    umbralCaderasAmplias: 1.0,
    inicioAmpliacionCaderas: 0,
  }),

  // Manga casi TRIANGULAR (malla propia, mallaCamisetaClasica.js).
  // Columnas a lo ancho: de la columna exterior (hombro → esquina exterior
  // del puño) a la de la axila (axila → esquina interior del puño, muy
  // corta). Filas a lo largo: una de solape dentro del cuerpo y `filas`
  // desde la costura de la sisa (t = 0) hasta el bajo de la manga (t = 1).
  manga: Object.freeze({
    columnas: 6,
    filas: 9,
    // La fila de solape se mete este tanto (fracción del largo de la sisa)
    // dentro del cuerpo, perpendicular a la costura: tapa la unión.
    solape: 0.03,
    // Unión fija con el cuerpo: solo la parte de la sisa desde el hombro
    // hasta S, a esta profundidad (fracción del ancho de hombros detectado)
    // por debajo de la articulación del hombro: la axila REAL. La foto, en
    // plano, tiene la axila a ≈ 0,7 × hombros; por debajo de S la sisa es un
    // borde libre (al levantar el brazo se ve el cuerpo, como en Clemont,
    // cuya axila queda a ≈ 0,5 × hombros).
    alturaUnion: 0.45,
    // S nunca sube de esta fracción de la sisa (hombros muy estrechos).
    fraccionUnionMin: 0.35,
    // Pivote del giro cuando el brazo se ACERCA al cuerpo: fracción de la
    // unión (0 = hombro, 1 = S). Al separarlo, el pivote es el hombro. Con
    // 0,75 y el brazo relajado (10°) el puño queda a 2–6 px del brazo (con
    // 0: 4–10 px); con 1 (en S) el giro necesario crece mucho y se recorta.
    pivoteHaciaDentro: 0.75,
    // Peso del giro a lo largo de la manga (fracción t de la sisa al bajo,
    // como Clemont): 0 en la unión y completo desde aquí. Más allá, la manga
    // se mueve como una pieza (sin estirarse).
    zonaFlexion: 0.5,
    // Brazo por encima de la cabeza. Hasta giroMezcla (grados de giro de la
    // manga; con el brazo a ≈ 145°) todo sigue igual. El giro restante se
    // aplica como rotación (sin el aplastamiento de la mezcla de posiciones
    // cerca de media vuelta), con la flexión en la primera fracción
    // zonaFlexionAlta de la manga: con 0,5 se formaba un codo hacia fuera a
    // 175–190°; con 0,15 la manga sube recta con el brazo (estiramiento
    // máximo ×6–8 solo junto al hombro, como Clemont a 90°: ×6,8).
    giroMezcla: 140,
    zonaFlexionAlta: 0.15,
    // Paso del recorte antipliegues (fracción del giro).
    pasoRecorte: 0.02,
    // En reposo la foto cuelga ligeramente separada del brazo: se conserva
    // (apariencia actual) y se desvanece en estos grados de movimiento; a
    // partir de ahí el centro del puño queda sobre la recta del brazo.
    transicionReposo: 25,
    // Seguridad: un triángulo está PLEGADO si se invierte o queda por debajo
    // de areaMinima de su área en reposo. La tela plegada no puede superar
    // pliegueMax del área de la manga; si la supera, el giro se reduce. Con
    // el brazo pegado al cuerpo el pliegue (bajo la axila) es de ≈ 1–2 %;
    // con 0 el giro hacia dentro se recortaba al 20–35 % y el puño quedaba
    // a 30–50 px del brazo (Clemont, sin límite, pliega el 5–13 %).
    areaMinima: 0.25,
    pliegueMax: 0.03,
  }),

  // Brazos: se usa el seguidor del buzo (codos, filtro propio y
  // extrapolación) con estos valores, COPIADOS de configBuzo.js para que un
  // ajuste futuro del buzo no cambie esta camiseta. Ángulos y escorzo, como
  // la camiseta.
  brazos: Object.freeze({
    ...CONFIG_CAMISETA.brazos,
    // Límite PROPIO de Karl (Clemont y Coach conservan el suyo, 110°): la
    // manga sigue al brazo hasta la vertical, por encima de la cabeza.
    anguloMax: 180,
    // Por debajo de este ángulo (codo pasado de la vertical, hacia la
    // cabeza) se lee como brazo levantado (+360°). Entre −15° y −120° el
    // brazo cruza por delante del cuerpo y se recorta a anguloMin, como antes.
    desenrolloDesde: -120,
    suavizado: Object.freeze({ minCorte: 0.8, beta: 0.2, corteDerivada: 8, zonaMuerta: 200, anchoReferencia: 640 }),
    extrapolacion: Object.freeze({ cuadros: 3, decaimiento: 0.7 }),
  }),
});
