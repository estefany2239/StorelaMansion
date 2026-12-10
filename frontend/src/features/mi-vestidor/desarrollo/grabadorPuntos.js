// Grabador de puntos corporales de MI VESTIDOR — SOLO DESARROLLO (etapa 1
// de la mejora de adaptación corporal).
//
// Registra, durante una sesión de prueba autorizada, los números que
// MediaPipe ya entrega en cada cuadro (33 puntos normalizados y 33 puntos
// «de mundo»), para reproducirlos después sin cámara con
// scripts/mi-vestidor/reproducir-registro.mjs.
//
// Privacidad (obligatorio):
// - Nunca recibe ni guarda imágenes, video, fotogramas ni máscaras: de cada
//   resultado de la detección solo se COPIAN, por lista blanca, puntos,
//   puntosMundo, marcaTiempo, ancho y alto. Cualquier otro campo se ignora.
// - Todo vive en memoria. Este módulo no usa red ni almacenamiento del
//   navegador; el archivo solo existe si la persona lo descarga a mano.
// - Grabar exige consentimiento explícito; descartar borra todo.
// - Máximo 90 segundos (y un tope de cuadros) por grabación.
// - Sin medidas en centímetros, nombres ni datos del navegador: solo un
//   código anónimo, la complexión, el tipo de ropa y notas breves.
//
// Lógica pura (sin React ni navegador) para poder probarla en Node.
// Nunca modifica los objetos que recibe.

export const FORMATO_REGISTRO = "mi-vestidor-registro";
export const VERSION_REGISTRO = 1;
export const EXTENSION_REGISTRO = ".mvreg.json";
export const DURACION_MAXIMA_MS = 90_000;
// 90 s a 60 FPS como tope de seguridad (a 30 FPS se llega antes al tiempo).
export const MAX_CUADROS = 5400;
export const NUM_PUNTOS = 33;
export const MAX_NOTAS = 200;
export const MAX_MARCA = 80;
export const MAX_MARCAS = 200;
const DECIMALES = 5;

export const COMPLEXIONES = Object.freeze([
  "delgada",
  "media",
  "hombros-anchos",
  "caderas-anchas",
  "abdomen-prominente",
  "otra",
]);
export const ROPAS = Object.freeze(["ajustada", "holgada"]);

// Código anónimo de la persona (p. ej. «P03»): letras, números y guion.
const PATRON_CODIGO = /^[A-Za-z0-9-]{1,12}$/;

export const ESTADO_GRABADOR = Object.freeze({
  INACTIVO: "inactivo",
  GRABANDO: "grabando",
  DETENIDO: "detenido",
});

export class ErrorRegistro extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorRegistro";
  }
}

const esNumero = (v) => typeof v === "number" && Number.isFinite(v);
const redondear = (v) => (esNumero(v) ? Math.round(v * 10 ** DECIMALES) / 10 ** DECIMALES : null);
const dos = (n) => String(n).padStart(2, "0");
const fechaLocal = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const texto = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** ¿Es un código anónimo válido? */
export const codigoValido = (codigo) => PATRON_CODIGO.test(String(codigo ?? ""));

// 33 puntos → [[x, y, z, visibility], ...] (null si no hay 33 puntos).
const copiarPuntos = (puntos) => {
  if (!Array.isArray(puntos) || puntos.length !== NUM_PUNTOS) return null;
  return puntos.map((p) => [redondear(p?.x), redondear(p?.y), redondear(p?.z), redondear(p?.visibility)]);
};

/**
 * Normaliza el escenario de la grabación. Lanza ErrorRegistro si no es válido.
 */
export function normalizarEscenario(escenario = {}) {
  const codigo = String(escenario.codigo ?? "").trim();
  if (!codigoValido(codigo)) {
    throw new ErrorRegistro("El código de la persona debe ser anónimo: 1 a 12 letras, números o guiones (p. ej. P03).");
  }
  if (!COMPLEXIONES.includes(escenario.complexion)) throw new ErrorRegistro("Complexión no válida.");
  if (!ROPAS.includes(escenario.ropa)) throw new ErrorRegistro("Tipo de ropa no válido.");
  return { codigo, complexion: escenario.complexion, ropa: escenario.ropa, notas: texto(escenario.notas, MAX_NOTAS) };
}

/**
 * Crea un grabador en memoria.
 *
 * iniciar({ consentimiento, escenario, entorno })  consentimiento debe ser true.
 * agregar(resultado) → 'grabado' | 'ignorado' | 'limite'
 *   resultado: el objeto de useDeteccionCorporal (solo se copian puntos,
 *   puntosMundo, marcaTiempo, ancho y alto). 'limite' = se detuvo solo.
 * marcar(texto)       anota un evento en el tiempo actual de la grabación.
 * detener()           termina la grabación (se conserva para descargar).
 * descartar()         borra todo y vuelve a inactivo.
 * resumen()           { estado, cuadros, duracionMs, restanteMs, marcas, motivoFin }
 * exportar()          registro completo (solo detenido y con cuadros).
 */
export function crearGrabadorPuntos({ duracionMaximaMs = DURACION_MAXIMA_MS, maxCuadros = MAX_CUADROS } = {}) {
  let estado = ESTADO_GRABADOR.INACTIVO;
  let escenario = null;
  let entorno = null;
  let cuadros = [];
  let marcas = [];
  let inicio = null; // marcaTiempo del primer cuadro grabado
  let ultimoT = 0;
  let motivoFin = null;

  const limpiar = () => {
    estado = ESTADO_GRABADOR.INACTIVO;
    escenario = null;
    entorno = null;
    cuadros = [];
    marcas = [];
    inicio = null;
    ultimoT = 0;
    motivoFin = null;
  };

  const detenerPor = (motivo) => {
    estado = ESTADO_GRABADOR.DETENIDO;
    motivoFin = motivo;
  };

  return {
    get estado() {
      return estado;
    },

    iniciar({ consentimiento, escenario: esc, entorno: ent = {} } = {}) {
      if (consentimiento !== true) {
        throw new ErrorRegistro("Se necesita el consentimiento de la persona antes de grabar.");
      }
      const normalizado = normalizarEscenario(esc);
      limpiar();
      escenario = normalizado;
      entorno = {
        modelo: texto(ent.modelo, 60) || null,
        versionMediapipe: texto(ent.versionMediapipe, 20) || null,
        delegado: texto(ent.delegado, 10) || null,
      };
      estado = ESTADO_GRABADOR.GRABANDO;
    },

    agregar(resultado) {
      if (estado !== ESTADO_GRABADOR.GRABANDO || !resultado) return "ignorado";
      const { marcaTiempo, ancho, alto } = resultado;
      if (!esNumero(marcaTiempo) || !esNumero(ancho) || !esNumero(alto) || ancho <= 0 || alto <= 0) return "ignorado";
      if (inicio === null) inicio = marcaTiempo;
      const t = Math.round(marcaTiempo - inicio);
      if (t < ultimoT) return "ignorado"; // fuera de orden
      if (t > duracionMaximaMs) {
        detenerPor("limite-tiempo");
        return "limite";
      }
      // Lista blanca: nada que no sean estos cinco campos sale del resultado.
      cuadros.push({ t, w: ancho, h: alto, p: copiarPuntos(resultado.puntos), m: copiarPuntos(resultado.puntosMundo) });
      ultimoT = t;
      if (cuadros.length >= maxCuadros) {
        detenerPor("limite-cuadros");
        return "limite";
      }
      return "grabado";
    },

    marcar(textoMarca) {
      if (estado !== ESTADO_GRABADOR.GRABANDO || cuadros.length === 0) return false;
      if (marcas.length >= MAX_MARCAS) return false;
      const contenido = texto(textoMarca, MAX_MARCA);
      if (!contenido) return false;
      marcas.push({ t: ultimoT, texto: contenido });
      return true;
    },

    detener() {
      if (estado === ESTADO_GRABADOR.GRABANDO) detenerPor("manual");
    },

    descartar() {
      limpiar();
    },

    resumen() {
      const duracionMs = cuadros.length ? cuadros[cuadros.length - 1].t : 0;
      return {
        estado,
        cuadros: cuadros.length,
        duracionMs,
        restanteMs: Math.max(0, duracionMaximaMs - duracionMs),
        marcas: marcas.length,
        motivoFin,
      };
    },

    exportar() {
      if (estado !== ESTADO_GRABADOR.DETENIDO || cuadros.length === 0) return null;
      const primero = cuadros[0];
      return {
        formato: FORMATO_REGISTRO,
        version: VERSION_REGISTRO,
        // Solo la fecha local (sin hora): suficiente para ordenar las pruebas.
        fecha: fechaLocal(new Date()),
        escenario: { ...escenario },
        entorno: { ...entorno, resolucion: { ancho: primero.w, alto: primero.h } },
        puntosPorCuadro: NUM_PUNTOS,
        campos: ["x", "y", "z", "visibility"],
        duracionMs: cuadros[cuadros.length - 1].t,
        motivoFin,
        marcas: marcas.map((m) => ({ ...m })),
        cuadros: cuadros.map((c) => ({ ...c })),
      };
    },
  };
}

/** Texto JSON del registro (una línea por cuadro para que sea legible). */
export function serializarRegistro(registro) {
  const { cuadros, ...cabecera } = registro;
  const lineas = cuadros.map((c) => JSON.stringify(c));
  const base = JSON.stringify(cabecera, null, 2);
  return `${base.slice(0, -2)},\n  "cuadros": [\n    ${lineas.join(",\n    ")}\n  ]\n}\n`;
}

/** Nombre de archivo sugerido (solo código anónimo, complexión, ropa y fecha). */
export function nombreArchivoRegistro(registro) {
  const limpio = (v) => String(v ?? "").replace(/[^A-Za-z0-9-]/g, "");
  const { codigo, complexion, ropa } = registro.escenario;
  return `mi-vestidor-${limpio(codigo)}-${limpio(complexion)}-${limpio(ropa)}-${limpio(registro.fecha)}${EXTENSION_REGISTRO}`;
}

const validarPuntos = (lista, contexto) => {
  if (lista === null) return;
  if (!Array.isArray(lista) || lista.length !== NUM_PUNTOS) throw new ErrorRegistro(`${contexto}: se esperaban ${NUM_PUNTOS} puntos.`);
  for (const p of lista) {
    if (!Array.isArray(p) || p.length !== 4 || !p.every((v) => v === null || esNumero(v))) {
      throw new ErrorRegistro(`${contexto}: punto mal formado.`);
    }
  }
};

/**
 * Valida un registro leído de disco. Devuelve el mismo objeto o lanza
 * ErrorRegistro. Rechaza campos de imagen por si alguien editó el archivo.
 */
export function validarRegistro(registro) {
  if (!registro || typeof registro !== "object") throw new ErrorRegistro("El registro no es un objeto JSON.");
  if (registro.formato !== FORMATO_REGISTRO) throw new ErrorRegistro("No es un registro de MI VESTIDOR.");
  if (registro.version !== VERSION_REGISTRO) throw new ErrorRegistro(`Versión de registro no compatible: ${registro.version}.`);
  normalizarEscenario(registro.escenario);
  if (!Array.isArray(registro.cuadros) || registro.cuadros.length === 0) throw new ErrorRegistro("El registro no tiene cuadros.");
  let previo = -1;
  registro.cuadros.forEach((c, i) => {
    const claves = Object.keys(c ?? {}).sort().join(",");
    if (claves !== "h,m,p,t,w") throw new ErrorRegistro(`Cuadro ${i}: campos inesperados (${claves}).`);
    if (!esNumero(c.t) || c.t < previo) throw new ErrorRegistro(`Cuadro ${i}: tiempo inválido.`);
    if (!esNumero(c.w) || !esNumero(c.h) || c.w <= 0 || c.h <= 0) throw new ErrorRegistro(`Cuadro ${i}: dimensiones inválidas.`);
    validarPuntos(c.p, `Cuadro ${i} (puntos)`);
    validarPuntos(c.m, `Cuadro ${i} (puntos de mundo)`);
    previo = c.t;
  });
  if (registro.cuadros[registro.cuadros.length - 1].t > DURACION_MAXIMA_MS) throw new ErrorRegistro("El registro supera los 90 segundos.");
  return registro;
}

const expandirPuntos = (lista) =>
  lista === null ? null : lista.map(([x, y, z, visibility]) => ({ x, y, z, visibility: visibility ?? undefined }));

/**
 * Convierte un cuadro guardado en el MISMO formato que entrega
 * useDeteccionCorporal ({ puntos, puntosMundo, marcaTiempo, ancho, alto }).
 * marcaTiempo arranca en 1 (MediaPipe y el filtro exigen tiempos > 0).
 */
export function expandirCuadro(cuadro) {
  return {
    puntos: expandirPuntos(cuadro.p),
    puntosMundo: expandirPuntos(cuadro.m),
    marcaTiempo: cuadro.t + 1,
    ancho: cuadro.w,
    alto: cuadro.h,
  };
}
