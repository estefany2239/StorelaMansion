// Preparación automática de una FOTO de producto para MI VESTIDOR (etapa 3),
// lado del navegador: lee el archivo, comprueba formato y orientación,
// reduce la foto y ejecuta prepararPrendaAutomatica en un Web Worker
// (trabajadorPreparacion.js). Si el navegador no puede crear el worker, la
// ejecuta en el hilo principal (como logica/deteccion.js del editor E3).
//
// La foto no sale del navegador: este módulo no usa red ni almacenamiento.
// Subir la textura y registrar la prenda es la tarea T7 (no incluida aquí).

import { decodificarFoto, pixelesParaDeteccion, validarArchivoFoto } from "../logica/archivoFoto.js";
import { DECISION, VERSION_PREPARACION } from "./prepararPrendaAutomatica.js";
import { atenderPeticion, codificarTextura } from "./trabajadorPreparacion.js";

/**
 * Orientación EXIF (1–8) de un JPEG, o null si no es JPEG o no la declara.
 * 1 = sin giro. Lógica pura (pruebas).
 */
export function leerOrientacionExif(buffer) {
  const v = new DataView(buffer instanceof ArrayBuffer ? buffer : buffer.buffer, buffer.byteOffset ?? 0, buffer.byteLength);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let pos = 2;
  while (pos + 4 <= v.byteLength) {
    const marcador = v.getUint16(pos);
    if ((marcador & 0xff00) !== 0xff00) return null;
    if (marcador === 0xffda || marcador === 0xffd9) return null; // datos de imagen: no hay más cabeceras
    const largo = v.getUint16(pos + 2);
    if (largo < 2 || pos + 2 + largo > v.byteLength) return null;
    // APP1 con «Exif\0\0»
    if (marcador === 0xffe1 && largo >= 16 && v.getUint32(pos + 4) === 0x45786966 && v.getUint16(pos + 8) === 0) {
      const tiff = pos + 10;
      const orden = v.getUint16(tiff);
      if (orden !== 0x4949 && orden !== 0x4d4d) return null;
      const le = orden === 0x4949;
      if (v.getUint16(tiff + 2, le) !== 42) return null;
      const ifd = tiff + v.getUint32(tiff + 4, le);
      if (ifd + 2 > v.byteLength) return null;
      const entradas = v.getUint16(ifd, le);
      for (let n = 0; n < entradas; n += 1) {
        const e = ifd + 2 + n * 12;
        if (e + 12 > v.byteLength) return null;
        if (v.getUint16(e, le) === 0x0112) {
          const valor = v.getUint16(e + 8, le);
          return valor >= 1 && valor <= 8 ? valor : null;
        }
      }
      return null;
    }
    pos += 2 + largo;
  }
  return null;
}

/** SHA-256 en hexadecimal (identifica la foto en el informe y en T4). */
export async function huellaSha256(buffer) {
  const resumen = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const rechazoPrevio = (codigo, mensaje, archivo) =>
  Object.freeze({
    version: VERSION_PREPARACION,
    decision: DECISION.RECHAZADA,
    motivos: [Object.freeze({ codigo, mensaje })],
    avisos: [],
    tipo: null,
    anclajes: null,
    textura: null,
    informe: { version: VERSION_PREPARACION, pasos: {} },
    archivo,
  });

const errorCancelado = () => new DOMException("Preparación cancelada.", "AbortError");

// Ejecuta la petición en un worker; si no se puede crear, en este hilo.
function ejecutar(peticion, { signal, crearTrabajador }) {
  let trabajador = null;
  try {
    trabajador = crearTrabajador();
  } catch {
    trabajador = null;
  }
  if (!trabajador) {
    console.warn("[MI VESTIDOR] No se pudo crear el worker de preparación; se usa el hilo principal.");
    return atenderPeticion(peticion).then(({ mensaje }) => mensaje);
  }
  return new Promise((resolver, rechazar) => {
    const terminar = () => {
      trabajador.terminate();
      signal?.removeEventListener("abort", cancelar);
    };
    const cancelar = () => {
      terminar();
      rechazar(errorCancelado());
    };
    signal?.addEventListener("abort", cancelar, { once: true });
    trabajador.onmessage = ({ data }) => {
      if (data?.id !== peticion.id) return;
      terminar();
      resolver(data);
    };
    trabajador.onerror = (evento) => {
      evento.preventDefault?.();
      terminar();
      console.warn("[MI VESTIDOR] El worker de preparación falló; se usa el hilo principal.", evento.message ?? "");
      // Respaldo: el mismo proceso en el hilo principal.
      atenderPeticion(peticion).then(({ mensaje }) => resolver(mensaje), rechazar);
    };
    // Al worker se envía una copia: el original queda para el respaldo.
    const copia = peticion.buffer.slice(0);
    trabajador.postMessage({ ...peticion, buffer: copia }, [copia]);
  });
}

let siguienteId = 1;

const crearTrabajadorPorDefecto = () =>
  new Worker(new URL("./trabajadorPreparacion.js", import.meta.url), { type: "module" });

/**
 * Prepara una foto de producto para MI VESTIDOR.
 *
 * @param archivo   File o Blob (JPG, PNG o WebP).
 * @param opciones  { categoria (categoryId, p. ej. "camisetas"), signal, crearTrabajador (pruebas) }
 * @returns Promise del resultado de prepararPrendaAutomatica, con:
 *   textura: { width, height, blob } (solo si aprobada),
 *   archivo: { nombre, bytes, sha256, ancho, alto, orientacionExif }.
 * Rechaza solo si se cancela (AbortError) o si la foto no se puede leer.
 */
export async function prepararFoto(archivo, { categoria, signal, crearTrabajador = crearTrabajadorPorDefecto } = {}) {
  if (signal?.aborted) throw errorCancelado();
  const datosArchivo = { nombre: archivo?.name ?? "", bytes: archivo?.size ?? 0, sha256: null, ancho: null, alto: null, orientacionExif: null };
  const revision = validarArchivoFoto(archivo);
  if (!revision.valido) return rechazoPrevio("archivo-invalido", revision.mensaje, datosArchivo);

  const buffer = await archivo.arrayBuffer();
  datosArchivo.orientacionExif = leerOrientacionExif(buffer);
  datosArchivo.sha256 = await huellaSha256(buffer);
  if (datosArchivo.orientacionExif !== null && datosArchivo.orientacionExif !== 1) {
    return rechazoPrevio(
      "foto-girada",
      "La foto tiene una marca de giro de la cámara (EXIF): se vería tumbada. Ábrela en un editor, guárdala ya girada y súbela de nuevo.",
      datosArchivo,
    );
  }
  if (signal?.aborted) throw errorCancelado();

  const { bitmap, ancho, alto } = await decodificarFoto(archivo);
  datosArchivo.ancho = ancho;
  datosArchivo.alto = alto;
  let pixeles;
  try {
    pixeles = pixelesParaDeteccion(bitmap);
  } finally {
    bitmap.close?.();
  }
  if (signal?.aborted) throw errorCancelado();

  const peticion = { id: siguienteId++, categoria, width: pixeles.width, height: pixeles.height, buffer: pixeles.data.buffer, codificar: true };
  const respuesta = await ejecutar(peticion, { signal, crearTrabajador });
  if (respuesta.error) throw new Error(`No se pudo preparar la foto: ${respuesta.error}`);

  const resultado = respuesta.resultado;
  let textura = resultado.textura;
  if (textura && !textura.blob) {
    // El worker no pudo codificar: se intenta aquí.
    const rgba = { width: textura.width, height: textura.height, data: new Uint8ClampedArray(textura.buffer) };
    const blob = await codificarTexturaEnPagina(rgba);
    if (!blob) {
      return rechazoPrevio("textura-no-codificada", "La prenda se preparó, pero este navegador no pudo generar la imagen de la prenda virtual.", datosArchivo);
    }
    textura = { width: textura.width, height: textura.height, blob };
  }
  return { ...resultado, textura, archivo: datosArchivo };
}

// Codificación con OffscreenCanvas o, si no existe, con un <canvas>.
async function codificarTexturaEnPagina(rgba) {
  const blob = await codificarTextura(rgba);
  if (blob) return blob;
  if (typeof document === "undefined") return null;
  const lienzo = Object.assign(document.createElement("canvas"), { width: rgba.width, height: rgba.height });
  const ctx = lienzo.getContext("2d");
  if (!ctx) return null;
  ctx.putImageData(new ImageData(rgba.data, rgba.width, rgba.height), 0, 0);
  return new Promise((resolver) => lienzo.toBlob((b) => resolver(b), "image/webp", 0.92));
}
