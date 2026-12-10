// Configuraciones guardadas del editor (etapa E3), SOLO en este navegador
// (IndexedDB). No se envían a ningún servidor: la base de datos, Cloudinary
// y la publicación llegarán en etapas posteriores. Al integrarse con
// Productos, este almacén se sustituirá por la API con la misma interfaz:
//   listar() · obtener(id) · guardar(datos) · eliminar(id)

const BASE = "store-la-mansion-mi-vestidor-editor";
const ALMACEN = "configuraciones";
const VERSION_BASE = 1;
export const VERSION_CONFIGURACION = 1;

/**
 * Registro que se guarda (pura, para pruebas). Lanza Error si falta algo.
 * datos: { id?, nombre, tipo, anclajes, foto (Blob), nombreFoto, creada? }
 */
export function crearRegistroConfiguracion(datos, ahora = new Date()) {
  const { id, nombre, tipo, anclajes, foto, nombreFoto = "", creada } = datos ?? {};
  if (typeof nombre !== "string" || !nombre.trim()) throw new Error("La configuración necesita un nombre.");
  if (typeof tipo !== "string" || !tipo) throw new Error("La configuración necesita un tipo de prenda.");
  if (!anclajes || typeof anclajes !== "object") throw new Error("Faltan los puntos de ajuste.");
  if (!foto || typeof foto.size !== "number") throw new Error("Falta la fotografía.");
  const fecha = ahora.toISOString();
  return {
    id: id ?? `cfg-${ahora.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    version: VERSION_CONFIGURACION,
    nombre: nombre.trim().slice(0, 120),
    tipo,
    anclajes: structuredClone(anclajes),
    foto,
    nombreFoto: String(nombreFoto).slice(0, 200),
    creada: creada ?? fecha,
    actualizada: fecha,
  };
}

const abrir = () =>
  new Promise((resolver, rechazar) => {
    if (typeof indexedDB === "undefined") {
      rechazar(new Error("Este navegador no permite guardar configuraciones."));
      return;
    }
    const pedido = indexedDB.open(BASE, VERSION_BASE);
    pedido.onupgradeneeded = () => {
      if (!pedido.result.objectStoreNames.contains(ALMACEN)) pedido.result.createObjectStore(ALMACEN, { keyPath: "id" });
    };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rechazar(pedido.error ?? new Error("No se pudo abrir el almacén del navegador."));
  });

async function operar(modo, accion) {
  const base = await abrir();
  try {
    return await new Promise((resolver, rechazar) => {
      const transaccion = base.transaction(ALMACEN, modo);
      const pedido = accion(transaccion.objectStore(ALMACEN));
      transaccion.oncomplete = () => resolver(pedido?.result);
      transaccion.onerror = () => rechazar(transaccion.error ?? new Error("No se pudo completar la operación."));
      transaccion.onabort = () => rechazar(transaccion.error ?? new Error("Operación cancelada (¿espacio insuficiente?)."));
    });
  } finally {
    base.close();
  }
}

export const almacenNavegador = Object.freeze({
  /** Lista sin las fotos, de la más reciente a la más antigua. */
  async listar() {
    const todas = (await operar("readonly", (s) => s.getAll())) ?? [];
    return todas
      .map(({ foto, ...resto }) => ({ ...resto, pesoFoto: foto?.size ?? 0 }))
      .sort((a, b) => b.actualizada.localeCompare(a.actualizada));
  },
  obtener: (id) => operar("readonly", (s) => s.get(id)),
  async guardar(datos) {
    const registro = crearRegistroConfiguracion(datos);
    await operar("readwrite", (s) => s.put(registro));
    return registro;
  },
  eliminar: (id) => operar("readwrite", (s) => s.delete(id)),
});
