// Tipo de prenda «vestido» de MI VESTIDOR: vestido de tirantes finos, sin
// mangas, ajustado y con falda recta (Vestido casual, producto 236).
//
// Igual que los demás tipos: solo datos y referencias. La lógica propia está
// en utils/anclajesVestido.js (validación), utils/mallaVestido.js (malla:
// tirantes, escote, sisas, cuerpo ajustado y falda), utils/
// seguimientoVestido.js (brazos, manos y rodillas), utils/
// mascaraBrazosVestido.js (brazos y manos por delante del vestido),
// utils/configVestido.js y render/capaVestido.js.
//
// No importa la configuración ni la malla (evita importaciones circulares:
// configCamiseta.js reexporta las prendas, que dependen de los tipos).
//
// Preparación: sin detección automática. Sus anclajes se midieron en la
// etapa K1 (silueta por umbral sobre el fondo blanco, escote y tirantes
// trazados y revisados en ampliaciones), uno por color.

import { normalizarAnclajesVestido, VERSION_ANCLAJES_VESTIDO } from "../../utils/anclajesVestido.js";

const GUIAS = Object.freeze({
  limiteSuperior: "En el punto más alto de los tirantes (pliegue del hombro).",
  tiranteIzquierdo: "En el centro del tirante, en su borde superior.",
  tiranteDerecho: "En el centro del tirante, en su borde superior.",
  cuelloCentro: "En el borde superior del ribete delantero del escote, en el centro.",
  axilaIzquierda: "En el punto más bajo de la sisa, donde empieza el costado.",
  axilaDerecha: "En el punto más bajo de la sisa, donde empieza el costado.",
  cinturaIzquierda: "En el punto más estrecho del costado.",
  cinturaDerecha: "En el punto más estrecho del costado.",
  aperturaMaximaIzquierda: "Donde el costado se abre más deprisa bajo la cintura (referencia de la cadera).",
  aperturaMaximaDerecha: "Donde el costado se abre más deprisa bajo la cintura (referencia de la cadera).",
  dobladilloIzquierdo: "En la esquina donde el costado se une con el bajo.",
  dobladilloDerecho: "En la esquina donde el costado se une con el bajo.",
  limiteInferior: "En el punto más bajo del bajo del vestido.",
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
    copias: Object.freeze([]),
    guia: GUIAS[id],
  });

export const GRUPOS_PUNTOS_VESTIDO = Object.freeze(["Tirantes", "Escote", "Axilas", "Cintura", "Cadera", "Borde inferior"]);

export const PUNTOS_VESTIDO = Object.freeze([
  punto("limiteSuperior", "Tirantes", "Borde superior de los tirantes", ["cuerpo", "limiteSuperior"], { movimiento: "vertical", formato: "altura" }),
  punto("tiranteIzquierdo", "Tirantes", "Tirante izquierdo", ["tirantes", "izquierdo", "superior"], { pareja: "tiranteDerecho" }),
  punto("tiranteDerecho", "Tirantes", "Tirante derecho", ["tirantes", "derecho", "superior"], { pareja: "tiranteIzquierdo" }),
  punto("cuelloCentro", "Escote", "Centro del escote", ["cuerpo", "cuelloCentro"], { movimiento: "vertical" }),
  punto("axilaIzquierda", "Axilas", "Axila izquierda", ["cuerpo", "axilaIzquierda"], { pareja: "axilaDerecha" }),
  punto("axilaDerecha", "Axilas", "Axila derecha", ["cuerpo", "axilaDerecha"], { pareja: "axilaIzquierda" }),
  punto("cinturaIzquierda", "Cintura", "Cintura izquierda", ["cuerpo", "cinturaIzquierda"], { pareja: "cinturaDerecha" }),
  punto("cinturaDerecha", "Cintura", "Cintura derecha", ["cuerpo", "cinturaDerecha"], { pareja: "cinturaIzquierda" }),
  punto("aperturaMaximaIzquierda", "Cadera", "Apertura máxima izquierda", ["cuerpo", "aperturaMaximaIzquierda"], { pareja: "aperturaMaximaDerecha" }),
  punto("aperturaMaximaDerecha", "Cadera", "Apertura máxima derecha", ["cuerpo", "aperturaMaximaDerecha"], { pareja: "aperturaMaximaIzquierda" }),
  punto("dobladilloIzquierdo", "Borde inferior", "Esquina inferior izquierda", ["cuerpo", "dobladilloIzquierdo"], { pareja: "dobladilloDerecho" }),
  punto("dobladilloDerecho", "Borde inferior", "Esquina inferior derecha", ["cuerpo", "dobladilloDerecho"], { pareja: "dobladilloIzquierdo" }),
  punto("limiteInferior", "Borde inferior", "Centro del bajo", ["cuerpo", "limiteInferior"], { movimiento: "vertical", formato: "altura" }),
]);

// Contornos exteriores (polilíneas, no puntos de ajuste). Sin mangas.
export const CONTORNOS_VESTIDO = Object.freeze([
  Object.freeze({ id: "sisaIzquierda", nombre: "Sisa izquierda", ruta: Object.freeze(["contornos", "sisaIzquierda"]) }),
  Object.freeze({ id: "sisaDerecha", nombre: "Sisa derecha", ruta: Object.freeze(["contornos", "sisaDerecha"]) }),
  Object.freeze({ id: "costadoIzquierdo", nombre: "Costado izquierdo", ruta: Object.freeze(["contornos", "costadoIzquierdo"]) }),
  Object.freeze({ id: "costadoDerecho", nombre: "Costado derecho", ruta: Object.freeze(["contornos", "costadoDerecho"]) }),
]);

export const CURVAS_FRENTE_VESTIDO = Object.freeze([
  Object.freeze({ id: "cuello", nombre: "Corte del escote y los tirantes", ruta: Object.freeze(["frente", "cuello"]) }),
  Object.freeze({ id: "bajo", nombre: "Borde inferior", ruta: Object.freeze(["frente", "bajo"]) }),
]);

export const TIPO_VESTIDO = Object.freeze({
  id: "vestido",
  nombre: "Vestido",
  // categoryId del catálogo (useCatalogo.js: «Vestidos» → "vestidos").
  categoriaCatalogo: "vestidos",
  versionAnclajes: VERSION_ANCLAJES_VESTIDO,
  normalizarAnclajes: normalizarAnclajesVestido,
  grupos: GRUPOS_PUNTOS_VESTIDO,
  puntos: PUNTOS_VESTIDO,
  // Sin mangas: lista vacía (los consumidores la recorren sin fallar).
  contornosManga: Object.freeze([]),
  contornos: CONTORNOS_VESTIDO,
  curvasFrente: CURVAS_FRENTE_VESTIDO,
  // Sin detección automática: el panel lo rechaza con motivo.
  preparacionAutomatica: false,
});
