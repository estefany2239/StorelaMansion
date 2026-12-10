import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  OneMinusSrcAlphaFactor,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
  ZeroFactor,
} from "three";
import { cargarTexturaCamiseta, crearRenderizadorCamiseta as crearRenderizadorBase } from "./renderizadorThree.js";

// Renderizador del VESTIDO de MI VESTIDOR.
//
// Es el renderizador compartido (renderizadorThree.js, SIN modificarlo) con
// una segunda pasada propia del vestido: la MÁSCARA de brazos y manos
// (utils/mascaraBrazosVestido.js). Después de dibujar el vestido, la
// máscara «borra» el vestido donde un brazo o una mano pasa por delante, y
// por ahí se ve el vídeo de la cámara (el brazo real):
//   destino = destino × (1 − alfa de la máscara)   (color y alfa)
//
// Cómo se engancha sin tocar el renderizador compartido: este módulo le
// inyecta su propio `crearRenderer` (la opción que el compartido ya admite),
// que envuelve al WebGLRenderer real; cada `render(escena, camara)` dibuja
// la escena del vestido y, a continuación, la de la máscara con la misma
// cámara y sin borrar el lienzo.
//
// La capa del vestido (capaVestido.js) carga este módulo con import()
// dinámico, igual que las demás prendas cargan renderizadorThree.js; la
// interfaz es la misma (crearRenderizadorCamiseta, cargarTexturaCamiseta).

export { cargarTexturaCamiseta };

const crearRendererPorDefecto = (canvas) =>
  // Mismas opciones que el renderizador compartido.
  new WebGLRenderer({
    canvas,
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: "default",
    preserveDrawingBuffer: false,
  });

const SOMBREADOR_VERTICES = /* glsl */ `
  attribute float alfa;
  varying float vAlfa;
  void main() {
    vAlfa = alfa;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SOMBREADOR_FRAGMENTOS = /* glsl */ `
  varying float vAlfa;
  void main() {
    gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(vAlfa, 0.0, 1.0));
  }
`;

/**
 * Escena de la máscara (geometría que COMPARTE los búferes de la máscara:
 * no se copian en cada cuadro).
 */
export function crearEscenaMascara(mascara) {
  const escena = new Scene();
  const geometria = new BufferGeometry();
  const posicion = new BufferAttribute(mascara.posiciones, 3);
  posicion.setUsage(DynamicDrawUsage);
  const alfa = new BufferAttribute(mascara.alfas, 1);
  alfa.setUsage(DynamicDrawUsage);
  geometria.setAttribute("position", posicion);
  geometria.setAttribute("alfa", alfa);
  geometria.setIndex(new BufferAttribute(mascara.indices, 1));
  const material = new ShaderMaterial({
    vertexShader: SOMBREADOR_VERTICES,
    fragmentShader: SOMBREADOR_FRAGMENTOS,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide, // con Y hacia abajo el sentido de los triángulos se invierte
    // Borrado: el destino se multiplica por (1 − alfa); la fuente no suma.
    blending: CustomBlending,
    blendSrc: ZeroFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });
  const malla = new Mesh(geometria, material);
  malla.frustumCulled = false;
  escena.add(malla);
  return {
    escena,
    malla,
    material,
    geometria,
    /** Sube los datos del cuadro (posiciones y alfas cambian siempre). */
    actualizar() {
      posicion.needsUpdate = true;
      alfa.needsUpdate = true;
    },
    destruir() {
      escena.clear();
      geometria.dispose();
      material.dispose();
    },
  };
}

/**
 * Envuelve un renderer (WebGL o, en pruebas, uno falso) para añadir la
 * pasada de la máscara después de cada render del vestido.
 */
export function envolverRendererConMascara(real, mascara) {
  const pasada = mascara ? crearEscenaMascara(mascara) : null;
  let activa = true;
  return {
    real,
    pasada,
    get mascaraActiva() {
      return activa;
    },
    set mascaraActiva(valor) {
      activa = Boolean(valor);
    },
    setPixelRatio: (v) => real.setPixelRatio(v),
    setClearColor: (c, a) => real.setClearColor(c, a),
    setSize: (w, h, estilo) => real.setSize(w, h, estilo),
    render(escena, camara) {
      real.render(escena, camara);
      if (!pasada || !activa) return;
      pasada.actualizar();
      const autoClear = real.autoClear;
      real.autoClear = false; // conservar el vestido recién dibujado
      try {
        real.render(pasada.escena, camara);
      } finally {
        real.autoClear = autoClear;
      }
    },
    dispose() {
      pasada?.destruir();
      real.dispose();
    },
    forceContextLoss() {
      real.forceContextLoss?.();
    },
  };
}

/**
 * Misma firma que el renderizador compartido. Opción propia:
 *   mascaraVestido  la máscara de crearMascaraBrazosVestido() (la pasa la
 *                   capa del vestido). Sin ella, se dibuja como el compartido.
 * La opción `crearRenderer` (pruebas) crea el renderer interno.
 */
export function crearRenderizadorCamiseta(contenedor, topologia, posiciones, opciones = {}) {
  const { mascaraVestido = null, crearRenderer = crearRendererPorDefecto, ...resto } = opciones;
  let envuelto = null;
  const renderizador = crearRenderizadorBase(contenedor, topologia, posiciones, {
    ...resto,
    crearRenderer: (canvas) => (envuelto = envolverRendererConMascara(crearRenderer(canvas), mascaraVestido)),
  });
  // Desarrollo/pruebas: activar o desactivar la máscara y consultarla.
  renderizador.establecerMascara = (activa) => {
    if (envuelto) envuelto.mascaraActiva = activa;
  };
  Object.defineProperty(renderizador, "conMascara", {
    get: () => Boolean(envuelto?.pasada) && envuelto.mascaraActiva,
  });
  return renderizador;
}
