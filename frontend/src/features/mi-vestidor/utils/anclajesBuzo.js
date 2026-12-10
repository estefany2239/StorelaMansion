// Validación y normalización de los anclajes del BUZO (manga larga).
//
// Lógica pura. El JSON del buzo usa el MISMO formato v1 que la camiseta
// (cuerpo, mangas con raíz y puño, bloque «frente») y añade:
// - "tipo": "buzo";
// - por manga, dos polilíneas medidas sobre la foto, de la raíz al puño:
//   contornoExterior (hombro → esquina exterior del puño) y
//   contornoInterior (axila → esquina interior del puño).
// La parte común la valida normalizarAnclajes de la camiseta, sin cambios.

import { ErrorAnclajes, normalizarAnclajes, VERSION_ANCLAJES } from "./anclajesCamiseta.js";

export { ErrorAnclajes };
export const VERSION_ANCLAJES_BUZO = VERSION_ANCLAJES;

// Tolerancia (UV) entre los extremos de cada contorno y sus anclajes.
const TOLERANCIA_EXTREMO = 0.006;

const fallar = (mensaje) => {
  throw new ErrorAnclajes(mensaje);
};
const esUnitario = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
const cerca = (a, b) => Math.abs(a.x - b.x) <= TOLERANCIA_EXTREMO && Math.abs(a.y - b.y) <= TOLERANCIA_EXTREMO;

function leerContorno(lista, contexto, inicio, fin) {
  if (!Array.isArray(lista) || lista.length < 3) fallar(`${contexto} debe tener al menos 3 puntos.`);
  const puntos = lista.map((p, i) => {
    if (!p || !esUnitario(p.x) || !esUnitario(p.y)) fallar(`${contexto}[${i}]: x e y deben estar entre 0 y 1.`);
    return { x: p.x, y: p.y };
  });
  for (let i = 1; i < puntos.length; i += 1) {
    if (!(puntos[i].y > puntos[i - 1].y)) fallar(`${contexto}: la y debe crecer de la raíz al puño.`);
  }
  if (!cerca(puntos[0], inicio.punto)) fallar(`${contexto} debe empezar en ${inicio.nombre}.`);
  if (!cerca(puntos[puntos.length - 1], fin.punto)) fallar(`${contexto} debe terminar en ${fin.nombre}.`);
  return puntos;
}

/**
 * Valida el JSON de anclajes del buzo. Devuelve la estructura de
 * normalizarAnclajes (lados de la PERSONA) con, en cada manga:
 *   contornoExterior, contornoInterior  (UV, de la raíz al puño)
 * y tipo: "buzo". Lanza ErrorAnclajes si no es válido.
 */
export function normalizarAnclajesBuzo(json, opciones = {}) {
  if (!json || typeof json !== "object" || Array.isArray(json)) fallar("El archivo de anclajes no es un objeto JSON.");
  if (json.tipo !== "buzo") fallar('El campo «tipo» debe ser "buzo".');
  const base = normalizarAnclajes(json, opciones);

  const contornos = {};
  for (const [clave, nombre] of [["izquierda", "Izquierdo"], ["derecha", "Derecho"]]) {
    const manga = json.mangas[clave];
    const contexto = `mangas.${clave}`;
    const hombro = { punto: manga.raizSuperior, nombre: `hombro${nombre}` };
    const axila = { punto: manga.raizInferior, nombre: `axila${nombre === "Izquierdo" ? "Izquierda" : "Derecha"}` };
    contornos[clave] = {
      contornoExterior: leerContorno(manga.contornoExterior, `${contexto}.contornoExterior`, hombro, {
        punto: manga.puntaSuperior,
        nombre: "puntaSuperior (esquina exterior del puño)",
      }),
      contornoInterior: leerContorno(manga.contornoInterior, `${contexto}.contornoInterior`, axila, {
        punto: manga.puntaInferior,
        nombre: "puntaInferior (esquina interior del puño)",
      }),
    };
  }
  // El puño queda por debajo de la axila (manga larga hacia abajo).
  for (const clave of ["izquierda", "derecha"]) {
    const m = json.mangas[clave];
    if (!(m.puntaSuperior.y > m.raizInferior.y && m.puntaInferior.y > m.raizInferior.y)) {
      fallar(`mangas.${clave}: el puño debe quedar por debajo de la axila (manga larga).`);
    }
  }

  // Mismo reparto de lados que normalizarAnclajes (invertirTexturaU).
  const deImagen = base.invertirTexturaU ? { izq: "izquierda", der: "derecha" } : { izq: "derecha", der: "izquierda" };
  return {
    ...base,
    tipo: "buzo",
    izq: { ...base.izq, manga: { ...base.izq.manga, ...contornos[deImagen.izq] } },
    der: { ...base.der, manga: { ...base.der.manga, ...contornos[deImagen.der] } },
  };
}
