// Reproduce registros de puntos corporales de MI VESTIDOR (*.mvreg.json) sin
// cámara y mide cómo se ajusta la camiseta — HERRAMIENTA DE DESARROLLO.
//
// Usa la MISMA cadena que el navegador, sin copiarla:
//   cuadro → crearProcesadorTorso (etapa 3) → crearCapaCamiseta (anclajes,
//   brazos, malla, C1) → renderizador.
// Solo se inyectan (como en tests/test-capa-camiseta.mjs) la lectura de
// archivos desde frontend/public y un renderizador que, en lugar de dibujar
// con WebGL, registra la malla de cada cuadro. La textura pasa por el
// cargarTexturaCamiseta real (incluida la comprobación de proporciones).
//
// Privacidad: solo lee archivos locales; no usa la red. Solo escribe lo que
// se pide con --json o --svg (los SVG dibujan puntos y malla, nunca fotos).
//
// Uso (desde la raíz del proyecto):
//   node scripts/mi-vestidor/reproducir-registro.mjs <archivo.mvreg.json | carpeta>
//        [--prenda negra,rosada] [--json resumen.json] [--comparar resumen-anterior.json]
//        [--svg carpeta-salida] [--abdomen recta|ligeramente-curva|curva]
//
// Los registros se guardan FUERA del proyecto:
//   C:\Users\Cristo Te Ama\Store\registros-mi-vestidor\

import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const FRONTEND = resolve(AQUI, "../../frontend");
const SRC = join(FRONTEND, "src/features/mi-vestidor");
const PUBLICO = join(FRONTEND, "public");
const importar = (ruta) => import(pathToFileURL(join(SRC, ruta)).href);

const { validarRegistro, expandirCuadro, EXTENSION_REGISTRO } = await importar("desarrollo/grabadorPuntos.js");
const { crearProcesadorTorso } = await importar("utils/medidasTorso.js");
const { CONFIG_CAMISETA, obtenerPrendaVirtual, FORMAS_ABDOMEN, valorFormaAbdomen } = await importar("utils/configCamiseta.js");
const { normalizarAnclajes } = await importar("utils/anclajesCamiseta.js");
const { crearDeformadorCamiseta } = await importar("utils/mallaCamiseta.js");
const { crearCapaCamiseta, ESTADO_CAPA } = await importar("render/capaCamiseta.js");
const renderizadorReal = await importar("render/renderizadorThree.js");
const { PUNTO } = await importar("utils/puntosCorporales.js");

export const PRENDAS = Object.freeze({ negra: "Negro", rosada: "Rosado" });
const ID_PRODUCTO = 49;
const TORSO = [PUNTO.HOMBRO_IZQ, PUNTO.HOMBRO_DER, PUNTO.CADERA_IZQ, PUNTO.CADERA_DER];

// ---------------------------------------------------------------- utilidades
const esNumero = (v) => typeof v === "number" && Number.isFinite(v);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const medio = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const percentil = (lista, p) => {
  const v = lista.filter(esNumero).sort((a, b) => a - b);
  if (!v.length) return null;
  const i = (v.length - 1) * p;
  const a = Math.floor(i);
  return v[a] + (v[Math.min(a + 1, v.length - 1)] - v[a]) * (i - a);
};
const estad = (lista) => ({ p05: percentil(lista, 0.05), mediana: percentil(lista, 0.5), p95: percentil(lista, 0.95), n: lista.filter(esNumero).length });
const pct = (parte, total) => (total ? (100 * parte) / total : null);

// Lectura local de frontend/public (sustituye a fetch: no hay red).
const fetchLocal = async (url) => {
  try {
    const datos = readFileSync(join(PUBLICO, decodeURIComponent(String(url).replace(/^\//, ""))));
    return { ok: true, status: 200, json: async () => JSON.parse(datos.toString("utf8")), blob: async () => new Blob([datos]) };
  } catch {
    return { ok: false, status: 404, json: async () => null, blob: async () => new Blob([]) };
  }
};

// Dimensiones de PNG / WebP leídas de la cabecera (sustituye a createImageBitmap).
export function dimensionesImagen(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 30 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const tipo = b.toString("ascii", 12, 16);
    if (tipo === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (tipo === "VP8L") {
      const v = b.readUInt32LE(21);
      return { width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff) };
    }
    if (tipo === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  }
  return null;
}
const crearBitmapLocal = async (blob) => {
  const dim = dimensionesImagen(Buffer.from(await blob.arrayBuffer()));
  if (!dim) throw new Error("formato de imagen no reconocido");
  return { ...dim, close() {} };
};

// Renderizador que registra la malla en vez de dibujarla.
const crearModuloRegistrador = (captura) => ({
  cargarTexturaCamiseta: (url, op = {}) => renderizadorReal.cargarTexturaCamiseta(url, { ...op, crearBitmap: crearBitmapLocal }),
  crearRenderizadorCamiseta(contenedor, topologia, posiciones) {
    let textura = null;
    captura.topologia = topologia;
    return {
      establecerTextura(t) {
        textura?.dispose?.();
        textura = t;
      },
      establecerModo() {},
      redimensionar() {},
      dibujar(visible = true) {
        captura.dibujado = visible ? Float32Array.from(posiciones) : null;
        return visible;
      },
      destruir() {
        textura?.dispose?.();
      },
    };
  },
});

// ------------------------------------------------------------- reproducción
async function prepararPrenda(clave, config, abdomen = 0) {
  const prenda = obtenerPrendaVirtual({ id_producto: ID_PRODUCTO }, PRENDAS[clave]);
  if (!prenda) throw new Error(`Prenda desconocida: ${clave}`);
  const captura = { topologia: null, dibujado: null };
  const capa = crearCapaCamiseta({
    contenedor: { dataset: {} },
    prenda,
    config,
    fetch: fetchLocal,
    cargarRenderizador: async () => crearModuloRegistrador(captura),
    abdomen,
  });
  await capa.listo;
  if (capa.estado.estado !== ESTADO_CAPA.LISTA) throw new Error(`${clave}: ${capa.estado.mensaje}`);
  // Deformador aparte (mismos datos) solo para leer escalas y límites.
  const anclajes = normalizarAnclajes(await (await fetchLocal(prenda.anclajes)).json(), { invertirTexturaU: config.invertirTexturaU });
  const referencia = crearDeformadorCamiseta(anclajes, config);
  return { clave, capa, captura, referencia };
}

/**
 * Reproduce un registro ya validado. Devuelve { cuadros: [...métricas por
 * cuadro], resumen } para cada prenda pedida.
 */
export async function reproducirRegistro(registro, { prendas = Object.keys(PRENDAS), config = CONFIG_CAMISETA, abdomen = 0 } = {}) {
  validarRegistro(registro);
  const cc = config.cuerpo;
  const preparadas = [];
  for (const clave of prendas) preparadas.push(await prepararPrenda(clave, config, abdomen));
  const procesador = crearProcesadorTorso();
  const filas = { hombro: cc.filasCuello, axila: cc.filasCuello + cc.filasHombroAxila, bajo: cc.filasCuello + cc.filasHombroAxila + cc.filasAxilaFondo };
  const cols = cc.columnas;
  const salidaPorPrenda = Object.fromEntries(prendas.map((p) => [p, []]));
  const deteccion = [];
  const previas = {};

  for (const cuadro of registro.cuadros) {
    const r = expandirCuadro(cuadro);
    const salida = procesador.procesar(r);
    const px = (p) => (p ? { x: p.x * r.ancho, y: p.y * r.alto } : null);
    const vis = r.puntos ? TORSO.map((i) => r.puntos[i]?.visibility ?? null) : null;
    const m = salida.medidas;
    const pos = m?.posicion;
    const S = m ? m.dimensiones.anchoHombros * r.alto : null;
    const Hc = m ? m.dimensiones.anchoCaderas * r.alto : null;
    const L = m ? m.dimensiones.largoTorso * r.alto : null;
    const mundo = r.puntosMundo;
    const mundoM = mundo
      ? {
          hombros: dist(mundo[11], mundo[12]),
          caderas: dist(mundo[23], mundo[24]),
          torso: dist(medio(mundo[11], mundo[12]), medio(mundo[23], mundo[24])),
        }
      : null;
    deteccion.push({
      t: cuadro.t,
      estado: salida.estado,
      hayPuntos: Boolean(r.puntos),
      visibilidad: vis,
      crudos: r.puntos ? TORSO.map((i) => px(r.puntos[i])) : null,
      suaves: pos ? [px(pos.hombroIzq), px(pos.hombroDer), px(pos.caderaIzq), px(pos.caderaDer)] : null,
      S, Hc, L,
      mundo: mundoM,
    });

    for (const { clave, capa, captura, referencia } of preparadas) {
      captura.dibujado = null;
      capa.torso(salida);
      capa.deteccion(r);
      const fila = { t: cuadro.t, visible: capa.visible, brazos: capa.estadisticas().brazos };
      const marco = captura.dibujado && m ? referencia.marco(m) : null;
      if (marco) {
        const P = captura.dibujado;
        const ancho = (j) => {
          const a = j * (cols + 1);
          const b = a + cols;
          return Math.hypot(P[3 * b] - P[3 * a], P[3 * b + 1] - P[3 * a + 1]);
        };
        const cH = { x: pos.centroHombros.x * r.ancho, y: pos.centroHombros.y * r.alto };
        const cC = { x: pos.centroCaderas.x * r.ancho, y: pos.centroCaderas.y * r.alto };
        const eje = { x: (cC.x - cH.x) / L, y: (cC.y - cH.y) / L };
        const centroBajo = filas.bajo * (cols + 1) + cols / 2;
        const alturaBajo = ((P[3 * centroBajo] - cH.x) * eje.x + (P[3 * centroBajo + 1] - cH.y) * eje.y) / L;
        // Escalas y límites con el deformador de referencia (mismas fórmulas
        // que mallaCamiseta.calcularMarcoCuerpo).
        const tex = referencia.topologia.textura;
        const kCadBruto = (marco.anchoCaderas * cc.anchoCadera) / tex.anchoDobladillo;
        const kVBruto = (cc.largoPrenda * marco.largoTorso) / tex.largoHombroDobladillo;
        const e = marco.escalas;
        const previo = previas[clave];
        const cambio = previo ? Math.max(...["kH", "kCad", "kV"].map((k) => Math.abs(e[k] / previo[k] - 1))) : 0;
        previas[clave] = e;
        Object.assign(fila, {
          S, Hc, L,
          hombroS: ancho(filas.hombro) / S,
          axilaS: ancho(filas.axila) / S,
          bajoS: ancho(filas.bajo) / S,
          bajoHc: ancho(filas.bajo) / Hc,
          alturaBajo,
          // Con caderas anchas el límite efectivo es el de kCadAmplio (paso 2).
          limiteCaderas: Math.abs(kCadBruto - (e.kCadAmplio ?? e.kCad)) > 1e-9,
          limiteLargo: Math.abs(kVBruto - e.kV) > 1e-9,
          cambioLimitado: cambio > cc.variacionEscalaMax,
          posiciones: captura.dibujado,
        });
      } else {
        previas[clave] = null;
      }
      salidaPorPrenda[clave].push(fila);
    }
  }
  const topologias = Object.fromEntries(preparadas.map((p) => [p.clave, p.captura.topologia]));
  for (const { capa } of preparadas) capa.destruir();
  return { deteccion, prendas: salidaPorPrenda, topologias, resumen: resumir(registro, deteccion, salidaPorPrenda) };
}

// Temblor: desviación típica en ventanas de 15 cuadros; el percentil 10
// (los tramos más quietos) estima el ruido de la detección en reposo.
const temblor = (serie, S) => {
  const VENTANA = 15;
  const valores = [];
  for (let i = 0; i + VENTANA <= serie.length; i += 1) {
    const tramo = serie.slice(i, i + VENTANA);
    if (tramo.some((p) => !p)) continue;
    const mx = tramo.reduce((a, p) => a + p.x, 0) / VENTANA;
    const my = tramo.reduce((a, p) => a + p.y, 0) / VENTANA;
    valores.push(Math.sqrt(tramo.reduce((a, p) => a + (p.x - mx) ** 2 + (p.y - my) ** 2, 0) / VENTANA));
  }
  const px = percentil(valores, 0.1);
  return { px, porcentajeHombros: px !== null && S ? (100 * px) / S : null };
};

export function resumir(registro, deteccion, prendas) {
  const n = deteccion.length;
  const conteo = (estado) => deteccion.filter((d) => d.estado === estado).length;
  const Smed = percentil(deteccion.map((d) => d.S), 0.5);
  const tembloresCrudos = TORSO.map((_, k) => temblor(deteccion.map((d) => d.crudos?.[k] ?? null), Smed));
  const tembloresSuaves = TORSO.map((_, k) => temblor(deteccion.map((d) => d.suaves?.[k] ?? null), Smed));
  const max = (lista) => lista.reduce((a, v) => (v.porcentajeHombros !== null ? Math.max(a, v.porcentajeHombros) : a), 0);
  const resumen = {
    registro: { codigo: registro.escenario.codigo, complexion: registro.escenario.complexion, ropa: registro.escenario.ropa, fecha: registro.fecha },
    duracionS: registro.duracionMs / 1000,
    cuadros: n,
    fpsAprox: registro.duracionMs > 0 ? (1000 * (n - 1)) / registro.duracionMs : null,
    deteccion: {
      sinPersonaPct: pct(conteo("sin-persona"), n),
      torsoIncompletoPct: pct(conteo("torso-incompleto"), n),
      noFrontalPct: pct(conteo("no-frontal"), n),
      frontalPct: pct(conteo("frontal"), n),
      visibilidad: Object.fromEntries(["hombroIzq", "hombroDer", "caderaIzq", "caderaDer"].map((nombre, k) => [nombre, estad(deteccion.map((d) => d.visibilidad?.[k] ?? null))])),
      temblorCrudoMaxPctHombros: max(tembloresCrudos),
      temblorSuavizadoMaxPctHombros: max(tembloresSuaves),
    },
    proporciones: {
      caderasSobreHombros: estad(deteccion.map((d) => (d.S && d.Hc ? d.Hc / d.S : null))),
      hombrosSobreTorso: estad(deteccion.map((d) => (d.S && d.L ? d.S / d.L : null))),
      mundoHombrosM: estad(deteccion.map((d) => d.mundo?.hombros ?? null)),
      mundoCaderasM: estad(deteccion.map((d) => d.mundo?.caderas ?? null)),
      mundoTorsoM: estad(deteccion.map((d) => d.mundo?.torso ?? null)),
    },
    prendas: {},
    marcas: registro.marcas ?? [],
  };
  for (const [clave, filas] of Object.entries(prendas)) {
    const vistas = filas.filter((f) => f.posiciones);
    const modos = {};
    filas.forEach((f) => {
      if (!f.brazos) return;
      for (const lado of ["izq", "der"]) {
        const k = `${lado}:${f.brazos[lado]}`;
        modos[k] = (modos[k] ?? 0) + 1;
      }
    });
    resumen.prendas[clave] = {
      visiblePct: pct(filas.filter((f) => f.visible).length, n),
      hombroSobreS: estad(vistas.map((f) => f.hombroS)),
      axilaSobreS: estad(vistas.map((f) => f.axilaS)),
      bajoSobreS: estad(vistas.map((f) => f.bajoS)),
      bajoSobreCaderas: estad(vistas.map((f) => f.bajoHc)),
      alturaBajoSobreTorso: estad(vistas.map((f) => f.alturaBajo)),
      limiteCaderasPct: pct(vistas.filter((f) => f.limiteCaderas).length, vistas.length),
      limiteLargoPct: pct(vistas.filter((f) => f.limiteLargo).length, vistas.length),
      cambioLimitadoPct: pct(vistas.filter((f) => f.cambioLimitado).length, vistas.length),
      modosBrazos: modos,
      enMarcas: (registro.marcas ?? []).map((marca) => {
        const f = filas.reduce((mejor, x) => (Math.abs(x.t - marca.t) < Math.abs(mejor.t - marca.t) ? x : mejor), filas[0]);
        return { t: marca.t, texto: marca.texto, visible: f.visible, bajoS: f.bajoS ?? null, bajoHc: f.bajoHc ?? null, alturaBajo: f.alturaBajo ?? null };
      }),
    };
  }
  return resumen;
}

// ---------------------------------------------------------------------- SVG
// Vista en espejo (como la ve la persona): esqueleto y malla, nunca imagen.
export function svgCuadro(cuadro, posiciones, topologia, { titulo = "" } = {}) {
  const r = expandirCuadro(cuadro);
  const W = r.ancho;
  const H = r.alto;
  const partes = [];
  if (posiciones && topologia) {
    const idx = topologia.indices;
    const cuerpo = topologia.regiones.cuerpo.cantidad;
    for (let k = 0; k < idx.length; k += 3) {
      const tri = [idx[k], idx[k + 1], idx[k + 2]];
      const pts = tri.map((i) => `${posiciones[3 * i].toFixed(1)},${posiciones[3 * i + 1].toFixed(1)}`).join(" ");
      partes.push(`<polygon points="${pts}" fill="${tri[0] < cuerpo ? "#e86fb1" : "#3fb6c8"}" fill-opacity="0.25" stroke="#555" stroke-width="0.4"/>`);
    }
  }
  if (r.puntos) {
    const enlaces = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28]];
    for (const [a, b] of enlaces) {
      const pa = r.puntos[a];
      const pb = r.puntos[b];
      partes.push(`<line x1="${(pa.x * W).toFixed(1)}" y1="${(pa.y * H).toFixed(1)}" x2="${(pb.x * W).toFixed(1)}" y2="${(pb.y * H).toFixed(1)}" stroke="#111" stroke-width="2"/>`);
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + 24}" width="${W}" height="${H + 24}">`,
    `<rect width="${W}" height="${H + 24}" fill="#fafafa"/>`,
    `<g transform="translate(${W},0) scale(-1,1)">${partes.join("")}</g>`,
    `<text x="6" y="${H + 17}" font-family="sans-serif" font-size="13">${titulo.replace(/[<&>]/g, "")}</text>`,
    "</svg>",
  ].join("\n");
}

// -------------------------------------------------------------- comparación
const VALORES_COMPARADOS = [
  ["visiblePct", (p) => p.visiblePct],
  ["bajo/S (mediana)", (p) => p.bajoSobreS.mediana],
  ["bajo/caderas (mediana)", (p) => p.bajoSobreCaderas.mediana],
  ["altura bajo/torso (mediana)", (p) => p.alturaBajoSobreTorso.mediana],
  ["límite caderas %", (p) => p.limiteCaderasPct],
  ["límite largo %", (p) => p.limiteLargoPct],
];
export function compararResumenes(actuales, anteriores) {
  const lineas = [];
  for (const actual of actuales) {
    const previo = anteriores.find((a) => a.archivo === actual.archivo);
    if (!previo) {
      lineas.push(`${actual.archivo}: sin resumen anterior`);
      continue;
    }
    for (const [clave, p] of Object.entries(actual.resumen.prendas)) {
      const q = previo.resumen.prendas[clave];
      if (!q) continue;
      const difs = VALORES_COMPARADOS.map(([nombre, f]) => {
        const a = f(p);
        const b = f(q);
        return esNumero(a) && esNumero(b) && Math.abs(a - b) > 1e-6 ? `${nombre}: ${b.toFixed(3)} → ${a.toFixed(3)}` : null;
      }).filter(Boolean);
      lineas.push(`${actual.archivo} · ${clave}: ${difs.length ? difs.join(" · ") : "sin cambios"}`);
    }
  }
  return lineas;
}

// ------------------------------------------------------------------ informe
const f2 = (v, d = 2) => (esNumero(v) ? v.toFixed(d) : "—");
const imprimir = (archivo, res) => {
  const d = res.deteccion;
  console.log(`\n=== ${archivo}`);
  console.log(`  ${res.registro.codigo} · ${res.registro.complexion} · ropa ${res.registro.ropa} · ${f2(res.duracionS, 1)} s · ${res.cuadros} cuadros · ~${f2(res.fpsAprox, 0)} FPS`);
  console.log(`  Detección: frontal ${f2(d.frontalPct, 0)} % · no frontal ${f2(d.noFrontalPct, 0)} % · torso incompleto ${f2(d.torsoIncompletoPct, 0)} % · sin persona ${f2(d.sinPersonaPct, 0)} %`);
  console.log(`  Visibilidad mínima (p05): hombros ${f2(d.visibilidad.hombroIzq.p05)} / ${f2(d.visibilidad.hombroDer.p05)} · caderas ${f2(d.visibilidad.caderaIzq.p05)} / ${f2(d.visibilidad.caderaDer.p05)}`);
  console.log(`  Temblor en reposo (máx. de los 4 puntos, % ancho de hombros): crudo ${f2(d.temblorCrudoMaxPctHombros)} % · suavizado ${f2(d.temblorSuavizadoMaxPctHombros)} %`);
  const p = res.proporciones;
  console.log(`  Proporciones (mediana): caderas/hombros ${f2(p.caderasSobreHombros.mediana)} · hombros/torso ${f2(p.hombrosSobreTorso.mediana)} · mundo ≈ hombros ${f2(p.mundoHombrosM.mediana)} m, caderas ${f2(p.mundoCaderasM.mediana)} m, torso ${f2(p.mundoTorsoM.mediana)} m`);
  for (const [clave, q] of Object.entries(res.prendas)) {
    console.log(`  [${clave}] visible ${f2(q.visiblePct, 0)} % · hombro ${f2(q.hombroSobreS.mediana)}·S · axila ${f2(q.axilaSobreS.mediana)}·S · bajo ${f2(q.bajoSobreS.mediana)}·S = ${f2(q.bajoSobreCaderas.mediana)}·caderas · bajo al ${f2(100 * (q.alturaBajoSobreTorso.mediana ?? NaN), 0)} % del torso`);
    console.log(`           límites activos: caderas ${f2(q.limiteCaderasPct, 0)} % · largo ${f2(q.limiteLargoPct, 0)} % · cambio entre cuadros ${f2(q.cambioLimitadoPct, 0)} % (aprox.)`);
    for (const m of q.enMarcas) {
      console.log(`           marca ${f2(m.t / 1000, 1)} s «${m.texto}»: ${m.visible ? `bajo ${f2(m.bajoS)}·S, ${f2(m.bajoHc)}·caderas, al ${f2(100 * (m.alturaBajo ?? NaN), 0)} % del torso` : "prenda oculta"}`);
    }
  }
};

const listarRegistros = (ruta) => {
  if (statSync(ruta).isDirectory()) {
    return readdirSync(ruta).filter((n) => n.endsWith(EXTENSION_REGISTRO)).sort().map((n) => join(ruta, n));
  }
  return [ruta];
};

async function main(argv) {
  const args = { prendas: Object.keys(PRENDAS), entradas: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--prenda") args.prendas = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--json") args.json = argv[++i];
    else if (a === "--comparar") args.comparar = argv[++i];
    else if (a === "--svg") args.svg = argv[++i];
    else if (a === "--abdomen") args.abdomen = argv[++i];
    else args.entradas.push(a);
  }
  if (!args.entradas.length) {
    console.log("Uso: node scripts/mi-vestidor/reproducir-registro.mjs <archivo.mvreg.json | carpeta> [--prenda negra,rosada] [--json salida.json] [--comparar anterior.json] [--svg carpeta] [--abdomen recta|ligeramente-curva|curva]");
    process.exitCode = 1;
    return;
  }
  if (args.abdomen && !FORMAS_ABDOMEN.some((forma) => forma.id === args.abdomen)) {
    throw new Error(`Forma de abdomen desconocida: ${args.abdomen} (usa ${FORMAS_ABDOMEN.map((forma) => forma.id).join(", ")})`);
  }
  for (const p of args.prendas) if (!PRENDAS[p]) throw new Error(`Prenda desconocida: ${p} (usa ${Object.keys(PRENDAS).join(", ")})`);

  const resultados = [];
  for (const archivo of args.entradas.flatMap(listarRegistros)) {
    const registro = validarRegistro(JSON.parse(readFileSync(archivo, "utf8")));
    const salida = await reproducirRegistro(registro, { prendas: args.prendas, abdomen: valorFormaAbdomen(args.abdomen) });
    imprimir(basename(archivo), salida.resumen);
    resultados.push({ archivo: basename(archivo), resumen: salida.resumen });

    if (args.svg) {
      mkdirSync(args.svg, { recursive: true });
      const indices = registro.marcas?.length
        ? registro.marcas.map((m) => registro.cuadros.reduce((mejor, c, i) => (Math.abs(c.t - m.t) < Math.abs(registro.cuadros[mejor].t - m.t) ? i : mejor), 0))
        : [0.25, 0.5, 0.75].map((f) => Math.floor(f * (registro.cuadros.length - 1)));
      for (const clave of args.prendas) {
        for (const i of indices) {
          const fila = salida.prendas[clave][i];
          const nombre = `${basename(archivo, EXTENSION_REGISTRO)}-${clave}-${String(registro.cuadros[i].t).padStart(5, "0")}ms.svg`;
          writeFileSync(join(args.svg, nombre), svgCuadro(registro.cuadros[i], fila.posiciones, salida.topologias[clave], { titulo: `${registro.escenario.codigo} · ${clave} · ${(registro.cuadros[i].t / 1000).toFixed(1)} s` }));
        }
      }
    }
  }

  const porComplexion = {};
  for (const { resumen } of resultados) {
    for (const [clave, q] of Object.entries(resumen.prendas)) {
      const k = `${resumen.registro.complexion} · ${clave}`;
      (porComplexion[k] ??= []).push(q);
    }
  }
  if (resultados.length > 1) {
    console.log("\n=== Por complexión (promedio de medianas)");
    const prom = (lista) => (lista.filter(esNumero).length ? lista.filter(esNumero).reduce((a, b) => a + b, 0) / lista.filter(esNumero).length : null);
    for (const [k, lista] of Object.entries(porComplexion)) {
      console.log(`  ${k}: ${lista.length} registro(s) · bajo ${f2(prom(lista.map((q) => q.bajoSobreS.mediana)))}·S · ${f2(prom(lista.map((q) => q.bajoSobreCaderas.mediana)))}·caderas · bajo al ${f2(100 * (prom(lista.map((q) => q.alturaBajoSobreTorso.mediana)) ?? NaN), 0)} % del torso · límite caderas ${f2(prom(lista.map((q) => q.limiteCaderasPct)), 0)} %`);
    }
  }

  if (args.comparar) {
    const anteriores = JSON.parse(readFileSync(args.comparar, "utf8"));
    console.log("\n=== Comparación con", basename(args.comparar));
    compararResumenes(resultados, anteriores).forEach((l) => console.log("  " + l));
  }
  if (args.json) {
    writeFileSync(args.json, JSON.stringify(resultados, null, 2));
    console.log(`\nResumen guardado en ${args.json}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error("Error:", error?.message ?? error);
    process.exitCode = 1;
  });
}
