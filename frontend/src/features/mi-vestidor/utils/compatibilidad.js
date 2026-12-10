// Compatibilidad de MI VESTIDOR (Espejo Mágico).
//
// Prototipo de la etapa 1 (CONSTITUTION 1.1, «una prenda»): solo las
// camisetas muestran la opción «Probar en MI VESTIDOR».
//
// El valor "camisetas" no es inventado: es el categoryId que produce
// useCatalogo.js (categoría de la API sin tildes y en minúsculas,
// traducida con ID_CATEGORIA). Desde la etapa E1 la categoría la declara
// el tipo de prenda (tipos/camiseta/definicion.js): una categoría es
// compatible si algún tipo registrado la usa.

import { obtenerTipoPorCategoria, obtenerTipoPrenda } from "../tipos/registroTipos.js";
import { TIPO_CAMISETA } from "../tipos/camiseta/definicion.js";
import { obtenerPrendaVirtual } from "../prendas/prendasVirtuales.js";

export const CATEGORIA_COMPATIBLE = TIPO_CAMISETA.categoriaCatalogo;

/** La CATEGORÍA del producto tiene un tipo de prenda registrado. No implica que el producto tenga prenda virtual. */
export const esCompatibleVestidor = (product) =>
  typeof product?.categoryId === "string" && obtenerTipoPorCategoria(product.categoryId) !== null;

// Disponibilidad real (etapa 2). Compatible ≠ disponible:
// - NO_COMPATIBLE: la categoría no tiene tipo de prenda; la tienda no
//   muestra nada de MI VESTIDOR.
// - SIN_REPRESENTACION: categoría compatible, pero este producto en ESTE
//   color no tiene una prenda virtual completa; no se puede abrir la cámara.
// - DISPONIBLE: hay prenda virtual del mismo producto, del mismo color y
//   con sus recursos declarados; se puede abrir la cámara.
export const ESTADO_VESTIDOR = Object.freeze({
  NO_COMPATIBLE: "no-compatible",
  SIN_REPRESENTACION: "sin-representacion",
  DISPONIBLE: "disponible",
});

const esTextoNoVacio = (valor) => typeof valor === "string" && valor.trim() !== "";

// Misma normalización de color que prendasVirtuales.js: «Rosado» = « rosado ».
const normalizarColor = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

/**
 * Comprueba que una prenda virtual sea utilizable para ESTE producto y
 * color: mismo id_producto, mismo color exacto (nunca otro color como
 * sustituto), tipo registrado que corresponde a la categoría del producto
 * y recursos declarados (imagen y anclajes; imagenFrente, si existe,
 * también válida). Devuelve false ante cualquier dato que falte.
 */
export function prendaVirtualCompleta(prenda, producto, color) {
  if (!prenda || typeof prenda !== "object") return false;
  const idProducto = Number(producto?.id_producto);
  if (!Number.isInteger(idProducto) || prenda.idProducto !== idProducto) return false;
  const colorBuscado = normalizarColor(color);
  if (!colorBuscado || normalizarColor(prenda.color) !== colorBuscado) return false;
  const tipo = obtenerTipoPrenda(prenda.tipo);
  if (!tipo || tipo.categoriaCatalogo !== producto?.categoryId) return false;
  if (!esTextoNoVacio(prenda.imagen) || !esTextoNoVacio(prenda.anclajes)) return false;
  if (prenda.imagenFrente != null && !esTextoNoVacio(prenda.imagenFrente)) return false;
  return true;
}

/**
 * Disponibilidad de MI VESTIDOR para un producto en el color elegido.
 * Usa la MISMA búsqueda que el probador (obtenerPrendaVirtual), así la
 * ficha y MI VESTIDOR nunca discrepan.
 *
 * @param producto variante del catálogo (categoryId, id_producto, color)
 * @param color    color elegido en la ficha
 * @param opciones { buscarPrenda } solo para pruebas
 * @returns { estado, compatible, disponible, prenda }
 */
export function disponibilidadVestidor(producto, color, { buscarPrenda = obtenerPrendaVirtual } = {}) {
  if (!esCompatibleVestidor(producto)) {
    return Object.freeze({ estado: ESTADO_VESTIDOR.NO_COMPATIBLE, compatible: false, disponible: false, prenda: null });
  }
  const prenda = buscarPrenda(producto, color);
  if (!prendaVirtualCompleta(prenda, producto, color)) {
    return Object.freeze({ estado: ESTADO_VESTIDOR.SIN_REPRESENTACION, compatible: true, disponible: false, prenda: null });
  }
  return Object.freeze({ estado: ESTADO_VESTIDOR.DISPONIBLE, compatible: true, disponible: true, prenda });
}
