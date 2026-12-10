import { MODO_BRAZO } from "./brazosCamiseta.js";
import { CONFIG_BUZO } from "./configBuzo.js";

// Brazos del BUZO (manga larga): codo Y muñeca de cada lado.
//
// Lógica pura (sin React, Three.js ni navegador); no modifica los landmarks.
// La camiseta solo usa el codo (brazosCamiseta.js, sin cambios). La manga
// larga necesita además la muñeca para doblarse en el codo.
//
// Para cada punto (codo, muñeca) se entrega su posición SUAVIZADA (filtro
// One Euro 2D con zona muerta, en píxeles; ver crearFiltroBrazo) y un PESO 0 … 1 que sube o baja de forma gradual
// (transicionMs) cuando el punto aparece o se pierde: la malla mezcla con
// ese peso la pose detectada y la de reposo, así la manga nunca salta.
// Un punto que se deja de ver se conserva cuadrosRetencion cuadros.

export { MODO_BRAZO };

// Índices de MediaPipe Pose (izq/der = lados de la PERSONA).
const INDICE = Object.freeze({ CODO_IZQ: 13, CODO_DER: 14, MUNECA_IZQ: 15, MUNECA_DER: 16 });

const esNumero = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * Filtro One Euro EN 2D para un punto del brazo, con ZONA MUERTA de
 * velocidad (suavizado adaptativo):
 * - la velocidad es la del punto (vector), no la de cada eje por separado,
 *   así un movimiento en diagonal abre el filtro igual que uno horizontal;
 * - por debajo de `zonaMuerta` (px/s) se considera temblor de MediaPipe: el
 *   corte se queda en `minCorte` (estable cuando la persona está quieta);
 * - por encima, el corte sube con `beta` y el filtro casi no retrasa.
 * La velocidad se suaviza con `corteDerivada` alto (8 Hz) para que el
 * filtro se abra en uno o dos cuadros al arrancar o cambiar de dirección.
 * Los valores en px/s están referidos a un cuadro de `anchoReferencia` px.
 * Devuelve también la velocidad estimada (px/s), usada al retener.
 */
export function crearFiltroBrazo(opciones) {
  const { minCorte, beta, corteDerivada, zonaMuerta, anchoReferencia } = opciones;
  let p = null;
  let v = { x: 0, y: 0 };
  let tiempoPrevio = null;
  const alfa = (corte, dt) => 1 / (1 + 1 / (2 * Math.PI * corte) / dt);
  return {
    filtrar(x, y, tiempoMs, ancho) {
      if (p === null) {
        p = { x, y };
        v = { x: 0, y: 0 };
        tiempoPrevio = tiempoMs;
        return { x, y };
      }
      let dt = (tiempoMs - tiempoPrevio) / 1000;
      if (!(dt > 0)) dt = 1 / 30;
      else tiempoPrevio = tiempoMs;
      const escala = ancho > 0 ? ancho / anchoReferencia : 1;
      const ad = alfa(corteDerivada, dt);
      v = { x: v.x + ad * ((x - p.x) / dt - v.x), y: v.y + ad * ((y - p.y) / dt - v.y) };
      const rapidez = Math.hypot(v.x, v.y) / escala;
      const corte = minCorte + beta * Math.max(0, rapidez - zonaMuerta);
      const a = alfa(corte, dt);
      p = { x: p.x + a * (x - p.x), y: p.y + a * (y - p.y) };
      return { ...p };
    },
    get velocidad() {
      return { ...v };
    },
    /** Sitúa el filtro en (x, y) sin tocar su velocidad (tras extrapolar). */
    situar(x, y, tiempoMs) {
      if (p === null) return;
      p = { x, y };
      tiempoPrevio = tiempoMs;
    },
    reiniciar() {
      p = null;
      v = { x: 0, y: 0 };
      tiempoPrevio = null;
    },
  };
}

function crearSeguidorPunto(config) {
  const filtro = crearFiltroBrazo(config.suavizado);
  let ultimo = null;
  let cuadrosSinVer = 0;
  let modo = null;
  let peso = 0;
  let tiempoPrevio = null;
  let velocidad = { x: 0, y: 0 };

  return {
    actualizar(punto, tiempoMs, ancho) {
      const dt = tiempoPrevio === null ? 1000 / 30 : Math.max(1, tiempoMs - tiempoPrevio);
      const primero = tiempoPrevio === null;
      tiempoPrevio = tiempoMs;
      const visible =
        Boolean(punto) && esNumero(punto.x) && esNumero(punto.y) && (punto.visibility ?? 1) >= config.umbralVisibilidad;
      if (visible) {
        if (modo !== MODO_BRAZO.CODO && modo !== MODO_BRAZO.RETENIDO) filtro.reiniciar();
        ultimo = filtro.filtrar(punto.x, punto.y, tiempoMs, ancho);
        velocidad = filtro.velocidad;
        cuadrosSinVer = 0;
        modo = MODO_BRAZO.CODO;
      } else {
        cuadrosSinVer += 1;
        modo = ultimo && cuadrosSinVer <= config.cuadrosRetencion ? MODO_BRAZO.RETENIDO : MODO_BRAZO.REPOSO;
        // Pérdida breve en pleno movimiento (desenfoque al mover rápido la
        // mano): en vez de congelar la manga, se prolonga el movimiento unos
        // cuadros con una velocidad que se apaga.
        const ex = config.extrapolacion;
        if (modo === MODO_BRAZO.RETENIDO && ex && cuadrosSinVer <= ex.cuadros) {
          ultimo = { x: ultimo.x + (velocidad.x * dt) / 1000, y: ultimo.y + (velocidad.y * dt) / 1000 };
          velocidad = { x: velocidad.x * ex.decaimiento, y: velocidad.y * ex.decaimiento };
          // Al reaparecer, el filtro continúa desde aquí (sin tirón atrás).
          filtro.situar(ultimo.x, ultimo.y, tiempoMs);
        }
        if (modo === MODO_BRAZO.REPOSO) filtro.reiniciar();
      }
      const objetivo = modo === MODO_BRAZO.REPOSO ? 0 : 1;
      if (primero) {
        peso = objetivo;
      } else {
        const alfa = 1 - Math.exp(-dt / Math.max(1, config.transicionMs / 3));
        peso += (objetivo - peso) * alfa;
        if (Math.abs(objetivo - peso) < 0.01) peso = objetivo;
      }
      // En reposo, la última posición solo sirve mientras el peso se apaga.
      if (modo === MODO_BRAZO.REPOSO && peso === 0) ultimo = null;
      return { punto: ultimo ? { ...ultimo } : null, peso: ultimo ? peso : 0, modo };
    },
    reiniciar() {
      filtro.reiniciar();
      ultimo = null;
      cuadrosSinVer = 0;
      modo = null;
      peso = 0;
      tiempoPrevio = null;
      velocidad = { x: 0, y: 0 };
    },
  };
}

const enPixeles = (puntos, indice, ancho, alto) => {
  const p = Array.isArray(puntos) ? puntos[indice] : null;
  if (!p || !esNumero(p.x) || !esNumero(p.y)) return null;
  return { x: p.x * ancho, y: p.y * alto, visibility: p.visibility };
};

/**
 * Seguidor de ambos brazos del buzo.
 *
 * actualizar(puntos, marcaTiempo, marco) recibe los 33 landmarks del cuadro
 * y el marco del torso (calcularMarcoCuerpo) y devuelve, por lado:
 *   { modo, codo: {x,y}|null, pesoCodo, muneca: {x,y}|null, pesoMuneca, modoMuneca }
 * (px del cuadro sin espejo). La muñeca solo cuenta si también se ve el codo.
 */
export function crearSeguidorBrazosBuzo(config = CONFIG_BUZO.brazos) {
  const lados = {
    izq: { codo: crearSeguidorPunto(config), muneca: crearSeguidorPunto(config), iCodo: INDICE.CODO_IZQ, iMuneca: INDICE.MUNECA_IZQ },
    der: { codo: crearSeguidorPunto(config), muneca: crearSeguidorPunto(config), iCodo: INDICE.CODO_DER, iMuneca: INDICE.MUNECA_DER },
  };
  return {
    actualizar(puntos, marcaTiempo, marco) {
      const { ancho, alto } = marco;
      const resultado = {};
      for (const [nombre, lado] of Object.entries(lados)) {
        const codo = lado.codo.actualizar(enPixeles(puntos, lado.iCodo, ancho, alto), marcaTiempo, ancho);
        const muneca = lado.muneca.actualizar(enPixeles(puntos, lado.iMuneca, ancho, alto), marcaTiempo, ancho);
        resultado[nombre] = {
          modo: codo.modo,
          codo: codo.punto,
          pesoCodo: codo.peso,
          muneca: muneca.punto,
          pesoMuneca: codo.punto ? Math.min(muneca.peso, codo.peso) : 0,
          modoMuneca: muneca.modo,
        };
      }
      return resultado;
    },
    reiniciar() {
      for (const lado of Object.values(lados)) {
        lado.codo.reiniciar();
        lado.muneca.reiniciar();
      }
    },
  };
}
