// Validación automática de la GEOMETRÍA de una prenda preparada (etapa 3,
// tarea T2). Lógica pura: sin React, sin WebGL, sin red. Funciona igual en
// el navegador (Web Worker) y en Node (pruebas).
//
// Qué comprueba: que los anclajes, al deformarse con la MISMA malla de
// MI VESTIDOR (crearDeformadorCamiseta + crearSeguidorBrazos), produzcan
// una prenda dibujable y sin pliegues imposibles sobre un conjunto fijo de
// cuerpos y poses de referencia.
//
// Poses de referencia SINTÉTICAS (decisión D3: no se usan los registros
// S01–S05). Se construyen aquí con los mismos datos que entrega la etapa 3
// (hombros y caderas normalizados + cuadro) y la etapa 2 (codos), como hace
// tests/test-capa-camiseta.mjs. Cinco complexiones inspiradas en S01–S05
// (delgada, media, hombros anchos, caderas anchas, abdomen prominente) y
// cuatro poses por complexión: brazos relajados, brazos abiertos, brazos
// asimétricos y torso inclinado.
//
// Métrica (la misma del prototipo A1, codigo/puente.mjs): para cada
// triángulo, el cociente entre su área deformada y su área en la textura.
// - invertidos: fracción de triángulos con signo contrario al de la mediana
//   (la tela se dobla sobre sí misma);
// - estiramientoP99: percentil 99 del |cociente| / mediana;
// - compresionP01:  percentil 1 del |cociente| / mediana.
// Umbrales fijados en A1 ANTES de ver resultados; no se ajustan aquí.

import { normalizarAnclajes } from "../../../mi-vestidor/utils/anclajesCamiseta.js";
import { CONFIG_CAMISETA } from "../../../mi-vestidor/utils/configCamiseta.js";
import { crearDeformadorCamiseta } from "../../../mi-vestidor/utils/mallaCamiseta.js";
import { crearSeguidorBrazos } from "../../../mi-vestidor/utils/brazosCamiseta.js";
import { PUNTO } from "../../../mi-vestidor/utils/puntosCorporales.js";

export const UMBRALES_GEOMETRIA = Object.freeze({
  invertidosMax: 0.03,
  estiramientoMax: 2.0,
  compresionMin: 0.2,
});

// Cuadro de cámara sintético (px). Solo importa la proporción.
const ANCHO_CUADRO = 640;
const ALTO_CUADRO = 480;
// Cuadros por pose: los primeros estabilizan el seguidor de brazos y el
// límite de cambio de escala; se miden los últimos.
const CUADROS_POR_POSE = 14;
const CUADROS_CALENTAMIENTO = 6;
const INTERVALO_MS = 33;

/**
 * Complexiones de referencia (px en el cuadro de 640 × 480).
 * anchoHombros / anchoCaderas: distancia entre landmarks; largoTorso:
 * centro de hombros → centro de caderas; abdomen: forma elegida (0 … 1).
 *
 * Rango de diseño: relación hombros/torso entre 0,65 y 0,90. El cuerpo base
 * de las pruebas de la malla (tests/test-malla-camiseta.mjs, CUERPO) es
 * 140/200 = 0,70 y configCamiseta.js documenta valores reales de ≈ 0,85 a
 * 1,13. Una primera versión con 0,585 («delgada» 120/205) quedaba fuera del
 * rango de la malla (anisotropiaMax recorta el largo) y estiraba las mangas
 * incluso de las Clemont medidas a mano: se fijó el mínimo en 0,65. Los
 * UMBRALES no se cambiaron.
 */
export const COMPLEXIONES_REFERENCIA = Object.freeze([
  Object.freeze({ id: "delgada", anchoHombros: 130, anchoCaderas: 100, largoTorso: 200, abdomen: 0 }),
  Object.freeze({ id: "media", anchoHombros: 140, anchoCaderas: 110, largoTorso: 200, abdomen: 0 }),
  Object.freeze({ id: "hombros-anchos", anchoHombros: 180, anchoCaderas: 115, largoTorso: 200, abdomen: 0 }),
  Object.freeze({ id: "caderas-anchas", anchoHombros: 130, anchoCaderas: 148, largoTorso: 200, abdomen: 0 }),
  Object.freeze({ id: "abdomen-prominente", anchoHombros: 145, anchoCaderas: 128, largoTorso: 200, abdomen: 1 }),
]);

/**
 * Poses: ángulo de cada brazo superior en grados hacia FUERA del eje del
 * torso (0 = pegado al costado, 90 = horizontal) e inclinación del torso
 * en grados (rotación de todo el cuerpo en la imagen).
 *
 * Rango de brazos: 12°–38°. Medido con las Clemont MANUALES (referencia
 * validada en el navegador): la malla actual estira la raíz de la manga de
 * forma creciente a partir de ≈ 40° (P99 ≈ 1,6–2,0 a 45°, 2,1–3,0 a 60°,
 * 2,8–3,9 a 80°), con CUALQUIER anclaje. Esas poses no distinguen unos
 * anclajes buenos de unos malos, así que no se usan para aprobar o rechazar.
 * Es un límite de la malla, documentado como riesgo de la cámara real.
 */
export const POSES_REFERENCIA = Object.freeze([
  Object.freeze({ id: "brazos-relajados", anguloIzq: 18, anguloDer: 18, inclinacion: 0 }),
  Object.freeze({ id: "brazos-abiertos", anguloIzq: 35, anguloDer: 35, inclinacion: 0 }),
  Object.freeze({ id: "brazos-asimetricos", anguloIzq: 12, anguloDer: 38, inclinacion: 0 }),
  Object.freeze({ id: "torso-inclinado", anguloIzq: 25, anguloDer: 25, inclinacion: 6 }),
]);

const rad = (g) => (g * Math.PI) / 180;

/**
 * Cuadro sintético de una complexión y una pose: la salida de la etapa 3
 * (medidas con posicion y cuadro) y los 33 puntos de la etapa 2.
 * La persona está de frente y la imagen NO está en espejo: su hombro
 * izquierdo queda a la DERECHA de la imagen (como en la cámara real).
 */
export function cuadroSintetico(complexion, pose, marcaTiempo, config = CONFIG_CAMISETA) {
  const cx = ANCHO_CUADRO / 2;
  const yHombros = 150;
  const centro = { x: cx, y: yHombros + complexion.largoTorso / 2 };
  const giro = rad(pose.inclinacion);
  const rotar = (p) => {
    const dx = p.x - centro.x, dy = p.y - centro.y;
    return { x: centro.x + dx * Math.cos(giro) - dy * Math.sin(giro), y: centro.y + dx * Math.sin(giro) + dy * Math.cos(giro) };
  };
  const hombroIzq = { x: cx + complexion.anchoHombros / 2, y: yHombros };
  const hombroDer = { x: cx - complexion.anchoHombros / 2, y: yHombros };
  const yCaderas = yHombros + complexion.largoTorso;
  const caderaIzq = { x: cx + complexion.anchoCaderas / 2, y: yCaderas };
  const caderaDer = { x: cx - complexion.anchoCaderas / 2, y: yCaderas };
  const largoBrazo = complexion.anchoHombros * config.brazos.proporcionBrazo;
  // «Abajo» es +y; «afuera» del izquierdo es +x (imagen sin espejo).
  const codoIzq = { x: hombroIzq.x + largoBrazo * Math.sin(rad(pose.anguloIzq)), y: hombroIzq.y + largoBrazo * Math.cos(rad(pose.anguloIzq)) };
  const codoDer = { x: hombroDer.x - largoBrazo * Math.sin(rad(pose.anguloDer)), y: hombroDer.y + largoBrazo * Math.cos(rad(pose.anguloDer)) };

  const norm = (p) => {
    const r = rotar(p);
    return { x: r.x / ANCHO_CUADRO, y: r.y / ALTO_CUADRO };
  };
  const posicion = { hombroIzq: norm(hombroIzq), hombroDer: norm(hombroDer), caderaIzq: norm(caderaIzq), caderaDer: norm(caderaDer) };
  const puntos = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
  puntos[PUNTO.HOMBRO_IZQ] = { ...posicion.hombroIzq, z: 0, visibility: 0.99 };
  puntos[PUNTO.HOMBRO_DER] = { ...posicion.hombroDer, z: 0, visibility: 0.99 };
  puntos[PUNTO.CADERA_IZQ] = { ...posicion.caderaIzq, z: 0, visibility: 0.99 };
  puntos[PUNTO.CADERA_DER] = { ...posicion.caderaDer, z: 0, visibility: 0.99 };
  puntos[PUNTO.CODO_IZQ] = { ...norm(codoIzq), z: 0, visibility: 0.95 };
  puntos[PUNTO.CODO_DER] = { ...norm(codoDer), z: 0, visibility: 0.95 };
  return {
    medidas: { posicion, cuadro: { ancho: ANCHO_CUADRO, alto: ALTO_CUADRO }, marcaTiempo },
    puntos,
  };
}

// Percentil por índice (como en el prototipo): v ordenado ascendente.
const percentil = (v, p) => v[Math.min(v.length - 1, Math.floor(v.length * p))];

/**
 * Mide la deformación de una malla en una lista de posiciones dibujadas.
 * @returns { cuadros, noFinitos, invertidos, estiramientoP99, compresionP01 }
 */
export function medirCuadros(topologia, cuadros) {
  const I = topologia.indices;
  const uv = topologia.uvs;
  const areaUV = (a, b, c) => (uv[2 * b] - uv[2 * a]) * (uv[2 * c + 1] - uv[2 * a + 1]) - (uv[2 * c] - uv[2 * a]) * (uv[2 * b + 1] - uv[2 * a + 1]);
  let invertidos = 0;
  let total = 0;
  let noFinitos = 0;
  let estiramiento = -Infinity;
  let compresion = Infinity;
  for (const P of cuadros) {
    if (!P.every(Number.isFinite)) {
      noFinitos += 1;
      continue;
    }
    const razones = [];
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k], b = I[k + 1], c = I[k + 2];
      const au = areaUV(a, b, c);
      if (Math.abs(au) < 1e-12) continue;
      const ap = (P[3 * b] - P[3 * a]) * (P[3 * c + 1] - P[3 * a + 1]) - (P[3 * c] - P[3 * a]) * (P[3 * b + 1] - P[3 * a + 1]);
      razones.push(ap / au);
    }
    if (!razones.length) continue;
    const orden = [...razones].sort((x, y) => x - y);
    const signo = Math.sign(orden[orden.length >> 1]);
    for (const q of razones) {
      total += 1;
      if (Math.sign(q) !== signo) invertidos += 1;
    }
    const mag = razones.map(Math.abs).sort((x, y) => x - y);
    const med = mag[mag.length >> 1];
    if (!(med > 0)) {
      noFinitos += 1;
      continue;
    }
    estiramiento = Math.max(estiramiento, percentil(mag, 0.99) / med);
    compresion = Math.min(compresion, percentil(mag, 0.01) / med);
  }
  return {
    cuadros: cuadros.length,
    noFinitos,
    invertidos: total ? invertidos / total : null,
    estiramientoP99: Number.isFinite(estiramiento) ? estiramiento : null,
    compresionP01: Number.isFinite(compresion) ? compresion : null,
  };
}

const redondear = (v, d = 4) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

/**
 * Valida la geometría de unos anclajes v1 (JSON con lados de la imagen).
 *
 * @param anclajes  JSON de anclajes (el que se publicaría).
 * @param opciones  { config, complexiones, poses, umbrales }
 * @returns {{
 *   valida: boolean,
 *   motivos: [{ codigo, mensaje }],
 *   resultados: [{ complexion, pose, dibujada, cuadros, noFinitos, invertidos, estiramientoP99, compresionP01, valida }],
 *   peor: { invertidos, estiramientoP99, compresionP01 }
 * }}
 * Nunca lanza: unos anclajes que la malla no acepta devuelven valida=false.
 */
export function validarGeometria(anclajes, opciones = {}) {
  const {
    config = CONFIG_CAMISETA,
    complexiones = COMPLEXIONES_REFERENCIA,
    poses = POSES_REFERENCIA,
    umbrales = UMBRALES_GEOMETRIA,
  } = opciones;
  const motivos = [];
  let deformador;
  try {
    deformador = crearDeformadorCamiseta(normalizarAnclajes(anclajes, { invertirTexturaU: config.invertirTexturaU }), config);
  } catch (error) {
    return {
      valida: false,
      motivos: [{ codigo: "malla-invalida", mensaje: `La malla de MI VESTIDOR no acepta los puntos: ${error.message}` }],
      resultados: [],
      peor: null,
    };
  }
  const brazos = crearSeguidorBrazos(config.brazos);
  const resultados = [];
  let marca = 1000;

  for (const complexion of complexiones) {
    for (const pose of poses) {
      deformador.reiniciar();
      deformador.establecerAbdomen(complexion.abdomen ?? 0);
      brazos.reiniciar();
      const cuadros = [];
      let dibujada = true;
      for (let n = 0; n < CUADROS_POR_POSE; n += 1) {
        marca += INTERVALO_MS;
        const { medidas, puntos } = cuadroSintetico(complexion, pose, marca, config);
        let ok = false;
        try {
          const marco = deformador.marco(medidas);
          if (marco) {
            const estadoBrazos = brazos.actualizar(puntos, marca, marco);
            ok = deformador.actualizar(marco, estadoBrazos);
          }
        } catch {
          ok = false;
        }
        if (!ok) dibujada = false;
        if (ok && n >= CUADROS_CALENTAMIENTO) cuadros.push(Float32Array.from(deformador.posiciones));
      }
      const m = medirCuadros(deformador.topologia, cuadros);
      const valida =
        dibujada &&
        m.noFinitos === 0 &&
        m.invertidos !== null &&
        m.invertidos <= umbrales.invertidosMax &&
        m.estiramientoP99 !== null &&
        m.estiramientoP99 <= umbrales.estiramientoMax &&
        m.compresionP01 !== null &&
        m.compresionP01 >= umbrales.compresionMin;
      resultados.push({
        complexion: complexion.id,
        pose: pose.id,
        dibujada,
        cuadros: m.cuadros,
        noFinitos: m.noFinitos,
        invertidos: redondear(m.invertidos),
        estiramientoP99: redondear(m.estiramientoP99),
        compresionP01: redondear(m.compresionP01),
        valida,
      });
    }
  }

  const validos = (campo) => resultados.map((r) => r[campo]).filter((v) => v !== null);
  const peor = {
    invertidos: validos("invertidos").length ? Math.max(...validos("invertidos")) : null,
    estiramientoP99: validos("estiramientoP99").length ? Math.max(...validos("estiramientoP99")) : null,
    compresionP01: validos("compresionP01").length ? Math.min(...validos("compresionP01")) : null,
  };
  const fallidos = resultados.filter((r) => !r.valida);
  if (fallidos.some((r) => !r.dibujada || r.noFinitos > 0)) {
    motivos.push({ codigo: "malla-no-dibujable", mensaje: "La prenda no se pudo dibujar sobre algunos cuerpos de referencia." });
  }
  if (peor.invertidos !== null && peor.invertidos > umbrales.invertidosMax) {
    motivos.push({
      codigo: "malla-plegada",
      mensaje: `La tela se pliega sobre sí misma en algunas poses (${(peor.invertidos * 100).toFixed(1)} % de la malla; máximo ${umbrales.invertidosMax * 100} %).`,
    });
  }
  if (peor.estiramientoP99 !== null && peor.estiramientoP99 > umbrales.estiramientoMax) {
    motivos.push({
      codigo: "malla-estirada",
      mensaje: `La prenda se estira demasiado en algunas poses (×${peor.estiramientoP99.toFixed(2)}; máximo ×${umbrales.estiramientoMax}).`,
    });
  }
  if (peor.compresionP01 !== null && peor.compresionP01 < umbrales.compresionMin) {
    motivos.push({
      codigo: "malla-comprimida",
      mensaje: `La prenda se comprime demasiado en algunas poses (×${peor.compresionP01.toFixed(2)}; mínimo ×${umbrales.compresionMin}).`,
    });
  }
  if (fallidos.length && !motivos.length) {
    motivos.push({ codigo: "malla-no-dibujable", mensaje: "La prenda no supera la prueba de deformación en algunas poses." });
  }
  return { valida: fallidos.length === 0, motivos, resultados, peor };
}
