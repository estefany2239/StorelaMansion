import { CONFIG_CAMISETA } from "../utils/configCamiseta.js";
import { ErrorAnclajes, normalizarAnclajes } from "../utils/anclajesCamiseta.js";
import { crearDeformadorCamiseta } from "../utils/mallaCamiseta.js";
import { crearEmparejador, crearSeguidorBrazos } from "../utils/brazosCamiseta.js";

// Capa de la camiseta virtual (etapa 4 de MI VESTIDOR).
//
// Une las piezas de la etapa 4 sin React:
//   anclajes (JSON) → deformador (malla) → brazos (codos) → renderizador.
// Recibe en cada cuadro, por separado, la salida de la etapa 3
// (useMedidasTorso.suscribir) y el resultado de la etapa 2
// (useDeteccionCorporal.suscribir); los empareja por marcaTiempo. No
// modifica esos datos ni la cámara.
//
// Cualquier fallo (anclajes, módulo de Three.js, WebGL2, textura) deja la
// capa en estado ERROR y oculta: la cámara y el seguimiento siguen
// funcionando y la interfaz informa que la prenda no está disponible.
// Nunca se dibuja una prenda sin su textura fuera del modo de desarrollo.

export const ESTADO_CAPA = Object.freeze({
  CARGANDO: "cargando",
  LISTA: "lista",
  ERROR: "error",
  DESTRUIDA: "destruida",
});

export const CODIGO_ERROR_CAPA = Object.freeze({
  ANCLAJES: "anclajes", // JSON ausente o inválido
  MODULO: "modulo", // no se pudo descargar el código de Three.js
  SIN_WEBGL: "sin-webgl",
  TEXTURA: "textura",
  PROCESO: "proceso", // errores repetidos al deformar o dibujar
});

// Cuadros seguidos con error de proceso antes de desactivar la capa.
const MAX_ERRORES_SEGUIDOS = 30;
// Ventana de las estadísticas de tiempo (modo de desarrollo).
const VENTANA_ESTADISTICAS = 60;

const cargarRenderizadorPorDefecto = () => import("./renderizadorThree.js");

const esCancelado = (error, signal) =>
  signal.aborted || error?.name === "AbortError" || error?.codigo === "cancelado";

/**
 * @param opciones {
 *   contenedor,            elemento DOM de la capa (recibe el lienzo).
 *   prenda,                entrada de PRENDAS_VIRTUALES (imagen, anclajes).
 *   sinTextura, alambre,   modos de desarrollo (D6, D11).
 *   abdomen,               forma del abdomen elegida, 0 (recta) … 1 (curva).
 *   alCambiarEstado({ estado, codigo, mensaje }),
 *   alCambiarVisible(visible),
 *   config, cargarRenderizador, fetch, opcionesRenderizador  (pruebas)
 *   piezas { normalizarAnclajes, crearDeformador, crearSeguidorBrazos }:
 *                          opcional, solo para OTROS tipos de prenda
 *                          (render/capaBuzo.js). Sin piezas, la camiseta
 *                          usa exactamente sus módulos de siempre.
 * }
 */
export function crearCapaCamiseta(opciones) {
  const {
    contenedor,
    prenda,
    config = CONFIG_CAMISETA,
    alCambiarEstado,
    alCambiarVisible,
    cargarRenderizador = cargarRenderizadorPorDefecto,
    fetch: descargar = globalThis.fetch,
    opcionesRenderizador = {},
    piezas = {},
  } = opciones;
  const {
    normalizarAnclajes: normalizar = normalizarAnclajes,
    crearDeformador = crearDeformadorCamiseta,
    crearSeguidorBrazos: crearSeguidor = crearSeguidorBrazos,
  } = piezas;

  const control = new AbortController();
  let modo = { sinTextura: Boolean(opciones.sinTextura), alambre: Boolean(opciones.alambre) };
  // Forma del abdomen: solo en memoria; se aplica al deformador en cuanto existe.
  let abdomen = Number.isFinite(opciones.abdomen) ? opciones.abdomen : 0;
  let estado = { estado: ESTADO_CAPA.CARGANDO, codigo: null, mensaje: null };
  let deformador = null;
  let renderizador = null;
  let visible = false;
  let erroresSeguidos = 0;
  const brazos = crearSeguidor(config.brazos);
  const tiempos = [];
  let cuadros = 0;
  let ultimoModoBrazos = null;
  // Oculta desde el principio (el CSS de la fase 5 anima este atributo).
  if (contenedor?.dataset) contenedor.dataset.visible = "false";

  const cambiarEstado = (nuevo) => {
    estado = { codigo: null, mensaje: null, ...nuevo };
    alCambiarEstado?.(estado);
  };

  const cambiarVisible = (valor) => {
    if (valor === visible) return;
    visible = valor;
    if (contenedor?.dataset) contenedor.dataset.visible = valor ? "true" : "false";
    alCambiarVisible?.(valor);
  };

  const ocultar = () => {
    if (!renderizador) return;
    if (visible) {
      renderizador.dibujar(false);
      // La próxima aparición empieza sin arrastrar escalas ni brazos viejos.
      deformador.reiniciar();
      brazos.reiniciar();
    }
    cambiarVisible(false);
  };

  const liberar = () => {
    emparejador.reiniciar();
    renderizador?.destruir();
    renderizador = null;
    deformador = null;
    cambiarVisible(false);
  };

  const fallar = (codigo, mensaje, error) => {
    if (estado.estado === ESTADO_CAPA.DESTRUIDA) return;
    if (error) console.error("MI VESTIDOR — camiseta:", codigo, error?.name, error?.message);
    liberar();
    cambiarEstado({ estado: ESTADO_CAPA.ERROR, codigo, mensaje });
  };

  // Un cuadro emparejado: salida de la etapa 3 + resultado de la etapa 2.
  const procesar = (salida, resultado) => {
    if (estado.estado !== ESTADO_CAPA.LISTA || !renderizador) return;
    const inicio = performance.now();
    try {
      const medidas = salida.valido ? salida.medidas : null;
      const marco = medidas ? deformador.marco(medidas) : null;
      if (!marco) {
        ocultar();
        erroresSeguidos = 0;
        return;
      }
      const estadoBrazos = brazos.actualizar(resultado.puntos, salida.marcaTiempo, marco);
      ultimoModoBrazos = { izq: estadoBrazos.izq.modo, der: estadoBrazos.der.modo };
      if (!deformador.actualizar(marco, estadoBrazos)) {
        ocultar();
        return;
      }
      renderizador.redimensionar(marco.ancho, marco.alto);
      cambiarVisible(renderizador.dibujar(true));
      erroresSeguidos = 0;
    } catch (error) {
      erroresSeguidos += 1;
      ocultar();
      if (erroresSeguidos === 1) console.error("MI VESTIDOR — camiseta (cuadro):", error?.name, error?.message);
      if (erroresSeguidos >= MAX_ERRORES_SEGUIDOS) {
        fallar(CODIGO_ERROR_CAPA.PROCESO, "La prenda virtual se desactivó por errores repetidos.", error);
      }
      return;
    }
    cuadros += 1;
    tiempos.push(performance.now() - inicio);
    if (tiempos.length > VENTANA_ESTADISTICAS) tiempos.shift();
  };

  const emparejador = crearEmparejador(procesar);

  // Carga: anclajes → código de Three.js → renderizador → textura.
  const iniciar = async () => {
    const { signal } = control;

    let anclajes;
    try {
      const respuesta = await descargar(prenda.anclajes, { signal });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      anclajes = normalizar(await respuesta.json(), { invertirTexturaU: config.invertirTexturaU });
      deformador = crearDeformador(anclajes, config);
      deformador.establecerAbdomen(abdomen);
    } catch (error) {
      if (esCancelado(error, signal)) return;
      const mensaje =
        error instanceof ErrorAnclajes
          ? "Los anclajes de la prenda no son válidos."
          : "No se pudieron cargar los anclajes de la prenda.";
      fallar(CODIGO_ERROR_CAPA.ANCLAJES, mensaje, error);
      return;
    }

    let modulo;
    try {
      modulo = await cargarRenderizador();
    } catch (error) {
      if (esCancelado(error, signal)) return;
      fallar(CODIGO_ERROR_CAPA.MODULO, "No se pudo cargar el visor 3D de la prenda.", error);
      return;
    }
    if (signal.aborted) return;

    try {
      renderizador = modulo.crearRenderizadorCamiseta(contenedor, deformador.topologia, deformador.posiciones, {
        ...opcionesRenderizador,
        sinTextura: modo.sinTextura,
        alambre: modo.alambre,
        // Sombreado 2,5D (etapa C1): null si está desactivado en la configuración.
        sombras: deformador.sombras,
        alPerderContexto: () => ocultar(),
      });
    } catch (error) {
      if (error?.codigo === "sin-webgl") {
        fallar(CODIGO_ERROR_CAPA.SIN_WEBGL, "Este navegador no puede dibujar la prenda virtual (WebGL2).", error);
      } else {
        fallar(CODIGO_ERROR_CAPA.PROCESO, "No se pudo preparar la prenda virtual.", error);
      }
      return;
    }

    try {
      // Superficie frontal (etapa A): sin tela trasera sobre el cuerpo. Las
      // prendas sin imagen frontal siguen usando la foto original.
      const textura = await modulo.cargarTexturaCamiseta(prenda.imagenFrente ?? prenda.imagen, {
        signal,
        esperado: anclajes.imagen,
        fetch: descargar,
      });
      if (signal.aborted) {
        textura.dispose();
        return;
      }
      renderizador.establecerTextura(textura);
    } catch (error) {
      if (esCancelado(error, signal)) return;
      fallar(CODIGO_ERROR_CAPA.TEXTURA, "No se pudo cargar la imagen de la prenda.", error);
      return;
    }

    cambiarVisible(false);
    cambiarEstado({ estado: ESTADO_CAPA.LISTA });
  };

  const listo = iniciar();

  return {
    /** Promesa que se resuelve al terminar la carga (con éxito o error). */
    listo,
    get estado() {
      return estado;
    },
    get visible() {
      return visible;
    },
    /** Suscriptor de useMedidasTorso.suscribir. */
    torso: (salida) => emparejador.torso(salida),
    /** Suscriptor de useDeteccionCorporal.suscribir. */
    deteccion: (resultado) => emparejador.deteccion(resultado),

    establecerModo(nuevo = {}) {
      modo = { ...modo, ...nuevo };
      renderizador?.establecerModo(modo);
    },

    /** Forma del abdomen elegida por la persona (0 … 1); cambio gradual. */
    establecerAbdomen(valor) {
      abdomen = Number.isFinite(valor) ? valor : 0;
      deformador?.establecerAbdomen(abdomen);
    },

    /** Al detenerse la cámara: oculta y olvida el cuadro pendiente. */
    pausar() {
      emparejador.reiniciar();
      ocultar();
    },

    /** Datos para los controles de desarrollo. */
    estadisticas() {
      const promedio = tiempos.length ? tiempos.reduce((a, b) => a + b, 0) / tiempos.length : null;
      return {
        cuadros,
        msPromedio: promedio,
        msMaximo: tiempos.length ? Math.max(...tiempos) : null,
        visible,
        brazos: ultimoModoBrazos,
      };
    },

    /** Cierre del modal, cambio de prenda o desmontaje (D9). */
    destruir() {
      if (estado.estado === ESTADO_CAPA.DESTRUIDA) return;
      control.abort();
      liberar();
      cambiarEstado({ estado: ESTADO_CAPA.DESTRUIDA });
    },
  };
}
