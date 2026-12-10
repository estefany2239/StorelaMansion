// MI VESTIDOR — registro de prendas aprobadas desde el formulario de
// Productos (etapa 3, T7). Sin React: lo usa useVestidorFormulario.js y se
// prueba en Node (tests/test-integracion-vestidor.mjs) con dependencias
// simuladas.
//
// Después de guardar el producto (ya con id_producto), cada color con una
// foto APROBADA por prepararFoto():
//   1. sube la textura RGBA (WebP) a Cloudinary con la subida firmada que ya
//      usa el formulario (carpeta storelamansion/productos/<categoría>/<color>);
//   2. registra { color, tipo, texturaUrl, anclajes, preparacion } en
//      PUT /api/admin/prendas-virtuales/producto/:id.
// Un fallo en un color no detiene a los demás ni afecta al producto: se
// devuelve por color para informar al administrador.

// Igual que DECISION.APROBADA de prepararPrendaAutomatica.js (comprobado en
// tests/test-integracion-vestidor.mjs). No se importa ese módulo para no
// arrastrar todo el proceso al paquete principal.
export const DECISION_APROBADA = "aprobada";

export const ESTADO_VESTIDOR_COLOR = Object.freeze({
  ANALIZANDO: "analizando",
  LISTA: "lista", // aprobada, pendiente de registrar al guardar
  NO_APTA: "no-apta",
  ERROR: "error", // el análisis no se pudo ejecutar
  REGISTRANDO: "registrando",
  REGISTRADA: "registrada",
  ERROR_REGISTRO: "error-registro", // aprobada, pero no se pudo registrar
});

/** «Rosado» = « rosado » (como prendasVirtuales.js y el backend). */
export const claveColor = (color) =>
  String(color ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

const slug = (texto) =>
  claveColor(texto).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "prenda";

/** Estado de un color a partir del resultado de prepararFoto(). */
export function estadoDesdeResultado(resultado, nombreArchivo = "") {
  if (resultado?.decision === DECISION_APROBADA && resultado.anclajes && resultado.textura?.blob) {
    return {
      estado: ESTADO_VESTIDOR_COLOR.LISTA,
      archivo: nombreArchivo,
      motivos: [],
      avisos: resultado.avisos ?? [],
      resultado,
    };
  }
  return {
    estado: ESTADO_VESTIDOR_COLOR.NO_APTA,
    archivo: nombreArchivo,
    motivos: resultado?.motivos?.length
      ? resultado.motivos
      : [{ codigo: "sin-resultado", mensaje: "La foto no superó las validaciones automáticas." }],
    avisos: resultado?.avisos ?? [],
    resultado: null,
  };
}

/** Cuerpo de PUT /api/admin/prendas-virtuales/producto/:id. */
export function cuerpoRegistro(color, resultado, texturaUrl) {
  return {
    color,
    tipo: resultado.tipo,
    texturaUrl,
    anclajes: resultado.anclajes,
    preparacion: {
      decision: resultado.decision,
      version: resultado.version,
      sha256: resultado.archivo?.sha256 ?? null,
      avisos: (resultado.avisos ?? []).map(({ codigo, mensaje }) => ({ codigo, mensaje })),
      geometria: resultado.informe?.pasos?.geometria ?? null,
    },
  };
}

/** Archivo para Cloudinary con la textura codificada. */
export function archivoTextura(blob, nombreProducto, color) {
  const extension = blob.type === "image/png" ? "png" : "webp";
  const nombre = `${slug(nombreProducto)}-${slug(color)}-vestidor.${extension}`;
  if (typeof File === "function") return new File([blob], nombre, { type: blob.type });
  return Object.assign(blob, { name: nombre });
}

/**
 * Registra las prendas aprobadas de un producto ya guardado.
 *
 * @param idProducto   id_producto devuelto al guardar.
 * @param candidatas   [{ color, resultado }] solo aprobadas.
 * @param contexto     { categoria, nombreProducto } (carpeta en Cloudinary).
 * @param dependencias { subirTextura(archivo, {categoria,color,producto}) → URL,
 *                       registrar(idProducto, cuerpo) → fila del panel }
 * @returns [{ color, ok, prenda?, error? }] en el mismo orden.
 */
export async function registrarPrendasAprobadas(idProducto, candidatas, contexto, dependencias) {
  const { subirTextura, registrar } = dependencias;
  const resultados = [];
  for (const { color, resultado } of candidatas) {
    try {
      if (!Number.isInteger(Number(idProducto)) || Number(idProducto) <= 0) throw new Error("El producto no tiene id.");
      if (resultado?.decision !== DECISION_APROBADA || !resultado.textura?.blob) {
        throw new Error("La prenda no está aprobada.");
      }
      const archivo = archivoTextura(resultado.textura.blob, contexto.nombreProducto, color);
      let texturaUrl;
      try {
        texturaUrl = await subirTextura(archivo, {
          categoria: contexto.categoria,
          color,
          producto: `${contexto.nombreProducto} vestidor`,
        });
      } catch (error) {
        throw new Error(`no se pudo subir la imagen de la prenda (${error?.message || "error desconocido"})`, { cause: error });
      }
      const prenda = await registrar(Number(idProducto), cuerpoRegistro(color, resultado, texturaUrl));
      resultados.push({ color, ok: true, prenda });
    } catch (error) {
      resultados.push({ color, ok: false, error: error?.message || "Error desconocido." });
    }
  }
  return resultados;
}

/** Mensaje para el administrador a partir de los resultados del registro. */
export function resumenRegistro(resultados) {
  if (!resultados?.length) return null;
  const correctos = resultados.filter((r) => r.ok).map((r) => r.color);
  const fallidos = resultados.filter((r) => !r.ok);
  const partes = [];
  if (correctos.length) partes.push(`MI VESTIDOR: ${correctos.join(", ")} ${correctos.length === 1 ? "registrado" : "registrados"}.`);
  if (fallidos.length) {
    partes.push(
      `El producto se guardó, pero MI VESTIDOR no pudo registrar ${fallidos
        .map((r) => `${r.color} (${String(r.error).replace(/[.\s]+$/, "")})`)
        .join("; ")}. Para reintentarlo, edita el producto, vuelve a subir la foto de ese color y guarda.`,
    );
  }
  return { mensaje: partes.join(" "), tipo: fallidos.length ? "error" : "exito" };
}
