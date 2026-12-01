import {
  normalizarColorNombre,
  ordenarTallasProducto,
  tallaVisible,
} from "../../utils/catalogo";

// =========================================================
// AGRUPAR LÍNEAS DEL CARRITO (solo presentación)
// Cada talla sigue siendo su propia línea en el carrito; aquí solo se
// juntan visualmente las líneas del mismo producto + color. No modifica
// ni copia el estado: cada grupo guarda las líneas originales.
// =========================================================

// Convierte el precio guardado ("$120.000 COP", 120000…) a número.
export const precioLinea = (precio) => {
  if (typeof precio === "number") return precio;
  if (!precio) return 0;
  const numero = Number(
    String(precio)
      .replace(/\$/g, "")
      .replace(/COP/gi, "")
      .replace(/[.,\s]/g, "")
      .trim()
  );
  return Number.isNaN(numero) ? 0 : numero;
};

export const cantidadLinea = (linea) => Number(linea?.quantity) || 1;

const claveProducto = (linea) =>
  String(
    linea?.id_producto ??
      linea?.grupoId ??
      String(linea?.name ?? "").trim().toLowerCase()
  );

/**
 * @param {Array} lineas  líneas del carrito tal como se guardan
 * @returns {Array<{clave, productoId, color, linea, imagen, nombre,
 *   precio, lineas, tieneTallas, unidades, subtotal}>}
 *   `linea` es la primera línea del grupo (para color/hex/imagen);
 *   `precio` es el unitario si todas las tallas cuestan lo mismo, si no null.
 */
export const agruparLineasCarrito = (lineas) => {
  const grupos = new Map();

  (Array.isArray(lineas) ? lineas : []).forEach((linea) => {
    if (!linea) return;
    const clave = `${claveProducto(linea)}::${normalizarColorNombre(linea.color || "")}`;
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(linea);
  });

  return [...grupos.entries()].map(([clave, delGrupo]) => {
    // Orden de menor a mayor talla con el mismo criterio del catálogo.
    const ordenTallas = ordenarTallasProducto(
      delGrupo.map((l) => tallaVisible(l.size)).filter(Boolean)
    );
    const ordenadas = [...delGrupo].sort((a, b) => {
      const ia = ordenTallas.indexOf(tallaVisible(a.size));
      const ib = ordenTallas.indexOf(tallaVisible(b.size));
      return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
    });

    const primera = ordenadas[0];
    const precios = new Set(ordenadas.map((l) => precioLinea(l.price)));

    return {
      clave,
      productoId: primera.id_producto ?? primera.grupoId ?? null,
      color: primera.color || "",
      linea: primera,
      imagen: ordenadas.find((l) => l.image)?.image || "",
      nombre: primera.name,
      precio: precios.size === 1 ? precioLinea(primera.price) : null,
      lineas: ordenadas,
      tieneTallas: ordenadas.some((l) => tallaVisible(l.size)),
      unidades: ordenadas.reduce((acc, l) => acc + cantidadLinea(l), 0),
      subtotal: ordenadas.reduce(
        (acc, l) => acc + precioLinea(l.price) * cantidadLinea(l),
        0
      ),
    };
  });
};
