// Configuración de la camiseta virtual de MI VESTIDOR (etapa 4).
//
// Solo datos: el recurso piloto y los factores de calibración. La lógica
// está en anclajesCamiseta.js, brazosCamiseta.js y mallaCamiseta.js.
// Todos los factores son valores INICIALES: se ajustan durante la
// calibración en el dispositivo de referencia (Windows + webcam + Chrome).

// Base del sitio según Vite ('/' por defecto). En Node (pruebas) no existe
// import.meta.env, por eso el respaldo (igual que configMediapipe.js).
const BASE = import.meta.env?.BASE_URL ?? "/";

const RUTA_PRENDAS = `${BASE}mi-vestidor/prendas`;

// Cada prenda tiene dos imágenes con las mismas dimensiones:
// - imagen: la foto ORIGINAL sobre la que se midieron los anclajes («recurso»
//   del JSON; nunca se modifica). Respaldo si falta imagenFrente.
// - imagenFrente: la que se dibuja sobre el cuerpo. Es la misma foto con la
//   tela TRASERA (interior del cuello trasero y bajo trasero) transparente,
//   generada desde el bloque «frente» del JSON de anclajes con
//   scripts/mi-vestidor/generar-frente-prendas.py.
//
// Prendas con representación virtual. Se identifican por el id_producto
// REAL que entrega GET /api/productos (no por el nombre: hay nombres
// repetidos en el catálogo) y por el nombre exacto del color en la tabla
// `color`. El id_variante NO se usa como identificador del producto.
export const PRENDAS_VIRTUALES = Object.freeze([
  Object.freeze({
    id: "camiseta-negra-clemont",
    nombre: "Camiseta Negra Clemont",
    idProducto: 49,
    color: "Negro",
    imagen: `${RUTA_PRENDAS}/camiseta-negra-clemont.webp`,
    imagenFrente: `${RUTA_PRENDAS}/camiseta-negra-clemont-frente.webp`,
    anclajes: `${RUTA_PRENDAS}/anclajes-camiseta-negra-clemont.json`,
  }),
  // Variante rosada del MISMO producto (id_producto 49, id_variante 215,
  // talla M). Se distingue de la negra solo por el color.
  // Su «imagen» es la foto FRONTAL de la prenda (clemontrosado-frente.webp,
  // 1309×1201), sobre la que se midieron los anclajes; la foto de producto
  // «clemontrosado .webp» es otra toma (otra proporción y silueta) y no se
  // usa en MI VESTIDOR.
  Object.freeze({
    id: "camiseta-rosada-clemont",
    nombre: "Camiseta Rosada Clemont",
    idProducto: 49,
    color: "Rosado",
    imagen: `${RUTA_PRENDAS}/clemontrosado-frente.webp`,
    imagenFrente: `${RUTA_PRENDAS}/camiseta-rosada-clemont-frente.webp`,
    anclajes: `${RUTA_PRENDAS}/anclajes-camiseta-rosada-clemont.json`,
  }),
]);

// Sin tildes, sin espacios sobrantes y en minúsculas: «Negro» = «negro ».
const normalizarTexto = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/**
 * Prenda virtual del producto y color mostrados, o null si no tiene
 * (en ese caso MI VESTIDOR informa que la prenda aún no tiene
 * representación virtual; nunca se muestra una camiseta equivocada).
 */
export function obtenerPrendaVirtual(producto, color) {
  const idProducto = Number(producto?.id_producto);
  if (!Number.isInteger(idProducto)) return null;
  const colorBuscado = normalizarTexto(color);
  if (!colorBuscado) return null;
  return (
    PRENDAS_VIRTUALES.find(
      (prenda) => prenda.idProducto === idProducto && normalizarTexto(prenda.color) === colorBuscado,
    ) ?? null
  );
}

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
    // Proporción vertical/horizontal máxima respecto a la de la imagen
    // (evita estirar el logo si la persona tiene otras proporciones).
    anisotropiaMax: 1.2,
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
