import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DataTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  OneMinusSrcAlphaFactor,
  RedFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  WebGLRenderer,
  ZeroFactor,
} from "three";
import { cargarTexturaCamiseta, crearRenderizadorCamiseta as crearRenderizadorVestido } from "./renderizadorVestido.js";

// Renderizador del PANTALÓN JOGGER de MI VESTIDOR (producto 237).
//
// Es el renderizador del vestido (renderizadorVestido.js, SIN modificarlo:
// el compartido + la máscara de manos) con una pasada más: el RECORTE POR
// LA SILUETA de la persona. Después de dibujar el pantalón, una capa a
// pantalla completa borra la prenda donde la silueta dilatada
// (capaPantalon.crearRecortePantalon) dice que NO hay persona:
//   destino = destino × (1 − alfa),  alfa = 1 fuera del cuerpo
// Así no queda tela flotando sobre el fondo (entre las piernas, más allá de
// la cadera). Sin silueta en el cuadro, la pasada no se dibuja.
//
// Cómo se engancha: igual que el vestido, inyectando `crearRenderer` (que
// el vestido ya admite). El renderer envuelto aplica el recorte solo en la
// pasada de la PRENDA (autoClear activo); la pasada de la máscara de manos
// del vestido se dibuja con autoClear desactivado y no se recorta otra vez.

export { cargarTexturaCamiseta };

const crearRendererPorDefecto = (canvas) =>
  new WebGLRenderer({
    canvas,
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: "default",
    preserveDrawingBuffer: false,
  });

const SOMBREADOR_VERTICES = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// La silueta dilatada vale ~1 dentro del cuerpo y 0 fuera; con filtro
// lineal el borde es suave (unos px).
const SOMBREADOR_FRAGMENTOS = /* glsl */ `
  uniform sampler2D silueta;
  varying vec2 vUv;
  void main() {
    float dentro = texture2D(silueta, vUv).r;
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - smoothstep(0.2, 0.6, dentro));
  }
`;

/**
 * Escena del recorte: un rectángulo del tamaño del cuadro de cámara (px,
 * Y hacia abajo, como la cámara ortográfica del compartido) con la silueta
 * dilatada como textura (sin copiar: la textura usa el búfer del recorte).
 */
export function crearEscenaRecorte(recorte) {
  const escena = new Scene();
  const geometria = new BufferGeometry();
  const posicion = new BufferAttribute(new Float32Array(12), 3);
  // UV con origen arriba a la izquierda: fila 0 de la rejilla = arriba.
  geometria.setAttribute("position", posicion);
  geometria.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  geometria.setIndex([0, 2, 1, 1, 2, 3]);
  const material = new ShaderMaterial({
    vertexShader: SOMBREADOR_VERTICES,
    fragmentShader: SOMBREADOR_FRAGMENTOS,
    uniforms: { silueta: { value: null } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: ZeroFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });
  const malla = new Mesh(geometria, material);
  malla.frustumCulled = false;
  escena.add(malla);

  let textura = null;
  let version = -1;
  let tamano = { ancho: 0, alto: 0 };

  return {
    escena,
    material,
    get textura() {
      return textura;
    },
    /** Prepara la pasada para el recorte actual. false = no hay que dibujarla. */
    actualizar() {
      if (!recorte?.activo || !recorte.datos || !(recorte.cols > 0) || !(recorte.rows > 0)) return false;
      if (!textura || textura.image.data !== recorte.datos || textura.image.width !== recorte.cols || textura.image.height !== recorte.rows) {
        textura?.dispose();
        textura = new DataTexture(recorte.datos, recorte.cols, recorte.rows, RedFormat, UnsignedByteType);
        textura.flipY = false;
        textura.unpackAlignment = 1;
        textura.minFilter = LinearFilter;
        textura.magFilter = LinearFilter;
        textura.generateMipmaps = false;
        material.uniforms.silueta.value = textura;
        version = -1;
      }
      if (version !== recorte.version) {
        textura.needsUpdate = true;
        version = recorte.version;
      }
      // El rectángulo cubre la parte de la rejilla dentro del cuadro.
      const ancho = recorte.cols * recorte.factor;
      const alto = recorte.rows * recorte.factor;
      if (ancho !== tamano.ancho || alto !== tamano.alto) {
        tamano = { ancho, alto };
        posicion.array.set([0, 0, 0, ancho, 0, 0, 0, alto, 0, ancho, alto, 0]);
        posicion.needsUpdate = true;
      }
      return true;
    },
    /** Tras perder el contexto WebGL: volver a subir la textura. */
    restaurar() {
      if (textura) textura.needsUpdate = true;
      posicion.needsUpdate = true;
    },
    destruir() {
      escena.clear();
      geometria.dispose();
      material.dispose();
      textura?.dispose();
      textura = null;
    },
  };
}

/**
 * Envuelve un renderer para añadir el recorte después de la pasada de la
 * prenda. Expone autoClear (el vestido lo desactiva para su máscara).
 */
export function envolverRendererConRecorte(real, recorte) {
  const pasada = recorte ? crearEscenaRecorte(recorte) : null;
  let activo = true;
  return {
    real,
    pasada,
    get autoClear() {
      return real.autoClear;
    },
    set autoClear(valor) {
      real.autoClear = valor;
    },
    get recorteActivo() {
      return activo;
    },
    set recorteActivo(valor) {
      activo = Boolean(valor);
    },
    setPixelRatio: (v) => real.setPixelRatio(v),
    setClearColor: (c, a) => real.setClearColor(c, a),
    setSize: (w, h, estilo) => real.setSize(w, h, estilo),
    render(escena, camara) {
      const esPasadaPrenda = real.autoClear !== false;
      real.render(escena, camara);
      if (!pasada || !activo || !esPasadaPrenda || !pasada.actualizar()) return;
      const autoClear = real.autoClear;
      real.autoClear = false; // conservar la prenda recién dibujada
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
 * Misma firma que los demás renderizadores. Opción propia:
 *   recortePantalon  el recorte de capaPantalon (crearRecortePantalon().recorte).
 * Las demás (mascaraVestido, crearRenderer…) pasan al del vestido.
 */
export function crearRenderizadorCamiseta(contenedor, topologia, posiciones, opciones = {}) {
  const { recortePantalon = null, crearRenderer = crearRendererPorDefecto, ...resto } = opciones;
  let envuelto = null;
  const renderizador = crearRenderizadorVestido(contenedor, topologia, posiciones, {
    ...resto,
    crearRenderer: (canvas) => (envuelto = envolverRendererConRecorte(crearRenderer(canvas), recortePantalon)),
  });
  renderizador.canvas?.addEventListener?.("webglcontextrestored", () => envuelto?.pasada?.restaurar());
  // Desarrollo/pruebas: activar o desactivar el recorte y consultarlo.
  renderizador.establecerRecorte = (activo) => {
    if (envuelto) envuelto.recorteActivo = activo;
  };
  Object.defineProperty(renderizador, "conRecorte", {
    get: () => Boolean(envuelto?.pasada) && envuelto.recorteActivo && Boolean(recortePantalon?.activo),
  });
  return renderizador;
}
