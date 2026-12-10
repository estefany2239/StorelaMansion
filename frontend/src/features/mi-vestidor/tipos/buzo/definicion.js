// Tipo de prenda «buzo» de MI VESTIDOR: buzo de manga larga, cuello
// redondo, hombros caídos y puños y cintura acanalados.
//
// Igual que tipos/camiseta/definicion.js: solo datos y referencias. La
// lógica propia del buzo está en utils/anclajesBuzo.js (validación),
// utils/mallaBuzo.js (malla con manga articulada en el codo),
// utils/brazosBuzo.js (codos y muñecas) y render/capaBuzo.js.
//
// No importa configBuzo.js ni la malla (evita importaciones circulares:
// configCamiseta.js reexporta las prendas, que dependen de los tipos).
//
// Preparación: el buzo NO tiene detección automática de puntos
// (procesado/proponerPuntos.js). Sus anclajes se preparan con
// scripts/mi-vestidor/preparar-buzo-coach.py y se revisan visualmente.

import { normalizarAnclajesBuzo, VERSION_ANCLAJES_BUZO } from "../../utils/anclajesBuzo.js";

const GUIAS = Object.freeze({
  limiteSuperior: "En el punto más alto del cuello, en el centro de la prenda.",
  cuelloCentro: "En el borde delantero del cuello (borde interior de la banda acanalada), en el centro.",
  hombroIzquierdo: "Donde la costura de la sisa toca el contorno del hombro (hombro caído).",
  hombroDerecho: "Donde la costura de la sisa toca el contorno del hombro (hombro caído).",
  axilaIzquierda: "Al final del tramo curvo de la costura de la sisa, donde la manga se junta con el costado.",
  axilaDerecha: "Al final del tramo curvo de la costura de la sisa, donde la manga se junta con el costado.",
  punoIzquierdoSuperior: "En la esquina exterior del borde inferior del puño.",
  punoIzquierdoInferior: "En la esquina interior del borde inferior del puño (la más cercana al cuerpo).",
  punoDerechoSuperior: "En la esquina exterior del borde inferior del puño.",
  punoDerechoInferior: "En la esquina interior del borde inferior del puño (la más cercana al cuerpo).",
  dobladilloIzquierdo: "En la esquina donde el costado se une con el borde inferior de la cintura acanalada.",
  dobladilloDerecho: "En la esquina donde el costado se une con el borde inferior de la cintura acanalada.",
  limiteInferior: "En el punto más bajo de la cintura acanalada.",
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

export const GRUPOS_PUNTOS_BUZO = Object.freeze(["Cuello", "Hombros", "Axilas", "Puños", "Cintura"]);

// Mismos ids y rutas que la camiseta (formato de anclajes v1 común); las
// guías describen el buzo. Los contornos de la manga (contornoExterior,
// contornoInterior) son polilíneas, no puntos de ajuste.
export const PUNTOS_BUZO = Object.freeze([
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
  punto("punoIzquierdoSuperior", "Puños", "Puño izquierdo, exterior", ["mangas", "izquierda", "puntaSuperior"], { pareja: "punoDerechoSuperior" }),
  punto("punoIzquierdoInferior", "Puños", "Puño izquierdo, interior", ["mangas", "izquierda", "puntaInferior"], { pareja: "punoDerechoInferior" }),
  punto("punoDerechoSuperior", "Puños", "Puño derecho, exterior", ["mangas", "derecha", "puntaSuperior"], { pareja: "punoIzquierdoSuperior" }),
  punto("punoDerechoInferior", "Puños", "Puño derecho, interior", ["mangas", "derecha", "puntaInferior"], { pareja: "punoIzquierdoInferior" }),
  punto("dobladilloIzquierdo", "Cintura", "Esquina inferior izquierda", ["cuerpo", "dobladilloIzquierdo"], { pareja: "dobladilloDerecho" }),
  punto("dobladilloDerecho", "Cintura", "Esquina inferior derecha", ["cuerpo", "dobladilloDerecho"], { pareja: "dobladilloIzquierdo" }),
  punto("limiteInferior", "Cintura", "Centro del borde inferior", ["cuerpo", "limiteInferior"], { movimiento: "vertical", formato: "altura" }),
]);

export const CONTORNOS_MANGA_BUZO = Object.freeze([
  Object.freeze({ id: "exteriorIzquierda", nombre: "Contorno exterior, manga izquierda", ruta: Object.freeze(["mangas", "izquierda", "contornoExterior"]) }),
  Object.freeze({ id: "interiorIzquierda", nombre: "Contorno interior, manga izquierda", ruta: Object.freeze(["mangas", "izquierda", "contornoInterior"]) }),
  Object.freeze({ id: "exteriorDerecha", nombre: "Contorno exterior, manga derecha", ruta: Object.freeze(["mangas", "derecha", "contornoExterior"]) }),
  Object.freeze({ id: "interiorDerecha", nombre: "Contorno interior, manga derecha", ruta: Object.freeze(["mangas", "derecha", "contornoInterior"]) }),
]);

export const CURVAS_FRENTE_BUZO = Object.freeze([
  Object.freeze({ id: "cuello", nombre: "Curva del cuello", ruta: Object.freeze(["frente", "cuello"]) }),
  Object.freeze({ id: "bajo", nombre: "Borde inferior de la cintura", ruta: Object.freeze(["frente", "bajo"]) }),
]);

export const TIPO_BUZO = Object.freeze({
  id: "buzo",
  nombre: "Buzo",
  // categoryId del catálogo (useCatalogo.js: «Buzos» → "busos").
  categoriaCatalogo: "busos",
  versionAnclajes: VERSION_ANCLAJES_BUZO,
  normalizarAnclajes: normalizarAnclajesBuzo,
  grupos: GRUPOS_PUNTOS_BUZO,
  puntos: PUNTOS_BUZO,
  contornosManga: CONTORNOS_MANGA_BUZO,
  curvasFrente: CURVAS_FRENTE_BUZO,
  // Sin detección automática: el panel lo rechaza con motivo
  // («tipo-sin-deteccion») en lugar de intentar prepararlo.
  preparacionAutomatica: false,
});
