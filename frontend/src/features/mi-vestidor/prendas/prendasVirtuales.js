// PRENDAS concretas de MI VESTIDOR (etapa E1: núcleo).
//
// Una prenda es un dato: qué producto y color representa, de qué TIPO es
// (tipos/registroTipos.js) y dónde están su foto, su frente y sus anclajes.
// Todo lo que depende de la forma de la prenda pertenece al tipo.
//
// Hoy las prendas son locales (archivos en public/mi-vestidor/prendas). En
// etapas futuras se sumarán las preparadas desde el panel, sin cambiar
// este formato; las locales seguirán teniendo prioridad.

import { obtenerTipoPrenda } from "../tipos/registroTipos.js";

// Base del sitio según Vite ('/' por defecto). En Node (pruebas) no existe
// import.meta.env, por eso el respaldo (igual que configMediapipe.js).
const BASE = import.meta.env?.BASE_URL ?? "/";

const RUTA_PRENDAS = `${BASE}mi-vestidor/prendas`;

const esTextoNoVacio = (valor) => typeof valor === "string" && valor.trim() !== "";

/**
 * Crea una prenda virtual validada e inmutable. Lanza Error si un dato
 * obligatorio falta o si el tipo no está registrado.
 * Campos: id, nombre, tipo, idProducto, color, imagen, imagenFrente
 * (opcional), anclajes, origen ("local" por defecto).
 */
export function crearPrendaVirtual(datos) {
  const { id, nombre, tipo, idProducto, color, imagen, imagenFrente = null, anclajes, origen = "local" } = datos ?? {};
  if (!esTextoNoVacio(id)) throw new Error("La prenda virtual necesita un id.");
  if (!obtenerTipoPrenda(tipo)) throw new Error(`Prenda «${id}»: tipo de prenda no registrado (${tipo}).`);
  if (!Number.isInteger(idProducto) || idProducto <= 0) throw new Error(`Prenda «${id}»: idProducto no válido.`);
  for (const [campo, valor] of [["nombre", nombre], ["color", color], ["imagen", imagen], ["anclajes", anclajes]]) {
    if (!esTextoNoVacio(valor)) throw new Error(`Prenda «${id}»: falta «${campo}».`);
  }
  if (imagenFrente !== null && !esTextoNoVacio(imagenFrente)) throw new Error(`Prenda «${id}»: «imagenFrente» no válida.`);
  return Object.freeze({ id, nombre, tipo, idProducto, color, imagen, imagenFrente, anclajes, origen });
}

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
  crearPrendaVirtual({
    id: "camiseta-negra-clemont",
    nombre: "Camiseta Negra Clemont",
    tipo: "camiseta",
    idProducto: 49,
    color: "Negro",
    imagen: `${RUTA_PRENDAS}/camiseta-negra-clemont.webp`,
    imagenFrente: `${RUTA_PRENDAS}/camiseta-negra-clemont-frente.webp`,
    anclajes: `${RUTA_PRENDAS}/anclajes-camiseta-negra-clemont.json`,
  }),
  // Variante rosada del MISMO producto (id_producto 49, id_variante 215,
  // talla M). Se distingue de la negra solo por el color.
  // Su «imagen» es la foto frontal NEUTRAL de la prenda
  // (camiseta-rosada-clemont.webp, 1482×1061, sin silueta de maniquí), sobre
  // la que se midieron los anclajes; la foto de producto «clemontrosado .webp»
  // es otra toma (otra proporción y silueta) y no se usa en MI VESTIDOR.
  crearPrendaVirtual({
    id: "camiseta-rosada-clemont",
    nombre: "Camiseta Rosada Clemont",
    tipo: "camiseta",
    idProducto: 49,
    color: "Rosado",
    imagen: `${RUTA_PRENDAS}/camiseta-rosada-clemont.webp`,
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
 * Devuelve siempre el mismo objeto para la misma prenda (useCamiseta
 * depende de esa identidad para no recrear la capa).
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
