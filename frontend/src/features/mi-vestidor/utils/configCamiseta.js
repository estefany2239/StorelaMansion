// Configuración de la camiseta virtual de MI VESTIDOR (etapa 4).
//
// Solo datos: los factores de calibración de la camiseta. La lógica
// está en anclajesCamiseta.js, brazosCamiseta.js y mallaCamiseta.js.
// Todos los factores son valores INICIALES: se ajustan durante la
// calibración en el dispositivo de referencia (Windows + webcam + Chrome).

// Las prendas concretas (camisetas negra y rosada) viven en
// prendas/prendasVirtuales.js y su tipo en tipos/camiseta/definicion.js
// (etapa E1). Se reexportan aquí para no cambiar las importaciones
// existentes.
export { PRENDAS_VIRTUALES, obtenerPrendaVirtual } from "../prendas/prendasVirtuales.js";

// Forma del abdomen (etapa 2, paso 3). La elige la persona, de forma
// voluntaria y reversible; no es una medida ni una talla. Solo vive en
// memoria mientras MI VESTIDOR está abierto (no se guarda ni se envía).
// valor: escala progresiva 0 (recta) … 1 (curva) que usa la malla.
export const FORMAS_ABDOMEN = Object.freeze([
  Object.freeze({ id: "recta", etiqueta: "Recta", valor: 0 }),
  Object.freeze({ id: "ligeramente-curva", etiqueta: "Ligeramente curva", valor: 0.5 }),
  Object.freeze({ id: "curva", etiqueta: "Curva", valor: 1 }),
]);
export const FORMA_ABDOMEN_INICIAL = "recta";
/** Valor 0 … 1 de una forma; 0 (recta) si el id no existe. */
export const valorFormaAbdomen = (id) => FORMAS_ABDOMEN.find((forma) => forma.id === id)?.valor ?? 0;

export const CONFIG_CAMISETA = Object.freeze({
  // D3: la vista de cámara es un espejo (CSS scaleX(-1)). Con true, el lado
  // IZQUIERDO de la imagen de la prenda se coloca sobre el lado izquierdo de
  // la persona, así el espejo muestra el logo «Clemont» legible.
  invertirTexturaU: true,

  // Rejilla del cuerpo (etapa C1: más densa para que la envoltura y el
  // sombreado sean suaves): 16 columnas × 17 filas (17 × 18 = 306 vértices).
  // Las filas se reparten por tramos para que una fila caiga exactamente
  // sobre la línea de hombros y otra sobre la de axilas. La densidad es
  // configurable (la anterior era 8 columnas y 2 + 3 + 5 filas).
  cuerpo: Object.freeze({
    columnas: 16,
    filasCuello: 3, // borde superior del cuello → línea de hombros
    filasHombroAxila: 6, // hombros → axilas
    filasAxilaFondo: 8, // axilas → borde inferior

    // Ancho de la prenda en los hombros = anchoHombros × (1 + 2 × ensanche):
    // los landmarks son centros de articulación y la costura queda afuera.
    ensancheHombro: 0.15,
    // Crop top: el dobladillo queda en esta fracción del tramo
    // hombros → caderas (cintura), no por debajo de las caderas.
    largoPrenda: 0.78,
    // Las caderas influyen en el ancho de la parte baja (0 = nada, 1 = todo),
    // con la escala de caderas limitada a ±limiteCaderas de la de hombros.
    anchoCadera: 1.3,
    influenciaCaderas: 0.5,
    limiteCaderas: 0.15,
    // Caderas anchas (etapa 2, paso 2). r = escala de caderas sin límite /
    // escala de hombros. Si r supera umbralCaderasAmplias, el límite SUPERIOR
    // crece en línea recta desde limiteCaderas hasta limiteCaderasAmplias,
    // que se alcanza en r = relacionCaderasPlena. El límite inferior sigue
    // en limiteCaderas. La amplitud extra solo se aplica bajo las axilas,
    // desde inicioAmpliacionCaderas del tramo axilas → dobladillo (0 = desde
    // las axilas), para no tocar pecho, mangas, escote ni hombros.
    limiteCaderasAmplias: 0.4,
    umbralCaderasAmplias: 1.1,
    relacionCaderasPlena: 1.5,
    inicioAmpliacionCaderas: 0.25,
    // Proporción vertical/horizontal máxima respecto a la de la imagen
    // (evita estirar el logo si la persona tiene otras proporciones):
    // la prenda no puede ser más de 1,2 veces «más alta» que la imagen.
    anisotropiaMax: 1.2,
    // Compresión vertical máxima (kV ≥ kH / anisotropiaMin). Separada de la
    // anterior para que unos hombros anchos no alarguen la camiseta: con
    // 1,2 el largo quedaba atado al ancho desde hombros/torso ≈ 0,85 (la
    // prenda bajaba al 92–95 % del torso); con 1,6 el largo sigue al torso
    // hasta hombros/torso ≈ 1,13 y solo protege casos extremos.
    anisotropiaMin: 1.6,
    // Cambio máximo de escala entre cuadros seguidos (±8 %).
    variacionEscalaMax: 0.08,
    // Desplazamiento vertical de toda la prenda (fracción del largo del torso,
    // positivo = hacia abajo). Ajusta la altura del cuello en el dispositivo
    // de referencia si los hombros detectados quedan altos o bajos.
    desplazamientoVertical: 0,
    // Elevación de la esquina del hombro (fracción del ancho de hombros entre
    // articulaciones). Los puntos de MediaPipe son el centro de la
    // articulación y la parte alta del hombro sobresalía del contorno.
    // Solo afecta a la zona de la costura del hombro: desaparece hacia el
    // cuello (elevacionDesdeCentro, fracción de la distancia centro→costura)
    // y hacia la axila. Calibración razonable: 0,05–0,12.
    elevacionHombro: 0.08,
    elevacionDesdeCentro: 0.35,
  }),

  // Forma del abdomen (etapa 2, paso 3). Con valor a (0 … 1, FORMAS_ABDOMEN):
  // - Ensanche: a · ensancheMax · (ancho en hombros) en el tramo axilas →
  //   dobladillo, con perfil redondeado: nulo hasta `inicio`, máximo en
  //   `pico` y restoBajo del máximo en el dobladillo (no se abre como una
  //   falda). Escote, hombros, pecho, mangas y axilas no cambian.
  // - Tope: el ancho de una fila (caderas + abdomen) no supera
  //   (1 + ensancheTotalMax) veces el de hombros; si las caderas ya lo
  //   superan, el abdomen no añade nada (nunca reduce lo de las caderas).
  // - Elevación del bajo: el centro del bajo sube a · elevacionBajo del largo
  //   de la prenda (la tela delantera se recoge sobre el abdomen); se
  //   desvanece hacia las costuras y por encima de inicioElevacion.
  // - pasoTransicion: cambio máximo del valor por cuadro (≈ 0,2 s a 30 FPS
  //   de recta a curva) para que el cambio de opción no salte.
  abdomen: Object.freeze({
    ensancheMax: 0.1,
    inicio: 0.15,
    pico: 0.7,
    restoBajo: 0.6,
    ensancheTotalMax: 0.25,
    elevacionBajo: 0.025,
    inicioElevacion: 0.5,
    pasoTransicion: 0.15,
  }),

  // Cada manga: 4 columnas × 4 filas (5 × 5 = 25 vértices). Las columnas
  // van a lo ancho de la manga: 4 dan un sombreado cilíndrico suave.
  manga: Object.freeze({
    columnas: 4,
    filas: 4,
    // La raíz se extiende este tanto hacia dentro del cuerpo para tapar la
    // unión (fracción del largo de la manga).
    solape: 0.04,
    // Fracción del largo en la que la manga completa su giro (la flexión se
    // concentra cerca de la axila, como la tela).
    zonaFlexion: 0.5,
  }),

  // Volumen 2,5D del torso (etapa C1). Cada fila del cuerpo se apoya en una
  // sección del torso con el frente casi plano y los costados curvos: la
  // tela se comprime hacia las costuras laterales (escorzo) sin mover el
  // contorno calibrado (hombros, costuras y dobladillos quedan donde
  // estaban). No es una medida del cuerpo: es una forma neutra.
  volumen: Object.freeze({
    activo: true,
    // Inclinación de la superficie en la costura lateral (grados; 0 = plano).
    // Con 40° y planitudFrente 3 el centro se amplía ≈4 % en horizontal y la
    // tela junto a la costura se comprime hasta ≈0,80 (valores más altos
    // marcan más el volumen, pero comprimen la tela de forma más brusca).
    anguloBorde: 40,
    // Exponente del perfil: 1 = curva repartida; valores altos concentran la
    // curvatura en los costados y dejan el frente (logo) casi sin deformar.
    planitudFrente: 3,
    // La envoltura crece desde el borde superior del cuello (0) hasta esta
    // fracción del tramo hombros → axilas (1): un cambio gradual evita que
    // la zona de los hombros se quiebre (0 = completa ya en los hombros).
    transicion: 0.5,
    // Relieve torácico suave y NEUTRO (no es un busto ni una talla): una
    // elevación centrada a la altura del pecho que solo inclina las normales
    // (no mueve la tela en la imagen). Se desvanece hacia los costados.
    relieve: Object.freeze({
      profundidad: 0.1, // fracción del semiancho de la prenda en los hombros (0 = sin relieve)
      centro: 0.45, // posición en el tramo hombros (0) → dobladillo (1)
      ancho: 0.3, // anchura de la elevación en ese mismo tramo
    }),
  }),

  // Sombreado (etapa C1). Multiplica el color de la textura (nunca lo
  // reemplaza: estampados y logos se conservan) con una luz frontal neutra,
  // ligeramente desde arriba. Los factores se aplican sobre el color sRGB
  // (el que se ve). activo: false = colores exactos de la foto.
  sombreado: Object.freeze({
    activo: true,
    intensidad: 0.8, // 0 = sin sombreado, 1 = sombreado completo
    ambiente: 0.5, // luz que llega a todas partes (evita sombras duras)
    elevacionLuz: 20, // grados por encima de la cámara
    minimo: 0.72, // el tono nunca baja de este factor (sin sombras marcadas)
    maximo: 1.06, // ni sube de este (brillo suave)
    // Brillo aditivo en las zonas que miran hacia arriba (pecho alto, parte
    // alta de las mangas): da volumen también a las prendas oscuras, donde
    // multiplicar apenas se nota. Fracción del blanco (0 = sin brillo).
    brillo: 0.04,
    anguloManga: 50, // inclinación de la manga en sus bordes (sección cilíndrica)
  }),

  // Brazos (codos; las muñecas no se usan en la primera versión: D4).
  brazos: Object.freeze({
    umbralVisibilidad: 0.5, // mismo umbral general de puntosCorporales
    cuadrosRetencion: 6, // ≈ 200 ms a 30 FPS conservando el último codo
    anguloReposo: 18, // grados hacia fuera del eje del torso (brazo caído)
    anguloMin: -15, // hacia dentro
    anguloMax: 110, // brazo levantado
    saltoMax: 60, // grados en un cuadro: se descarta como error una vez
    transicionMs: 300, // paso suave codo ↔ reposo
    proporcionBrazo: 0.85, // largo del brazo superior / ancho de hombros
    escorzoMin: 0.6, // acortamiento mínimo de la manga
  }),
});
