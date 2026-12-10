import { ErrorAnclajes } from "./anclajesCamiseta.js";

// Validación y normalización de los anclajes del VESTIDO de MI VESTIDOR
// (Vestido casual, producto 236; preparados en la etapa K1).
//
// Lógica pura (sin React, Three.js ni navegador). Del módulo de la camiseta
// solo se reutiliza la clase ErrorAnclajes (la capa la reconoce con
// instanceof para dar el mensaje correcto); el formato es propio:
//   cuerpo:   limiteSuperior, cuelloCentro, axila/cintura/aperturaMaxima/
//             dobladillo (izquierda y derecha), limiteInferior.
//   tirantes: superior (centro del tirante arriba) por lado.
//   contornos: sisa (del borde exterior del tirante a la axila) y costado
//             (de la axila al dobladillo) por lado.
//   frente:   curva del corte de la tela trasera (la usa el generador).
// «izquierda/derecha» son lados de la IMAGEN (igual que la camiseta).
//
// Devuelve medidas en PÍXELES de la foto: la malla (mallaVestido.js) trabaja
// con distancias de la foto para conservar sus proporciones (cada color
// tiene su propia foto y sus propios anclajes: no se igualan entre sí).

export { ErrorAnclajes };
export const VERSION_ANCLAJES_VESTIDO = 1;
export const TIPO_ANCLAJES_VESTIDO = "vestido";

// Tolerancia (UV) para comprobar que los contornos empiezan y terminan en
// sus puntos.
const TOLERANCIA_EXTREMO = 0.012;

const fallar = (mensaje) => {
  throw new ErrorAnclajes(mensaje);
};
const esUnitario = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
const esPunto = (p) => Boolean(p) && esUnitario(p.x) && esUnitario(p.y);
const cerca = (a, b) => Math.abs(a.x - b.x) <= TOLERANCIA_EXTREMO && Math.abs(a.y - b.y) <= TOLERANCIA_EXTREMO;

const leerPunto = (p, contexto) => {
  if (!esPunto(p)) fallar(`${contexto} debe tener x e y entre 0 y 1.`);
  return { x: p.x, y: p.y };
};

function leerPolilinea(lista, contexto, minimo = 3) {
  if (!Array.isArray(lista) || lista.length < minimo) fallar(`${contexto} debe tener al menos ${minimo} puntos.`);
  return lista.map((p, i) => leerPunto(p, `${contexto}[${i}]`));
}

/**
 * Valida y normaliza los anclajes del vestido.
 *
 * @param json      JSON de public/mi-vestidor/prendas/anclajes-vestido-*.json
 * @param opciones  { invertirTexturaU } (mismo significado que en la
 *                  camiseta: true = el lado izquierdo de la imagen va sobre
 *                  el lado izquierdo de la persona).
 * @returns objeto congelado:
 *   { version, imagen: {ancho, alto}, invertirTexturaU,
 *     eje,                         x (px) del eje central de la prenda
 *     niveles: { superior, tirantes, cuello, axila, cintura, cadera, bajo, inferior }  (y, px)
 *     anchos:  { tirantes, axila, cintura, cadera, bajo }                               (px)
 *     contornos: { izquierda, derecha }  borde exterior en px, de arriba a abajo
 *     caja: { x0, x1, y0, y1 }           rectángulo de la prenda (px)
 *     puntos: copia UV de los puntos del cuerpo y de los tirantes }
 * Lanza ErrorAnclajes si algo falta o no es coherente.
 */
export function normalizarAnclajesVestido(json, { invertirTexturaU = true } = {}) {
  if (!json || typeof json !== "object") fallar("Los anclajes del vestido no son un objeto.");
  if (json.version !== VERSION_ANCLAJES_VESTIDO) fallar(`Versión de anclajes no admitida (${json.version}).`);
  if (json.tipo !== TIPO_ANCLAJES_VESTIDO) fallar(`Los anclajes no son de un vestido (tipo «${json.tipo}»).`);
  const ancho = json.imagen?.ancho;
  const alto = json.imagen?.alto;
  if (!Number.isInteger(ancho) || !Number.isInteger(alto) || ancho <= 0 || alto <= 0) fallar("imagen.ancho e imagen.alto deben ser enteros positivos.");

  const c = json.cuerpo ?? fallar("Falta «cuerpo».");
  if (!esUnitario(c.limiteSuperior) || !esUnitario(c.limiteInferior)) fallar("cuerpo.limiteSuperior y cuerpo.limiteInferior deben estar entre 0 y 1.");
  const p = {};
  for (const nombre of [
    "cuelloCentro",
    "axilaIzquierda",
    "axilaDerecha",
    "cinturaIzquierda",
    "cinturaDerecha",
    "aperturaMaximaIzquierda",
    "aperturaMaximaDerecha",
    "dobladilloIzquierdo",
    "dobladilloDerecho",
  ]) {
    p[nombre] = leerPunto(c[nombre], `cuerpo.${nombre}`);
  }
  const t = json.tirantes ?? fallar("Falta «tirantes».");
  p.tiranteIzquierdo = leerPunto(t.izquierdo?.superior, "tirantes.izquierdo.superior");
  p.tiranteDerecho = leerPunto(t.derecho?.superior, "tirantes.derecho.superior");

  for (const [i, d] of [
    ["tiranteIzquierdo", "tiranteDerecho"],
    ["axilaIzquierda", "axilaDerecha"],
    ["cinturaIzquierda", "cinturaDerecha"],
    ["aperturaMaximaIzquierda", "aperturaMaximaDerecha"],
    ["dobladilloIzquierdo", "dobladilloDerecho"],
  ]) {
    if (!(p[i].x < p[d].x)) fallar(`${i} debe quedar a la izquierda de ${d}.`);
  }

  const media = (a, b) => (p[a].y + p[b].y) / 2;
  const v = {
    superior: c.limiteSuperior,
    tirantes: media("tiranteIzquierdo", "tiranteDerecho"),
    cuello: p.cuelloCentro.y,
    axila: media("axilaIzquierda", "axilaDerecha"),
    cintura: media("cinturaIzquierda", "cinturaDerecha"),
    cadera: media("aperturaMaximaIzquierda", "aperturaMaximaDerecha"),
    bajo: media("dobladilloIzquierdo", "dobladilloDerecho"),
    inferior: c.limiteInferior,
  };
  const orden = ["superior", "tirantes", "cuello", "axila", "cintura", "cadera", "bajo"];
  for (let n = 1; n < orden.length; n += 1) {
    if (!(v[orden[n - 1]] < v[orden[n]])) fallar(`Orden vertical incorrecto: ${orden[n - 1]} debe quedar por encima de ${orden[n]}.`);
  }
  if (!(v.bajo <= v.inferior + TOLERANCIA_EXTREMO)) fallar("El dobladillo no puede quedar por debajo de limiteInferior.");
  if (!(p.cuelloCentro.x > p.tiranteIzquierdo.x && p.cuelloCentro.x < p.tiranteDerecho.x)) fallar("cuelloCentro debe quedar entre los tirantes.");

  const k = json.contornos ?? fallar("Falta «contornos».");
  const sisaI = leerPolilinea(k.sisaIzquierda, "contornos.sisaIzquierda");
  const sisaD = leerPolilinea(k.sisaDerecha, "contornos.sisaDerecha");
  const costI = leerPolilinea(k.costadoIzquierdo, "contornos.costadoIzquierdo");
  const costD = leerPolilinea(k.costadoDerecho, "contornos.costadoDerecho");
  if (!cerca(sisaI[sisaI.length - 1], p.axilaIzquierda)) fallar("contornos.sisaIzquierda debe terminar en la axila izquierda.");
  if (!cerca(sisaD[sisaD.length - 1], p.axilaDerecha)) fallar("contornos.sisaDerecha debe terminar en la axila derecha.");
  if (!cerca(costI[0], p.axilaIzquierda)) fallar("contornos.costadoIzquierdo debe empezar en la axila izquierda.");
  if (!cerca(costD[0], p.axilaDerecha)) fallar("contornos.costadoDerecho debe empezar en la axila derecha.");
  if (!cerca(costI[costI.length - 1], p.dobladilloIzquierdo)) fallar("contornos.costadoIzquierdo debe terminar en el dobladillo izquierdo.");
  if (!cerca(costD[costD.length - 1], p.dobladilloDerecho)) fallar("contornos.costadoDerecho debe terminar en el dobladillo derecho.");
  leerPolilinea(json.frente?.cuello, "frente.cuello");

  const px = (q) => Object.freeze({ x: q.x * ancho, y: q.y * alto });
  const contornoIzq = Object.freeze([...sisaI, ...costI.slice(1)].map(px));
  const contornoDer = Object.freeze([...sisaD, ...costD.slice(1)].map(px));
  const todos = [...contornoIzq, ...contornoDer];

  const anchoPx = (a, b) => (p[b].x - p[a].x) * ancho;
  // Eje central: media de los centros de axilas, cintura, cadera y bajo.
  const centros = [
    ["axilaIzquierda", "axilaDerecha"],
    ["cinturaIzquierda", "cinturaDerecha"],
    ["aperturaMaximaIzquierda", "aperturaMaximaDerecha"],
    ["dobladilloIzquierdo", "dobladilloDerecho"],
  ].map(([a, b]) => ((p[a].x + p[b].x) / 2) * ancho);
  const eje = centros.reduce((s, x) => s + x, 0) / centros.length;

  const niveles = Object.freeze(Object.fromEntries(Object.entries(v).map(([nombre, y]) => [nombre, y * alto])));
  const anchos = Object.freeze({
    tirantes: anchoPx("tiranteIzquierdo", "tiranteDerecho"),
    axila: anchoPx("axilaIzquierda", "axilaDerecha"),
    cintura: anchoPx("cinturaIzquierda", "cinturaDerecha"),
    cadera: anchoPx("aperturaMaximaIzquierda", "aperturaMaximaDerecha"),
    bajo: anchoPx("dobladilloIzquierdo", "dobladilloDerecho"),
  });
  const caja = Object.freeze({
    x0: Math.min(...todos.map((q) => q.x)),
    x1: Math.max(...todos.map((q) => q.x)),
    y0: niveles.superior,
    y1: niveles.inferior,
  });

  return Object.freeze({
    version: json.version,
    imagen: Object.freeze({ ancho, alto }),
    invertirTexturaU,
    eje,
    niveles,
    anchos,
    contornos: Object.freeze({ izquierda: contornoIzq, derecha: contornoDer }),
    caja,
    puntos: Object.freeze(Object.fromEntries(Object.entries(p).map(([nombre, q]) => [nombre, Object.freeze(q)]))),
  });
}
