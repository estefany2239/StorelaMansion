// Tipo de prenda «camiseta» de MI VESTIDOR (etapa E1: núcleo).
//
// Un TIPO describe cómo es una clase de prenda: en qué categoría del
// catálogo aparece, qué formato de anclajes usa, cuáles son sus puntos de
// ajuste y cómo se valida. Una PRENDA concreta (prendas/prendasVirtuales.js)
// solo aporta sus datos: producto, color, imágenes y archivo de anclajes.
//
// Solo datos y referencias a la lógica existente. La malla, el ajuste de
// hombros, caderas y abdomen siguen en utils/mallaCamiseta.js y
// utils/configCamiseta.js, sin cambios.
//
// Este módulo no importa configCamiseta.js (evita una importación circular:
// configCamiseta.js reexporta las prendas, que dependen de los tipos).

import { normalizarAnclajes, VERSION_ANCLAJES } from "../../utils/anclajesCamiseta.js";

// Puntos de ajuste de la camiseta sobre la foto frontal, en el MISMO
// formato de anclajes v1 que usan hoy las camisetas negra y rosada.
// - ruta: dónde está el punto dentro del JSON de anclajes.
// - pareja: punto simétrico del otro lado (lados de la IMAGEN).
// - movimiento: "libre" o "vertical" (los puntos centrales quedan en x = 0,5).
// - formato: "punto" ({ x, y } en el JSON) o "altura" (solo el número y:
//   así guarda el formato v1 los límites superior e inferior del cuerpo).
// - guia: dónde colocarlo, en palabras sencillas (editor, etapa E3).
// - copias: otros campos del JSON que deben valer lo mismo (la raíz de cada
//   manga comparte la costura con el hombro y la axila del cuerpo).
// Indicación para la persona que coloca el punto en el editor (etapa E3).
const GUIAS = Object.freeze({
  limiteSuperior: "En el punto más alto del cuello, en el centro de la prenda.",
  cuelloCentro: "En el borde delantero del cuello, justo en el centro, donde termina el escote.",
  hombroIzquierdo: "En la costura del hombro: la esquina de arriba donde el cuerpo se une con la manga.",
  hombroDerecho: "En la costura del hombro: la esquina de arriba donde el cuerpo se une con la manga.",
  axilaIzquierda: "En la esquina interior donde la parte de abajo de la manga se une con el costado.",
  axilaDerecha: "En la esquina interior donde la parte de abajo de la manga se une con el costado.",
  punoIzquierdoSuperior: "En la esquina exterior y superior del borde de la manga.",
  punoIzquierdoInferior: "En la esquina inferior del borde de la manga, la más cercana al cuerpo.",
  punoDerechoSuperior: "En la esquina exterior y superior del borde de la manga.",
  punoDerechoInferior: "En la esquina inferior del borde de la manga, la más cercana al cuerpo.",
  dobladilloIzquierdo: "En la esquina donde el costado se une con el bajo de la camiseta.",
  dobladilloDerecho: "En la esquina donde el costado se une con el bajo de la camiseta.",
  limiteInferior: "En el punto más bajo del bajo de la camiseta.",
});

const punto = (id, grupo, nombre, ruta, opciones = {}) =>
  Object.freeze({
    id,
    grupo,
    nombre,
    ruta: Object.freeze(ruta),
    pareja: opciones.pareja ?? null,
    movimiento: opciones.movimiento ?? "libre",
    formato: opciones.formato ?? "punto",
    copias: Object.freeze((opciones.copias ?? []).map((copia) => Object.freeze(copia))),
    guia: GUIAS[id],
  });

export const GRUPOS_PUNTOS_CAMISETA = Object.freeze(["Cuello", "Hombros", "Axilas", "Mangas", "Borde inferior"]);

export const PUNTOS_CAMISETA = Object.freeze([
  punto("limiteSuperior", "Cuello", "Borde superior del cuello", ["cuerpo", "limiteSuperior"], { movimiento: "vertical", formato: "altura" }),
  punto("cuelloCentro", "Cuello", "Centro del cuello", ["cuerpo", "cuelloCentro"], { movimiento: "vertical" }),
  punto("hombroIzquierdo", "Hombros", "Hombro izquierdo", ["cuerpo", "hombroIzquierdo"], {
    pareja: "hombroDerecho",
    copias: [["mangas", "izquierda", "raizSuperior"]],
  }),
  punto("hombroDerecho", "Hombros", "Hombro derecho", ["cuerpo", "hombroDerecho"], {
    pareja: "hombroIzquierdo",
    copias: [["mangas", "derecha", "raizSuperior"]],
  }),
  punto("axilaIzquierda", "Axilas", "Axila izquierda", ["cuerpo", "axilaIzquierda"], {
    pareja: "axilaDerecha",
    copias: [["mangas", "izquierda", "raizInferior"]],
  }),
  punto("axilaDerecha", "Axilas", "Axila derecha", ["cuerpo", "axilaDerecha"], {
    pareja: "axilaIzquierda",
    copias: [["mangas", "derecha", "raizInferior"]],
  }),
  punto("punoIzquierdoSuperior", "Mangas", "Puño izquierdo, arriba", ["mangas", "izquierda", "puntaSuperior"], { pareja: "punoDerechoSuperior" }),
  punto("punoIzquierdoInferior", "Mangas", "Puño izquierdo, abajo", ["mangas", "izquierda", "puntaInferior"], { pareja: "punoDerechoInferior" }),
  punto("punoDerechoSuperior", "Mangas", "Puño derecho, arriba", ["mangas", "derecha", "puntaSuperior"], { pareja: "punoIzquierdoSuperior" }),
  punto("punoDerechoInferior", "Mangas", "Puño derecho, abajo", ["mangas", "derecha", "puntaInferior"], { pareja: "punoIzquierdoInferior" }),
  punto("dobladilloIzquierdo", "Borde inferior", "Esquina inferior izquierda", ["cuerpo", "dobladilloIzquierdo"], { pareja: "dobladilloDerecho" }),
  punto("dobladilloDerecho", "Borde inferior", "Esquina inferior derecha", ["cuerpo", "dobladilloDerecho"], { pareja: "dobladilloIzquierdo" }),
  punto("limiteInferior", "Borde inferior", "Centro del bajo", ["cuerpo", "limiteInferior"], { movimiento: "vertical", formato: "altura" }),
]);

// Curvas del frente (bloque «frente» del JSON): separan la tela delantera
// de la trasera para generar la imagen con transparencia.
export const CURVAS_FRENTE_CAMISETA = Object.freeze([
  Object.freeze({ id: "cuello", nombre: "Curva del cuello", ruta: Object.freeze(["frente", "cuello"]) }),
  Object.freeze({ id: "bajo", nombre: "Curva del bajo", ruta: Object.freeze(["frente", "bajo"]) }),
]);

export const TIPO_CAMISETA = Object.freeze({
  id: "camiseta",
  nombre: "Camiseta",
  // categoryId del catálogo (useCatalogo.js) en el que se ofrece el probador.
  categoriaCatalogo: "camisetas",
  versionAnclajes: VERSION_ANCLAJES,
  // Valida y normaliza el JSON de anclajes (lanza ErrorAnclajes si no es válido).
  normalizarAnclajes,
  grupos: GRUPOS_PUNTOS_CAMISETA,
  puntos: PUNTOS_CAMISETA,
  curvasFrente: CURVAS_FRENTE_CAMISETA,
});
