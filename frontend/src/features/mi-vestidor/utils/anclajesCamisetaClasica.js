import { ErrorAnclajes, normalizarAnclajes, VERSION_ANCLAJES } from "./anclajesCamiseta.js";

// Anclajes de la CAMISETA CLÁSICA (Camiseta Karl Lagerfeld Classic).
//
// Mismo formato v1 que la camiseta (lo valida normalizarAnclajes, sin
// cambios) más, en cada manga, dos polilíneas medidas en la foto
// (scripts de preparación de K1):
//   contornoExterior: borde superior de la manga, del hombro a la esquina
//                     exterior del puño;
//   contornoBajo:     bajo de la manga, de la esquina exterior a la interior.
// La manga es casi un triángulo: su esquina interior queda junto a la axila.
// Aquí se exige que sean puntos DISTINTOS (si coincidieran, la columna de
// la axila de la malla no tendría tela).

export { ErrorAnclajes };
export const VERSION_ANCLAJES_CAMISETA_CLASICA = VERSION_ANCLAJES;

// Los extremos de cada contorno deben coincidir con sus puntos (en UV).
const TOLERANCIA_EXTREMO = 0.01;
// Separación mínima entre la axila y la esquina interior del puño (UV).
const SEPARACION_MINIMA_AXILA = 0.004;

const fallar = (mensaje) => {
  throw new ErrorAnclajes(mensaje);
};
const esUnitario = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
const cerca = (a, b) => Math.abs(a.x - b.x) <= TOLERANCIA_EXTREMO && Math.abs(a.y - b.y) <= TOLERANCIA_EXTREMO;

function leerContorno(lista, contexto, inicio, fin) {
  if (!Array.isArray(lista) || lista.length < 3) fallar(`${contexto} debe tener al menos 3 puntos.`);
  const puntos = lista.map((p, i) => {
    if (!p || !esUnitario(p.x) || !esUnitario(p.y)) fallar(`${contexto}[${i}] debe tener x e y entre 0 y 1.`);
    return Object.freeze({ x: p.x, y: p.y });
  });
  if (!cerca(puntos[0], inicio)) fallar(`${contexto} debe empezar en su punto de partida.`);
  if (!cerca(puntos[puntos.length - 1], fin)) fallar(`${contexto} debe terminar en su punto final.`);
  return Object.freeze(puntos);
}

/**
 * Valida y normaliza los anclajes de la camiseta clásica. Devuelve lo mismo
 * que normalizarAnclajes (lados de la PERSONA) y, en cada manga, además:
 * contornoExterior y contornoBajo (UV). Lanza ErrorAnclajes si no es válido.
 */
export function normalizarAnclajesCamisetaClasica(json, opciones = {}) {
  const base = normalizarAnclajes(json, opciones);
  const extra = {};
  for (const [clave, nombre] of [["izquierda", "imgIzq"], ["derecha", "imgDer"]]) {
    const manga = json.mangas[clave];
    const contexto = `mangas.${clave}`;
    const puntos = {
      hombro: manga.raizSuperior,
      axila: manga.raizInferior,
      punoExterior: manga.puntaSuperior,
      punoInterior: manga.puntaInferior,
    };
    const contornoExterior = leerContorno(manga.contornoExterior, `${contexto}.contornoExterior`, puntos.hombro, puntos.punoExterior);
    const contornoBajo = leerContorno(manga.contornoBajo, `${contexto}.contornoBajo`, puntos.punoExterior, puntos.punoInterior);
    const separacion = Math.hypot(puntos.punoInterior.x - puntos.axila.x, puntos.punoInterior.y - puntos.axila.y);
    if (!(separacion >= SEPARACION_MINIMA_AXILA)) {
      fallar(`${contexto}: la esquina interior del puño no puede coincidir con la axila.`);
    }
    extra[nombre] = { contornoExterior, contornoBajo };
  }
  // Mismo intercambio de lados que normalizarAnclajes.
  const invertir = base.invertirTexturaU;
  const conContornos = (lado, datos) => ({ ...lado, manga: { ...lado.manga, ...datos } });
  return {
    ...base,
    izq: conContornos(base.izq, invertir ? extra.imgIzq : extra.imgDer),
    der: conContornos(base.der, invertir ? extra.imgDer : extra.imgIzq),
  };
}
