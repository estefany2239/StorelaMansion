import { CONFIG_PANTALON } from "../utils/configPantalon.js";
import { normalizarAnclajesPantalon } from "../utils/anclajesPantalon.js";
import { crearDeformadorPantalon } from "../utils/mallaPantalon.js";
import { crearSeguidorPantalon } from "../utils/seguimientoPantalon.js";
import { crearMascaraBrazosVestido } from "../utils/mascaraBrazosVestido.js";
import { crearCapaCamiseta } from "./capaCamiseta.js";
import { crearSuperposicionPantalon, lineasCalibracionPantalon } from "./superposicionPantalon.js";
import { dilatar } from "../utils/siluetaCorporal.js";

// Capa del PANTALÓN JOGGER virtual (producto 237).
//
// Usa el MISMO ciclo de vida que las demás prendas (crearCapaCamiseta, sin
// modificarla: carga de anclajes, Three.js, textura, estados, errores y
// destrucción). Piezas propias del pantalón:
//   anclajes (anclajesPantalon) → malla (mallaPantalon) → seguimiento
//   (seguimientoPantalon: brazos del buzo + rodillas/tobillos/talones/puntas
//   de cada pierna).
// Piezas REUTILIZADAS sin modificarlas: el renderizador del vestido
// (renderizadorVestido.js = el compartido + una pasada de máscara) y su
// máscara de brazos y manos (mascaraBrazosVestido.js), con la configuración
// propia del pantalón: las manos que pasan por delante de las caderas o de
// los muslos se ven por encima del pantalón. Sin tirantes que proteger.
//
// Como en el vestido, la capa envuelve dos piezas para actualizar la máscara
// en cada cuadro con los mismos puntos que recibió el seguidor:
// - el seguidor guarda los puntos del cuadro;
// - el deformador, tras deformar, actualiza la máscara.

// Renderizador del pantalón = el del vestido (máscara de manos) + el
// RECORTE por la silueta de la persona (renderizadorPantalon.js).
const cargarRenderizadorPantalon = () => import("./renderizadorPantalon.js");

/**
 * Recorte por silueta: la rejilla de la silueta DILATADA (margen·S) que el
 * renderizador sube como textura; fuera de ella la prenda se borra. Búferes
 * reutilizados entre cuadros. `activo` es false si este cuadro no tiene
 * silueta (entonces no se recorta nada).
 */
export function crearRecortePantalon(config = CONFIG_PANTALON) {
  const recorte = { activo: false, version: 0, cols: 0, rows: 0, factor: 1, anchoCuadro: 0, altoCuadro: 0, datos: null };
  let temporal = null;
  return {
    recorte,
    actualizar(silueta, S) {
      const cr = config.silueta?.recorte;
      if (!silueta || !cr?.activo || !(S > 0)) {
        recorte.activo = false;
        return recorte;
      }
      const n = silueta.cols * silueta.rows;
      if (!recorte.datos || recorte.datos.length !== n) {
        recorte.datos = new Uint8Array(n);
        temporal = new Uint8Array(n);
      }
      dilatar(silueta, Math.ceil((cr.margen * S) / silueta.factor), recorte.datos, temporal);
      recorte.cols = silueta.cols;
      recorte.rows = silueta.rows;
      recorte.factor = silueta.factor;
      recorte.anchoCuadro = silueta.anchoCuadro;
      recorte.altoCuadro = silueta.altoCuadro;
      recorte.activo = true;
      recorte.version += 1;
      return recorte;
    },
    desactivar() {
      recorte.activo = false;
    },
  };
}

// ---------------------------------------------------------------------------
// CALIBRACIÓN — SOLO DESARROLLO.
//
// Con el servidor de desarrollo (npm run dev) y un parámetro mv-… en la URL
// de la tienda, el pantalón usa una COPIA de la configuración:
//   ?mv-cintura=0.15          borde de la cintura sobre las caderas (× L)
//   &mv-tiro=0.9              escala vertical del tiro (× la horizontal)
//   &mv-entrepierna-min=0.25  entrepierna: mínimo bajo las caderas (× L)
//   &mv-entrepierna-max=0.5   entrepierna: máximo bajo las caderas (× L)
//   &mv-cadera=1.55           ancho visible = × distancia entre caderas
//   &mv-cadera-min=0.8        límite inferior de ese ancho (× hombros)
//   &mv-cadera-max=1.15       límite superior de ese ancho (× hombros)
//   &mv-curva-piernas=0.72    ancho visible / ancho en plano de las perneras
//   (?mv-calibrar sola activa la calibración con los valores actuales)
// Con la calibración activa se dibuja además la SUPERPOSICIÓN de calibración
// (superposicionPantalon.js): referencias del cuerpo, cintura, entrepierna,
// cadera, perneras y un panel con los valores de ajuste y avisos.
// En vivo, desde la consola del navegador:
//   calibrarPantalon({ cintura: 0.14 })  cambia valores (sin recargar)
//   calibrarPantalon()                    muestra valores y lectura del cuadro
//   calibrarPantalon.superposicion(false) oculta / muestra la superposición
// Nada se guarda. En producción no hace nada (ni lee la URL ni crea la función).
// ---------------------------------------------------------------------------

export const PARAMETROS_CALIBRACION_PANTALON = Object.freeze({
  cintura: Object.freeze({ grupo: "cuerpo", clave: "alturaCintura", url: "mv-cintura", min: 0, max: 0.8 }),
  tiro: Object.freeze({ grupo: "cuerpo", clave: "escalaTiro", url: "mv-tiro", min: 0.6, max: 1.3 }),
  entrepiernaMin: Object.freeze({ grupo: "cuerpo", clave: "entrepiernaMin", url: "mv-entrepierna-min", min: 0, max: 0.6 }),
  entrepiernaMax: Object.freeze({ grupo: "cuerpo", clave: "entrepiernaMax", url: "mv-entrepierna-max", min: 0.1, max: 0.8 }),
  cadera: Object.freeze({ grupo: "cuerpo", clave: "anchoCadera", url: "mv-cadera", min: 1, max: 2.5 }),
  caderaMin: Object.freeze({ grupo: "cuerpo", clave: "caderaMinS", url: "mv-cadera-min", min: 0.5, max: 1.6 }),
  caderaMax: Object.freeze({ grupo: "cuerpo", clave: "caderaMaxS", url: "mv-cadera-max", min: 0.6, max: 1.8 }),
  curvaPiernas: Object.freeze({ grupo: "curvatura", clave: "piernas", url: "mv-curva-piernas", min: 0.64, max: 1 }),
});

function valorCalibracion(nombre, valor) {
  const p = PARAMETROS_CALIBRACION_PANTALON[nombre];
  const n = typeof valor === "string" && valor.trim() !== "" ? Number(valor) : valor;
  return p && typeof n === "number" && Number.isFinite(n) && n >= p.min && n <= p.max ? n : null;
}

/** Lee la calibración de la cadena de búsqueda de la URL: { activa, valores, avisos }. */
export function leerCalibracionPantalonURL(busqueda) {
  const parametros = new URLSearchParams(busqueda ?? "");
  const valores = {};
  const avisos = [];
  let activa = parametros.has("mv-calibrar");
  for (const [nombre, p] of Object.entries(PARAMETROS_CALIBRACION_PANTALON)) {
    if (!parametros.has(p.url)) continue;
    activa = true;
    const v = valorCalibracion(nombre, parametros.get(p.url));
    if (v === null) avisos.push(`${p.url} ignorado: debe ser un número entre ${p.min} y ${p.max}.`);
    else valores[nombre] = v;
  }
  return { activa, valores, avisos };
}

/**
 * Configuración calibrable: copia de `base` con `cuerpo`, `piernas` y
 * `curvatura` modificables (el deformador los lee en cada cuadro).
 */
export function crearConfigPantalonCalibrable(base, valores = {}) {
  const grupos = { cuerpo: { ...base.cuerpo }, piernas: { ...base.piernas }, curvatura: { ...base.curvatura } };
  const config = { ...base, ...grupos };
  const ajustar = (nuevos) => {
    const avisos = [];
    for (const [nombre, valor] of Object.entries(nuevos ?? {})) {
      const p = PARAMETROS_CALIBRACION_PANTALON[nombre];
      if (!p) {
        avisos.push(`«${nombre}» no es un parámetro (usa ${Object.keys(PARAMETROS_CALIBRACION_PANTALON).join(", ")}).`);
        continue;
      }
      const v = valorCalibracion(nombre, valor);
      if (v === null) avisos.push(`${nombre} ignorado: debe ser un número entre ${p.min} y ${p.max}.`);
      else grupos[p.grupo][p.clave] = v;
    }
    if (grupos.cuerpo.caderaMinS > grupos.cuerpo.caderaMaxS) avisos.push("caderaMin es mayor que caderaMax: el ancho de cadera queda fijado en caderaMin.");
    if (grupos.cuerpo.entrepiernaMin > grupos.cuerpo.entrepiernaMax) avisos.push("entrepiernaMin es mayor que entrepiernaMax: la entrepierna queda en entrepiernaMax.");
    return avisos;
  };
  const leer = () => Object.fromEntries(Object.entries(PARAMETROS_CALIBRACION_PANTALON).map(([nombre, p]) => [nombre, grupos[p.grupo][p.clave]]));
  const avisos = ajustar(valores);
  return { config, ajustar, leer, avisos };
}

const esDesarrollo = () => typeof import.meta.env === "object" && import.meta.env?.DEV === true;

/** Seguidor del pantalón que recuerda los puntos del último cuadro. */
function crearSeguidorConPuntos(config, cuadro) {
  const seguidor = crearSeguidorPantalon(config);
  return {
    actualizar(puntos, marcaTiempo, marco) {
      cuadro.puntos = puntos;
      cuadro.marcaPuntos = marcaTiempo;
      return seguidor.actualizar(puntos, marcaTiempo, marco);
    },
    reiniciar() {
      cuadro.puntos = null;
      seguidor.reiniciar();
    },
  };
}

/** Deformador del pantalón que, tras cada cuadro, actualiza la máscara de manos. */
function crearDeformadorConMascara(anclajes, config, mascara, cuadro, recorte) {
  const deformador = crearDeformadorPantalon(anclajes, config);
  const vaciar = () => {
    mascara.actualizar(null, null, null, null);
    recorte?.desactivar();
  };
  cuadro.diagnostico = deformador.diagnostico;
  return {
    topologia: deformador.topologia,
    posiciones: deformador.posiciones,
    sombras: deformador.sombras,
    diagnostico: deformador.diagnostico,
    marco: (medidas) => deformador.marco(medidas),
    actualizar(marco, estado) {
      cuadro.marco = marco;
      cuadro.estado = estado;
      // La silueta solo vale para el cuadro en el que llegó.
      const silueta = cuadro.silueta && cuadro.siluetaMarca === cuadro.marcaPuntos ? cuadro.silueta : null;
      const valido = deformador.actualizar(marco, estado, { silueta, puntos: cuadro.puntos, marcaTiempo: cuadro.marcaPuntos });
      // La máscara solo necesita el ancho de referencia (sin tirantes).
      if (valido) {
        mascara.actualizar(cuadro.puntos, marco, estado, { anchoReferencia: deformador.diagnostico.anchoReferencia, tirantes: null });
        recorte?.actualizar(silueta, deformador.diagnostico.anchoReferencia);
      } else vaciar();
      cuadro.alActualizar?.(valido);
      return valido;
    },
    reiniciar() {
      deformador.reiniciar();
      vaciar();
      cuadro.alActualizar?.(false);
    },
    establecerAbdomen: (valor) => deformador.establecerAbdomen(valor),
    get abdomen() {
      return deformador.abdomen;
    },
  };
}

/**
 * opciones: las de crearCapaCamiseta (contenedor, prenda, fetch, …) más
 *   config                 configuración propia (sin calibración)
 *   calibracion            SOLO PRUEBAS: { valores, crearLienzo } activa la
 *                          calibración y la superposición sin servidor de
 *                          desarrollo (en la tienda se activa por la URL).
 */
export function crearCapaPantalon(opciones) {
  let config = opciones?.config ?? CONFIG_PANTALON;
  let calibracion = null;
  let valoresCalibracion = null;
  let avisosURL = [];
  if (opciones?.calibracion && !opciones?.config) {
    valoresCalibracion = opciones.calibracion.valores ?? {};
  } else if (!opciones?.config && esDesarrollo() && typeof window !== "undefined") {
    const leida = leerCalibracionPantalonURL(window.location?.search);
    if (leida.activa) {
      valoresCalibracion = leida.valores;
      avisosURL = leida.avisos;
    }
  }
  if (valoresCalibracion) {
    calibracion = crearConfigPantalonCalibrable(CONFIG_PANTALON, valoresCalibracion);
    config = calibracion.config;
    for (const aviso of [...avisosURL, ...calibracion.avisos]) console.warn(`[calibración del pantalón] ${aviso}`);
    console.info("[calibración del pantalón] activa:", calibracion.leer());
  }
  const mascara = crearMascaraBrazosVestido(config.mascara);
  const cuadro = { puntos: null, marcaPuntos: null, silueta: null, siluetaMarca: null };
  const recorte = crearRecortePantalon(config);
  // Superposición de calibración: solo con la calibración activa.
  const superposicion = calibracion ? crearSuperposicionPantalon(opciones?.contenedor, { crearLienzo: opciones?.calibracion?.crearLienzo }) : null;
  if (superposicion) {
    cuadro.alActualizar = (valido) => {
      if (valido) superposicion.dibujar(cuadro.diagnostico, cuadro.marco, cuadro.estado, config);
      else superposicion.limpiar();
    };
  }
  const capa = crearCapaCamiseta({
    cargarRenderizador: cargarRenderizadorPantalon,
    ...opciones,
    config,
    opcionesRenderizador: { ...opciones?.opcionesRenderizador, mascaraVestido: mascara, recortePantalon: recorte.recorte },
    piezas: {
      normalizarAnclajes: normalizarAnclajesPantalon,
      crearDeformador: (anclajes, cfg) => crearDeformadorConMascara(anclajes, cfg, mascara, cuadro, recorte),
      // La capa compartida llama crearSeguidorBrazos(config.brazos): el
      // seguidor del pantalón necesita la configuración completa.
      crearSeguidorBrazos: () => crearSeguidorConPuntos(config, cuadro),
    },
  });
  // La silueta del cuadro llega con el resultado de la detección (campo
  // `silueta`, solo si la detección la calcula): se guarda antes de pasar el
  // resultado a la capa compartida, que no la conoce.
  const deteccionCompartida = capa.deteccion;
  capa.deteccion = (resultado) => {
    cuadro.silueta = resultado?.silueta ?? null;
    cuadro.siluetaMarca = resultado?.marcaTiempo ?? null;
    return deteccionCompartida(resultado);
  };
  // Pruebas y desarrollo: la máscara y el diagnóstico del último cuadro.
  Object.defineProperty(capa, "mascara", { get: () => mascara });
  Object.defineProperty(capa, "diagnostico", { get: () => cuadro.diagnostico ?? null });
  Object.defineProperty(capa, "superposicion", { get: () => superposicion });
  Object.defineProperty(capa, "recorte", { get: () => recorte.recorte });
  if (calibracion) {
    const calibrar = (valores) => {
      if (valores !== undefined) for (const aviso of calibracion.ajustar(valores)) console.warn(`[calibración del pantalón] ${aviso}`);
      const estado = { valores: calibracion.leer(), lectura: superposicion.ultima };
      console.table?.(estado.valores);
      console.info(lineasCalibracionPantalon(estado.lectura).join("\n"));
      return estado;
    };
    calibrar.superposicion = (visible = true) => {
      superposicion.activa = visible;
      return superposicion.activa;
    };
    capa.calibrar = calibrar;
    const global = typeof window !== "undefined" ? window : null;
    if (global) global.calibrarPantalon = calibrar;
    const destruir = capa.destruir;
    capa.destruir = (...args) => {
      if (global?.calibrarPantalon === calibrar) delete global.calibrarPantalon;
      superposicion.destruir();
      return destruir.apply(capa, args);
    };
  }
  return capa;
}
