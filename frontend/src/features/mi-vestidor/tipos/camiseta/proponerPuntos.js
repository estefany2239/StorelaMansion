// Propuesta automática de los 13 puntos de ajuste de una camiseta
// (etapa E2). Analiza la foto FRONTAL de una camiseta sola y propone los
// puntos de tipos/camiseta/definicion.js en el formato de anclajes v1.
//
// Es una PROPUESTA: nunca se da por correcta. Cada punto lleva su nivel de
// confianza y el motivo; los que no se pueden medir quedan en null (no se
// inventan). La persona los revisa y corrige en el editor (etapa E3).
//
// Cómo se mide (coordenadas de la IMAGEN; «izquierdo» = lado izquierdo de
// la foto, igual que en los anclajes):
// - límites superior e inferior: primera y última fila con tela;
// - puño, arriba: el extremo exterior de la manga;
// - hombro: el quiebre del borde superior entre la manga (más inclinada) y
//   el hombro (más plano), con un ajuste de dos rectas;
// - axila: el vértice del hueco entre la manga y el costado;
// - puño, abajo: el punto más bajo de la manga antes de la axila;
// - esquina inferior: el punto del cuerpo más abajo y más afuera (45°);
// - centro del cuello: el borde delantero del cuello en el eje, por cambio
//   de luminosidad (como «trazar» en generar-frente-prendas.py); confianza
//   media como máximo.

import { extraerSilueta, GRAVEDAD, luminancia, tramosColumna } from "../../procesado/silueta.js";
import { escribirPuntosAjuste } from "../registroTipos.js";
import { TIPO_CAMISETA } from "./definicion.js";

export const CONFIANZA = Object.freeze({ ALTA: "alta", MEDIA: "media", BAJA: "baja" });

export const CONFIG_PROPUESTA_CAMISETA = Object.freeze({
  margenPunta: 0.03, // fracción del ancho ignorada junto a la punta (borde redondeado)
  finHombro: 0.65, // hasta qué parte del tramo punta → eje se busca el hombro
  quiebreAlto: 0.6, // diferencia de pendientes manga − hombro para confianza alta
  quiebreMedio: 0.3, // … para confianza media (por debajo: baja)
  recortePendienteHombro: 0.3, // parte del hombro junto a la curva que no entra en su recta
  toleranciaRectaHombro: 0.0025, // distancia a la recta del hombro (fracción del alto) para la costura
  huecoMinimo: 1, // px de separación entre manga y costado (la persistencia filtra el ruido)
  persistenciaMinima: 0.01, // filas (fracción del alto) que debe durar el hueco de la axila
  persistenciaAlta: 0.03, // … para confianza alta
  ventanaCuello: Object.freeze([0.02, 0.25]), // dónde se busca el cuello (fracción del alto de la prenda)
  contrasteCuelloMinimo: 10, // diferencia de luminancia mínima del borde del cuello
  contrasteCuelloAlto: 25,
  dispersionCuello: 0.01, // acuerdo entre columnas vecinas (fracción del alto)
  toleranciaSimetria: 0.03, // diferencia entre lados (fracción de la prenda)
  inclinacionMaxima: 0.03, // diferencia de altura entre hombros (fracción del alto)
  mangaMinima: 0.08, // cuánto debe sobresalir la manga del cuerpo (fracción del ancho)
});

const PARES = Object.freeze([
  ["hombroIzquierdo", "hombroDerecho"],
  ["axilaIzquierda", "axilaDerecha"],
  ["punoIzquierdoSuperior", "punoDerechoSuperior"],
  ["punoIzquierdoInferior", "punoDerechoInferior"],
  ["dobladilloIzquierdo", "dobladilloDerecho"],
]);

const BAJAR = { alta: "media", media: "baja", baja: "baja" };
const problema = (codigo, gravedad, mensaje) => Object.freeze({ codigo, gravedad, mensaje });
const redondear = (v) => Math.round(v * 10000) / 10000;

// Ajuste de dos rectas sobre puntos (d, y): índice del quiebre con menor error.
function quiebreDosRectas(ds, ys) {
  const n = ds.length;
  const acumular = (f) => {
    const a = new Float64Array(n + 1);
    for (let i = 0; i < n; i += 1) a[i + 1] = a[i] + f(i);
    return a;
  };
  const sx = acumular((i) => ds[i]), sy = acumular((i) => ys[i]);
  const sxx = acumular((i) => ds[i] * ds[i]), syy = acumular((i) => ys[i] * ys[i]), sxy = acumular((i) => ds[i] * ys[i]);
  const tramo = (i, j) => {
    const m = j - i;
    const vx = sxx[j] - sxx[i] - (sx[j] - sx[i]) ** 2 / m;
    const vy = syy[j] - syy[i] - (sy[j] - sy[i]) ** 2 / m;
    const cov = sxy[j] - sxy[i] - ((sx[j] - sx[i]) * (sy[j] - sy[i])) / m;
    return { error: vx > 0 ? vy - (cov * cov) / vx : vy, pendiente: vx > 0 ? cov / vx : 0 };
  };
  let mejor = null;
  for (let k = 4; k <= n - 4; k += 1) {
    const a = tramo(0, k), b = tramo(k - 1, n);
    const error = a.error + b.error;
    if (!mejor || error < mejor.error) mejor = { k: k - 1, error, pendienteManga: a.pendiente, pendienteHombro: b.pendiente };
  }
  return mejor;
}

// Recta de mínimos cuadrados y = a + b·d (null si hay menos de 3 puntos).
function ajustarRecta(ds, ys) {
  const n = ds.length;
  if (n < 3) return null;
  const mx = ds.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let cov = 0, vx = 0;
  for (let i = 0; i < n; i += 1) {
    cov += (ds[i] - mx) * (ys[i] - my);
    vx += (ds[i] - mx) ** 2;
  }
  const b = vx > 0 ? cov / vx : 0;
  return { a: my - b * mx, b };
}

// Mide los puntos de un lado de la foto. lado.columna(d) convierte la
// distancia d desde el borde exterior de la prenda en la columna x.
function medirLado(sil, perfil, lado, cfg) {
  const { ancho, alto, mascara, caja } = sil;
  const anchoPrenda = caja.x1 - caja.x0 + 1;
  const tela = (x, y) => mascara[y * ancho + x] === 1;
  const col = lado.columna;
  const dEje = lado.dEje;
  const r = {};

  // Puño, arriba: primera columna con tela desde afuera.
  let dPunta = 0;
  while (dPunta < dEje && !perfil.tramos[col(dPunta)].length) dPunta += 1;
  const tramoPunta = perfil.tramos[col(dPunta)][0];
  r.punoSuperior = {
    x: col(dPunta), y: (tramoPunta[0] + tramoPunta[1]) / 2, confianza: CONFIANZA.ALTA, origen: "silueta",
    motivo: "Extremo exterior de la manga.",
  };

  // Hombro: quiebre del borde superior entre la punta y el cuello.
  const dA = dPunta + Math.round(cfg.margenPunta * anchoPrenda);
  const dB = dPunta + Math.round(cfg.finHombro * (dEje - dPunta));
  const ds = [], ys = [];
  for (let d = dA; d <= dB; d += 1) {
    const t = perfil.tramos[col(d)];
    if (t.length) { ds.push(d); ys.push(t[0][0]); }
  }
  const q = ds.length >= 10 ? quiebreDosRectas(ds, ys) : null;
  if (q) {
    const quiebre = Math.abs(q.pendienteManga) - Math.abs(q.pendienteHombro);
    const confianza = quiebre >= cfg.quiebreAlto ? CONFIANZA.ALTA : quiebre >= cfg.quiebreMedio ? CONFIANZA.MEDIA : CONFIANZA.BAJA;
    // El ajuste de dos rectas marca el centro de la curva. La costura está
    // donde el contorno ya sigue la recta del hombro: se ajusta esa recta
    // lejos de la curva y se avanza hacia el cuello hasta tocarla.
    const inicioRecta = q.k + Math.round(cfg.recortePendienteHombro * (ds.length - q.k));
    const recta = ajustarRecta(ds.slice(inicioRecta), ys.slice(inicioRecta));
    const tolerancia = Math.max(1.5, cfg.toleranciaRectaHombro * (caja.y1 - caja.y0 + 1));
    let k = q.k;
    while (recta && k < inicioRecta && Math.abs(ys[k] - (recta.a + recta.b * ds[k])) > tolerancia) k += 1;
    r.hombro = {
      x: col(ds[k]), y: ys[k], confianza, origen: "silueta",
      motivo: confianza === CONFIANZA.ALTA ? "Quiebre claro entre la manga y el hombro." : "El quiebre entre la manga y el hombro es poco marcado.",
    };
  } else {
    r.hombro = null;
    r.motivoHombro = "No hay suficiente borde superior para medir el hombro.";
  }

  // Axila: primera fila (bajo la punta) en la que, de afuera hacia el eje,
  // hay manga, luego un hueco y luego cuerpo continuo hasta el eje.
  const huecoEnFila = (y) => {
    let d = dPunta;
    while (d <= dEje && !tela(col(d), y)) d += 1;
    if (d > dEje) return null;
    while (d <= dEje && tela(col(d), y)) d += 1;
    const inicioHueco = d;
    while (d <= dEje && !tela(col(d), y)) d += 1;
    if (d > dEje || d - inicioHueco < cfg.huecoMinimo) return null;
    for (let e = d; e <= dEje; e += 1) if (!tela(col(e), y)) return null;
    return { dHueco: inicioHueco, dCuerpo: d };
  };
  const minimo = Math.max(3, Math.round(cfg.persistenciaMinima * alto));
  const alta = Math.max(minimo, Math.round(cfg.persistenciaAlta * alto));
  r.axila = null;
  for (let y = Math.ceil(r.punoSuperior.y); y <= caja.y1 - minimo; y += 1) {
    const h = huecoEnFila(y);
    if (!h) continue;
    let dura = 1;
    while (dura < alta && y + dura <= caja.y1 && huecoEnFila(y + dura)) dura += 1;
    if (dura < minimo) continue;
    const dAxila = Math.round((h.dHueco + h.dCuerpo - 1) / 2);
    r.axila = {
      x: col(dAxila), y, d: dAxila, confianza: dura >= alta ? CONFIANZA.ALTA : CONFIANZA.MEDIA, origen: "silueta",
      motivo: "Vértice del hueco entre la manga y el costado.",
    };
    break;
  }
  if (!r.axila) r.motivoAxila = "La manga no se separa del costado: no se ve la axila.";

  // Puño, abajo: el punto más bajo de la manga entre la punta y la axila.
  r.punoInferior = null;
  if (r.axila) {
    let mejor = null;
    for (let d = dPunta; d < r.axila.d; d += 1) {
      const t = perfil.tramos[col(d)];
      if (t.length && (!mejor || t[0][1] > mejor.y)) mejor = { x: col(d), y: t[0][1] };
    }
    if (mejor) {
      r.punoInferior = { ...mejor, confianza: CONFIANZA.MEDIA, origen: "silueta", motivo: "Punto más bajo de la manga; comprueba que sea la esquina del puño." };
    }
  } else {
    r.motivoPunoInferior = "Sin axila no se puede separar el borde de la manga del costado.";
  }

  // Esquina inferior: el punto del cuerpo más abajo y más afuera (45°).
  let mejor = null;
  for (let d = r.axila ? r.axila.d : dPunta; d <= dEje; d += 1) {
    const t = perfil.tramos[col(d)];
    if (!t.length) continue;
    const y = t[t.length - 1][1];
    if (!mejor || y - d > mejor.puntaje) mejor = { x: col(d), y, puntaje: y - d };
  }
  r.dobladillo = mejor
    ? { x: mejor.x, y: mejor.y, confianza: r.axila ? CONFIANZA.MEDIA : CONFIANZA.BAJA, origen: "silueta", motivo: "Esquina del bajo estimada a 45°; si el bajo es redondeado, ajústala." }
    : null;
  return r;
}

// Borde delantero del cuello en el eje, por luminancia.
function medirCuello(imagen, sil, eje, cfg) {
  const { caja, mascara, ancho } = sil;
  const altoPrenda = caja.y1 - caja.y0 + 1;
  const paso = Math.max(1, Math.round(ancho / 1024));
  const ya = caja.y0 + Math.round(cfg.ventanaCuello[0] * altoPrenda);
  const yb = caja.y0 + Math.round(cfg.ventanaCuello[1] * altoPrenda);
  const tela = (x, y) => mascara[y * ancho + x] === 1;
  const mejores = [];
  for (const desplazamiento of [-8, -4, 0, 4, 8]) {
    const x = Math.round(eje + desplazamiento * paso);
    if (x - paso < 0 || x + paso >= ancho) continue;
    let mejor = null;
    for (let y = ya + 4 * paso; y <= yb - 4 * paso; y += 1) {
      if (!tela(x, y - 4 * paso) || !tela(x, y + 4 * paso)) continue;
      let arriba = 0, abajo = 0;
      for (let k = 1; k <= 3; k += 1) {
        for (const dx of [-paso, 0, paso]) {
          arriba += luminancia(imagen, x + dx, y - k * paso);
          abajo += luminancia(imagen, x + dx, y + k * paso);
        }
      }
      const contraste = (abajo - arriba) / 9;
      if (!mejor || contraste > mejor.contraste) mejor = { y, contraste };
    }
    if (mejor) mejores.push(mejor);
  }
  const validos = mejores.filter((m) => m.contraste >= cfg.contrasteCuelloMinimo);
  if (validos.length < 3) return { punto: null, motivo: "No se distingue el borde delantero del cuello (poco contraste)." };
  const alturas = validos.map((m) => m.y).sort((a, b) => a - b);
  const y = alturas[Math.floor(alturas.length / 2)];
  const dispersion = (alturas[alturas.length - 1] - alturas[0]) / altoPrenda;
  const contraste = Math.min(...validos.map((m) => m.contraste));
  // Como máximo «media»: se mide el borde DELANTERO del cuello (el mismo
  // que la curva frente.cuello), y la medida manual de cuelloCentro puede
  // seguir otro criterio («centro de la abertura»). La malla no usa este
  // punto: solo se valida.
  const confianza = dispersion > cfg.dispersionCuello || contraste < cfg.contrasteCuelloAlto ? CONFIANZA.BAJA : CONFIANZA.MEDIA;
  return {
    punto: {
      y, confianza, origen: "luminancia",
      motivo: confianza === CONFIANZA.BAJA
        ? "El borde del cuello es poco claro o las columnas vecinas no coinciden."
        : "Borde delantero del cuello en el centro; comprueba la altura sobre la foto.",
    },
  };
}

/**
 * Propone los 13 puntos de ajuste de una camiseta.
 * @param imagen { width, height, data } RGBA (ImageData).
 * @returns {{
 *   tipo: "camiseta",
 *   imagen: { ancho, alto },
 *   calidad: { nivel: "buena" | "mejorable" | "no-apta", problemas: [...] },
 *   puntos: { [id]: { x, y, confianza, origen, motivo } | null },  (UV 0..1)
 *   noDetectados: string[], revisar: string[],
 *   motivos: { [id]: string },   por qué falta un punto
 *   anclajes: object | null,     JSON v1 listo para el editor, o null
 *   requiereRevisionHumana: true,
 * }}
 */
export function proponerPuntosCamiseta(imagen, config = CONFIG_PROPUESTA_CAMISETA) {
  const sil = extraerSilueta(imagen);
  const { ancho, alto } = sil;
  const problemas = [...sil.problemas];
  const puntos = Object.fromEntries(TIPO_CAMISETA.puntos.map((p) => [p.id, null]));
  const motivos = {};

  if (sil.mascara) {
    const tramos = Array.from({ length: ancho }, (_, x) => tramosColumna(sil, x));
    const perfil = { tramos };
    const { caja } = sil;
    const eje = (caja.x0 + caja.x1) / 2;
    const izquierdo = medirLado(sil, perfil, { columna: (d) => caja.x0 + d, dEje: Math.floor(eje) - caja.x0 }, config);
    const derecho = medirLado(sil, perfil, { columna: (d) => caja.x1 - d, dEje: caja.x1 - Math.ceil(eje) }, config);

    const asignar = (id, medida, motivo) => {
      if (medida) puntos[id] = { x: medida.x, y: medida.y, confianza: medida.confianza, origen: medida.origen, motivo: medida.motivo };
      else motivos[id] = motivo ?? "No se pudo medir.";
    };
    for (const [lado, sufijoM, sufijoF, r] of [["Izquierdo", "Izquierdo", "Izquierda", izquierdo], ["Derecho", "Derecho", "Derecha", derecho]]) {
      asignar(`hombro${sufijoM}`, r.hombro, r.motivoHombro);
      asignar(`axila${sufijoF}`, r.axila, r.motivoAxila);
      asignar(`puno${lado}Superior`, r.punoSuperior);
      asignar(`puno${lado}Inferior`, r.punoInferior, r.motivoPunoInferior);
      asignar(`dobladillo${sufijoM}`, r.dobladillo, "No se encontró la esquina del bajo.");
    }
    puntos.limiteSuperior = { x: eje, y: caja.y0, confianza: CONFIANZA.ALTA, origen: "silueta", motivo: "Primera fila con tela." };
    puntos.limiteInferior = { x: eje, y: caja.y1, confianza: CONFIANZA.ALTA, origen: "silueta", motivo: "Punto más bajo del bajo." };
    const ejeHombros = puntos.hombroIzquierdo && puntos.hombroDerecho ? (puntos.hombroIzquierdo.x + puntos.hombroDerecho.x) / 2 : eje;
    const cuello = medirCuello(imagen, sil, ejeHombros, config);
    if (cuello.punto) puntos.cuelloCentro = { x: eje, ...cuello.punto };
    else motivos.cuelloCentro = cuello.motivo;

    // Simetría: los pares deben ser espejo respecto al eje. Si un lado falta
    // y el otro es fiable, se propone su espejo con confianza baja.
    const anchoPrenda = caja.x1 - caja.x0 + 1;
    const altoPrenda = caja.y1 - caja.y0 + 1;
    for (const [a, b] of PARES) {
      const pa = puntos[a], pb = puntos[b];
      if (pa && pb) {
        const dx = Math.abs(pa.x - eje + (pb.x - eje)) / anchoPrenda;
        const dy = Math.abs(pa.y - pb.y) / altoPrenda;
        if (Math.max(dx, dy) > config.toleranciaSimetria) {
          for (const p of [pa, pb]) {
            p.confianza = BAJAR[p.confianza];
            p.motivo = `${p.motivo} Los dos lados no coinciden (${Math.round(Math.max(dx, dy) * 100)} %).`;
          }
        }
      } else if (pa || pb) {
        const fuente = pa ?? pb;
        if (fuente.confianza !== CONFIANZA.BAJA) {
          const destino = pa ? b : a;
          puntos[destino] = {
            x: 2 * eje - fuente.x, y: fuente.y, confianza: CONFIANZA.BAJA, origen: "simetria",
            motivo: `Copiado en espejo del otro lado: ${motivos[destino] ?? "no se pudo medir"}`,
          };
          delete motivos[destino];
        }
      }
    }

    if (puntos.hombroIzquierdo && puntos.hombroDerecho && Math.abs(puntos.hombroIzquierdo.y - puntos.hombroDerecho.y) / altoPrenda > config.inclinacionMaxima) {
      problemas.push(problema("foto-inclinada", GRAVEDAD.AVISO, "Los hombros no están a la misma altura: la foto o la prenda parecen inclinadas."));
    }
    const sobresale = (punta, dobladillo, signo) => (punta && dobladillo ? (signo * (dobladillo.x - punta.x)) / anchoPrenda : null);
    const mangas = [sobresale(puntos.punoIzquierdoSuperior, puntos.dobladilloIzquierdo, 1), sobresale(puntos.punoDerechoSuperior, puntos.dobladilloDerecho, -1)];
    if (mangas.every((m) => m !== null && m < config.mangaMinima)) {
      problemas.push(problema("sin-mangas", GRAVEDAD.BLOQUEA, "No se reconocen mangas: la foto no parece el frente de una camiseta extendida."));
    }

    // De píxeles a UV (0..1) sobre la imagen, como en los anclajes.
    for (const id of Object.keys(puntos)) {
      const p = puntos[id];
      if (!p) continue;
      const definicion = TIPO_CAMISETA.puntos.find((d) => d.id === id);
      p.x = definicion.movimiento === "vertical" ? 0.5 : redondear(p.x / ancho);
      p.y = redondear(p.y / alto);
    }
  } else {
    for (const p of TIPO_CAMISETA.puntos) motivos[p.id] = "La foto no se pudo analizar.";
  }

  const noDetectados = TIPO_CAMISETA.puntos.map((p) => p.id).filter((id) => !puntos[id]);
  const revisar = TIPO_CAMISETA.puntos.map((p) => p.id).filter((id) => !puntos[id] || puntos[id].confianza === CONFIANZA.BAJA);

  // JSON de anclajes v1 solo si están los 13 puntos y nada bloquea; se
  // valida con la misma función que usa MI VESTIDOR.
  let anclajes = null;
  if (!noDetectados.length && !problemas.some((p) => p.gravedad === GRAVEDAD.BLOQUEA)) {
    const candidato = escribirPuntosAjuste(TIPO_CAMISETA, puntos, {
      version: TIPO_CAMISETA.versionAnclajes,
      coordenadas: "UV 0..1 sobre la imagen; origen arriba-izquierda",
      lados: "imagen",
      tipo: "propuesta automática (requiere revisión humana)",
      imagen: { ancho, alto },
    });
    try {
      TIPO_CAMISETA.normalizarAnclajes(candidato);
      anclajes = candidato;
    } catch (error) {
      problemas.push(problema("puntos-incoherentes", GRAVEDAD.BLOQUEA, `Los puntos propuestos no forman una camiseta válida: ${error.message}`));
    }
  }

  const bloquea = problemas.some((p) => p.gravedad === GRAVEDAD.BLOQUEA);
  const nivel = bloquea ? "no-apta" : problemas.length || revisar.length || Object.values(puntos).some((p) => p && p.confianza !== CONFIANZA.ALTA) ? "mejorable" : "buena";

  return {
    tipo: TIPO_CAMISETA.id,
    imagen: { ancho, alto },
    calidad: { nivel, problemas },
    puntos,
    noDetectados,
    revisar,
    motivos,
    anclajes,
    requiereRevisionHumana: true,
  };
}
