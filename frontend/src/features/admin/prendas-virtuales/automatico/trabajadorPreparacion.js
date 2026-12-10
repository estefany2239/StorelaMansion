// Web Worker de la preparación automática de prendas (etapa 3). Ejecuta
// prepararPrendaAutomatica fuera del hilo principal para que el registro de
// productos no se congele.
//
// Petición:  { id, categoria, width, height, buffer (RGBA), codificar }
// Respuesta: { id, resultado } o { id, error }
//   resultado = el de prepararPrendaAutomatica, con la textura:
//   - codificada (Blob WebP, o PNG si el navegador no codifica WebP) si
//     codificar = true y existe OffscreenCanvas;
//   - si no, como { width, height, buffer } (el buffer se transfiere).
// No usa red ni almacenamiento.

import { prepararPrendaAutomatica } from "./prepararPrendaAutomatica.js";

export const CALIDAD_WEBP = 0.92;

/** Codifica una textura RGBA con OffscreenCanvas. null si no se puede. */
export async function codificarTextura(textura, { tipo = "image/webp", calidad = CALIDAD_WEBP } = {}) {
  if (typeof OffscreenCanvas !== "function" || typeof ImageData !== "function") return null;
  const lienzo = new OffscreenCanvas(textura.width, textura.height);
  const ctx = lienzo.getContext("2d");
  if (!ctx) return null;
  ctx.putImageData(new ImageData(textura.data, textura.width, textura.height), 0, 0);
  // Si el navegador no sabe codificar WebP devuelve PNG (también admitido
  // por Cloudinary y por el renderizador): blob.type lo indica.
  return lienzo.convertToBlob({ type: tipo, quality: calidad });
}

/**
 * Atiende una petición (separada de self.onmessage para poder probarla).
 * @returns { mensaje, transferir }
 */
export async function atenderPeticion(datos, { codificar: codificarFn = codificarTextura } = {}) {
  const { id, categoria, width, height, buffer, codificar = true } = datos ?? {};
  try {
    const resultado = prepararPrendaAutomatica({ imagen: { width, height, data: new Uint8ClampedArray(buffer) }, categoria });
    const transferir = [];
    let textura = null;
    if (resultado.textura) {
      const blob = codificar ? await codificarFn(resultado.textura) : null;
      if (blob) {
        textura = { width: resultado.textura.width, height: resultado.textura.height, blob };
      } else {
        const copia = resultado.textura.data.buffer;
        textura = { width: resultado.textura.width, height: resultado.textura.height, buffer: copia };
        transferir.push(copia);
      }
    }
    return { mensaje: { id, resultado: { ...resultado, textura } }, transferir };
  } catch (error) {
    return { mensaje: { id, error: error?.message ?? String(error) }, transferir: [] };
  }
}

// Solo dentro de un Worker (en Node, para las pruebas, no existe `self`).
if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof window === "undefined") {
  self.onmessage = async (evento) => {
    const { mensaje, transferir } = await atenderPeticion(evento.data);
    self.postMessage(mensaje, transferir);
  };
}
