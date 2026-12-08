// Estado del editor de puntos de ajuste (etapa E3). Lógica pura, sin React
// ni navegador: el componente solo la llama y dibuja el resultado.
//
// Cada función devuelve un estado NUEVO (inmutable), apto para useReducer.
// Coordenadas en UV 0..1 sobre la foto, lados de la IMAGEN (formato v1).

import { escribirPuntosAjuste } from "../../../mi-vestidor/tipos/registroTipos.js";

export const MAX_HISTORIAL = 100;
// Diferencia entre lados (UV) desde la que se avisa de asimetría.
export const TOLERANCIA_SIMETRIA = 0.03;

// Posición inicial de un punto que se coloca a mano sin pareja.
const POSICION_INICIAL = Object.freeze({ limiteSuperior: 0.05, cuelloCentro: 0.15, limiteInferior: 0.95 });

const limitar = (v) => Math.min(1, Math.max(0, v));
const redondear = (v) => Math.round(v * 10000) / 10000;
const copiarPuntos = (puntos) => Object.fromEntries(Object.entries(puntos).map(([id, p]) => [id, p ? { ...p } : null]));
const definicionDe = (tipo, id) => tipo.puntos.find((p) => p.id === id);

/**
 * Crea el estado inicial.
 * @param datos {
 *   tipo,                      tipo registrado (TIPO_CAMISETA)
 *   imagen: { ancho, alto },   dimensiones de la foto ORIGINAL
 *   puntos,                    { id: { x, y, confianza?, origen?, motivo? } | null }
 *   base,                      JSON de anclajes sobre el que se guardará (conserva
 *                              «frente», notas, etc.); {} si es nuevo
 *   origen,                    "deteccion" | "guardado" | "importado"
 * }
 */
export function crearEstadoEditor({ tipo, imagen, puntos, base = {}, origen = "deteccion" }) {
  const completos = Object.fromEntries(tipo.puntos.map((p) => [p.id, puntos?.[p.id] ? { ...puntos[p.id] } : null]));
  const estado = {
    tipo,
    imagen: { ancho: imagen.ancho, alto: imagen.alto },
    base,
    origen,
    original: copiarPuntos(completos),
    puntos: completos,
    revisados: {},
    seleccionado: null,
    espejo: false,
    atras: [],
    adelante: [],
  };
  const primero = tipo.puntos.find((p) => necesitaRevision(estado, p.id)) ?? tipo.puntos[0];
  return { ...estado, seleccionado: primero.id };
}

/** Estado visual de un punto: falta | revisado | baja | media | alta | manual | guardado | espejo. */
export function estadoPunto(estado, id) {
  const p = estado.puntos[id];
  if (!p) return "falta";
  if (estado.revisados[id]) return "revisado";
  if (p.origen === "espejo") return "baja"; // movido por su pareja: hay que mirarlo
  if (p.confianza) return p.confianza;
  return p.origen === "manual" ? "manual" : "guardado";
}

/** El punto falta o tiene confianza baja y nadie lo ha revisado. */
export const necesitaRevision = (estado, id) => ["falta", "baja"].includes(estadoPunto(estado, id));

// Guarda una instantánea para deshacer.
const conHistorial = (estado) => ({
  ...estado,
  atras: [...estado.atras, { puntos: copiarPuntos(estado.puntos), revisados: { ...estado.revisados } }].slice(-MAX_HISTORIAL),
  adelante: [],
});

/** Eje de simetría de la prenda (x): centro de los hombros, o 0,5. */
export function ejePrenda(estado) {
  const { hombroIzquierdo: a, hombroDerecho: b } = estado.puntos;
  return a && b ? (a.x + b.x) / 2 : 0.5;
}

// Aplica la posición respetando el tipo de movimiento del punto.
function ubicar(estado, id, x, y, origen) {
  const definicion = definicionDe(estado.tipo, id);
  const anterior = estado.puntos[id];
  const nuevo = {
    ...(anterior ?? {}),
    x: definicion.movimiento === "vertical" ? 0.5 : redondear(limitar(x)),
    y: redondear(limitar(y)),
    origen: origen ?? (anterior ? "editado" : "manual"),
  };
  if (!anterior) delete nuevo.confianza;
  const puntos = { ...estado.puntos, [id]: nuevo };
  if (estado.espejo && definicion.pareja) {
    const eje = ejePrenda({ ...estado, puntos });
    puntos[definicion.pareja] = { ...(estado.puntos[definicion.pareja] ?? {}), x: redondear(limitar(2 * eje - nuevo.x)), y: nuevo.y, origen: "espejo" };
    delete puntos[definicion.pareja].confianza;
  }
  return puntos;
}

/**
 * Mueve un punto a (x, y). registrar = false para los pasos intermedios de
 * un arrastre (la instantánea se tomó con iniciarCambio).
 */
export function moverPunto(estado, id, x, y, { registrar = true } = {}) {
  if (!definicionDe(estado.tipo, id) || !Number.isFinite(x) || !Number.isFinite(y)) return estado;
  const base = registrar ? conHistorial(estado) : estado;
  return { ...base, puntos: ubicar(base, id, x, y), revisados: { ...base.revisados, [id]: true }, seleccionado: id };
}

/** Desplaza un punto (teclado o botones). dx, dy en UV. */
export function desplazarPunto(estado, id, dx, dy, opciones) {
  const p = estado.puntos[id];
  if (!p) return estado;
  return moverPunto(estado, id, p.x + dx, p.y + dy, opciones);
}

/** Instantánea antes de un arrastre. */
export const iniciarCambio = (estado) => conHistorial(estado);

/** Posición propuesta para colocar un punto que falta. */
export function posicionSugerida(estado, id) {
  const definicion = definicionDe(estado.tipo, id);
  const pareja = definicion.pareja && estado.puntos[definicion.pareja];
  if (pareja) return { x: limitar(2 * ejePrenda(estado) - pareja.x), y: pareja.y };
  return { x: 0.5, y: POSICION_INICIAL[id] ?? 0.5 };
}

/** Coloca un punto que falta (en la posición indicada o en la sugerida). */
export function colocarPunto(estado, id, posicion = null) {
  const { x, y } = posicion ?? posicionSugerida(estado, id);
  const base = conHistorial(estado);
  return { ...base, puntos: ubicar(base, id, x, y, "manual"), revisados: { ...base.revisados, [id]: true }, seleccionado: id };
}

/** La persona confirma un punto sin moverlo. */
export function marcarRevisado(estado, id) {
  if (!estado.puntos[id] || estado.revisados[id]) return estado;
  const base = conHistorial(estado);
  return { ...base, revisados: { ...base.revisados, [id]: true } };
}

export const seleccionar = (estado, id) => (definicionDe(estado.tipo, id) ? { ...estado, seleccionado: id } : estado);
export const alternarEspejo = (estado) => ({ ...estado, espejo: !estado.espejo });
export const puedeDeshacer = (estado) => estado.atras.length > 0;
export const puedeRehacer = (estado) => estado.adelante.length > 0;

export function deshacer(estado) {
  if (!estado.atras.length) return estado;
  const previo = estado.atras[estado.atras.length - 1];
  return {
    ...estado,
    puntos: previo.puntos,
    revisados: previo.revisados,
    atras: estado.atras.slice(0, -1),
    adelante: [...estado.adelante, { puntos: copiarPuntos(estado.puntos), revisados: { ...estado.revisados } }],
  };
}

export function rehacer(estado) {
  if (!estado.adelante.length) return estado;
  const siguiente = estado.adelante[estado.adelante.length - 1];
  return {
    ...estado,
    puntos: siguiente.puntos,
    revisados: siguiente.revisados,
    adelante: estado.adelante.slice(0, -1),
    atras: [...estado.atras, { puntos: copiarPuntos(estado.puntos), revisados: { ...estado.revisados } }],
  };
}

/** Vuelve a los puntos con los que se abrió el editor (se puede deshacer). */
export function restaurarOriginal(estado) {
  const base = conHistorial(estado);
  return { ...base, puntos: copiarPuntos(estado.original), revisados: {} };
}

/** Hay cambios respecto a los puntos con los que se abrió el editor. */
export const hayCambios = (estado) =>
  estado.tipo.puntos.some((p) => {
    const a = estado.puntos[p.id], b = estado.original[p.id];
    return Boolean(a) !== Boolean(b) || (a && (a.x !== b.x || a.y !== b.y));
  });

// ---------------------------------------------------------------- validación

const regla = (mensaje, puntos) => ({ mensaje, puntos });

/**
 * Valida los puntos de una camiseta.
 * @returns {{ valido, faltan, errores: [{ mensaje, puntos }], avisos: [...], anclajes }}
 * anclajes es el JSON v1 listo para guardar (null si hay errores).
 */
export function validarEditor(estado) {
  const { tipo, puntos: p } = estado;
  const faltan = tipo.puntos.filter((d) => !p[d.id]).map((d) => d.id);
  const errores = [];
  const avisos = [];
  if (faltan.length) {
    const nombres = faltan.map((id) => definicionDe(tipo, id).nombre.toLowerCase());
    errores.push(regla(`Falta${faltan.length > 1 ? "n" : ""} ${faltan.length} punto${faltan.length > 1 ? "s" : ""}: ${nombres.join(", ")}.`, faltan));
  }
  const hay = (...ids) => ids.every((id) => p[id]);

  for (const [izq, der, nombre] of [
    ["hombroIzquierdo", "hombroDerecho", "hombros"],
    ["axilaIzquierda", "axilaDerecha", "axilas"],
    ["dobladilloIzquierdo", "dobladilloDerecho", "esquinas inferiores"],
    ["punoIzquierdoSuperior", "punoDerechoSuperior", "puños (arriba)"],
    ["punoIzquierdoInferior", "punoDerechoInferior", "puños (abajo)"],
  ]) {
    if (hay(izq, der) && !(p[izq].x < p[der].x)) errores.push(regla(`Los ${nombre} están invertidos: el izquierdo debe quedar a la izquierda de la foto.`, [izq, der]));
  }
  for (const [lado, h, a, d, ps, pi] of [
    ["izquierdo", "hombroIzquierdo", "axilaIzquierda", "dobladilloIzquierdo", "punoIzquierdoSuperior", "punoIzquierdoInferior"],
    ["derecho", "hombroDerecho", "axilaDerecha", "dobladilloDerecho", "punoDerechoSuperior", "punoDerechoInferior"],
  ]) {
    if (hay("limiteSuperior", h, a, d, "limiteInferior")) {
      const orden = p.limiteSuperior.y < p[h].y && p[h].y < p[a].y && p[a].y < p[d].y && p[d].y <= p.limiteInferior.y;
      if (!orden) errores.push(regla(`Lado ${lado}: de arriba abajo deben ir borde del cuello, hombro, axila, esquina inferior y centro del bajo.`, ["limiteSuperior", h, a, d, "limiteInferior"]));
    }
    if (hay(ps, h)) {
      const afuera = lado === "izquierdo" ? p[ps].x < p[h].x : p[ps].x > p[h].x;
      if (!afuera) errores.push(regla(`Lado ${lado}: el borde de la manga debe quedar más afuera que el hombro.`, [ps, h]));
    }
    if (hay(ps, pi) && !(p[ps].y < p[pi].y)) errores.push(regla(`Lado ${lado}: en el puño, la esquina de arriba debe quedar por encima de la de abajo.`, [ps, pi]));
    if (hay(pi, a)) {
      const afuera = lado === "izquierdo" ? p[pi].x < p[a].x : p[pi].x > p[a].x;
      if (!afuera) avisos.push(regla(`Lado ${lado}: la esquina de abajo del puño suele quedar más afuera que la axila.`, [pi, a]));
    }
  }
  if (hay("limiteSuperior", "cuelloCentro", "hombroIzquierdo", "hombroDerecho")) {
    const ok = p.limiteSuperior.y < p.cuelloCentro.y && p.cuelloCentro.y < Math.min(p.hombroIzquierdo.y, p.hombroDerecho.y);
    if (!ok) errores.push(regla("El centro del cuello debe quedar entre el borde superior del cuello y la línea de los hombros.", ["limiteSuperior", "cuelloCentro", "hombroIzquierdo", "hombroDerecho"]));
  }

  // Simetría (solo aviso: la foto puede estar algo girada). El eje es la
  // mediana de los centros de las parejas: mover un solo punto no lo arrastra.
  const centros = tipo.puntos.filter((d) => d.pareja && d.id < d.pareja && hay(d.id, d.pareja)).map((d) => (p[d.id].x + p[d.pareja].x) / 2).sort((a, b) => a - b);
  const eje = centros.length ? centros[Math.floor(centros.length / 2)] : 0.5;
  for (const d of tipo.puntos) {
    if (!d.pareja || d.id > d.pareja || !hay(d.id, d.pareja)) continue;
    const a = p[d.id], b = p[d.pareja];
    const diferencia = Math.max(Math.abs(a.x - eje + (b.x - eje)), Math.abs(a.y - b.y));
    if (diferencia > TOLERANCIA_SIMETRIA) {
      avisos.push(regla(`${definicionDe(tipo, d.id).nombre} y su pareja no son simétricos (${Math.round(diferencia * 100)} %). Comprueba que la foto esté recta.`, [d.id, d.pareja]));
    }
  }
  const sinRevisar = tipo.puntos.filter((d) => p[d.id] && necesitaRevision(estado, d.id)).map((d) => d.id);
  if (sinRevisar.length) avisos.push(regla(`Hay ${sinRevisar.length} punto${sinRevisar.length > 1 ? "s" : ""} con confianza baja sin revisar.`, sinRevisar));

  let anclajes = null;
  if (!errores.length) {
    anclajes = construirAnclajes(estado);
    try {
      tipo.normalizarAnclajes(anclajes);
    } catch (error) {
      errores.push(regla(`Los puntos no forman una prenda válida: ${error.message}`, []));
      anclajes = null;
    }
  }
  return { valido: !errores.length, faltan, errores, avisos, anclajes };
}

/** JSON de anclajes v1 con los puntos actuales sobre la base (escribirPuntosAjuste). */
export function construirAnclajes(estado) {
  const imagen = { ancho: estado.imagen.ancho, alto: estado.imagen.alto };
  // Con una base (configuración guardada o importada) se conservan sus
  // campos y su orden; solo cambian los puntos.
  const base = Object.keys(estado.base ?? {}).length
    ? { ...estado.base, imagen }
    : {
        version: estado.tipo.versionAnclajes,
        coordenadas: "UV 0..1 sobre la imagen; origen arriba-izquierda",
        lados: "imagen",
        tipo: "preparada en el editor (pendiente de publicación)",
        imagen,
      };
  return escribirPuntosAjuste(estado.tipo, estado.puntos, base);
}
