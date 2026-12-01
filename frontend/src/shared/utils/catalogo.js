import { urlImagen } from './imagenes'

// =========================================================
// CATÁLOGO PÚBLICO - FILTRADO Y VARIANTES
// =========================================================
// Funciones puras del catálogo público. Antes vivían en
// src/data/productsData.js junto con los datos de ejemplo
// (menProducts/allProducts), ya eliminados: el catálogo real
// siempre llega desde el backend (useCatalogo) y todos los
// llamadores lo pasan explícitamente.
//
// El catálogo puede llegar de dos formas:
// - Agrupado por producto (useCatalogo): cada producto trae `variantes`.
// - Plano (una fila por variante): se agrupa por `grupoId` al consultar.
// Los helpers aceptan ambas para no romper llamadas antiguas.

const normalizarNombreColor = (color) =>
  String(color || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

// Mantiene el formato público de galería incluso con respuestas antiguas que
// solo contienen `imagen`. La primera foto es siempre la imagen principal.
export const normalizarImagenesProducto = (producto) => {
  const imagen = String(producto?.imagen || "").trim();
  const fuente = Array.isArray(producto?.imagenes) && producto.imagenes.length
    ? producto.imagenes
    : (imagen ? [imagen] : []);
  const imagenes = [...new Set(fuente
    .filter((foto) => typeof foto === "string")
    .map((foto) => foto.trim())
    .filter(Boolean))].slice(0, 6);
  const galeria = imagenes.length ? imagenes : (imagen ? [imagen] : []);
  return { imagen: galeria[0] || "", imagenes: galeria };
};

export const obtenerFotosDeColor = (producto, color, opcionesImagen = {}) => {
  const resolverFotos = (fotos) => [...new Set((Array.isArray(fotos) ? fotos : [])
    .filter((foto) => typeof foto === 'string')
    .map((foto) => urlImagen(foto.trim(), opcionesImagen))
    .filter(Boolean))].slice(0, 6)

  const colorBuscado = normalizarNombreColor(color);
  if (colorBuscado) {
    let galerias = producto?.imagenes_por_color;
    if (typeof galerias === 'string') {
      try { galerias = JSON.parse(galerias) } catch { galerias = {} }
    }
    if (galerias && typeof galerias === 'object' && !Array.isArray(galerias)) {
      const entrada = Object.entries(galerias).find(
        ([nombre]) => normalizarNombreColor(nombre) === colorBuscado
      )?.[1];
      if (Array.isArray(entrada)) {
        const fotos = resolverFotos(entrada);
        if (fotos.length) return fotos;
      }
    }
  }
  return resolverFotos(normalizarImagenesProducto(producto).imagenes);
};

const PLACEHOLDERS_TALLA = new Set([
  "",
  "-",
  "—",
  "sin talla",
  "sin-talla",
  "null",
  "undefined",
  "n/a",
  "no aplica",
]);

export const normalizarTalla = (talla) => String(talla ?? "").trim().toUpperCase();

export const nombreCategoria = (categoryId) => {
  const valor = String(categoryId || "").trim();
  if (!valor) return "";
  const partes = valor.split(" ").filter(Boolean);
  const capitalizadas = partes.map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  return capitalizadas.join(" ");
};

// Devuelve la talla solo cuando es un valor real. Un producto sin talla
// (gorras, relojes, perfumes) no debe mostrar "Sin talla" ni un guion.
export const tallaVisible = (talla) => {
  const valor = String(talla ?? "").trim();
  if (!valor) return "";
  return PLACEHOLDERS_TALLA.has(valor.toLowerCase()) ? "" : valor;
};

// Variantes reales de un producto. Si ya viene agrupado usa su arreglo; si
// viene plano busca las filas del mismo grupo en el catálogo completo.
const variantesDe = (producto, catalogoCompleto) => {
  if (!producto || typeof producto !== "object") return [];

  if (Array.isArray(producto.variantes) && producto.variantes.length > 0) {
    return producto.variantes;
  }

  const catalogo = Array.isArray(catalogoCompleto) ? catalogoCompleto : [];

  if (producto.grupoId !== undefined && producto.grupoId !== null) {
    const delGrupo = catalogo.filter(
      (item) =>
        item &&
        typeof item === "object" &&
        String(item.grupoId) === String(producto.grupoId)
    );

    if (delGrupo.length > 0) {
      return delGrupo.flatMap((item) =>
        Array.isArray(item.variantes) && item.variantes.length > 0
          ? item.variantes
          : [item]
      );
    }
  }

  return [producto];
};

export const getVariantesProducto = variantesDe;

const stockNumerico = (stock) =>
  stock === null || stock === undefined || stock === ""
    ? null
    : Number.isFinite(Number(stock))
      ? Number(stock)
      : null;

// Límite de precio válido. OJO: Number(null) es 0 en JavaScript, así que
// null/undefined/'' NUNCA deben interpretarse como filtro ($0 a $0 dejaba
// el catálogo vacío); solo un número real activa el filtro de precio.
export const esLimitePrecio = (valor) =>
  valor !== null &&
  valor !== undefined &&
  valor !== "" &&
  Number.isFinite(Number(valor));

// Filtro público del catálogo. La categoría puede ser un objeto {id, title},
// un string con el id, o 'todos'/null para "Todas las categorías" (ignora la
// categoría y respeta el género). `precioMin`/`precioMax` filtran por el
// precio numérico (`precio`) de las variantes del grupo, ambos incluyentes.
export const getFilteredProducts = (
  category,
  gender,
  sizes,
  colors,
  precioMin = null,
  precioMax = null,
  catalogo = []
) => {
  const tipoKeywords = {
    gorras: 'gorra',
    perfumes: 'perfume',
    relojes: 'reloj',
  };

  const fuente = Array.isArray(catalogo) ? catalogo : [];

  const tieneFiltroPrecio =
    esLimitePrecio(precioMin) || esLimitePrecio(precioMax);

  return fuente.filter(product => {
    const prodCat = (product.categoryId || "").toLowerCase().trim();

    let catString = "";
    if (typeof category === 'object' && category !== null) {
      catString = (category.id || category.title || "").toLowerCase().trim();
    } else if (typeof category === 'string') {
      catString = category.toLowerCase().trim();
    }

    const sinFiltroCategoria = !catString || catString === 'todos';

    const matchCategory =
      sinFiltroCategoria ||
      prodCat === catString ||
      prodCat.includes(catString);

    // Categorías de tipo complemento (no usan tallas de ropa)
    const esCategoriaConTipo =
      !sinFiltroCategoria &&
      ['gorras', 'relojes', 'perfumes'].some(t => catString === t || catString.includes(t));

    const esProductoConTipo =
      ['gorras', 'relojes', 'perfumes'].some(t => prodCat === t || prodCat.includes(t));

    const matchGender =
      !gender ||
      product.gender === gender ||
      product.gender === 'unisex';

    if (!matchCategory || !matchGender) return false;

    const variantes = variantesDe(product, fuente);
    const tallasProducto = variantes
      .map((v) => tallaVisible(v?.size))
      .filter(Boolean);
    const coloresProducto = variantes
      .map((v) => v?.color)
      .filter(Boolean);

    // En las categorías de tipo complemento los "sizes" son tipos (Gorras,
    // Perfumes, Relojes) y se filtran por nombre.
    if (esCategoriaConTipo && sizes && sizes.length > 0) {
      const nombre = (product.name || '').toLowerCase();
      const coincideTipo = sizes.some(tipo => {
        const kw = tipoKeywords[String(tipo).toLowerCase()] || String(tipo).toLowerCase();
        return nombre.includes(kw);
      });
      if (!coincideTipo) return false;
    } else if (
      !esProductoConTipo &&
      sizes &&
      sizes.length > 0 &&
      tallasProducto.length > 0 &&
      !tallasProducto.some((talla) => sizes.includes(talla))
    ) {
      return false;
    }

    if (colors && colors.length > 0 && coloresProducto.length > 0) {
      const coincideColor = coloresProducto.some((color) =>
        colors.some(
          (c) => normalizarNombreColor(c) === normalizarNombreColor(color)
        )
      );
      if (!coincideColor) return false;
    }

    // Filtro de precio: el producto pasa si ALGUNA de sus variantes tiene un
    // precio numérico dentro del rango (ambos extremos incluyentes). Un
    // producto sin precios numéricos queda fuera cuando hay filtro activo.
    if (tieneFiltroPrecio) {
      const min = esLimitePrecio(precioMin) ? Number(precioMin) : -Infinity;
      const max = esLimitePrecio(precioMax) ? Number(precioMax) : Infinity;
      const coincidePrecio = variantes.some(
        (v) =>
          Number.isFinite(Number(v?.precio)) &&
          Number(v.precio) >= min &&
          Number(v.precio) <= max
      );
      if (!coincidePrecio) return false;
    }

    return true;
  });
};

// =========================================================
// SWATCHES DE COLOR (compartidos por panel de filtros y tarjetas)
// =========================================================
// Hex de apoyo para los swatches. Los colores únicos se arman con los
// colores REALES del catálogo (campo `color` de cada variante), no con
// esta paleta fija: por eso un color combinado como "Blanco / Azul"
// aparece tal cual en cuanto algún producto lo tenga.
export const PALETA_COLORES = [
  { nombre: 'Negro', hex: '#000000' },
  { nombre: 'Blanco', hex: '#ffffff', borde: true },
  { nombre: 'Café', hex: '#8a5a44' },
  { nombre: 'Beige', hex: '#dcc8a2' },
  { nombre: 'Gris', hex: '#808080' },
  { nombre: 'Azul', hex: '#2b5fa8' },
  { nombre: 'Rojo', hex: '#e74c3c' },
  { nombre: 'Dorado', hex: '#c9a227' },
  { nombre: 'Plateado', hex: '#c0c0c0' },
  { nombre: 'Transparente', hex: '#ffffff', borde: true },
  { nombre: 'Rosado', hex: '#e8a0b4' },
  { nombre: 'Rosa palo', hex: '#d9a9a3' },
  { nombre: 'Azul claro', hex: '#8ab4e8' },
  { nombre: 'Azul marino', hex: '#1f2a44' },
  { nombre: 'Azul rey', hex: '#1f3fbf' },
  { nombre: 'Gris oscuro', hex: '#4a4c50' },
  { nombre: 'Gris jaspeado', hex: '#b5b5b5' }
];

export const ORDEN_COLORES = ['negro', 'blanco', 'gris', 'gris oscuro', 'gris jaspeado', 'azul', 'azul claro', 'azul marino', 'azul rey', 'rojo', 'dorado', 'plateado', 'transparente', 'cafe', 'beige', 'rosado', 'rosa palo'];

export const normalizarColorNombre = (nombre) =>
  String(nombre || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const getColorHex = (nombre) => {
  const clave = normalizarColorNombre(nombre);
  const conocido = PALETA_COLORES.find((c) => normalizarColorNombre(c.nombre) === clave);
  if (conocido) return conocido.hex;
  return '#9aa0a6';
};

// Estilo del swatch: sólido, bicolor (linear-gradient al 50%) o
// multicolor para los colores compuestos del catálogo.
export const getColorStyle = (nombre) => {
  const partes = String(nombre || '')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  if (partes.length >= 2) {
    const hexes = partes.map((p) => getColorHex(p));
    return {
      background: `linear-gradient(135deg, ${hexes[0]} 0%, ${hexes[0]} 50%, ${hexes[1]} 50%, ${hexes[1]} 100%)`
    };
  }
  if (partes.length === 1 && /multicolor/i.test(partes[0])) {
    return {
      background: 'linear-gradient(90deg, #e74c3c 0%, #c9a227 25%, #2b5fa8 50%, #000000 75%, #ffffff 100%)'
    };
  }
  return { backgroundColor: getColorHex(nombre) };
};

// 6. Variantes por color
//    Agrupa los productos del catálogo que comparten el mismo grupoId
//    (cada variante conserva su propio color). El grupoId lo define
//    manualmente la dueña del proyecto; por defecto es igual al id.
export const getVariantesPorColor = (producto, catalogoCompleto) =>
  variantesDe(producto, catalogoCompleto);

// Devuelve una entrada por color normalizado y prioriza el color de la
// variante desde la que se abrió la tarjeta o el detalle.
export const getColoresUnicos = (producto, catalogoCompleto) => {
  const colores = new Map();
  variantesDe(producto, catalogoCompleto).forEach((variante) => {
    const nombre = String(variante?.color || '').trim();
    const clave = normalizarColorNombre(nombre);
    if (clave && !colores.has(clave)) colores.set(clave, { nombre, variante });
  });

  const colorActual = String(producto?.color || '').trim();
  const claveActual = normalizarColorNombre(colorActual);
  if (claveActual) {
    const entradaActual = colores.get(claveActual);
    colores.set(claveActual, {
      nombre: entradaActual?.nombre || colorActual,
      variante: producto,
    });
  }

  const orden = new Map(ORDEN_COLORES.map((color, indice) => [normalizarColorNombre(color), indice]));
  return [...colores.entries()]
    .map(([clave, entrada]) => ({ clave, ...entrada }))
    .sort((a, b) => {
      if (a.clave === claveActual) return b.clave === claveActual ? 0 : -1;
      if (b.clave === claveActual) return 1;
      const ordenA = orden.get(a.clave) ?? Infinity;
      const ordenB = orden.get(b.clave) ?? Infinity;
      return ordenA === ordenB
        ? a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
        : ordenA - ordenB;
    });
};

export const ordenarTallasProducto = (tallas) => {
  const letras = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  const clasificar = (talla) => {
    const valor = normalizarTalla(talla);
    const indiceLetra = letras.indexOf(valor);
    if (indiceLetra >= 0) return { grupo: 0, orden: indiceLetra };
    if (/^\d+(?:[.,]\d+)?$/.test(valor)) {
      return { grupo: 1, orden: Number(valor.replace(',', '.')) };
    }
    return { grupo: 2, orden: valor };
  };
  return [...tallas].sort((a, b) => {
    const ordenA = clasificar(a);
    const ordenB = clasificar(b);
    if (ordenA.grupo !== ordenB.grupo) return ordenA.grupo - ordenB.grupo;
    if (ordenA.orden === ordenB.orden) return 0;
    return ordenA.orden < ordenB.orden ? -1 : 1;
  });
};

// 7. Tallas estándar del catálogo público (las que muestra el detalle)
export const TALLAS_ESTANDAR = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

// 8. Tallas disponibles por grupo
//    Devuelve SOLO las tallas que existen como producto real dentro del
//    mismo grupoId: nunca se inventa disponibilidad. El catálogo actual
//    define la talla por producto y no por color, así que se comprueba
//    dinámicamente: si dentro del grupo cada color tuviera un juego de
//    tallas distinto, la talla dependería del color recibido y se recorta
//    a ese color; si todos los colores comparten el mismo juego (caso del
//    catálogo actual), el color no altera las tallas.
export const getTallasDisponibles = (producto, catalogoCompleto) => {
  if (!producto || typeof producto !== 'object') return [];

  const base = variantesDe(producto, catalogoCompleto);

  const colorActual = normalizarColorNombre(producto.color);
  const mismoColor = colorActual
    ? base.filter((item) => normalizarColorNombre(item?.color) === colorActual)
    : [];
  const fuente = mismoColor.length ? mismoColor : base;
  const tallas = new Map();
  fuente.forEach((item) => {
    const talla = tallaVisible(item?.size);
    if (!talla) return;
    const clave = normalizarTalla(talla);
    if (!tallas.has(clave)) tallas.set(clave, talla);
  });

  const propia = tallaVisible(producto.size);
  if (tallas.size === 0 && propia) return [propia];
  return ordenarTallasProducto([...tallas.values()]);
};

// 9. Variante real de una talla dentro del producto
//    Prefiere la variante del mismo color de la tarjeta/detalle; si no
//    existe, usa la primera del grupo con esa talla.
export const getVariantePorTalla = (producto, talla, catalogoCompleto) => {
  const objetivo = tallaVisible(talla);
  if (!producto || !objetivo) return null;

  const variantes = variantesDe(producto, catalogoCompleto);
  const candidatas = variantes.filter(
    (item) => tallaVisible(item?.size) && normalizarTalla(item.size) === normalizarTalla(objetivo)
  );

  if (candidatas.length === 0) return null;

  return (
    candidatas.find((item) => normalizarColorNombre(item.color) === normalizarColorNombre(producto.color)) ||
    candidatas[0]
  );
};

// 10. Variante base para productos sin talla (o primer respaldo cuando una
//     talla no se pudo resolver). Evita devolver el objeto agrupado al
//     carrito, que guardaría un arreglo `variantes` en localStorage.
export const getVarianteBase = (producto, catalogoCompleto) => {
  if (!producto || typeof producto !== "object") return null;

  const variantes = variantesDe(producto, catalogoCompleto);
  if (variantes.length === 0) return producto;

  const esVarianteSuelta = !Array.isArray(producto.variantes);
  if (esVarianteSuelta) {
    const idProducto = producto.id_variante ?? producto.id;
    const existeEnGrupo = variantes.some(
      (item) =>
        item &&
        String(item.id_variante ?? item.id) === String(idProducto)
    );
    if (existeEnGrupo || variantes.length <= 1) return producto;
  }

  const mismoColor = producto.color
    ? variantes.filter(
        (item) => item && String(item.color) === String(producto.color)
      )
    : [];
  const candidatos = mismoColor.length > 0 ? mismoColor : variantes;

  return (
    candidatos.find((item) => !tallaVisible(item?.size)) ||
    candidatos[0] ||
    variantes[0]
  );
};

// 11. Busca una variante por id_variante en un catálogo agrupado o plano.
export const buscarVariantePorId = (catalogo, idVariante) => {
  if (idVariante === null || idVariante === undefined) return null;

  const objetivo = String(idVariante);
  const fuente = Array.isArray(catalogo) ? catalogo : [];

  for (const producto of fuente) {
    const variantes = variantesDe(producto, fuente);
    const encontrada = variantes.find((item) => {
      if (!item) return false;
      const id = item.id_variante ?? item.id;
      return id !== null && id !== undefined && String(id) === objetivo;
    });

    if (encontrada) return encontrada;
  }

  return null;
};

// 11b. Variante EXACTA de un color (y talla, si aplica). A diferencia de
//      getVariantePorTalla nunca cae en una variante de OTRO color: si el
//      color elegido no tiene esa talla devuelve la primera variante de ese
//      color. Devuelve null solo si el color no existe en el producto.
export const getVarianteDeColor = (producto, color, talla, catalogoCompleto) => {
  if (!producto) return null;
  const clave = normalizarColorNombre(color);
  const variantes = variantesDe(producto, catalogoCompleto).filter(Boolean);
  const delColor = clave
    ? variantes.filter((item) => normalizarColorNombre(item.color) === clave)
    : variantes;
  if (delColor.length === 0) return null;

  const objetivo = tallaVisible(talla);
  if (objetivo) {
    const exacta = delColor.find(
      (item) => normalizarTalla(tallaVisible(item.size)) === normalizarTalla(objetivo)
    );
    if (exacta) return exacta;
  }
  return delColor.find((item) => !tallaVisible(item.size)) || delColor[0];
};

const HEX_VALIDO = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

// Hex de un color: el codigo_hex real de la tabla color si es válido; si
// no, el de la paleta de apoyo por nombre.
export const hexDeColor = (nombre, codigoHex) => {
  const hex = String(codigoHex || '').trim();
  if (HEX_VALIDO.test(hex)) return hex;
  if (HEX_VALIDO.test(`#${hex}`)) return `#${hex}`;
  return getColorHex(nombre);
};

// Estilo del circulito de color de una línea del carrito. Tolera líneas
// viejas de localStorage sin color_hex (usa el nombre).
export const estiloColorLinea = (linea) => {
  const hex = String(linea?.color_hex || '').trim();
  if (HEX_VALIDO.test(hex)) return { backgroundColor: hex };
  return getColorStyle(linea?.color);
};

// Datos visuales que guarda una línea del carrito para ESA variante: nombre
// del color, su hex y su foto (galería del color -> imagen propia de la
// variante -> imagen principal del producto).
export const datosVisualesVariante = (variante, grupo = null) => {
  const color = String(variante?.color || '').trim();
  const fuenteFotos = variante?.imagenes_por_color ? variante : grupo || variante;
  const fotoColor = color
    ? obtenerFotosDeColor(
        { ...fuenteFotos, imagenes: [], imagen: '' },
        color,
        { optimizarCloudinary: false }
      )[0]
    : '';
  const image =
    fotoColor ||
    variante?.imagen_variante ||
    variante?.image ||
    variante?.imagen ||
    grupo?.image ||
    '';
  return {
    color,
    color_hex: color ? hexDeColor(color, variante?.codigo_hex) : '',
    image,
  };
};

// 12. Stock de un producto agrupado: suma las variantes. Si alguna no
//     informa stock se deja en null para no bloquear la compra por error.
export const stockProducto = (producto) => {
  const variantes = variantesDe(producto, []);
  if (variantes.length === 0) return null;

  const stocks = variantes.map((v) => stockNumerico(v?.stock));
  if (stocks.some((stock) => stock === null)) return null;

  return stocks.reduce((total, stock) => total + stock, 0);
};

