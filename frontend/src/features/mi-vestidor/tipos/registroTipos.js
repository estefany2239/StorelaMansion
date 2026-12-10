// Registro de TIPOS de prenda de MI VESTIDOR (etapa E1: núcleo).
//
// Cada tipo vive en su carpeta (tipos/<tipo>/definicion.js) y se registra
// aquí. Añadir un tipo nuevo exige su propia malla, su propia validación y
// su capa de render (render/capaPrenda.js): no basta con registrarlo.
// - «camiseta»: manga corta (camisetas Clemont).
// - «buzo»: manga larga articulada en el codo (Buzo Estampado Coach).
// - «camiseta-clasica»: camiseta recta hasta la cadera, manga corta casi
//   triangular en bisagra (Camiseta Karl Lagerfeld Classic). Va DESPUÉS de
//   «camiseta»: la categoría «camisetas» sigue resolviéndose a «camiseta».
// - «vestido»: vestido de tirantes sin mangas, ajustado y con falda recta
//   (Vestido casual, producto 236). Categoría propia «vestidos».
// - «pantalon-jogger»: pantalón jogger con pelvis y dos perneras que siguen cada
//   pierna (Sudadera Clasicas, producto 237). Categoría «blusas» (así llega
//   «Sudaderas» del catálogo).

import { TIPO_CAMISETA } from "./camiseta/definicion.js";
import { TIPO_BUZO } from "./buzo/definicion.js";
import { TIPO_CAMISETA_CLASICA } from "./camiseta-clasica/definicion.js";
import { TIPO_VESTIDO } from "./vestido/definicion.js";
import { TIPO_PANTALON } from "./pantalon-jogger/definicion.js";

// El registro está en DOS listas (decisión de K2):
// - TIPOS_PRENDA: los tipos ORIGINALES (Clemont, Coach, Karl), en su orden.
//   Sus pruebas protegidas fijan exactamente esta lista: NO añadir tipos aquí.
// - TIPOS_PRENDA_ADICIONALES: los tipos añadidos después (K2: vestido;
//   después: pantalón), cubiertos por sus propias pruebas. Los tipos
//   futuros van aquí.
// - TODOS_LOS_TIPOS_PRENDA: el registro COMPLETO (originales primero). Es lo
//   que usan las búsquedas; para recorrer todos los tipos, usar esta lista,
//   NO TIPOS_PRENDA.
export const TIPOS_PRENDA = Object.freeze([TIPO_CAMISETA, TIPO_BUZO, TIPO_CAMISETA_CLASICA]);
export const TIPOS_PRENDA_ADICIONALES = Object.freeze([TIPO_VESTIDO, TIPO_PANTALON]);
export const TODOS_LOS_TIPOS_PRENDA = Object.freeze([...TIPOS_PRENDA, ...TIPOS_PRENDA_ADICIONALES]);

/** Tipo de prenda por su id, o null si no está registrado. */
export const obtenerTipoPrenda = (id) => TODOS_LOS_TIPOS_PRENDA.find((tipo) => tipo.id === id) ?? null;

/** Tipo de prenda que corresponde a un categoryId del catálogo, o null. */
export const obtenerTipoPorCategoria = (categoria) =>
  TODOS_LOS_TIPOS_PRENDA.find((tipo) => tipo.categoriaCatalogo === categoria) ?? null;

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
