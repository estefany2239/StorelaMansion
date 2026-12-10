// Superposición de CALIBRACIÓN del pantalón jogger — SOLO DESARROLLO.
//
// La crea capaPantalon.js únicamente con la calibración activa (npm run dev
// y ?mv-calibrar en la URL). Nunca existe en producción.
//
// Dibuja, sobre el video y alineado con el cuerpo, las referencias con las
// que se coloca el pantalón y escribe los valores de ajuste:
//   - caderas de MediaPipe (puntos 23 y 24) y su centro;
//   - franja objetivo de la cintura de un jogger (0,12–0,18·L sobre las
//     caderas) y el ombligo ESTIMADO (≈ 0,25–0,30·L: proporción corporal
//     media; MediaPipe no detecta el ombligo);
//   - borde superior real de la pretina y entrepierna real;
//   - ancho visible de la cadera del pantalón;
//   - CONTORNOS de las dos perneras (para compararlos con los muslos y las
//     piernas del video) y su ancho a la altura del muslo;
//   - por pierna: rodilla y tobillo del cuerpo (objetivos) frente a la
//     rodilla y el bajo de la pernera, y el hueco si el bajo no llega. Si el
//     pie no se ve, el tobillo es ESTIMADO (círculo naranja discontinuo) y
//     se avisa.
//
// Coordenadas: px del cuadro de cámara SIN espejo, como el lienzo WebGL de la
// prenda. El contenedor de la capa aplica el espejo por CSS; el texto se
// escribe invertido para que, tras el espejo, se lea bien.
//
// Lógica pura (leerCalibracionPantalon) separada del dibujo para probarla.

import { MODO_PUNTO } from "../utils/seguimientoPantalon.js";

// Proporciones corporales medias (fracción de L sobre el centro de las
// caderas de MediaPipe). Son guías visuales, NO medidas de la persona.
export const GUIAS_CALIBRACION_PANTALON = Object.freeze({
  ombligo: Object.freeze({ min: 0.25, max: 0.3 }),
  cintura: Object.freeze({ min: 0.12, max: 0.18 }),
});

const r3 = (x) => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : null);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Estado del pie de una pierna según el seguidor: visible | reapareciendo | retenido | estimado. */
export function estadoPie(seguimiento) {
  if (!seguimiento) return "estimado";
  switch (seguimiento.modoBajo) {
    case MODO_PUNTO.SEGUIDO:
      return "visible";
    case MODO_PUNTO.CONFIRMANDO:
      return "reapareciendo";
    case MODO_PUNTO.RETENIDO:
      return "retenido";
    default:
      return "estimado";
  }
}

/**
 * Lectura de un cuadro para calibrar: números, contornos y avisos.
 * Devuelve null si falta el diagnóstico o el marco.
 */
export function leerCalibracionPantalon(diagnostico, marco, estado, config) {
  const d = diagnostico;
  if (!marco || !d?.escalas || !d.referencias || !d.cintura || !d.entrepierna) return null;
  const { S, L, C } = d.referencias;
  const e = d.escalas;
  const cc = config.cuerpo;
  const cp = config.piernas;
  const a = marco.abajoPelvis;
  const sobreCaderas = (p) => -((p.x - marco.centroCaderas.x) * a.x + (p.y - marco.centroCaderas.y) * a.y) / L;
  const cintura = sobreCaderas(d.cintura);
  const entrepierna = -sobreCaderas(d.entrepierna);
  const avisos = [];
  if (cintura > cc.alturaCintura + 0.01) {
    avisos.push(e.anisotropiaLimitada === "min"
      ? `Cintura a ${cintura.toFixed(2)}·L (pedida ${cc.alturaCintura}): la entrepierna llegó a entrepiernaMax ${cc.entrepiernaMax} y el tiro a anisotropiaMin ${cc.anisotropiaMin}; la prenda no cabe sin deformarla más.`
      : `Cintura a ${cintura.toFixed(2)}·L (pedida ${cc.alturaCintura}).`);
  } else if (cintura < cc.alturaCintura - 0.01) {
    avisos.push(`Cintura a ${cintura.toFixed(2)}·L (pedida ${cc.alturaCintura}).`);
  }
  if (cintura > GUIAS_CALIBRACION_PANTALON.ombligo.min) avisos.push("La cintura llega a la altura estimada del ombligo.");
  if (e.anisotropiaLimitada === "max") {
    avisos.push(`Entrepierna a ${entrepierna.toFixed(2)}·L, por encima de entrepiernaMin ${cc.entrepiernaMin}: el tiro ya está estirado a anisotropiaMax ${cc.anisotropiaMax}.`);
  }
  if (e.caderaLimitada) {
    avisos.push(`Cadera limitada por los hombros (${e.caderaLimitada === "min" ? "caderaMinS" : "caderaMaxS"}): mv-cadera no tiene efecto hasta ajustar ese límite.`);
  }
  const contornos = typeof d.contornosPerneras === "function" ? d.contornosPerneras() : null;
  const piernas = {};
  for (const lado of ["izquierda", "derecha"]) {
    const p = d.piernas?.[lado];
    if (!p) continue;
    const seguimiento = estado?.piernas?.[p.persona] ?? null;
    const hueco = dist(p.bajo, p.objetivos.bajo);
    const limite = (x) => (x >= cp.estiramientoMax - 1e-3 ? "max" : x <= cp.estiramientoMin + 1e-3 ? "min" : null);
    const pie = estadoPie(seguimiento);
    const rodillaVisible = seguimiento?.modoRodilla === MODO_PUNTO.SEGUIDO;
    const lectura = {
      persona: p.persona,
      estiramientoMuslo: r3(p.estiramientoMuslo),
      estiramientoPierna: r3(p.estiramientoPierna),
      musloLimitado: limite(p.estiramientoMuslo),
      piernaLimitada: limite(p.estiramientoPierna),
      fraccionRodilla: r3(p.fraccionRodilla),
      flexion: Math.round(p.flexion),
      anchoMusloS: contornos ? r3(contornos[lado].anchoMuslo / S) : null,
      huecoBajoPx: Math.round(hueco * 10) / 10,
      huecoBajoL: r3(hueco / L),
      rodilla: seguimiento ? seguimiento.modoRodilla : null,
      bajo: seguimiento ? `${seguimiento.modoBajo}${seguimiento.fuenteBajo ? ` (${seguimiento.fuenteBajo})` : ""}` : null,
      pie,
      fuenteBajo: seguimiento?.fuenteBajo ?? null,
    };
    piernas[p.persona] = lectura;
    // Avisos de seguimiento: pies y rodillas que no se ven.
    if (pie === "estimado") {
      avisos.push(`Pie ${p.persona} no visible: el bajo se coloca con proporciones ESTIMADAS (no sigue tu tobillo). Aléjate de la cámara hasta que se vean los pies.`);
    } else if (pie === "retenido") {
      avisos.push(`Pie ${p.persona} perdido momentáneamente: el bajo mantiene su última posición.`);
    } else if (pie === "visible" && lectura.fuenteBajo === "punta") {
      avisos.push(`Pie ${p.persona}: tobillo y talón no visibles; el bajo sale de la punta del pie (menos preciso).`);
    }
    if (seguimiento && !rodillaVisible && seguimiento.modoRodilla !== MODO_PUNTO.CONFIRMANDO) {
      avisos.push(`Rodilla ${p.persona} no visible: posición ${seguimiento.modoRodilla === MODO_PUNTO.RETENIDO ? "retenida" : "estimada"}.`);
    }
    if (hueco > 0.04 * L) {
      const alMaximo = lectura.piernaLimitada === "max" || lectura.musloLimitado === "max";
      avisos.push(alMaximo
        ? `Pernera ${p.persona}: el bajo queda a ${Math.round(hueco)} px del tobillo con el estiramiento al máximo (${cp.estiramientoMax}): la pernera de la foto es más corta que esta pierna.`
        : `Pernera ${p.persona}: el bajo queda a ${Math.round(hueco)} px de su objetivo.`);
    }
  }
  return {
    referencias: { S: Math.round(S), L: Math.round(L), C: Math.round(C), "C/S": r3(C / S), "L/S": r3(L / S) },
    cintura: { real: r3(cintura), pedida: cc.alturaCintura },
    entrepierna: { real: r3(entrepierna), rango: [cc.entrepiernaMin, cc.entrepiernaMax], limitada: e.entrepiernaLimitada ?? null },
    cadera: {
      visibleS: r3(e.visibleCadera / S),
      sinLimiteS: r3(e.visibleCaderaSinLimite / S),
      limitada: e.caderaLimitada ?? null,
      anchoCadera: cc.anchoCadera,
      rangoS: [cc.caderaMinS, cc.caderaMaxS],
    },
    tiro: { escalaTiro: cc.escalaTiro, valor: r3(e.kyP / e.kH), limitada: e.anisotropiaLimitada ?? null, rango: [cc.anisotropiaMin, cc.anisotropiaMax] },
    curvaturaPiernas: config.curvatura.piernas,
    piernas,
    contornos,
    avisos,
  };
}

/** Texto de la lectura (líneas) para el panel. */
export function lineasCalibracionPantalon(lectura) {
  if (!lectura) return ["Calibración del pantalón: sin cuerpo válido."];
  const { referencias: ref, cintura, entrepierna, cadera, tiro, piernas } = lectura;
  const marca = (x) => (x ? ` [LÍMITE ${x}]` : "");
  const lineas = [
    `L ${ref.L}px  S ${ref.S}px  C ${ref.C}px  C/S ${ref["C/S"]}  L/S ${ref["L/S"]}`,
    `cintura ${cintura.real}·L (pedida ${cintura.pedida})  entrepierna ${entrepierna.real}·L (rango ${entrepierna.rango.join("–")})${marca(entrepierna.limitada)}`,
    `tiro ${tiro.valor} (escalaTiro ${tiro.escalaTiro}, rango ${tiro.rango.join("–")})${marca(tiro.limitada)}`,
    `cadera visible ${cadera.visibleS}·S (sin límite ${cadera.sinLimiteS}·S, rango ${cadera.rangoS.join("–")})${marca(cadera.limitada)}  curva perneras ${lectura.curvaturaPiernas}`,
  ];
  for (const persona of ["izq", "der"]) {
    const p = piernas[persona];
    if (!p) continue;
    lineas.push(`${persona}: estiramiento ×${p.estiramientoMuslo}/${p.estiramientoPierna}${marca(p.piernaLimitada ?? p.musloLimitado)} rodilla foto ${p.fraccionRodilla} muslo ${p.anchoMusloS ?? "-"}·S flexión ${p.flexion}° hueco ${p.huecoBajoPx}px · pie ${p.pie}${p.fuenteBajo ? ` (${p.fuenteBajo})` : ""} · rodilla ${p.rodilla ?? "-"}`);
  }
  for (const aviso of lectura.avisos) lineas.push(`! ${aviso}`);
  return lineas;
}

/** Dibuja la superposición de un cuadro en un contexto 2D (px del cuadro). */
export function dibujarSuperposicionPantalon(ctx, { diagnostico: d, marco, lectura }) {
  const { ancho, alto } = marco;
  ctx.clearRect(0, 0, ancho, alto);
  if (!lectura) return;
  const L = d.referencias.L;
  const S = d.referencias.S;
  const grosor = Math.max(1.5, alto / 320);
  const a = marco.abajoPelvis;
  const lat = marco.derecha;
  const c0 = marco.centroCaderas;
  const sobre = (h) => ({ x: c0.x - a.x * h * L, y: c0.y - a.y * h * L });
  const trazo = (color, ancho_ = grosor, discontinua = false) => {
    ctx.setLineDash(discontinua ? [6 * grosor, 4 * grosor] : []);
    ctx.strokeStyle = color;
    ctx.lineWidth = ancho_;
  };
  const linea = (centro, medio, color, ancho_ = grosor, discontinua = false) => {
    ctx.beginPath();
    trazo(color, ancho_, discontinua);
    ctx.moveTo(centro.x - lat.x * medio, centro.y - lat.y * medio);
    ctx.lineTo(centro.x + lat.x * medio, centro.y + lat.y * medio);
    ctx.stroke();
  };
  const punto = (p, radio, color, relleno = false, discontinua = false) => {
    ctx.beginPath();
    trazo(color, grosor, discontinua);
    ctx.arc(p.x, p.y, radio, 0, Math.PI * 2);
    if (relleno) {
      ctx.fillStyle = color;
      ctx.fill();
    } else ctx.stroke();
  };
  const cruz = (p, radio, color) => {
    ctx.beginPath();
    trazo(color);
    ctx.moveTo(p.x - radio, p.y - radio);
    ctx.lineTo(p.x + radio, p.y + radio);
    ctx.moveTo(p.x + radio, p.y - radio);
    ctx.lineTo(p.x - radio, p.y + radio);
    ctx.stroke();
  };
  const polilinea = (puntos, color, discontinua = false) => {
    if (!puntos?.length) return;
    ctx.beginPath();
    trazo(color, grosor, discontinua);
    ctx.moveTo(puntos[0].x, puntos[0].y);
    for (let i = 1; i < puntos.length; i += 1) ctx.lineTo(puntos[i].x, puntos[i].y);
    ctx.stroke();
  };
  const medio = 0.75 * S;

  // Franja objetivo de la cintura (verde translúcida).
  const g = GUIAS_CALIBRACION_PANTALON;
  const [b0, b1] = [sobre(g.cintura.min), sobre(g.cintura.max)];
  ctx.beginPath();
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(40, 200, 90, 0.18)";
  ctx.moveTo(b0.x - lat.x * medio, b0.y - lat.y * medio);
  ctx.lineTo(b0.x + lat.x * medio, b0.y + lat.y * medio);
  ctx.lineTo(b1.x + lat.x * medio, b1.y + lat.y * medio);
  ctx.lineTo(b1.x - lat.x * medio, b1.y - lat.y * medio);
  ctx.closePath();
  ctx.fill();
  // Ombligo estimado (naranja discontinua, dos líneas: rango).
  linea(sobre(g.ombligo.min), 0.35 * S, "rgba(255, 150, 30, 0.9)", grosor, true);
  linea(sobre(g.ombligo.max), 0.35 * S, "rgba(255, 150, 30, 0.9)", grosor, true);
  // Contornos de las perneras (blanco translúcido): compáralos con tus piernas.
  if (lectura.contornos) {
    for (const lado of ["izquierda", "derecha"]) {
      polilinea(lectura.contornos[lado].exterior, "rgba(255, 255, 255, 0.85)");
      polilinea(lectura.contornos[lado].interior, "rgba(255, 255, 255, 0.85)");
    }
  }
  // Caderas de MediaPipe y su centro (cian).
  punto(marco.caderaIzq, 3 * grosor, "#22d3ee", true);
  punto(marco.caderaDer, 3 * grosor, "#22d3ee", true);
  cruz(c0, 3 * grosor, "#22d3ee");
  // Cintura real (amarillo grueso) y entrepierna real (magenta).
  linea(d.cintura, medio, "#facc15", 2 * grosor);
  linea(d.entrepierna, 0.3 * S, "#e879f9", 2 * grosor);
  // Ancho visible de la cadera (blanco).
  if (d.cadera) {
    polilinea([d.cadera.izquierda, d.cadera.derecha], "rgba(255, 255, 255, 0.9)");
    punto(d.cadera.izquierda, 2.5 * grosor, "#ffffff");
    punto(d.cadera.derecha, 2.5 * grosor, "#ffffff");
  }
  // Piernas: objetivos del cuerpo (cruz roja; tobillo estimado: círculo
  // naranja discontinuo) y pernera (círculo verde).
  for (const lado of ["izquierda", "derecha"]) {
    const p = d.piernas?.[lado];
    if (!p) continue;
    const leida = lectura.piernas[p.persona];
    cruz(p.objetivos.rodilla, 3 * grosor, "#ef4444");
    if (leida && leida.pie !== "visible") punto(p.objetivos.bajo, 6 * grosor, "#ff961e", false, true);
    else cruz(p.objetivos.bajo, 3 * grosor, "#ef4444");
    punto(p.rodilla, 4 * grosor, "#4ade80");
    punto(p.bajo, 4 * grosor, "#4ade80");
    polilinea([p.T0, p.rodilla, p.bajo], "rgba(74, 222, 128, 0.7)", true);
    if (dist(p.bajo, p.objetivos.bajo) > 2) polilinea([p.bajo, p.objetivos.bajo], "#ef4444");
  }

  // Panel de texto (arriba a la izquierda TAL COMO SE VE: se escribe
  // invertido porque el contenedor aplica scaleX(-1)).
  const lineas = lineasCalibracionPantalon(lectura);
  const tam = Math.max(10, Math.round(alto / 42));
  ctx.save();
  ctx.setTransform(-1, 0, 0, 1, ancho, 0);
  ctx.setLineDash([]);
  ctx.font = `${tam}px monospace`;
  ctx.textBaseline = "top";
  const interlinea = Math.round(tam * 1.3);
  const anchoPanel = Math.min(ancho - 8, Math.max(...lineas.map((l) => ctx.measureText(l).width)) + 12);
  ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
  ctx.fillRect(4, 4, anchoPanel, lineas.length * interlinea + 8);
  lineas.forEach((l, i) => {
    ctx.fillStyle = l.startsWith("!") ? "#fca5a5" : "#ffffff";
    ctx.fillText(l, 10, 8 + i * interlinea);
  });
  // Leyenda de colores.
  const leyenda = [["#facc15", "cintura"], ["rgba(40,200,90,1)", "franja jogger"], ["#ff961e", "ombligo aprox. / pie estimado"], ["#e879f9", "entrepierna"], ["#22d3ee", "caderas MP"], ["#ffffff", "perneras"], ["#ef4444", "cuerpo"], ["#4ade80", "rodilla/bajo pernera"]];
  let x = 10;
  const y = alto - tam - 8;
  ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
  ctx.fillRect(4, y - 4, ancho - 8, tam + 8);
  for (const [color, texto] of leyenda) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y + tam * 0.2, tam * 0.7, tam * 0.7);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(texto, x + tam, y);
    x += tam + ctx.measureText(texto).width + tam;
  }
  ctx.restore();
}

/**
 * Lienzo 2D de la superposición dentro del contenedor de la capa (encima
 * del lienzo de la prenda). `crearLienzo` se puede sustituir en pruebas.
 */
export function crearSuperposicionPantalon(contenedor, { crearLienzo } = {}) {
  const lienzo = crearLienzo ? crearLienzo() : document.createElement("canvas");
  lienzo.className = "mv-calibracion-pantalon";
  lienzo.setAttribute?.("aria-hidden", "true");
  if (lienzo.style) {
    Object.assign(lienzo.style, { position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none", zIndex: "2" });
  }
  contenedor?.appendChild?.(lienzo);
  const ctx = lienzo.getContext?.("2d") ?? null;
  let activa = true;
  let ultima = null;
  return {
    get activa() {
      return activa;
    },
    set activa(valor) {
      activa = Boolean(valor);
      if (!activa) this.limpiar();
    },
    get ultima() {
      return ultima;
    },
    dibujar(diagnostico, marco, estado, config) {
      ultima = leerCalibracionPantalon(diagnostico, marco, estado, config);
      if (!activa || !ctx || !marco) return ultima;
      if (lienzo.width !== marco.ancho || lienzo.height !== marco.alto) {
        lienzo.width = marco.ancho;
        lienzo.height = marco.alto;
      }
      dibujarSuperposicionPantalon(ctx, { diagnostico, marco, lectura: ultima });
      return ultima;
    },
    limpiar() {
      ultima = null;
      ctx?.clearRect(0, 0, lienzo.width ?? 0, lienzo.height ?? 0);
    },
    destruir() {
      this.limpiar();
      lienzo.remove?.();
    },
  };
}
