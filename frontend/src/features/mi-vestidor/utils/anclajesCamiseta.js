// Validación y normalización de los anclajes de una prenda de MI VESTIDOR.
//
// Lógica pura (sin React, Three.js ni navegador). Recibe el JSON tal como
// se descarga de public/mi-vestidor/prendas/ y devuelve una estructura con
// los lados de la PERSONA, que es la que usa mallaCamiseta.js.
//
// Lados: el JSON usa los lados de la IMAGEN («izquierdo» = lado izquierdo
// de la imagen). La cámara se analiza SIN espejo: el hombro izquierdo de
// la persona (landmark 11) queda a la derecha de la imagen y el CSS aplica
// el espejo después.
// - invertirTexturaU = true: el lado izquierdo de la IMAGEN va sobre el
//   lado izquierdo de la PERSONA. En coordenadas de cámara la textura queda
//   volteada y el espejo CSS la vuelve a poner al derecho: el logo se lee.
// - invertirTexturaU = false: el lado izquierdo de la imagen va sobre el
//   lado derecho de la persona (el espejo mostraría el logo invertido).
// Las coordenadas UV no cambian: solo cambia a qué lado se asigna cada una.

export const VERSION_ANCLAJES = 1;

// Tolerancia (en UV) para comprobar que la raíz de cada manga coincide con
// el hombro y la axila del cuerpo: así comparten la costura.
const TOLERANCIA_COSTURA = 0.005;

export class ErrorAnclajes extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorAnclajes";
  }
}

const fallar = (mensaje) => {
  throw new ErrorAnclajes(mensaje);
};

const esUnitario = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;

const leerPunto = (objeto, clave, contexto) => {
  const p = objeto?.[clave];
  if (!p || !esUnitario(p.x) || !esUnitario(p.y)) {
    fallar(`Anclaje inválido o ausente: ${contexto}.${clave} (x e y deben estar entre 0 y 1).`);
  }
  return { x: p.x, y: p.y };
};

const coincide = (a, b) => Math.abs(a.x - b.x) <= TOLERANCIA_COSTURA && Math.abs(a.y - b.y) <= TOLERANCIA_COSTURA;

// Lee un lado de la imagen ("Izquierdo"/"Izquierda" o "Derecho"/"Derecha").
const leerLado = (cuerpo, mangas, masculino, femenino, claveManga) => {
  const lado = {
    hombro: leerPunto(cuerpo, `hombro${masculino}`, "cuerpo"),
    axila: leerPunto(cuerpo, `axila${femenino}`, "cuerpo"),
    dobladillo: leerPunto(cuerpo, `dobladillo${masculino}`, "cuerpo"),
  };
  const manga = mangas?.[claveManga];
  if (!manga || typeof manga !== "object") fallar(`Falta la manga «${claveManga}».`);
  const contexto = `mangas.${claveManga}`;
  lado.manga = {
    raizSuperior: leerPunto(manga, "raizSuperior", contexto),
    raizInferior: leerPunto(manga, "raizInferior", contexto),
    puntaSuperior: leerPunto(manga, "puntaSuperior", contexto),
    puntaInferior: leerPunto(manga, "puntaInferior", contexto),
  };
  if (!coincide(lado.manga.raizSuperior, lado.hombro)) {
    fallar(`${contexto}.raizSuperior debe coincidir con hombro${masculino} (costura compartida).`);
  }
  if (!coincide(lado.manga.raizInferior, lado.axila)) {
    fallar(`${contexto}.raizInferior debe coincidir con axila${femenino} (costura compartida).`);
  }
  return lado;
};

// Polilínea del frente: al menos 3 puntos UV con x estrictamente creciente
// (de izquierda a derecha de la imagen).
const leerPolilinea = (lista, contexto) => {
  if (!Array.isArray(lista) || lista.length < 3) fallar(`${contexto} debe tener al menos 3 puntos.`);
  const puntos = lista.map((_, i) => leerPunto(lista, i, contexto));
  for (let i = 1; i < puntos.length; i += 1) {
    if (!(puntos[i].x > puntos[i - 1].x)) fallar(`${contexto}: la x debe crecer de izquierda a derecha.`);
  }
  return puntos;
};

/**
 * Bloque opcional «frente» (etapa A): la superficie FRONTAL de la prenda.
 * - recurso: imagen derivada (la foto original con la tela trasera
 *   transparente), generada por scripts/mi-vestidor/generar-frente-prendas.py.
 * - cuello / bajo: bordes delanteros del cuello y del bajo (UV de la imagen).
 * Devuelve { recurso, cuello, bajo, vInferior } donde vInferior es el punto
 * más bajo del bajo delantero: la malla no necesita llegar más abajo.
 */
const leerFrente = (frente, { cuerpo, imgIzq, imgDer }) => {
  if (!frente || typeof frente !== "object" || Array.isArray(frente)) fallar("El bloque «frente» no es un objeto.");
  if (typeof frente.recurso !== "string" || !frente.recurso.trim()) fallar("frente.recurso debe ser el nombre de la imagen frontal.");
  const cuello = leerPolilinea(frente.cuello, "frente.cuello");
  const bajo = leerPolilinea(frente.bajo, "frente.bajo");

  // El cuello delantero queda por encima de los hombros, y el bajo delantero
  // por debajo de las axilas y, en los extremos, hasta los dobladillos.
  const vHombro = Math.min(imgIzq.hombro.y, imgDer.hombro.y);
  const vAxila = Math.max(imgIzq.axila.y, imgDer.axila.y);
  const vDobladillo = Math.max(imgIzq.dobladillo.y, imgDer.dobladillo.y);
  const yCuello = cuello.map((p) => p.y);
  const yBajo = bajo.map((p) => p.y);
  if (!(Math.max(...yCuello) < vHombro)) fallar("frente.cuello debe quedar por encima de la línea de hombros.");
  if (!(Math.min(...yCuello) >= cuerpo.limiteSuperior)) fallar("frente.cuello no puede quedar por encima de limiteSuperior.");
  if (!(Math.min(...yBajo) > vAxila)) fallar("frente.bajo debe quedar por debajo de las axilas.");
  if (!(Math.max(...yBajo) <= cuerpo.limiteInferior)) fallar("frente.bajo no puede quedar por debajo de limiteInferior.");
  if (!(Math.max(...yBajo) >= vDobladillo)) fallar("frente.bajo debe llegar, en sus extremos, hasta los dobladillos.");

  return { recurso: frente.recurso, cuello, bajo, vInferior: Math.max(...yBajo) };
};

/**
 * Valida el JSON de anclajes y lo convierte a lados de la persona.
 *
 * Devuelve:
 * {
 *   imagen: { ancho, alto },            // píxeles de la textura
 *   vSuperior, vInferior,               // límites verticales del cuerpo (UV)
 *   cuelloCentro: { x, y } | null,
 *   izq: { hombro, axila, dobladillo, manga: { raizSuperior, raizInferior,
 *          puntaSuperior, puntaInferior } },   // lado IZQUIERDO de la persona
 *   der: { ... },                               // lado DERECHO de la persona
 *   frente: { recurso, cuello, bajo, vInferior } | null,  // superficie frontal (opcional)
 *   invertirTexturaU,
 * }
 * Lanza ErrorAnclajes si el archivo no es válido.
 */
export function normalizarAnclajes(json, { invertirTexturaU = true } = {}) {
  if (!json || typeof json !== "object" || Array.isArray(json)) fallar("El archivo de anclajes no es un objeto JSON.");
  if (json.version !== VERSION_ANCLAJES) {
    fallar(`Versión de anclajes no compatible: ${json.version} (se esperaba ${VERSION_ANCLAJES}).`);
  }
  if (json.lados !== "imagen") fallar('El campo «lados» debe ser "imagen".');

  const { imagen, cuerpo, mangas } = json;
  const anchoValido = Number.isFinite(imagen?.ancho) && imagen.ancho > 0;
  const altoValido = Number.isFinite(imagen?.alto) && imagen.alto > 0;
  if (!anchoValido || !altoValido) fallar("Faltan las dimensiones de la imagen (imagen.ancho e imagen.alto).");
  if (!cuerpo || typeof cuerpo !== "object") fallar("Falta el bloque «cuerpo».");
  if (!esUnitario(cuerpo.limiteSuperior) || !esUnitario(cuerpo.limiteInferior)) {
    fallar("cuerpo.limiteSuperior y cuerpo.limiteInferior deben estar entre 0 y 1.");
  }

  const imgIzq = leerLado(cuerpo, mangas, "Izquierdo", "Izquierda", "izquierda");
  const imgDer = leerLado(cuerpo, mangas, "Derecho", "Derecha", "derecha");

  // El lado «izquierdo» de la imagen debe estar realmente a la izquierda.
  if (!(imgIzq.hombro.x < imgDer.hombro.x && imgIzq.axila.x < imgDer.axila.x && imgIzq.dobladillo.x < imgDer.dobladillo.x)) {
    fallar("Los anclajes «izquierdos» deben tener x menor que los «derechos» (lados de la imagen).");
  }

  // Orden vertical: borde superior < hombro < axila < dobladillo ≤ borde inferior.
  for (const [nombre, lado] of [["izquierdo", imgIzq], ["derecho", imgDer]]) {
    const ordenado =
      cuerpo.limiteSuperior < lado.hombro.y &&
      lado.hombro.y < lado.axila.y &&
      lado.axila.y < lado.dobladillo.y &&
      lado.dobladillo.y <= cuerpo.limiteInferior;
    if (!ordenado) {
      fallar(`Orden vertical incorrecto en el lado ${nombre}: limiteSuperior < hombro < axila < dobladillo ≤ limiteInferior.`);
    }
  }

  const cuelloCentro = cuerpo.cuelloCentro ? leerPunto(cuerpo, "cuelloCentro", "cuerpo") : null;
  const frente = json.frente === undefined ? null : leerFrente(json.frente, { cuerpo, imgIzq, imgDer });

  return {
    imagen: { ancho: imagen.ancho, alto: imagen.alto },
    vSuperior: cuerpo.limiteSuperior,
    vInferior: cuerpo.limiteInferior,
    cuelloCentro,
    frente,
    izq: invertirTexturaU ? imgIzq : imgDer,
    der: invertirTexturaU ? imgDer : imgIzq,
    invertirTexturaU,
  };
}
