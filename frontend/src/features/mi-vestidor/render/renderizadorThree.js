import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  Texture,
  WebGLRenderer,
} from "three";
// Métricas de rendimiento (solo desarrollo, apagadas por defecto): con las
// métricas apagadas, metricasActivas() devuelve null y no se mide nada.
import { metricasActivas } from "../desarrollo/metricasRendimiento.js";

// Renderizador Three.js de la camiseta virtual (etapa 4 de MI VESTIDOR).
//
// Es el ÚNICO archivo que importa "three": se carga con import() dinámico
// solo cuando la prenda tiene representación virtual, así Three.js no entra
// en el paquete principal de la tienda.
//
// No calcula nada: recibe la topología de mallaCamiseta.js (UV e índices
// fijos) y en cada cuadro las posiciones ya deformadas, en PÍXELES del
// cuadro de cámara SIN espejo. La cámara ortográfica usa esas mismas
// unidades con el eje Y hacia abajo; el espejo lo aplica el CSS del
// contenedor, igual que con el video.
//
// Para las pruebas en Node (sin navegador ni WebGL) se pueden inyectar el
// lienzo, el renderer WebGL y la creación del bitmap de la textura.

export class ErrorRenderizador extends Error {
  constructor(mensaje, codigo, causa) {
    super(mensaje);
    this.name = "ErrorRenderizador";
    this.codigo = codigo;
    if (causa) this.cause = causa;
  }
}

export const CODIGO_ERROR = Object.freeze({
  SIN_WEBGL: "sin-webgl", // el navegador no pudo crear un contexto WebGL2
  TEXTURA: "textura", // no se pudo descargar o decodificar la textura
  TEXTURA_DIMENSIONES: "textura-dimensiones", // no coincide con los anclajes
  CANCELADO: "cancelado", // la carga se canceló (cierre o cambio de prenda)
});

// Modo sin textura (D11): color plano semitransparente + alambre de la malla.
const COLOR_SIN_TEXTURA = 0x2f80ed;
const OPACIDAD_SIN_TEXTURA = 0.55;
const COLOR_ALAMBRE = 0xffffff;
// Diferencia de proporción tolerada entre la textura y los anclajes.
const TOLERANCIA_PROPORCION = 0.01;

// Sombreado por vértice (etapa C1). Atributo «sombra» = (factor, brillo),
// calculado por mallaCamiseta.js a partir de las normales. Se aplica sobre
// el color sRGB (el que se ve) DESPUÉS de leer la textura: multiplica y
// suma, nunca reemplaza, así estampados, logos y transparencias se
// conservan. MeshBasicMaterial no tiene luces; este es el único añadido.
const CLAVE_PROGRAMA_SOMBRA = "mi-vestidor-sombra-v1";
const instalarSombreado = (material) => {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 sombra;\nvarying vec2 vSombra;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvSombra = sombra;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSombra;")
      .replace(
        "#include <color_fragment>",
        [
          "#include <color_fragment>",
          "\tvec3 sombraSRGB = sRGBTransferOETF( vec4( clamp( diffuseColor.rgb, 0.0, 1.0 ), 1.0 ) ).rgb;",
          "\tsombraSRGB = clamp( sombraSRGB * vSombra.x + vSombra.y, 0.0, 1.0 );",
          "\tdiffuseColor.rgb = sRGBTransferEOTF( vec4( sombraSRGB, 1.0 ) ).rgb;",
        ].join("\n"),
      );
  };
  material.customProgramCacheKey = () => CLAVE_PROGRAMA_SOMBRA;
};

const crearLienzoPorDefecto = () => document.createElement("canvas");

const crearRendererPorDefecto = (canvas) =>
  new WebGLRenderer({
    canvas,
    alpha: true, // fondo transparente: el video se ve detrás
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: "default",
    preserveDrawingBuffer: false,
  });

const crearBitmapPorDefecto = (blob) =>
  createImageBitmap(blob, { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" });

const esCancelacion = (error) => error?.name === "AbortError";

/**
 * Descarga y decodifica la textura de la prenda.
 *
 * @param url      ruta del WebP (configCamiseta).
 * @param opciones { signal, esperado: { ancho, alto } (anclajes.imagen),
 *                   fetch, crearBitmap } (los dos últimos, para pruebas).
 * @returns THREE.Texture lista para establecerTextura().
 * Lanza ErrorRenderizador (TEXTURA, TEXTURA_DIMENSIONES o CANCELADO).
 */
export async function cargarTexturaCamiseta(url, opciones = {}) {
  const { signal, esperado, fetch: descargar = globalThis.fetch, crearBitmap = crearBitmapPorDefecto } = opciones;
  let bitmap;
  try {
    const respuesta = await descargar(url, { signal, cache: "no-cache" });
    if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
    const blob = await respuesta.blob();
    if (signal?.aborted) throw new DOMException("Cancelado", "AbortError");
    bitmap = await crearBitmap(blob);
  } catch (error) {
    if (esCancelacion(error) || signal?.aborted) {
      throw new ErrorRenderizador("Carga de la textura cancelada.", CODIGO_ERROR.CANCELADO, error);
    }
    throw new ErrorRenderizador("No se pudo cargar la textura de la prenda.", CODIGO_ERROR.TEXTURA, error);
  }

  if (signal?.aborted) {
    bitmap.close?.();
    throw new ErrorRenderizador("Carga de la textura cancelada.", CODIGO_ERROR.CANCELADO);
  }
  if (!(bitmap?.width > 0 && bitmap?.height > 0)) {
    bitmap?.close?.();
    throw new ErrorRenderizador("La textura de la prenda está vacía.", CODIGO_ERROR.TEXTURA);
  }
  // Los anclajes están en UV de la imagen: solo importa la proporción, pero
  // si no coincide los anclajes no corresponden a esta imagen.
  if (esperado?.ancho > 0 && esperado?.alto > 0) {
    const diferencia = Math.abs(bitmap.width / bitmap.height / (esperado.ancho / esperado.alto) - 1);
    if (diferencia > TOLERANCIA_PROPORCION) {
      bitmap.close?.();
      throw new ErrorRenderizador(
        `La textura mide ${bitmap.width}×${bitmap.height}, pero los anclajes esperan ${esperado.ancho}×${esperado.alto}.`,
        CODIGO_ERROR.TEXTURA_DIMENSIONES,
      );
    }
  }

  const textura = new Texture(bitmap);
  textura.flipY = false; // UV con origen arriba a la izquierda, como los anclajes
  textura.colorSpace = SRGBColorSpace;
  textura.generateMipmaps = false;
  textura.minFilter = LinearFilter;
  textura.magFilter = LinearFilter;
  textura.needsUpdate = true;
  // Al liberar la textura también se libera el bitmap decodificado.
  textura.addEventListener("dispose", () => bitmap.close?.());
  return textura;
}

/**
 * Crea el renderizador y su lienzo (que se añade a `contenedor`).
 *
 * @param contenedor  elemento DOM de la capa de la camiseta.
 * @param topologia   construirTopologia() / deformador.topologia.
 * @param posiciones  Float32Array(numVertices * 3) del deformador: se
 *                    COMPARTE con la GPU (no se copia en cada cuadro).
 * @param opciones    { ancho, alto, sinTextura, alambre, alPerderContexto,
 *                    sombras, crearLienzo, crearRenderer } (los dos últimos,
 *                    pruebas). sombras: Float32Array(numVertices × 2) del
 *                    deformador (factor, brillo), COMPARTIDO como las
 *                    posiciones; null o ausente = sin sombreado.
 *
 * Métodos:
 *   establecerTextura(textura | null)  la anterior se libera.
 *   establecerModo({ sinTextura, alambre })
 *   redimensionar(ancho, alto)         tamaño del cuadro de cámara (px).
 *   dibujar(visible)                   sube las posiciones y dibuja.
 *   destruir()                         libera GPU, contexto y lienzo.
 */
export function crearRenderizadorCamiseta(contenedor, topologia, posiciones, opciones = {}) {
  const {
    ancho = 640,
    alto = 480,
    alPerderContexto,
    crearLienzo = crearLienzoPorDefecto,
    crearRenderer = crearRendererPorDefecto,
    sombras = null,
  } = opciones;

  if (!(posiciones instanceof Float32Array) || posiciones.length !== topologia.numVertices * 3) {
    throw new TypeError("Las posiciones deben ser un Float32Array de numVertices × 3.");
  }
  if (sombras !== null && (!(sombras instanceof Float32Array) || sombras.length !== topologia.numVertices * 2)) {
    throw new TypeError("Las sombras deben ser un Float32Array de numVertices × 2.");
  }

  const canvas = crearLienzo();
  canvas.className = "mv-lienzo-camiseta";
  canvas.setAttribute?.("aria-hidden", "true");

  let renderer;
  try {
    renderer = crearRenderer(canvas);
  } catch (error) {
    throw new ErrorRenderizador("Este navegador no pudo iniciar WebGL2 para dibujar la prenda.", CODIGO_ERROR.SIN_WEBGL, error);
  }
  renderer.setPixelRatio(1); // el lienzo mide lo mismo que el cuadro de cámara
  renderer.setClearColor(0x000000, 0);

  const escena = new Scene();
  const camara = new OrthographicCamera(0, ancho, 0, alto, -1, 1); // Y hacia abajo

  const geometria = new BufferGeometry();
  const atributoPosicion = new BufferAttribute(posiciones, 3);
  atributoPosicion.setUsage(DynamicDrawUsage);
  geometria.setAttribute("position", atributoPosicion);
  geometria.setAttribute("uv", new BufferAttribute(topologia.uvs, 2));
  geometria.setIndex(new BufferAttribute(topologia.indices, 1));
  let atributoSombra = null;
  if (sombras) {
    atributoSombra = new BufferAttribute(sombras, 2);
    atributoSombra.setUsage(DynamicDrawUsage);
    geometria.setAttribute("sombra", atributoSombra);
  }

  const materialSinTextura = new MeshBasicMaterial({
    color: COLOR_SIN_TEXTURA,
    transparent: true,
    opacity: OPACIDAD_SIN_TEXTURA,
    side: DoubleSide, // con Y hacia abajo el sentido de los triángulos se invierte
    depthTest: false,
    depthWrite: false,
  });
  const materialTextura = new MeshBasicMaterial({
    transparent: true,
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  // El alambre (desarrollo) no se sombrea: muestra la malla tal cual.
  if (sombras) {
    instalarSombreado(materialSinTextura);
    instalarSombreado(materialTextura);
  }
  const materialAlambre = new MeshBasicMaterial({
    color: COLOR_ALAMBRE,
    wireframe: true,
    transparent: true,
    opacity: 0.7,
    depthTest: false,
    depthWrite: false,
  });

  const malla = new Mesh(geometria, materialSinTextura);
  malla.frustumCulled = false; // las posiciones cambian cada cuadro
  const alambre = new Mesh(geometria, materialAlambre);
  alambre.frustumCulled = false;
  alambre.renderOrder = 1;
  escena.add(malla, alambre);

  let textura = null;
  let sinTextura = Boolean(opciones.sinTextura);
  let verAlambre = Boolean(opciones.alambre);
  let contextoPerdido = false;
  let destruido = false;
  let tamano = { ancho: 0, alto: 0 };

  const aplicarModo = () => {
    const usarTextura = Boolean(textura) && !sinTextura;
    malla.material = usarTextura ? materialTextura : materialSinTextura;
    // El alambre se ve en modo sin textura o si se pide explícitamente.
    alambre.visible = verAlambre || !usarTextura;
  };

  const redimensionar = (nuevoAncho, nuevoAlto) => {
    if (destruido || !(nuevoAncho > 0) || !(nuevoAlto > 0)) return;
    if (nuevoAncho === tamano.ancho && nuevoAlto === tamano.alto) return;
    tamano = { ancho: nuevoAncho, alto: nuevoAlto };
    renderer.setSize(nuevoAncho, nuevoAlto, false); // el CSS decide el tamaño visible
    camara.left = 0;
    camara.right = nuevoAncho;
    camara.top = 0;
    camara.bottom = nuevoAlto;
    camara.updateProjectionMatrix();
  };

  const alPerder = (evento) => {
    evento.preventDefault?.(); // permite que el navegador restaure el contexto
    contextoPerdido = true;
    alPerderContexto?.();
  };
  const alRestaurar = () => {
    contextoPerdido = false;
    // Three.js reinicia su estado: hay que volver a subir datos a la GPU.
    if (textura) textura.needsUpdate = true;
    atributoPosicion.needsUpdate = true;
    if (atributoSombra) atributoSombra.needsUpdate = true;
  };
  canvas.addEventListener("webglcontextlost", alPerder);
  canvas.addEventListener("webglcontextrestored", alRestaurar);

  redimensionar(ancho, alto);
  aplicarModo();
  contenedor.appendChild(canvas);

  return {
    canvas,
    get contextoPerdido() {
      return contextoPerdido;
    },
    get conTextura() {
      return Boolean(textura);
    },
    get conSombreado() {
      return Boolean(atributoSombra);
    },

    establecerTextura(nueva) {
      if (destruido) {
        nueva?.dispose();
        return;
      }
      if (textura && textura !== nueva) textura.dispose();
      textura = nueva ?? null;
      materialTextura.map = textura;
      materialTextura.needsUpdate = true;
      aplicarModo();
    },

    establecerModo(modo = {}) {
      if (destruido) return;
      if ("sinTextura" in modo) sinTextura = Boolean(modo.sinTextura);
      if ("alambre" in modo) verAlambre = Boolean(modo.alambre);
      aplicarModo();
    },

    redimensionar,

    /**
     * @param visible false limpia el lienzo (no hay cuerpo válido).
     * Devuelve true si se dibujó la prenda.
     */
    dibujar(visible = true) {
      if (destruido || contextoPerdido) return false;
      malla.visible = visible;
      if (visible) {
        atributoPosicion.needsUpdate = true;
        if (atributoSombra) atributoSombra.needsUpdate = true;
      } else {
        alambre.visible = false;
      }
      const metricas = metricasActivas();
      const t0 = metricas ? metricas.inicioRender() : 0;
      renderer.render(escena, camara);
      metricas?.prendaDibujada(t0, visible);
      if (!visible) aplicarModo(); // restaura la visibilidad del alambre
      return visible;
    },

    destruir() {
      if (destruido) return;
      destruido = true;
      canvas.removeEventListener("webglcontextlost", alPerder);
      canvas.removeEventListener("webglcontextrestored", alRestaurar);
      escena.clear();
      geometria.dispose();
      materialSinTextura.dispose();
      materialTextura.dispose();
      materialAlambre.dispose();
      textura?.dispose();
      textura = null;
      renderer.dispose();
      // Libera el contexto WebGL ya (los navegadores limitan cuántos hay
      // abiertos). El lienzo es propio: StrictMode monta otro nuevo.
      renderer.forceContextLoss?.();
      canvas.remove();
    },
  };
}
