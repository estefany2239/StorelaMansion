// Registro de TIPOS de prenda de MI VESTIDOR (etapa E1: núcleo).
//
// Cada tipo vive en su carpeta (tipos/<tipo>/definicion.js) y se registra
// aquí. Hoy solo existe «camiseta» (CONSTITUTION 1.1: prototipo con una
// prenda). Añadir un tipo nuevo exige su propia malla y su propia
// validación: no basta con registrarlo.

import { TIPO_CAMISETA } from "./camiseta/definicion.js";

export const TIPOS_PRENDA = Object.freeze([TIPO_CAMISETA]);

/** Tipo de prenda por su id, o null si no está registrado. */
export const obtenerTipoPrenda = (id) => TIPOS_PRENDA.find((tipo) => tipo.id === id) ?? null;

/** Tipo de prenda que corresponde a un categoryId del catálogo, o null. */
export const obtenerTipoPorCategoria = (categoria) =>
  TIPOS_PRENDA.find((tipo) => tipo.categoriaCatalogo === categoria) ?? null;

/** Valor de una ruta (["cuerpo", "hombroIzquierdo"]) dentro del JSON de anclajes. */
export const leerRuta = (json, ruta) => ruta.reduce((nodo, clave) => (nodo == null ? undefined : nodo[clave]), json);

/**
 * Puntos de ajuste de un tipo leídos de su JSON de anclajes:
 * { [idPunto]: { x, y } }. Los de formato "altura" se devuelven en el
 * centro (x = 0,5). Lanza Error si falta alguno.
 */
export function leerPuntosAjuste(tipo, json) {
  const puntos = {};
  for (const definicion of tipo.puntos) {
    const valor = leerRuta(json, definicion.ruta);
    const punto = definicion.formato === "altura" ? { x: 0.5, y: valor } : { x: valor?.x, y: valor?.y };
    if (!Number.isFinite(punto.x) || !Number.isFinite(punto.y)) {
      throw new Error(`Falta el punto «${definicion.nombre}» (${definicion.ruta.join(".")}).`);
    }
    puntos[definicion.id] = punto;
  }
  return puntos;
}

/**
 * Inverso de leerPuntosAjuste: devuelve una COPIA de `base` (JSON de
 * anclajes) con los puntos escritos en sus rutas y en sus copias (la raíz
 * de cada manga = hombro y axila). Los de formato "altura" guardan solo y.
 * Lanza Error si falta algún punto.
 */
export function escribirPuntosAjuste(tipo, puntos, base = {}) {
  const json = structuredClone(base);
  const escribir = (ruta, valor) => {
    let nodo = json;
    for (const clave of ruta.slice(0, -1)) {
      if (nodo[clave] == null || typeof nodo[clave] !== "object") nodo[clave] = {};
      nodo = nodo[clave];
    }
    nodo[ruta[ruta.length - 1]] = valor;
  };
  for (const definicion of tipo.puntos) {
    const punto = puntos?.[definicion.id];
    if (!Number.isFinite(punto?.x) || !Number.isFinite(punto?.y)) {
      throw new Error(`Falta el punto «${definicion.nombre}».`);
    }
    const valor = definicion.formato === "altura" ? punto.y : { x: punto.x, y: punto.y };
    escribir(definicion.ruta, valor);
    for (const copia of definicion.copias) escribir(copia, { x: punto.x, y: punto.y });
  }
  return json;
}
