import { CONFIG_PANTALON } from "./configPantalon.js";
import { crearFiltroUnEuro } from "./suavizado.js";
import { distanciaASegmento, MOTIVO_RECORRIDO, recorrerHastaBorde } from "./siluetaCorporal.js";

// MEDIDAS DE LA SILUETA para el PANTALÓN JOGGER (producto 237).
//
// Sustituye las proporciones FIJAS (ancho de cadera = 1,55 × distancia entre
// articulaciones, limitado por los hombros; perneras = ancho de la foto) por
// anchos MEDIDOS en la silueta de la persona, en cada cuadro:
//   - cintura: a la altura de la pretina;
//   - cadera: la mayor de dos alturas (línea de caderas y algo más abajo,
//     donde suelen estar el volumen máximo de caderas y glúteos);
//   - cada pernera: ancho y centro del cuerpo en varias muestras a lo largo
//     de SU línea media (la misma que usa el barrido de la malla), con el
//     lado interior limitado por la línea media entre las dos piernas (si
//     los muslos se tocan, la silueta es continua).
// Los brazos (cápsulas hombro → codo → muñeca → mano) detienen la medición:
// con los brazos pegados al cuerpo, la cadera termina donde empieza el brazo.
//
// Estabilidad: cada medida pasa por un filtro One Euro, su variación por
// cuadro está limitada y, si deja de ser fiable, se retiene unos cuadros y
// su peso baja gradualmente a 0 (la malla vuelve a las proporciones de
// siempre sin saltos). Sin silueta, el pantalón se comporta exactamente
// como antes.
//
// Lógica pura (sin React, Three.js ni navegador). px del cuadro sin espejo.

const esNumero = (n) => typeof n === "number" && Number.isFinite(n);
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));

const BRAZOS = Object.freeze([
  [11, 13], [13, 15], [15, 19], // izquierdo: hombro → codo → muñeca → índice
  [12, 14], [14, 16], [16, 20], // derecho
]);

/** Cápsulas de los brazos visibles (px) para detener los recorridos. */
export function capsulasBrazos(puntos, ancho, alto, S, config = CONFIG_PANTALON.silueta) {
  if (!Array.isArray(puntos) || !(S > 0)) return [];
  const radio = config.radioBrazo * S;
  const px = (i) => {
    const p = puntos[i];
    return p && esNumero(p.x) && esNumero(p.y) && (p.visibility ?? 1) >= config.visibilidadBrazo ? { x: p.x * ancho, y: p.y * alto } : null;
  };
  const capsulas = [];
  for (const [i, j] of BRAZOS) {
    const a = px(i);
    const b = px(j);
    if (a && b) capsulas.push({ a, b, radio });
  }
  return capsulas;
}

const detenerEnBrazos = (capsulas) =>
  capsulas.length ? (x, y) => capsulas.some((c) => distanciaASegmento(x, y, c.a, c.b) < c.radio) : null;

const aceptable = (motivo, admiteAlcance = false) =>
  motivo === MOTIVO_RECORRIDO.BORDE || motivo === MOTIVO_RECORRIDO.OBSTACULO || (admiteAlcance && motivo === MOTIVO_RECORRIDO.ALCANCE);

/**
 * Ancho de la PELVIS a un nivel (px bajo el centro de las caderas, negativo
 * = por encima), recorriendo desde cada cadera hacia fuera. null si no es fiable.
 */
export function anchoPelvisEnNivel(silueta, marco, nivel, capsulas, config = CONFIG_PANTALON.silueta) {
  const { derecha, abajoPelvis: a, caderaIzq, caderaDer, largoTorso: L } = marco;
  const opciones = { umbral: config.umbral, hueco: config.hueco, alcance: config.alcance * L, detener: detenerEnBrazos(capsulas) };
  const oI = { x: caderaIzq.x + a.x * nivel, y: caderaIzq.y + a.y * nivel };
  const oD = { x: caderaDer.x + a.x * nivel, y: caderaDer.y + a.y * nivel };
  const izq = recorrerHastaBorde(silueta, oI, { x: -derecha.x, y: -derecha.y }, opciones);
  const der = recorrerHastaBorde(silueta, oD, derecha, opciones);
  if (!aceptable(izq.motivo) || !aceptable(der.motivo)) return null;
  const C = Math.hypot(caderaDer.x - caderaIzq.x, caderaDer.y - caderaIzq.y);
  return C + izq.distancia + der.distancia;
}

/** Medidas crudas de la pelvis: { cintura, cadera } (px; null si no son fiables). */
export function medirPelvis(silueta, marco, ref, capsulas, config = CONFIG_PANTALON) {
  const cs = config.silueta;
  const C = marco.anchoCaderas;
  const cordura = (w) => (esNumero(w) && w >= cs.caderaMinC * C && w <= cs.caderaMaxC * C ? w : null);
  const cintura = cordura(anchoPelvisEnNivel(silueta, marco, -config.cuerpo.alturaCintura * ref.L, capsulas, cs));
  const alta = cordura(anchoPelvisEnNivel(silueta, marco, 0, capsulas, cs));
  const baja = cordura(anchoPelvisEnNivel(silueta, marco, cs.nivelCaderaBaja * ref.L, capsulas, cs));
  const cadera = alta !== null && baja !== null ? Math.max(alta, baja) : alta ?? baja;
  return { cintura, cadera };
}

/**
 * Ancho y centro de la silueta de una pierna en el punto `p` de su línea
 * media, sobre la normal `n` (unitaria). `alcanceInterior`: hasta dónde se
 * mira hacia la otra pierna (la línea media entre ambas); `signoInterior`:
 * +1 si la otra pierna está hacia +n. Devuelve { ancho, centro } (centro =
 * desplazamiento del centro de la silueta respecto a p, a lo largo de +n) o null.
 */
export function medirPierna(silueta, p, n, alcanceInterior, signoInterior, alcanceExterior, capsulas, config = CONFIG_PANTALON.silueta) {
  const base = { umbral: config.umbral, hueco: config.hueco, detener: detenerEnBrazos(capsulas) };
  const haciaMas = recorrerHastaBorde(silueta, p, n, { ...base, alcance: signoInterior > 0 ? alcanceInterior : alcanceExterior });
  const haciaMenos = recorrerHastaBorde(silueta, p, { x: -n.x, y: -n.y }, { ...base, alcance: signoInterior < 0 ? alcanceInterior : alcanceExterior });
  const okMas = aceptable(haciaMas.motivo, signoInterior > 0);
  const okMenos = aceptable(haciaMenos.motivo, signoInterior < 0);
  if (!okMas || !okMenos) return null;
  const ancho = haciaMas.distancia + haciaMenos.distancia;
  if (!(ancho > 0)) return null;
  return { ancho, centro: (haciaMas.distancia - haciaMenos.distancia) / 2 };
}

/**
 * Estado temporal de UNA medida: filtro One Euro, variación por cuadro
 * limitada, retención y peso gradual (0 … 1).
 */
export function crearMedidaEstable(config = CONFIG_PANTALON.silueta) {
  const filtro = crearFiltroUnEuro(config.suavizado);
  let valor = null;
  let peso = 0;
  let sinVer = 0;
  let tiempoPrevio = null;
  return {
    actualizar(crudo, marcaTiempo) {
      let paso = 1 / 9;
      if (esNumero(marcaTiempo) && esNumero(tiempoPrevio) && marcaTiempo > tiempoPrevio) paso = (marcaTiempo - tiempoPrevio) / config.transicionMs;
      if (esNumero(marcaTiempo)) tiempoPrevio = marcaTiempo;
      if (esNumero(crudo)) {
        sinVer = 0;
        let objetivo = crudo;
        if (valor !== null && Number.isFinite(config.variacionMax)) {
          const v = config.variacionMax;
          objetivo = limitar(crudo, valor * (1 - v), valor * (1 + v));
        }
        valor = filtro.filtrar(objetivo, marcaTiempo);
        peso = Math.min(1, peso + paso);
      } else {
        sinVer += 1;
        if (sinVer > config.cuadrosRetencion) peso = Math.max(0, peso - paso);
        if (peso === 0) {
          valor = null;
          filtro.reiniciar();
        }
      }
      return { valor, peso: valor === null ? 0 : peso };
    },
    reiniciar() {
      filtro.reiniciar();
      valor = null;
      peso = 0;
      sinVer = 0;
      tiempoPrevio = null;
    },
  };
}

/**
 * Medidor completo del pantalón (uno por deformador). Mantiene el estado
 * temporal de la cintura, la cadera y las muestras de cada pernera.
 */
export function crearMedidorSiluetaPantalon(config = CONFIG_PANTALON) {
  const cs = config.silueta;
  const cintura = crearMedidaEstable(cs);
  const cadera = crearMedidaEstable(cs);
  const piernas = [0, 1].map(() => cs.muestrasPierna.map(() => ({ ancho: crearMedidaEstable(cs), centro: crearMedidaEstable({ ...cs, variacionMax: Infinity }) })));
  return {
    /**
     * Pelvis: { cintura: {valor, peso}, cadera: {valor, peso} }. Con
     * `silueta` null se cuenta como cuadro sin medida (retención y peso).
     */
    pelvis(silueta, marco, ref, capsulas, marcaTiempo) {
      const m = silueta ? medirPelvis(silueta, marco, ref, capsulas, config) : { cintura: null, cadera: null };
      return { cintura: cintura.actualizar(m.cintura, marcaTiempo), cadera: cadera.actualizar(m.cadera, marcaTiempo) };
    },
    /**
     * Perfil de una pernera (índice de la IMAGEN k). `puntoEn(s)` devuelve
     * { p, n, otro } (punto de la línea media, normal del barrido y punto
     * de la otra pernera en la misma s). Devuelve { s: [], ancho: [],
     * centro: [], peso: [] } con huecos rellenados por la muestra fiable
     * más cercana (su peso sigue siendo el propio).
     */
    pierna(k, silueta, sPuno, puntoEn, L, capsulas, marcaTiempo) {
      const s = cs.muestrasPierna.map((f) => f * sPuno);
      const ancho = [];
      const centro = [];
      const peso = [];
      s.forEach((si, i) => {
        let crudo = null;
        if (silueta) {
          const { p, n, otro } = puntoEn(si);
          const haciaOtro = (otro.x - p.x) * n.x + (otro.y - p.y) * n.y;
          crudo = medirPierna(silueta, p, n, Math.max(1, Math.abs(haciaOtro) / 2), haciaOtro >= 0 ? 1 : -1, cs.alcance * L, capsulas, cs);
        }
        const a = piernas[k][i].ancho.actualizar(crudo?.ancho ?? null, marcaTiempo);
        const c = piernas[k][i].centro.actualizar(crudo?.centro ?? null, marcaTiempo);
        ancho.push(a.valor);
        centro.push(c.valor ?? 0);
        peso.push(a.valor === null ? 0 : a.peso);
      });
      // Huecos: la muestra fiable más cercana (peso 0 en la propia).
      for (let i = 0; i < ancho.length; i += 1) {
        if (ancho[i] !== null) continue;
        let mejor = -1;
        for (let j = 0; j < ancho.length; j += 1) if (ancho[j] !== null && (mejor < 0 || Math.abs(j - i) < Math.abs(mejor - i))) mejor = j;
        ancho[i] = mejor >= 0 ? ancho[mejor] : 0;
        centro[i] = mejor >= 0 ? centro[mejor] : 0;
      }
      return { s, ancho, centro, peso };
    },
    reiniciar() {
      cintura.reiniciar();
      cadera.reiniciar();
      for (const lado of piernas) for (const m of lado) (m.ancho.reiniciar(), m.centro.reiniciar());
    },
  };
}

/** Interpolación lineal de un perfil en s (extremos constantes): { ancho, centro, peso }. */
export function perfilEn(perfil, s) {
  const xs = perfil.s;
  const n = xs.length;
  if (s <= xs[0]) return { ancho: perfil.ancho[0], centro: perfil.centro[0], peso: perfil.peso[0] };
  if (s >= xs[n - 1]) return { ancho: perfil.ancho[n - 1], centro: perfil.centro[n - 1], peso: perfil.peso[n - 1] };
  let i = 1;
  while (i < n - 1 && xs[i] < s) i += 1;
  const t = (s - xs[i - 1]) / (xs[i] - xs[i - 1]);
  const m = (lista) => lista[i - 1] + (lista[i] - lista[i - 1]) * t;
  return { ancho: m(perfil.ancho), centro: m(perfil.centro), peso: m(perfil.peso) };
}
