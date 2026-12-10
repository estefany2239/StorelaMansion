import { CONFIG_VESTIDO } from "../utils/configVestido.js";
import { normalizarAnclajesVestido } from "../utils/anclajesVestido.js";
import { crearDeformadorVestido, perfilVerticalVestido } from "../utils/mallaVestido.js";
import { crearSeguidorVestido } from "../utils/seguimientoVestido.js";
import { crearMascaraBrazosVestido } from "../utils/mascaraBrazosVestido.js";
import { crearCapaCamiseta } from "./capaCamiseta.js";

// Capa del VESTIDO virtual.
//
// Usa el MISMO ciclo de vida que las demás prendas (crearCapaCamiseta, sin
// modificarla: carga de anclajes, Three.js, textura, estados, errores y
// destrucción). Piezas propias del vestido:
//   anclajes (anclajesVestido) → malla (mallaVestido) → seguimiento
//   (seguimientoVestido: brazos del buzo + rodillas) → renderizador
//   (renderizadorVestido: el compartido + la pasada de la máscara).
//
// La máscara de brazos y manos se calcula en cada cuadro justo después de
// deformar el vestido, con los mismos puntos que recibió el seguidor (la
// capa compartida le pasa los 33 puntos de la detección, sin cambiarlos).
// Para eso la capa del vestido envuelve dos piezas:
// - el seguidor guarda los puntos del cuadro;
// - el deformador, tras deformar, actualiza la máscara.
// Ninguna otra prenda usa estas piezas.

const cargarRenderizadorVestido = () => import("./renderizadorVestido.js");

// ---------------------------------------------------------------------------
// CALIBRACIÓN DEL ESCOTE Y LOS TIRANTES — SOLO DESARROLLO (opción A).
//
// Con el servidor de desarrollo (npm run dev) y un parámetro mv-… en la URL
// de la tienda, el vestido usa una COPIA de la configuración con estos
// valores (fracciones de S = ancho entre los puntos de los hombros):
//   ?mv-escote=0.22    centro del escote bajo la línea de los hombros
//   &mv-apoyo=0.15     extremo de los tirantes sobre esa línea
//   &mv-tirantes=0.7   separación de los tirantes
//   &mv-corpino=0.9    escala vertical del corpiño (escote → axila)
//   (?mv-calibrar sola activa la calibración con los valores actuales)
// En vivo, desde la consola del navegador:
//   calibrarVestido({ escote: 0.2 })   cambia valores (sin recargar)
//   calibrarVestido()                   muestra valores y medidas del cuadro
// Nada se guarda: al recargar sin parámetros vuelve la configuración del
// archivo. En producción no hace nada (ni lee la URL ni crea la función).
// ---------------------------------------------------------------------------

export const PARAMETROS_CALIBRACION = Object.freeze({
  escote: Object.freeze({ clave: "alturaEscote", url: "mv-escote", min: 0, max: 0.6 }),
  apoyo: Object.freeze({ clave: "alturaTirante", url: "mv-apoyo", min: -0.1, max: 0.4 }),
  tirantes: Object.freeze({ clave: "separacionTirantes", url: "mv-tirantes", min: 0.4, max: 1.1 }),
  corpino: Object.freeze({ clave: "escalaVerticalCuerpo", url: "mv-corpino", min: 0.6, max: 1.3 }),
});

/** Valida un valor de calibración; null si no es un número dentro de su rango. */
function valorCalibracion(nombre, valor) {
  const p = PARAMETROS_CALIBRACION[nombre];
  const n = typeof valor === "string" && valor.trim() !== "" ? Number(valor) : valor;
  return p && typeof n === "number" && Number.isFinite(n) && n >= p.min && n <= p.max ? n : null;
}

/**
 * Lee la calibración de la cadena de búsqueda de la URL.
 * Devuelve { activa, valores: { escote?, … }, avisos: [texto] }.
 */
export function leerCalibracionURL(busqueda) {
  const parametros = new URLSearchParams(busqueda ?? "");
  const valores = {};
  const avisos = [];
  let activa = parametros.has("mv-calibrar");
  for (const [nombre, p] of Object.entries(PARAMETROS_CALIBRACION)) {
    if (!parametros.has(p.url)) continue;
    activa = true;
    const v = valorCalibracion(nombre, parametros.get(p.url));
    if (v === null) avisos.push(`${p.url} ignorado: debe ser un número entre ${p.min} y ${p.max}.`);
    else valores[nombre] = v;
  }
  return { activa, valores, avisos };
}

/**
 * Configuración calibrable: copia de `base` con `cuerpo` modificable y los
 * valores aplicados. `ajustar(valores)` la cambia en vivo (el deformador
 * lee config.cuerpo en cada cuadro); devuelve los avisos.
 */
export function crearConfigCalibrable(base, valores = {}) {
  const cuerpo = { ...base.cuerpo };
  const config = { ...base, cuerpo };
  const ajustar = (nuevos) => {
    const avisos = [];
    for (const [nombre, valor] of Object.entries(nuevos ?? {})) {
      const p = PARAMETROS_CALIBRACION[nombre];
      if (!p) {
        avisos.push(`«${nombre}» no es un parámetro (usa ${Object.keys(PARAMETROS_CALIBRACION).join(", ")}).`);
        continue;
      }
      if (valor === null && (nombre === "escote" || nombre === "tirantes")) {
        cuerpo[p.clave] = null; // vuelve a la proporción de la foto
        continue;
      }
      const v = valorCalibracion(nombre, valor);
      if (v === null) avisos.push(`${nombre} ignorado: debe ser un número entre ${p.min} y ${p.max}.`);
      else cuerpo[p.clave] = v;
    }
    return avisos;
  };
  const leer = () => Object.fromEntries(Object.entries(PARAMETROS_CALIBRACION).map(([nombre, p]) => [nombre, cuerpo[p.clave]]));
  const avisos = ajustar(valores);
  return { config, ajustar, leer, avisos };
}

const esDesarrollo = () => typeof import.meta.env === "object" && import.meta.env?.DEV === true;

/** Seguidor del vestido que recuerda los puntos del último cuadro. */
function crearSeguidorConPuntos(config, cuadro) {
  const seguidor = crearSeguidorVestido(config);
  return {
    actualizar(puntos, marcaTiempo, marco) {
      cuadro.puntos = puntos;
      return seguidor.actualizar(puntos, marcaTiempo, marco);
    },
    reiniciar() {
      cuadro.puntos = null;
      seguidor.reiniciar();
    },
  };
}

/** Deformador del vestido que, tras cada cuadro, actualiza la máscara. */
function crearDeformadorConMascara(anclajes, config, mascara, cuadro) {
  const deformador = crearDeformadorVestido(anclajes, config);
  const vaciar = () => mascara.actualizar(null, null, null, null);
  cuadro.topologia = deformador.topologia;
  cuadro.diagnostico = deformador.diagnostico;
  return {
    topologia: deformador.topologia,
    posiciones: deformador.posiciones,
    sombras: deformador.sombras,
    diagnostico: deformador.diagnostico,
    marco: (medidas) => deformador.marco(medidas),
    actualizar(marco, estado) {
      cuadro.marco = marco;
      const valido = deformador.actualizar(marco, estado);
      if (valido) mascara.actualizar(cuadro.puntos, marco, estado, deformador.diagnostico);
      else vaciar();
      return valido;
    },
    reiniciar() {
      deformador.reiniciar();
      vaciar();
    },
    establecerAbdomen: (valor) => deformador.establecerAbdomen(valor),
    get abdomen() {
      return deformador.abdomen;
    },
  };
}

/**
 * Medidas del último cuadro para la calibración (en fracciones de S):
 * relación L/S, y dónde quedan el extremo de los tirantes, el centro del
 * escote y la axila respecto a la línea de los hombros (+ = por debajo).
 */
function medidasCalibracion(cuadro, config) {
  const { marco, topologia, diagnostico } = cuadro;
  const e = diagnostico?.escalas;
  if (!marco || !topologia || !e) return null;
  const S = marco.anchoHombros;
  const perfil = perfilVerticalVestido(topologia, e, config);
  const { tirantes: T, cuello: C, axila: A } = topologia.niveles;
  const extremo = -config.cuerpo.alturaTirante; // el extremo se coloca ahí
  const r = (x) => Math.round(x * 1000) / 1000;
  return {
    "L/S": r(marco.largoTorso / S),
    "S (px)": Math.round(S),
    tirantes: r(extremo),
    escote: r(extremo + (perfil.v(C) - perfil.v(T)) / S),
    axila: r(extremo + (perfil.v(A) - perfil.v(T)) / S),
    "separación tirantes": r((e.kxTir * topologia.anchos.tirantes) / S),
  };
}

export function crearCapaVestido(opciones) {
  let config = opciones?.config ?? CONFIG_VESTIDO;
  // Calibración (solo desarrollo, y solo si la URL la pide; nunca con una
  // configuración explícita, como en las pruebas).
  let calibracion = null;
  if (!opciones?.config && esDesarrollo() && typeof window !== "undefined") {
    const leida = leerCalibracionURL(window.location?.search);
    if (leida.activa) {
      calibracion = crearConfigCalibrable(CONFIG_VESTIDO, leida.valores);
      config = calibracion.config;
      for (const aviso of [...leida.avisos, ...calibracion.avisos]) console.warn(`[calibración del vestido] ${aviso}`);
      console.info("[calibración del vestido] activa:", calibracion.leer());
    }
  }
  const mascara = crearMascaraBrazosVestido(config.mascara);
  const cuadro = { puntos: null };
  const capa = crearCapaCamiseta({
    cargarRenderizador: cargarRenderizadorVestido,
    ...opciones,
    config,
    opcionesRenderizador: { ...opciones?.opcionesRenderizador, mascaraVestido: mascara },
    piezas: {
      normalizarAnclajes: normalizarAnclajesVestido,
      crearDeformador: (anclajes, cfg) => crearDeformadorConMascara(anclajes, cfg, mascara, cuadro),
      // La capa compartida llama crearSeguidorBrazos(config.brazos): el
      // seguidor del vestido necesita la configuración completa.
      crearSeguidorBrazos: () => crearSeguidorConPuntos(config, cuadro),
    },
  });
  // Pruebas y desarrollo: la máscara del último cuadro.
  Object.defineProperty(capa, "mascara", { get: () => mascara });
  if (calibracion) {
    const calibrar = (valores) => {
      if (valores !== undefined) for (const aviso of calibracion.ajustar(valores)) console.warn(`[calibración del vestido] ${aviso}`);
      const estado = { valores: calibracion.leer(), cuadro: medidasCalibracion(cuadro, config) };
      console.table?.({ ...estado.valores, ...(estado.cuadro ?? {}) });
      return estado;
    };
    window.calibrarVestido = calibrar;
    const destruir = capa.destruir;
    capa.destruir = (...args) => {
      if (window.calibrarVestido === calibrar) delete window.calibrarVestido;
      return destruir.apply(capa, args);
    };
  }
  return capa;
}
