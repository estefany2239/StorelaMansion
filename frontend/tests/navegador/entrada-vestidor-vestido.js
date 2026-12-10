// Página de prueba VISUAL del vestido (Vestido casual, producto 236):
// la cadena REAL de la tienda (obtenerPrendaVirtual → crearCapaPrenda →
// capa del vestido → renderizadorVestido con WebGL2 y texturas reales de
// public/) sobre un cuerpo sintético dibujado en 2D. Sin cámara.
// La carga vestidor-vestido.mjs; no usa servicios externos.

import { crearCapaPrenda } from "../../src/features/mi-vestidor/render/capaPrenda.js";
import { obtenerPrendaVirtual } from "../../src/features/mi-vestidor/prendas/prendasVirtuales.js";

export const ANCHO = 1280;
export const ALTO = 720;
const PIEL = "#c99a7a";
// Fondo azul: distinto de la piel y de los tres colores del vestido
// (café, negro y gris; un fondo gris se confundiría con el Gris).
const FONDO = "#2f5d8a";

// Landmarks normalizados SIN espejo: izq = persona izquierda = derecha de la imagen.
const TORSO = { hi: [0.56, 0.22], hd: [0.44, 0.22], ci: [0.545, 0.5], cd: [0.455, 0.5] };
// Cada pose: codo (c) y muñeca (m) de cada lado.
export const POSES = [
  { id: "reposo", nombre: "Brazos en reposo", ci: [0.585, 0.37], mi: [0.6, 0.5], cd: [0.415, 0.37], md: [0.4, 0.5] },
  { id: "mano-vientre", nombre: "Mano sobre el vientre", ci: [0.575, 0.38], mi: [0.49, 0.43], cd: [0.415, 0.37], md: [0.4, 0.5] },
  { id: "brazos-cruzados", nombre: "Brazos cruzados", ci: [0.572, 0.38], mi: [0.45, 0.37], cd: [0.428, 0.38], md: [0.55, 0.41] },
  { id: "manos-cintura", nombre: "Manos en la cintura", ci: [0.63, 0.33], mi: [0.55, 0.4], cd: [0.37, 0.33], md: [0.45, 0.4] },
  { id: "brazos-arriba", nombre: "Brazos arriba", ci: [0.58, 0.09], mi: [0.575, 0.02], cd: [0.42, 0.09], md: [0.425, 0.02] },
];
// Extremo de la mano: prolonga el antebrazo.
export const manoDe = (c, m, f = 0.3) => [m[0] + (m[0] - c[0]) * f, m[1] + (m[1] - c[1]) * f];

const v = ([x, y], visibility = 0.95) => ({ x, y, z: 0, visibility });
function puntosDe(pose) {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
  p[11] = v(TORSO.hi); p[12] = v(TORSO.hd); p[23] = v(TORSO.ci); p[24] = v(TORSO.cd);
  p[13] = v(pose.ci); p[14] = v(pose.cd); p[15] = v(pose.mi); p[16] = v(pose.md);
  for (const i of [17, 19, 21]) p[i] = v(manoDe(pose.ci, pose.mi), 0.9);
  for (const i of [18, 20, 22]) p[i] = v(manoDe(pose.cd, pose.md), 0.9);
  return p;
}

function dibujarCuerpo(lienzo, pose) {
  const c = lienzo.getContext("2d");
  const X = (p) => p[0] * ANCHO;
  const Y = (p) => p[1] * ALTO;
  const S = (TORSO.hi[0] - TORSO.hd[0]) * ANCHO;
  c.fillStyle = FONDO;
  c.fillRect(0, 0, ANCHO, ALTO);
  c.fillStyle = PIEL;
  c.strokeStyle = PIEL;
  c.lineCap = "round";
  c.lineJoin = "round";
  // Cabeza, cuello, torso y piernas.
  c.beginPath(); c.ellipse(ANCHO / 2, 0.09 * ALTO, 0.22 * S, 0.3 * S, 0, 0, Math.PI * 2); c.fill();
  c.fillRect(ANCHO / 2 - 0.1 * S, 0.12 * ALTO, 0.2 * S, 0.11 * ALTO);
  c.beginPath();
  c.moveTo(X(TORSO.hd), Y(TORSO.hd)); c.lineTo(X(TORSO.hi), Y(TORSO.hi));
  c.lineTo(X(TORSO.ci) + 10, Y(TORSO.ci)); c.lineTo(X(TORSO.cd) - 10, Y(TORSO.cd));
  c.closePath(); c.fill();
  c.lineWidth = 0.28 * S;
  for (const cad of [TORSO.ci, TORSO.cd]) { c.beginPath(); c.moveTo(X(cad), Y(cad)); c.lineTo(X(cad), ALTO); c.stroke(); }
  // Brazos y manos (algo más anchos que la máscara, como un brazo real).
  for (const [h, co, mu] of [[TORSO.hi, pose.ci, pose.mi], [TORSO.hd, pose.cd, pose.md]]) {
    c.lineWidth = 0.32 * S; c.beginPath(); c.moveTo(X(h), Y(h)); c.lineTo(X(co), Y(co)); c.stroke();
    c.lineWidth = 0.24 * S; c.beginPath(); c.moveTo(X(co), Y(co)); c.lineTo(X(mu), Y(mu)); c.stroke();
    const m = manoDe(co, mu);
    c.lineWidth = 0.22 * S; c.beginPath(); c.moveTo(X(mu), Y(mu)); c.lineTo(X(m), Y(m)); c.stroke();
  }
}

const escenas = [];
async function escena(color, indicePose, { escala = 0.5 } = {}) {
  // Igual que la ficha: producto 236 + nombre del color.
  const prenda = obtenerPrendaVirtual({ id_producto: 236, categoryId: "vestidos" }, color);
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
  pie.textContent = `${prenda?.id ?? "sin prenda"} · ${pose.nombre}`;
  caja.append(marco, pie);
  document.getElementById("escenario").append(caja);
  dibujarCuerpo(fondo, pose);

  const capa = crearCapaPrenda({ contenedor, prenda });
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
  const tirantes = capa.mascara?.ultima?.tirantes ?? null;
  return {
    prenda: prenda?.id ?? null, tipo: prenda?.tipo ?? null, imagen: prenda?.imagenFrente ?? null, pose: pose.id,
    estado: capa.estado, visible: capa.visible, estadisticas: capa.estadisticas(), lienzo: Boolean(lienzo),
    claseLienzo: lienzo?.className ?? null,
    // Zonas de los tirantes (px del cuadro sin espejo) para muestrearlas.
    tirantes: tirantes && { izq: tirantes.izq, der: tirantes.der },
    rect: { x: r.left + window.scrollX, y: r.top + window.scrollY, ancho: r.width, alto: r.height }, escala,
  };
}

// Muestrea una captura PNG (base64): media RGB de 5×5 píxeles en cada punto.
async function muestrear(base64, puntos) {
  const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
  const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
  c.drawImage(bitmap, 0, 0);
  return puntos.map(([x, y]) => {
    const d = c.getImageData(Math.round(x) - 2, Math.round(y) - 2, 5, 5).data;
    const m = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k += 1) m[k] += d[i + k] / 25;
    return m.map(Math.round);
  });
}

function limpiar() {
  for (const { capa, caja } of escenas.splice(0)) {
    capa.destruir();
    caja.remove();
  }
}

window.__prueba = { lista: true, escena, muestrear, limpiar, POSES, TORSO, ANCHO, ALTO, PIEL, FONDO };
