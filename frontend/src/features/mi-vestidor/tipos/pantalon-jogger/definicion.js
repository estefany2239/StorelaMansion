// Tipo de prenda «pantalon-jogger» de MI VESTIDOR: pantalón jogger con pretina
// elástica, dos perneras y puños elásticos (Sudadera Clasicas, producto 237;
// prenda virtual «Pantalón jogger»).
//
// Igual que los demás tipos: solo datos y referencias. La lógica propia está
// en utils/anclajesPantalon.js (validación), utils/mallaPantalon.js (malla:
// pelvis + dos perneras con barrido por la pierna), utils/
// seguimientoPantalon.js (rodillas, tobillos, talones y puntas, por pierna),
// utils/configPantalon.js y render/capaPantalon.js.
//
// No importa la configuración ni la malla (evita importaciones circulares:
// configCamiseta.js reexporta las prendas, que dependen de los tipos).
//
// Preparación: sin detección automática. Sus anclajes se midieron sobre la
// silueta (alfa) de cada imagen preparada, uno por color.

import { normalizarAnclajesPantalon, VERSION_ANCLAJES_PANTALON } from "../../utils/anclajesPantalon.js";

const GUIAS = Object.freeze({
  limiteSuperior: "En el punto más alto de la pretina.",
  cinturaIzquierda: "En la esquina superior de la pretina.",
  cinturaDerecha: "En la esquina superior de la pretina.",
  pretinaIzquierda: "Donde termina la goma y se abre el costado.",
  pretinaDerecha: "Donde termina la goma y se abre el costado.",
  caderaIzquierda: "En el costado, a la altura de la entrepierna.",
  caderaDerecha: "En el costado, a la altura de la entrepierna.",
  entrepierna: "En el vértice donde se separan las perneras.",
  punoExteriorIzquierdo: "En la costura del puño, por fuera.",
  punoExteriorDerecho: "En la costura del puño, por fuera.",
  punoInteriorIzquierdo: "En la costura del puño, por dentro.",
  punoInteriorDerecho: "En la costura del puño, por dentro.",
  bajoExteriorIzquierdo: "En la esquina exterior del bajo.",
  bajoExteriorDerecho: "En la esquina exterior del bajo.",
  bajoInteriorIzquierdo: "En la esquina interior del bajo.",
  bajoInteriorDerecho: "En la esquina interior del bajo.",
  limiteInferior: "En el punto más bajo de los puños.",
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

export const GRUPOS_PUNTOS_PANTALON = Object.freeze(["Cintura", "Pretina", "Cadera", "Entrepierna", "Puños", "Borde inferior"]);

export const PUNTOS_PANTALON = Object.freeze([
  punto("limiteSuperior", "Cintura", "Borde superior de la pretina", ["cuerpo", "limiteSuperior"], { movimiento: "vertical", formato: "altura" }),
  punto("cinturaIzquierda", "Cintura", "Cintura izquierda", ["cuerpo", "cinturaIzquierda"], { pareja: "cinturaDerecha" }),
  punto("cinturaDerecha", "Cintura", "Cintura derecha", ["cuerpo", "cinturaDerecha"], { pareja: "cinturaIzquierda" }),
  punto("pretinaIzquierda", "Pretina", "Fin de la pretina izquierda", ["cuerpo", "pretinaIzquierda"], { pareja: "pretinaDerecha" }),
  punto("pretinaDerecha", "Pretina", "Fin de la pretina derecha", ["cuerpo", "pretinaDerecha"], { pareja: "pretinaIzquierda" }),
  punto("caderaIzquierda", "Cadera", "Cadera izquierda", ["cuerpo", "caderaIzquierda"], { pareja: "caderaDerecha" }),
  punto("caderaDerecha", "Cadera", "Cadera derecha", ["cuerpo", "caderaDerecha"], { pareja: "caderaIzquierda" }),
  punto("entrepierna", "Entrepierna", "Entrepierna", ["cuerpo", "entrepierna"], { movimiento: "vertical" }),
  punto("punoExteriorIzquierdo", "Puños", "Puño izquierdo (exterior)", ["piernas", "izquierda", "punoExterior"], { pareja: "punoExteriorDerecho" }),
  punto("punoExteriorDerecho", "Puños", "Puño derecho (exterior)", ["piernas", "derecha", "punoExterior"], { pareja: "punoExteriorIzquierdo" }),
  punto("punoInteriorIzquierdo", "Puños", "Puño izquierdo (interior)", ["piernas", "izquierda", "punoInterior"], { pareja: "punoInteriorDerecho" }),
  punto("punoInteriorDerecho", "Puños", "Puño derecho (interior)", ["piernas", "derecha", "punoInterior"], { pareja: "punoInteriorIzquierdo" }),
  punto("bajoExteriorIzquierdo", "Borde inferior", "Bajo izquierdo (exterior)", ["piernas", "izquierda", "bajoExterior"], { pareja: "bajoExteriorDerecho" }),
  punto("bajoExteriorDerecho", "Borde inferior", "Bajo derecho (exterior)", ["piernas", "derecha", "bajoExterior"], { pareja: "bajoExteriorIzquierdo" }),
  punto("bajoInteriorIzquierdo", "Borde inferior", "Bajo izquierdo (interior)", ["piernas", "izquierda", "bajoInterior"], { pareja: "bajoInteriorDerecho" }),
  punto("bajoInteriorDerecho", "Borde inferior", "Bajo derecho (interior)", ["piernas", "derecha", "bajoInterior"], { pareja: "bajoInteriorIzquierdo" }),
  punto("limiteInferior", "Borde inferior", "Punto más bajo", ["cuerpo", "limiteInferior"], { movimiento: "vertical", formato: "altura" }),
]);

// Contornos exteriores e interiores de las perneras (polilíneas, no puntos de ajuste).
export const CONTORNOS_PANTALON = Object.freeze([
  Object.freeze({ id: "exteriorIzquierdo", nombre: "Costado izquierdo", ruta: Object.freeze(["contornos", "exteriorIzquierdo"]) }),
  Object.freeze({ id: "interiorIzquierdo", nombre: "Entrepierna izquierda", ruta: Object.freeze(["contornos", "interiorIzquierdo"]) }),
  Object.freeze({ id: "exteriorDerecho", nombre: "Costado derecho", ruta: Object.freeze(["contornos", "exteriorDerecho"]) }),
  Object.freeze({ id: "interiorDerecho", nombre: "Entrepierna derecha", ruta: Object.freeze(["contornos", "interiorDerecho"]) }),
]);

export const TIPO_PANTALON = Object.freeze({
  id: "pantalon-jogger",
  nombre: "Pantalón jogger",
  // categoryId del catálogo: la categoría «Sudaderas» de la base de datos se
  // traduce a "blusas" en useCatalogo.js (ID_CATEGORIA). Se usa tal cual.
  categoriaCatalogo: "blusas",
  versionAnclajes: VERSION_ANCLAJES_PANTALON,
  normalizarAnclajes: normalizarAnclajesPantalon,
  grupos: GRUPOS_PUNTOS_PANTALON,
  puntos: PUNTOS_PANTALON,
  // Sin mangas: lista vacía (los consumidores la recorren sin fallar).
  contornosManga: Object.freeze([]),
  contornos: CONTORNOS_PANTALON,
  // La imagen ya es solo el frente (sin tela trasera visible): sin curvas.
  curvasFrente: Object.freeze([]),
  // Sin detección automática: el panel lo rechaza con motivo.
  preparacionAutomatica: false,
  // Pide a la detección la máscara de la persona (silueta): la malla mide
  // cintura, cadera y perneras en el cuerpo y la prenda se recorta fuera de
  // él (utils/siluetaPantalon.js, render/renderizadorPantalon.js). Los
  // demás tipos no la declaran y la detección no la calcula para ellos.
  segmentacion: true,
});
