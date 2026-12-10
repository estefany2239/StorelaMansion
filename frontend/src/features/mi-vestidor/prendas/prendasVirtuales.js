// PRENDAS concretas de MI VESTIDOR (etapa E1: núcleo).
//
// Una prenda es un dato: qué producto y color representa, de qué TIPO es
// (tipos/registroTipos.js) y dónde están su foto, su frente y sus anclajes.
// Todo lo que depende de la forma de la prenda pertenece al tipo.
//
// Hoy las prendas son locales (archivos en public/mi-vestidor/prendas). En
// etapas futuras se sumarán las preparadas desde el panel, sin cambiar
// este formato; las locales seguirán teniendo prioridad.
//
// Dos listas (como los tipos en registroTipos.js): PRENDAS_VIRTUALES conserva
// las 8 prendas originales (Clemont, Coach y Karl) y
// PRENDAS_VIRTUALES_ADICIONALES las de tipos adicionales (vestido y
// pantalón jogger). La búsqueda usa TODAS_LAS_PRENDAS_VIRTUALES.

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
  // Buzo Estampado Coach (id_producto 83, categoría «Buzos», unisex): tipo
  // «buzo» (manga larga). Una prenda por COLOR (las tallas la comparten);
  // el id_variante no se usa. Cada color tiene su propia foto, su frente y
  // sus anclajes, preparados con scripts/mi-vestidor/preparar-buzo-coach.py
  // desde la foto de estudio de ESE color.
  ...[
    ["negro", "Negro"],
    ["azul-oscuro", "Azul Oscuro"],
    ["blanco", "Blanco"],
  ].map(([clave, color]) =>
    crearPrendaVirtual({
      id: `buzo-${clave}-coach`,
      nombre: `Buzo Estampado Coach ${color}`,
      tipo: "buzo",
      idProducto: 83,
      color,
      imagen: `${RUTA_PRENDAS}/buzo-${clave}-coach.webp`,
      imagenFrente: `${RUTA_PRENDAS}/buzo-${clave}-coach-frente.webp`,
      anclajes: `${RUTA_PRENDAS}/anclajes-buzo-${clave}-coach.json`,
    }),
  ),
  // Camiseta Karl Lagerfeld Classic (id_producto 94, categoría «Camisetas»):
  // tipo «camiseta-clasica» (geometría propia). Una prenda por COLOR, cada
  // una con SU foto, su frente y sus anclajes (medidos sobre la foto de ese
  // color en la etapa K1); la geometría (tipo, malla y configuración) es
  // común. El color se compara con el nombre exacto de la tabla `color`.
  ...[
    ["negro", "Negro"],
    ["rojo", "Rojo"],
    ["amarillo", "Amarillo"],
  ].map(([clave, color]) =>
    crearPrendaVirtual({
      id: `camiseta-karl-${clave}`,
      nombre: `Camiseta Karl Lagerfeld Classic ${color}`,
      tipo: "camiseta-clasica",
      idProducto: 94,
      color,
      imagen: `${RUTA_PRENDAS}/camiseta-karl-${clave}.webp`,
      imagenFrente: `${RUTA_PRENDAS}/camiseta-karl-${clave}-frente.webp`,
      anclajes: `${RUTA_PRENDAS}/anclajes-camiseta-karl-${clave}.json`,
    }),
  ),
]);

// Vestido casual (id_producto 236, categoría «Vestidos»): tipo «vestido»
// (geometría, seguimiento, máscara y renderizador propios). Una prenda por
// COLOR, cada una con SU foto, su frente y sus anclajes (preparados en la
// etapa K1 sobre la foto de ese color; el Gris es otra toma). El color es el
// nombre exacto de la tabla `color` («Cafe», sin tilde).
//
// Pantalón jogger (id_producto 237 «Sudadera Clasicas», categoría
// «Sudaderas» → "blusas"): tipo «pantalon-jogger» (geometría y seguimiento de
// piernas propios). Una prenda por COLOR con SU imagen (copia WebP sin
// pérdida de la imagen preparada: mismos píxeles y transparencia) y sus
// anclajes. La imagen ya es solo el frente: sin imagenFrente.
export const PRENDAS_VIRTUALES_ADICIONALES = Object.freeze([
  ...[
    ["cafe", "Cafe"],
    ["negro", "Negro"],
    ["gris", "Gris"],
  ].map(([clave, color]) =>
    crearPrendaVirtual({
      id: `vestido-casual-${clave}`,
      nombre: `Vestido casual ${color}`,
      tipo: "vestido",
      idProducto: 236,
      color,
      imagen: `${RUTA_PRENDAS}/vestido-casual-${clave}.webp`,
      imagenFrente: `${RUTA_PRENDAS}/vestido-casual-${clave}-frente.webp`,
      anclajes: `${RUTA_PRENDAS}/anclajes-vestido-casual-${clave}.json`,
    }),
  ),
  ...[
    ["cafe", "Cafe"],
    ["gris", "Gris"],
    ["blanco", "Blanco"],
  ].map(([clave, color]) =>
    crearPrendaVirtual({
      id: `pantalon-jogger-${clave}`,
      nombre: `Pantalón jogger ${color}`,
      tipo: "pantalon-jogger",
      idProducto: 237,
      color,
      imagen: `${RUTA_PRENDAS}/pantalon-deportivo-${clave}.webp`,
      anclajes: `${RUTA_PRENDAS}/anclajes-pantalon-deportivo-${clave}.json`,
    }),
  ),
]);

/** Todas las prendas locales: las originales primero (prioridad intacta). */
export const TODAS_LAS_PRENDAS_VIRTUALES = Object.freeze([...PRENDAS_VIRTUALES, ...PRENDAS_VIRTUALES_ADICIONALES]);

// Sin tildes, sin espacios sobrantes y en minúsculas: «Negro» = «negro ».
const normalizarTexto = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

// Caché de las prendas del PANEL (etapa 3, excepción D1 de
// obtenerPrendaVirtual): una prenda por producto + id + versión, para
// devolver siempre el mismo objeto mientras la versión no cambie. Acotada:
// al llenarse se olvida la entrada más antigua.
const PRENDAS_PANEL = new Map();
const MAX_PRENDAS_PANEL = 200;

/**
 * Prenda virtual del producto y color mostrados, o null si no tiene
 * (en ese caso MI VESTIDOR informa que la prenda aún no tiene
 * representación virtual; nunca se muestra una camiseta equivocada).
 * Devuelve siempre el mismo objeto para la misma prenda (useCamiseta
 * depende de esa identidad para no recrear la capa).
 *
 * Orden: 1) las prendas LOCALES (PRENDAS_VIRTUALES, Clemont), que tienen
 * prioridad; 2) las preparadas desde el panel y aprobadas, que llegan en el
 * catálogo (useCatalogo: producto.prendas_virtuales y
 * variantes[].prenda_virtual, con { idPrendaVirtual, version, tipo, color,
 * imagen, anclajes }). Un dato incompleto o inválido del catálogo da null.
 */
export function obtenerPrendaVirtual(producto, color) {
  const idProducto = Number(producto?.id_producto);
  if (!Number.isInteger(idProducto)) return null;
  const colorBuscado = normalizarTexto(color);
  if (!colorBuscado) return null;
  const local = TODAS_LAS_PRENDAS_VIRTUALES.find(
    (prenda) => prenda.idProducto === idProducto && normalizarTexto(prenda.color) === colorBuscado,
  );
  if (local) return local;

  const candidatas = [
    ...(Array.isArray(producto?.prendas_virtuales) ? producto.prendas_virtuales : []),
    ...(Array.isArray(producto?.variantes) ? producto.variantes.map((variante) => variante?.prenda_virtual) : []),
    producto?.prenda_virtual,
  ];
  const datos = candidatas.find(
    (candidata) => candidata && typeof candidata === "object" && normalizarTexto(candidata.color) === colorBuscado,
  );
  if (!datos) return null;
  const idPrenda = Number(datos.idPrendaVirtual);
  const version = Number(datos.version);
  if (!Number.isInteger(idPrenda) || idPrenda <= 0 || !Number.isInteger(version) || version <= 0) return null;

  const clave = `${idProducto}:${idPrenda}:${version}`;
  const enCache = PRENDAS_PANEL.get(clave);
  // Solo se reutiliza si los datos son los mismos (un dato distinto con la
  // misma versión no debe ocultarse detrás de la caché).
  if (enCache && enCache.tipo === datos.tipo && enCache.imagen === datos.imagen && enCache.anclajes === datos.anclajes) {
    return enCache;
  }
  PRENDAS_PANEL.delete(clave);
  let prenda;
  try {
    prenda = crearPrendaVirtual({
      id: `panel-${idPrenda}`,
      nombre: [producto?.name, producto?.nombre].find(esTextoNoVacio) ?? `Prenda ${idPrenda}`,
      tipo: datos.tipo,
      idProducto,
      color: datos.color,
      imagen: datos.imagen,
      anclajes: datos.anclajes,
      origen: "panel",
    });
  } catch {
    return null;
  }
  if (PRENDAS_PANEL.size >= MAX_PRENDAS_PANEL) PRENDAS_PANEL.delete(PRENDAS_PANEL.keys().next().value);
  PRENDAS_PANEL.set(clave, prenda);
  return prenda;
}
