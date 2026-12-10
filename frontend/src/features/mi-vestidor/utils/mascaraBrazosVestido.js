import { CONFIG_VESTIDO } from "./configVestido.js";

// Máscara PROPIA de brazos y manos del VESTIDO de MI VESTIDOR.
//
// El vestido se dibuja sobre el vídeo de la cámara; donde un brazo o una
// mano pasa POR DELANTE del cuerpo, la máscara vuelve transparente el
// vestido para que se vea el brazo real. No usa la segmentación de
// MediaPipe (que sigue desactivada y sin cambios): se construye solo con
// los puntos del cuerpo que ya entrega la detección compartida.
//
// Geometría: por cada lado, tres tramos con forma de cápsula (segmento +
// radio), con borde suave:
//   brazo     hombro → codo        (pesoCodo del seguidor de brazos)
//   antebrazo codo → muñeca        (pesoMuneca)
//   mano      muñeca → mano        (puntos 17–22 si se ven; si no, se
//                                   prolonga el antebrazo, con menos peso)
// Protecciones (que la máscara no se coma el vestido):
// - Radios algo menores que el brazo real y borde suave.
// - El tramo del BRAZO no recorta la zona de los tirantes (la calcula el
//   deformador: diagnostico.tirantes); antebrazo y mano sí (una mano sobre
//   el hombro tapa el tirante).
// - Con z de MediaPipe, si la muñeca está claramente detrás del hombro,
//   antebrazo y mano no recortan.
// - Sin codo o sin muñeca, su tramo tiene peso 0 (no recorta nada).
//
// Salida: una malla de tamaño FIJO (posiciones px del cuadro sin espejo +
// alfa por vértice), lista para que el renderizador la dibuje como
// «borrador» del vestido, y `cobertura(x, y)`, la misma máscara evaluada en
// un punto (pruebas y revisión visual). Pieza de lógica pura: el
// renderizador se integra en una etapa posterior.

const INDICES = Object.freeze({
  izq: Object.freeze({ hombro: 11, muneca: 15, mano: [17, 19, 21] }),
  der: Object.freeze({ hombro: 12, muneca: 16, mano: [18, 20, 22] }),
});
export const TRAMOS = Object.freeze(["brazo", "antebrazo", "mano"]);
export const LADOS = Object.freeze(["izq", "der"]);

const esNumero = (n) => typeof n === "number" && Number.isFinite(n);
const esPunto = (p) => Boolean(p) && esNumero(p.x) && esNumero(p.y);
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const suave = (a, b, x) => {
  const t = limitar((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Distancia de (x, y) al segmento a–b. */
export function distanciaASegmento(x, y, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const l2 = vx * vx + vy * vy;
  const t = l2 > 0 ? limitar(((x - a.x) * vx + (y - a.y) * vy) / l2, 0, 1) : 0;
  return Math.hypot(x - (a.x + vx * t), y - (a.y + vy * t));
}

/** Alfa de una cápsula en un punto: 1 en el núcleo, borde suave hasta 0. */
const alfaCapsula = (d, radio, borde) => (radio > 0 ? 1 - suave(radio * (1 - borde), radio, d) : 0);

/** Protección de un tirante en un punto: 1 dentro, 0 lejos. */
const proteccionTirante = (x, y, zona, bordeProteccion) =>
  zona ? 1 - suave(zona.radio, zona.radio * bordeProteccion, distanciaASegmento(x, y, zona.a, zona.b)) : 0;

/**
 * Tramos de la máscara de un cuadro.
 * @param puntos    33 landmarks de MediaPipe (normalizados), sin modificar.
 * @param marco     marco del cuerpo del vestido (px del cuadro).
 * @param estado    salida del seguidor del vestido ({ izq, der, … }).
 * @param diagnostico  del deformador: { anchoReferencia, tirantes }.
 * @returns { tramos: [{ lado, tramo, a, b, radio, peso, protegerTirantes }], tirantes }
 */
export function calcularTramosMascara(puntos, marco, estado, diagnostico, config = CONFIG_VESTIDO.mascara) {
  const tramos = [];
  const S = diagnostico?.anchoReferencia ?? marco?.anchoHombros ?? 0;
  const tirantes = diagnostico?.tirantes ?? null;
  for (const lado of LADOS) {
    const ind = INDICES[lado];
    const brazo = estado?.[lado] ?? null;
    const hombro = marco ? marco[lado === "izq" ? "hombroIzq" : "hombroDer"] : null;
    const codo = esPunto(brazo?.codo) ? brazo.codo : null;
    const muneca = codo && esPunto(brazo?.muneca) ? brazo.muneca : null;
    const lm = (i) => (Array.isArray(puntos) ? puntos[i] : null);

    // Brazo por detrás del cuerpo (z de MediaPipe, si llega).
    const zMuneca = lm(ind.muneca)?.z;
    const zHombro = lm(ind.hombro)?.z;
    const detras = esNumero(zMuneca) && esNumero(zHombro) && zMuneca - zHombro > config.umbralDetras;

    const vacio = (tramo) => ({ lado, tramo, a: hombro ?? { x: 0, y: 0 }, b: hombro ?? { x: 0, y: 0 }, radio: 0, peso: 0, protegerTirantes: false });

    tramos.push(
      hombro && codo && S > 0
        ? { lado, tramo: "brazo", a: hombro, b: codo, radio: config.radios.brazo * S, peso: limitar(brazo.pesoCodo ?? 0, 0, 1), protegerTirantes: true }
        : vacio("brazo"),
    );
    const pesoMuneca = detras ? 0 : limitar(brazo?.pesoMuneca ?? 0, 0, 1);
    tramos.push(
      codo && muneca && S > 0
        ? { lado, tramo: "antebrazo", a: codo, b: muneca, radio: config.radios.antebrazo * S, peso: pesoMuneca, protegerTirantes: false }
        : vacio("antebrazo"),
    );

    // Mano: centro de los puntos de mano visibles, desplazados con la muñeca
    // filtrada (la del seguidor) para que no tiemblen respecto a ella.
    let mano = vacio("mano");
    if (codo && muneca && S > 0 && marco) {
      const crudaMuneca = lm(ind.muneca);
      const visibles = ind.mano
        .map(lm)
        .filter((p) => esPunto(p) && (p.visibility ?? 0) >= config.visibilidadMano);
      let fin;
      let peso = pesoMuneca;
      if (visibles.length > 0 && esPunto(crudaMuneca)) {
        const cx = visibles.reduce((s, p) => s + p.x, 0) / visibles.length;
        const cy = visibles.reduce((s, p) => s + p.y, 0) / visibles.length;
        const dx = (cx - crudaMuneca.x) * marco.ancho;
        const dy = (cy - crudaMuneca.y) * marco.alto;
        fin = { x: muneca.x + dx * 1.3, y: muneca.y + dy * 1.3 };
      } else {
        fin = {
          x: muneca.x + (muneca.x - codo.x) * config.prolongacionMano,
          y: muneca.y + (muneca.y - codo.y) * config.prolongacionMano,
        };
        peso *= config.pesoManoEstimada;
      }
      mano = { lado, tramo: "mano", a: muneca, b: fin, radio: config.radios.mano * S, peso, protegerTirantes: false };
    }
    tramos.push(mano);
  }
  return { tramos, tirantes };
}

/** Alfa de un tramo en (x, y), con la protección de tirantes. */
function alfaTramo(t, x, y, tirantes, config) {
  if (!(t.peso > 0) || !(t.radio > 0)) return 0;
  let alfa = t.peso * alfaCapsula(distanciaASegmento(x, y, t.a, t.b), t.radio, config.borde);
  if (alfa > 0 && t.protegerTirantes && tirantes) {
    const b = config.tirantes.bordeProteccion;
    const p = Math.max(proteccionTirante(x, y, tirantes.izq, b), proteccionTirante(x, y, tirantes.der, b));
    alfa *= 1 - p;
  }
  return alfa;
}

/**
 * Cobertura total de la máscara en (x, y), 0 … 1 (1 = el vestido no se ve
 * ahí). Combina los tramos como lo hará el renderizador: 1 − Π(1 − α).
 */
export function coberturaMascara(mascara, x, y, config = CONFIG_VESTIDO.mascara) {
  let paso = 1;
  for (const t of mascara.tramos) paso *= 1 - alfaTramo(t, x, y, mascara.tirantes, config);
  return 1 - paso;
}

/**
 * Máscara de brazos del vestido con malla de tamaño fijo (para reutilizar
 * los búferes en cada cuadro): 6 tramos × (largo+1)·(ancho+1) vértices.
 *   posiciones Float32Array(n·3) px del cuadro sin espejo, z = 0
 *   alfas      Float32Array(n)
 *   indices    Uint16Array (fijos)
 * actualizar(puntos, marco, estado, diagnostico) → la máscara del cuadro
 * ({ tramos, tirantes }); con datos ausentes, todo con alfa 0.
 */
export function crearMascaraBrazosVestido(config = CONFIG_VESTIDO.mascara) {
  const { largo, ancho } = config.malla;
  const porTramo = (largo + 1) * (ancho + 1);
  const numTramos = LADOS.length * TRAMOS.length;
  const numVertices = numTramos * porTramo;
  const posiciones = new Float32Array(numVertices * 3);
  const alfas = new Float32Array(numVertices);
  const lista = [];
  for (let k = 0; k < numTramos; k += 1) {
    const base = k * porTramo;
    for (let i = 0; i < largo; i += 1) {
      for (let j = 0; j < ancho; j += 1) {
        const v = base + i * (ancho + 1) + j;
        lista.push(v, v + 1, v + ancho + 1, v + 1, v + ancho + 2, v + ancho + 1);
      }
    }
  }
  const indices = Uint16Array.from(lista);
  let ultima = { tramos: [], tirantes: null };

  return {
    numVertices,
    posiciones,
    alfas,
    indices,
    actualizar(puntos, marco, estado, diagnostico) {
      ultima = calcularTramosMascara(puntos, marco, estado, diagnostico, config);
      ultima.tramos.forEach((t, k) => {
        const base = k * porTramo;
        const vx = t.b.x - t.a.x;
        const vy = t.b.y - t.a.y;
        const len = Math.hypot(vx, vy);
        const d = len > 1e-6 ? { x: vx / len, y: vy / len } : { x: 0, y: 1 };
        const n = { x: -d.y, y: d.x };
        const r = t.radio;
        for (let i = 0; i <= largo; i += 1) {
          const u = -r + ((len + 2 * r) * i) / largo;
          for (let j = 0; j <= ancho; j += 1) {
            const w = -r + (2 * r * j) / ancho;
            const v = base + i * (ancho + 1) + j;
            const x = t.a.x + d.x * u + n.x * w;
            const y = t.a.y + d.y * u + n.y * w;
            posiciones[3 * v] = x;
            posiciones[3 * v + 1] = y;
            posiciones[3 * v + 2] = 0;
            alfas[v] = alfaTramo(t, x, y, ultima.tirantes, config);
          }
        }
      });
      return ultima;
    },
    cobertura(x, y) {
      return coberturaMascara(ultima, x, y, config);
    },
    get ultima() {
      return ultima;
    },
  };
}
