// Tipo de prenda «camiseta-clasica» de MI VESTIDOR: camiseta recta de
// manga corta hasta la cadera, con la manga casi triangular (Camiseta Karl
// Lagerfeld Classic, producto 94).
//
// Igual que tipos/buzo/definicion.js: solo datos y referencias. La lógica
// propia está en utils/anclajesCamisetaClasica.js (validación),
// utils/mallaCamisetaClasica.js (malla con manga triangular en bisagra),
// utils/configCamisetaClasica.js y render/capaCamisetaClasica.js.
//
// No importa la configuración ni la malla (evita importaciones circulares:
// configCamiseta.js reexporta las prendas, que dependen de los tipos).
//
// Preparación: sin detección automática. Sus anclajes se midieron en la
// etapa K1 (silueta por umbral sobre el fondo blanco, costura de la sisa y
// cuello revisados en ampliaciones) y se revisaron visualmente.

import { normalizarAnclajesCamisetaClasica, VERSION_ANCLAJES_CAMISETA_CLASICA } from "../../utils/anclajesCamisetaClasica.js";

const GUIAS = Object.freeze({
  limiteSuperior: "En el punto más alto del cuello (borde de la banda trasera), en el centro.",
  cuelloCentro: "En el borde interior de la banda acanalada delantera, en el centro.",
  hombroIzquierdo: "En la esquina del hombro donde nace la costura de la sisa.",
  hombroDerecho: "En la esquina del hombro donde nace la costura de la sisa.",
  axilaIzquierda: "Donde el bajo de la manga se junta con el costado recto del cuerpo.",
  axilaDerecha: "Donde el bajo de la manga se junta con el costado recto del cuerpo.",
  punoIzquierdoSuperior: "En la esquina exterior de la manga (borde superior con el bajo).",
  punoIzquierdoInferior: "En el extremo interior del bajo de la manga, junto a la axila.",
  punoDerechoSuperior: "En la esquina exterior de la manga (borde superior con el bajo).",
  punoDerechoInferior: "En el extremo interior del bajo de la manga, junto a la axila.",
  dobladilloIzquierdo: "En la esquina redondeada donde el costado se une con el bajo.",
  dobladilloDerecho: "En la esquina redondeada donde el costado se une con el bajo.",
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

export const GRUPOS_PUNTOS_CAMISETA_CLASICA = Object.freeze(["Cuello", "Hombros", "Axilas", "Mangas", "Borde inferior"]);

// Mismos ids y rutas que la camiseta (formato de anclajes v1 común).
export const PUNTOS_CAMISETA_CLASICA = Object.freeze([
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
  punto("punoIzquierdoSuperior", "Mangas", "Manga izquierda, esquina exterior", ["mangas", "izquierda", "puntaSuperior"], { pareja: "punoDerechoSuperior" }),
  punto("punoIzquierdoInferior", "Mangas", "Manga izquierda, esquina interior", ["mangas", "izquierda", "puntaInferior"], { pareja: "punoDerechoInferior" }),
  punto("punoDerechoSuperior", "Mangas", "Manga derecha, esquina exterior", ["mangas", "derecha", "puntaSuperior"], { pareja: "punoIzquierdoSuperior" }),
  punto("punoDerechoInferior", "Mangas", "Manga derecha, esquina interior", ["mangas", "derecha", "puntaInferior"], { pareja: "punoIzquierdoInferior" }),
  punto("dobladilloIzquierdo", "Borde inferior", "Esquina inferior izquierda", ["cuerpo", "dobladilloIzquierdo"], { pareja: "dobladilloDerecho" }),
  punto("dobladilloDerecho", "Borde inferior", "Esquina inferior derecha", ["cuerpo", "dobladilloDerecho"], { pareja: "dobladilloIzquierdo" }),
  punto("limiteInferior", "Borde inferior", "Centro del bajo", ["cuerpo", "limiteInferior"], { movimiento: "vertical", formato: "altura" }),
]);

// Contornos de la manga (polilíneas, no puntos de ajuste).
export const CONTORNOS_MANGA_CAMISETA_CLASICA = Object.freeze([
  Object.freeze({ id: "exteriorIzquierda", nombre: "Borde superior, manga izquierda", ruta: Object.freeze(["mangas", "izquierda", "contornoExterior"]) }),
  Object.freeze({ id: "bajoIzquierda", nombre: "Bajo, manga izquierda", ruta: Object.freeze(["mangas", "izquierda", "contornoBajo"]) }),
  Object.freeze({ id: "exteriorDerecha", nombre: "Borde superior, manga derecha", ruta: Object.freeze(["mangas", "derecha", "contornoExterior"]) }),
  Object.freeze({ id: "bajoDerecha", nombre: "Bajo, manga derecha", ruta: Object.freeze(["mangas", "derecha", "contornoBajo"]) }),
]);

export const CURVAS_FRENTE_CAMISETA_CLASICA = Object.freeze([
  Object.freeze({ id: "cuello", nombre: "Curva del cuello", ruta: Object.freeze(["frente", "cuello"]) }),
  Object.freeze({ id: "bajo", nombre: "Borde inferior", ruta: Object.freeze(["frente", "bajo"]) }),
]);

export const TIPO_CAMISETA_CLASICA = Object.freeze({
  id: "camiseta-clasica",
  nombre: "Camiseta clásica",
  // categoryId del catálogo (useCatalogo.js: «Camisetas» → "camisetas"). La
  // categoría sigue asociada en primer lugar al tipo «camiseta»
  // (obtenerTipoPorCategoria devuelve el primero registrado): este tipo solo
  // lo usan las prendas que lo declaran.
  categoriaCatalogo: "camisetas",
  versionAnclajes: VERSION_ANCLAJES_CAMISETA_CLASICA,
  normalizarAnclajes: normalizarAnclajesCamisetaClasica,
  grupos: GRUPOS_PUNTOS_CAMISETA_CLASICA,
  puntos: PUNTOS_CAMISETA_CLASICA,
  contornosManga: CONTORNOS_MANGA_CAMISETA_CLASICA,
  curvasFrente: CURVAS_FRENTE_CAMISETA_CLASICA,
  // Sin detección automática: el panel lo rechaza con motivo.
  preparacionAutomatica: false,
});
