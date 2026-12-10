// Fotografía de la prenda en el editor (etapa E3).
//
// validarArchivoFoto es pura (pruebas). Las demás funciones usan APIs del
// navegador (createImageBitmap, canvas) y solo se llaman desde el editor.
// La foto no sale del navegador: no se sube a ningún servidor.

export const TIPOS_FOTO = Object.freeze(["image/jpeg", "image/png", "image/webp"]);
export const EXTENSIONES_FOTO = ".jpg,.jpeg,.png,.webp";
export const MAX_BYTES_FOTO = 15 * 1024 * 1024;
// Límite actual de las fotos de producto en Cloudinary (cloudinaryAdmin.js):
// se avisa para que la foto sirva también cuando se integre con Productos.
export const BYTES_RECOMENDADOS = 3 * 1024 * 1024;
// Lado mayor de la copia reducida que analiza el detector (las coordenadas
// son UV: no cambian con la escala).
export const LADO_DETECCION = 1600;

/** { valido, mensaje, aviso } para un File o Blob con name/type/size. */
export function validarArchivoFoto(archivo) {
  if (!archivo || typeof archivo.size !== "number") return { valido: false, mensaje: "No se seleccionó ninguna fotografía." };
  if (!TIPOS_FOTO.includes(archivo.type)) {
    return { valido: false, mensaje: "Formato no admitido. Usa una fotografía JPG, PNG o WebP." };
  }
  if (archivo.size === 0) return { valido: false, mensaje: "La fotografía está vacía." };
  if (archivo.size > MAX_BYTES_FOTO) {
    return { valido: false, mensaje: `La fotografía pesa más de ${MAX_BYTES_FOTO / 1024 / 1024} MB.` };
  }
  const aviso = archivo.size > BYTES_RECOMENDADOS
    ? "La fotografía pesa más de 3 MB, el límite actual para las fotos de producto. Conviene reducirla antes de publicarla."
    : null;
  return { valido: true, mensaje: null, aviso };
}

// Misma decodificación que la textura del renderizador (sin aplicar la
// orientación EXIF): así lo que se edita es lo que se dibujará.
const OPCIONES_BITMAP = Object.freeze({ imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" });

/** Decodifica la foto: { bitmap, ancho, alto }. Lanza Error si no se puede. */
export async function decodificarFoto(blob) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob, OPCIONES_BITMAP);
  } catch (error) {
    throw new Error("No se pudo leer la fotografía. Puede estar dañada.", { cause: error });
  }
  return { bitmap, ancho: bitmap.width, alto: bitmap.height };
}

/** Píxeles RGBA (ImageData) de una copia reducida para el detector. */
export function pixelesParaDeteccion(bitmap, ladoMaximo = LADO_DETECCION) {
  const escala = Math.min(1, ladoMaximo / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.max(1, Math.round(bitmap.width * escala));
  const alto = Math.max(1, Math.round(bitmap.height * escala));
  const lienzo = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(ancho, alto) : Object.assign(document.createElement("canvas"), { width: ancho, height: alto });
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, ancho, alto);
  ctx.drawImage(bitmap, 0, 0, ancho, alto);
  return ctx.getImageData(0, 0, ancho, alto);
}

/** Comprueba que unos anclajes correspondan a la foto (misma proporción, ±1 %). */
export function proporcionCoincide(imagenAnclajes, ancho, alto, tolerancia = 0.01) {
  if (!(imagenAnclajes?.ancho > 0 && imagenAnclajes?.alto > 0 && ancho > 0 && alto > 0)) return false;
  return Math.abs(ancho / alto / (imagenAnclajes.ancho / imagenAnclajes.alto) - 1) <= tolerancia;
}
