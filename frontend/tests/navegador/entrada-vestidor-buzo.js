// Página de prueba VISUAL del buzo (y de la Clemont como referencia):
// la capa REAL (crearCapaPrenda → Three.js/WebGL2, texturas reales de
// public/) dibujada sobre un cuerpo sintético en varias poses.
// La carga vestidor-buzo.mjs; no usa servicios externos.

import { crearCapaPrenda } from "../../src/features/mi-vestidor/render/capaPrenda.js";
import { PRENDAS_VIRTUALES } from "../../src/features/mi-vestidor/prendas/prendasVirtuales.js";
import { CONFIG_BUZO } from "../../src/features/mi-vestidor/utils/configBuzo.js";
import { parametrosFilasManga } from "../../src/features/mi-vestidor/utils/mallaBuzo.js";
import { ESCENARIOS, cuadrosEscenario, TORSO as TORSO_MOV } from "../utils/movimientoSintetico.mjs";

export const ANCHO = 1280;
export const ALTO = 720;

// Landmarks normalizados (sin espejo): izq = persona izquierda = derecha de la imagen.
export const POSES = [
  { id: "abajo", nombre: "Brazos abajo", ci: [0.62, 0.5], cd: [0.38, 0.5], mi: [0.63, 0.68], md: [0.37, 0.68] },
  { id: "separados", nombre: "Ligeramente separados", ci: [0.645, 0.49], cd: [0.355, 0.49], mi: [0.68, 0.66], md: [0.32, 0.66] },
  { id: "abiertos", nombre: "Brazos abiertos", ci: [0.7, 0.42], cd: [0.3, 0.42], mi: [0.8, 0.52], md: [0.2, 0.52] },
  { id: "cruz", nombre: "Brazos en cruz", ci: [0.72, 0.3], cd: [0.28, 0.3], mi: [0.84, 0.3], md: [0.16, 0.3] },
  { id: "codo", nombre: "Codos doblados", ci: [0.64, 0.52], cd: [0.36, 0.52], mi: [0.55, 0.42], md: [0.45, 0.42] },
  { id: "arriba", nombre: "Brazos arriba", ci: [0.66, 0.18], cd: [0.34, 0.18], mi: [0.67, 0.08], md: [0.33, 0.08] },
  { id: "asimetrica", nombre: "Una arriba, otra doblada", ci: [0.69, 0.2], cd: [0.36, 0.52], mi: [0.72, 0.09], md: [0.47, 0.4] },
  { id: "inclinaciones", nombre: "Inclinaciones distintas", ci: [0.7, 0.38], cd: [0.35, 0.5], mi: [0.76, 0.24], md: [0.29, 0.66] },
  { id: "codoLeve", nombre: "Codos ligeramente doblados", ci: [0.624,0.504], cd: [0.376, 0.504], mi: [0.701,0.632], md: [0.299, 0.632] },
  { id: "codoMuy", nombre: "Codos muy doblados", ci: [0.63,0.501], cd: [0.37, 0.501], mi: [0.556,0.369], md: [0.444, 0.369] },
  { id: "biceps", nombre: "Brazos al lado, codos muy doblados", ci: [0.701,0.404], cd: [0.299, 0.404], mi: [0.665,0.228], md: [0.335, 0.228] },
];
const TORSO = { hi: [0.6, 0.3], hd: [0.4, 0.3], ci: [0.57, 0.72], cd: [0.43, 0.72] };
const PIEL = "#c99a7a";
const FONDO = "#6b6f76";

const v = ([x, y], visibility = 0.95) => ({ x, y, z: 0, visibility });
function puntosDe(pose) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
  p[11] = v(TORSO.hi); p[12] = v(TORSO.hd); p[23] = v(TORSO.ci); p[24] = v(TORSO.cd);
  p[13] = v(pose.ci); p[14] = v(pose.cd); p[15] = v(pose.mi); p[16] = v(pose.md);
  return p;
}
// Extremo de la mano: prolonga el antebrazo.
const mano = (codo, muneca, f = 0.35) => [muneca[0] + (muneca[0] - codo[0]) * f, muneca[1] + (muneca[1] - codo[1]) * f];

function dibujarCuerpo(lienzo, pose, ANCHO = lienzo.width, ALTO = lienzo.height) {
  const c = lienzo.getContext("2d");
  const escalaFigura = ANCHO / 1280;
  const X = (p) => p[0] * ANCHO;
  const Y = (p) => p[1] * ALTO;
  c.fillStyle = FONDO;
  c.fillRect(0, 0, ANCHO, ALTO);
  c.fillStyle = PIEL;
  c.strokeStyle = PIEL;
  c.lineCap = "round";
  c.lineJoin = "round";
  // Cabeza y cuello.
  c.beginPath(); c.ellipse(ANCHO / 2, 0.16 * ALTO, 48 * escalaFigura, 62 * escalaFigura, 0, 0, Math.PI * 2); c.fill();
  c.fillRect(ANCHO / 2 - 24 * escalaFigura, 0.2 * ALTO, 48 * escalaFigura, 0.12 * ALTO);
  // Torso.
  c.beginPath();
  c.moveTo(X(TORSO.hd), Y(TORSO.hd)); c.lineTo(X(TORSO.hi), Y(TORSO.hi));
  c.lineTo(X(TORSO.ci) + 10, Y(TORSO.ci)); c.lineTo(X(TORSO.ci) + 10, ALTO); c.lineTo(X(TORSO.cd) - 10, ALTO); c.lineTo(X(TORSO.cd) - 10, Y(TORSO.cd));
  c.closePath(); c.fill();
  // Brazos y manos.
  for (const [h, co, mu] of [[TORSO.hi, pose.ci, pose.mi], [TORSO.hd, pose.cd, pose.md]]) {
    c.lineWidth = 46 * escalaFigura; c.beginPath(); c.moveTo(X(h), Y(h)); c.lineTo(X(co), Y(co)); c.stroke();
    c.lineWidth = 38 * escalaFigura; c.beginPath(); c.moveTo(X(co), Y(co)); c.lineTo(X(mu), Y(mu)); c.stroke();
    const m = mano(co, mu);
    c.beginPath(); c.arc(X(m), Y(m), 20 * escalaFigura, 0, Math.PI * 2); c.fill();
  }
}

const escenas = [];
async function escena(idPrenda, indicePose, { escala = 0.4, alambre = false, sinTextura = false, marcas = false, config } = {}) {
  const prenda = PRENDAS_VIRTUALES.find((p) => p.id === idPrenda);
  const pose = POSES[indicePose];
  const caja = document.createElement("figure");
  Object.assign(caja.style, { margin: "0", display: "inline-block", verticalAlign: "top", font: "13px sans-serif", color: "#222" });
  const marco = document.createElement("div");
  // Espejo como en MI VESTIDOR (MiVestidor.css: transform: scaleX(-1)).
  Object.assign(marco.style, { position: "relative", width: `${ANCHO * escala}px`, height: `${ALTO * escala}px`, overflow: "hidden", transform: "scaleX(-1)" });
  const fondo = document.createElement("canvas");
  fondo.width = ANCHO; fondo.height = ALTO;
  const contenedor = document.createElement("div");
  for (const e of [fondo, contenedor]) Object.assign(e.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  marco.append(fondo, contenedor);
  const pie = document.createElement("figcaption");
  pie.textContent = `${prenda.id} · ${pose.nombre}`;
  caja.append(marco, pie);
  document.getElementById("escenario").append(caja);
  dibujarCuerpo(fondo, pose);

  const capa = crearCapaPrenda({ contenedor, prenda, alambre, sinTextura, ...(config ? { config } : {}) });
  if (marcas) {
    // Depuración: landmarks encima de la prenda (rojo = persona izquierda).
    const capaMarcas = document.createElement("canvas");
    capaMarcas.width = ANCHO; capaMarcas.height = ALTO;
    Object.assign(capaMarcas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", zIndex: "2" });
    marco.append(capaMarcas);
    const c = capaMarcas.getContext("2d");
    for (const [p, color] of [[pose.ci, "red"], [pose.mi, "red"], [pose.cd, "lime"], [pose.md, "lime"], [TORSO.hi, "red"], [TORSO.hd, "lime"]]) {
      c.fillStyle = color; c.beginPath(); c.arc(p[0] * ANCHO, p[1] * ALTO, 5, 0, Math.PI * 2); c.fill();
    }
  }
  await capa.listo;
  const lienzo = contenedor.querySelector("canvas");
  if (lienzo) Object.assign(lienzo.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  const puntos = puntosDe(pose);
  const posicion = { hombroIzq: puntos[11], hombroDer: puntos[12], caderaIzq: puntos[23], caderaDer: puntos[24] };
  for (let i = 0; i < 30; i += 1) {
    const t = 1000 + i * 33;
    capa.torso({ estado: "frontal", valido: true, anguloGiro: 0, metodoGiro: "profundidad", marcaTiempo: t, medidas: { posicion, cuadro: { ancho: ANCHO, alto: ALTO }, marcaTiempo: t } });
    capa.deteccion({ puntos, puntosMundo: null, marcaTiempo: t, ancho: ANCHO, alto: ALTO });
    await new Promise((r) => requestAnimationFrame(r));
  }
  escenas.push({ capa, caja });
  const r = marco.getBoundingClientRect();
  return {
    prenda: prenda.id, tipo: prenda.tipo, pose: pose.id, estado: capa.estado, visible: capa.visible, estadisticas: capa.estadisticas(),
    espejo: true, lienzo: Boolean(lienzo), rect: { x: r.left + window.scrollX, y: r.top + window.scrollY, ancho: r.width, alto: r.height }, escala,
  };
}

// Muestrea una captura PNG (base64) en puntos de la escena: devuelve RGB.
async function muestrear(base64, puntos) {
  const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
  const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
  c.drawImage(bitmap, 0, 0);
  // Media de 5×5 píxeles (evita caer en una línea del estampado).
  return puntos.map(([x, y]) => {
    const d = c.getImageData(Math.round(x) - 2, Math.round(y) - 2, 5, 5).data;
    const m = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k += 1) m[k] += d[i + k] / 25;
    return m.map(Math.round);
  });
}

// ---------------------------------------------------------------------------
// Movimiento: cuadros de un escenario enviados a la capa REAL a ritmo de
// requestAnimationFrame. Se registra el puño que llega al renderizador en
// cada dibujo (envoltorio del módulo real renderizadorThree.js).
// ---------------------------------------------------------------------------
let mov = null;
async function iniciarMovimiento(idPrenda, nombre, { escala = 1, suavizado } = {}) {
  const W = 640;
  const H = 480;
  const prenda = PRENDAS_VIRTUALES.find((p) => p.id === idPrenda);
  const caja = document.createElement("figure");
  Object.assign(caja.style, { margin: "0", display: "inline-block", font: "13px sans-serif" });
  const marco = document.createElement("div");
  Object.assign(marco.style, { position: "relative", width: `${W * escala}px`, height: `${H * escala}px`, overflow: "hidden", transform: "scaleX(-1)" });
  const fondo = document.createElement("canvas");
  fondo.width = W; fondo.height = H;
  const contenedor = document.createElement("div");
  for (const e of [fondo, contenedor]) Object.assign(e.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  marco.append(fondo, contenedor);
  const pie = document.createElement("figcaption");
  caja.append(marco, pie);
  document.getElementById("escenario").append(caja);
  const registro = { dibujos: [] };
  const C = CONFIG_BUZO.manga.columnas + 1;
  const ultima = parametrosFilasManga(CONFIG_BUZO.manga).length - 1;
  const cargarRenderizador = async () => {
    const m = await import("../../src/features/mi-vestidor/render/renderizadorThree.js");
    return {
      ...m,
      crearRenderizadorCamiseta(cont, topologia, posiciones, opciones) {
        const r = m.crearRenderizadorCamiseta(cont, topologia, posiciones, opciones);
        const dibujar = r.dibujar.bind(r);
        const puno = (region) => { const n = topologia.regiones[region].inicio + ultima * C + Math.floor(C / 2); return [posiciones[3 * n], posiciones[3 * n + 1]]; };
        r.dibujar = (visible) => {
          const v = dibujar(visible);
          if (visible) registro.dibujos.push({ t: performance.now(), izq: puno("mangaIzq"), der: puno("mangaDer") });
          return v;
        };
        return r;
      },
    };
  };
  const config = suavizado ? { ...CONFIG_BUZO, brazos: { ...CONFIG_BUZO.brazos, suavizado: { ...CONFIG_BUZO.brazos.suavizado, ...suavizado } } } : undefined;
  const capa = crearCapaPrenda({ contenedor, prenda, cargarRenderizador, ...(config ? { config } : {}) });
  await capa.listo;
  const lienzo = contenedor.querySelector("canvas");
  if (lienzo) Object.assign(lienzo.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  const cuadros = cuadrosEscenario(nombre);
  mov = { capa, caja, fondo, cuadros, registro, W, H, pie, prenda, nombre };
  escenas.push({ capa, caja });
  const r = marco.getBoundingClientRect();
  return { n: cuadros.length, estado: capa.estado, rect: { x: r.left + window.scrollX, y: r.top + window.scrollY, ancho: r.width, alto: r.height } };
}
// Procesa el cuadro i (torso + detección, como useMedidasTorso/useDeteccion)
// y espera al siguiente fotograma del navegador.
async function pasoMovimiento(i) {
  const { capa, fondo, cuadros, registro, W, H, pie, prenda, nombre } = mov;
  const c = cuadros[i];
  const p = c.puntos;
  dibujarCuerpo(fondo, { ci: c.verdad.ci, cd: c.verdad.cd, mi: c.verdad.mi, md: c.verdad.md });
  const posicion = { hombroIzq: p[11], hombroDer: p[12], caderaIzq: p[23], caderaDer: p[24] };
  const antes = registro.dibujos.length;
  const t0 = performance.now();
  capa.torso({ estado: "frontal", valido: true, anguloGiro: 0, metodoGiro: "profundidad", marcaTiempo: c.tMs, medidas: { posicion, cuadro: { ancho: W, alto: H }, marcaTiempo: c.tMs } });
  capa.deteccion({ puntos: p, puntosMundo: null, marcaTiempo: c.tMs, ancho: W, alto: H });
  const ms = performance.now() - t0;
  await new Promise((r) => requestAnimationFrame(r));
  pie.textContent = `${prenda.id} · ${nombre} · cuadro ${i}`;
  const d = registro.dibujos.length > antes ? registro.dibujos.at(-1) : null;
  return {
    dibujado: Boolean(d), ms,
    puno: d ? { izq: d.izq, der: d.der } : null,
    verdad: { izq: [c.verdad.mi[0] * W, c.verdad.mi[1] * H], der: [c.verdad.md[0] * W, c.verdad.md[1] * H] },
    mediapipe: { izq: [p[15].x * W, p[15].y * H], der: [p[16].x * W, p[16].y * H] },
  };
}

function limpiar() {
  for (const { capa, caja } of escenas.splice(0)) {
    capa.destruir();
    caja.remove();
  }
}

window.__prueba = { lista: true, escena, limpiar, muestrear, iniciarMovimiento, pasoMovimiento, escenarios: Object.keys(ESCENARIOS), TORSO_MOV, POSES, ANCHO, ALTO, PIEL, FONDO, mano, prendas: PRENDAS_VIRTUALES.map((p) => p.id) };
