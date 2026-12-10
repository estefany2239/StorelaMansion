// PRUEBA VISUAL EN NAVEGADOR REAL del buzo (Buzo Estampado Coach, tipo
// «buzo») y de la camiseta Clemont como referencia. Prueba LOCAL.
//
// Ejecutar desde frontend/:
//   node tests/navegador/vestidor-buzo.mjs [carpeta-de-capturas]
//
// - Vite de desarrollo en 127.0.0.1 con envDir = carpeta VACÍA y sin
//   vite.config.js; Chrome sin interfaz, perfil temporal y red bloqueada.
// - Lo REAL: crearCapaPrenda, la capa, el deformador del tipo, el
//   renderizador Three.js (WebGL2) y las texturas de public/.
// - Cuerpo sintético dibujado en 2D detrás (piel sobre fondo gris).
// Comprueba por píxeles que la manga cubre el antebrazo junto a la muñeca y
// deja la mano a la vista, y guarda capturas para revisarlas.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { metricas } from "../utils/movimientoSintetico.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const FRONTEND = resolve(AQUI, "../..");
const CAPTURAS = process.argv[2] ? resolve(process.argv[2]) : null;
const CHROME = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find(existsSync);

let fallos = 0;
const comprobar = (nombre, condicion, detalle = "") => {
  console.log(`${condicion ? "OK   " : "FALLO"} - ${nombre}${detalle ? " :: " + detalle : ""}`);
  if (!condicion) fallos += 1;
};
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
if (!CHROME) {
  console.log("No se encontró Chrome ni Edge.");
  process.exit(2);
}

const temporal = mkdtempSync(join(tmpdir(), "vestidor-buzo-"));
const envVacio = join(temporal, "env-vacio");
const perfil = join(temporal, "perfil-chrome");
mkdirSync(envVacio);
mkdirSync(perfil);

const { createServer } = await import("vite");
const HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Prueba visual buzo</title>
<style>body{margin:8px;background:#fff}#escenario{display:flex;flex-wrap:wrap;gap:8px;width:1580px}</style></head>
<body><div id="escenario"></div><script type="module" src="/tests/navegador/entrada-vestidor-buzo.js"></script></body></html>`;
const pagina = {
  name: "prueba-vestidor-buzo",
  configureServer(servidor) {
    servidor.middlewares.use(async (req, res, next) => {
      if (req.url !== "/__prueba/vestidor-buzo.html") return next();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(await servidor.transformIndexHtml(req.url, HTML));
    });
  },
};
const vite = await createServer({
  root: FRONTEND,
  configFile: false,
  envDir: envVacio,
  cacheDir: join(temporal, "cache-vite"),
  plugins: [pagina],
  logLevel: "warn",
  server: { host: "127.0.0.1", port: 5198, strictPort: false, hmr: false },
});
await vite.listen();
const BASE = vite.resolvedUrls.local[0].replace(/\/$/, "");

// ---------------------------------------------------------------------------
// Chrome + CDP
// ---------------------------------------------------------------------------
const chrome = spawn(CHROME, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${perfil}`,
  "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-component-update",
  "--disable-sync", "--disable-extensions", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1",
  "--window-size=1600,1300", "about:blank",
], { stdio: "ignore" });

let puertoCdp = null;
for (let i = 0; i < 100 && !puertoCdp; i += 1) {
  await dormir(100);
  try { puertoCdp = Number(readFileSync(join(perfil, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { /* aún no */ }
}
if (!puertoCdp) throw new Error("Chrome no abrió el puerto de depuración.");
const destinos = await (await fetch(`http://127.0.0.1:${puertoCdp}/json/list`)).json();
const ws = new WebSocket(destinos.find((d) => d.type === "page").webSocketDebuggerUrl);
await new Promise((r, e) => { ws.onopen = r; ws.onerror = e; });

let siguiente = 1;
const pendientes = new Map();
const consola = [];
const excepciones = [];
const trabajadores = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id && pendientes.has(m.id)) {
    const { resolver, rechazar } = pendientes.get(m.id);
    pendientes.delete(m.id);
    if (m.error) rechazar(new Error(m.error.message));
    else resolver(m.result);
    return;
  }
  if (m.method === "Runtime.consoleAPICalled") {
    consola.push({ tipo: m.params.type, texto: m.params.args.map((a) => a.value ?? a.description ?? "").join(" "), sesion: m.sessionId ?? null });
  }
  if (m.method === "Runtime.exceptionThrown") excepciones.push({ texto: m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text, sesion: m.sessionId ?? null });
  if (m.method === "Target.attachedToTarget") {
    const info = m.params.targetInfo;
    if (info.type === "worker") {
      trabajadores.push({ url: info.url, sesion: m.params.sessionId });
      enviar("Runtime.enable", {}, m.params.sessionId).catch(() => {});
      enviar("Runtime.runIfWaitingForDebugger", {}, m.params.sessionId).catch(() => {});
    }
  }
};
function enviar(method, params = {}, sessionId) {
  const id = siguiente++;
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return new Promise((resolver, rechazar) => pendientes.set(id, { resolver, rechazar }));
}
const evaluar = async (expresion) => {
  const r = await enviar("Runtime.evaluate", { expression: expresion, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const esperar = async (expresion, ms = 20_000) => {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    try { if (await evaluar(expresion)) return true; } catch { /* aún no */ }
    await dormir(100);
  }
  return false;
};
const capturar = async (nombre, clip) => {
  const { data } = await enviar("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  if (CAPTURAS) {
    mkdirSync(CAPTURAS, { recursive: true });
    writeFileSync(join(CAPTURAS, `${nombre}.png`), Buffer.from(data, "base64"));
  }
  return data;
};
// ¿El punto q (normalizado) está sobre la mano dibujada o la muñeca? (px del cuadro de 1280)
const cercaDeMano = (q, co, mu) => {
  const P = (p) => [p[0] * 1280, p[1] * 720];
  const [x, y] = P(q);
  const a = P([mu[0] - (mu[0] - co[0]) * 0.15, mu[1] - (mu[1] - co[1]) * 0.15]);
  const b = P([mu[0] + (mu[0] - co[0]) * 0.35, mu[1] + (mu[1] - co[1]) * 0.35]);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < 34;
};
const distancia = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

try {
  await enviar("Page.enable");
  await enviar("Runtime.enable");
  await enviar("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1300, deviceScaleFactor: 1, mobile: false });
  await enviar("Page.navigate", { url: `${BASE}/__prueba/vestidor-buzo.html` });
  comprobar("la página de prueba carga", await esperar("window.__prueba?.lista === true", 60_000));
  comprobar("navegador con WebGL2", await evaluar("!!document.createElement('canvas').getContext('webgl2')"));
  const { POSES, ANCHO, ALTO, PIEL, FONDO, TORSO_P } = await evaluar("({ POSES: window.__prueba.POSES, ANCHO: window.__prueba.ANCHO, ALTO: window.__prueba.ALTO, PIEL: window.__prueba.PIEL, FONDO: window.__prueba.FONDO, TORSO_P: window.__prueba.TORSO_MOV })");
  const piel = hex(PIEL);
  const fondo = hex(FONDO);
  const PRENDAS = ["buzo-negro-coach", "buzo-azul-oscuro-coach", "buzo-blanco-coach", "camiseta-negra-clemont"];

  for (const id of PRENDAS) {
    console.log(`\n--- ${id} ---`);
    const escenas = [];
    for (let i = 0; i < POSES.length; i += 1) escenas.push(await evaluar(`window.__prueba.escena(${JSON.stringify(id)}, ${i})`));
    await dormir(200);
    const png = await capturar(`poses-${id}`);
    for (const e of escenas) {
      comprobar(`${id} · ${e.pose}: capa lista y prenda visible`, e.estado.estado === "lista" && e.visible === true && e.lienzo, JSON.stringify(e.estado));
    }
    // Muestras (px de la captura; la escena está en espejo, como en la app):
    //  - antebrazo junto a la muñeca (85 % del codo a la muñeca);
    //  - mano (prolongación del antebrazo), solo si queda fuera del torso;
    //  - con el codo doblado, el puño (92 % hacia la muñeca) sobre el estampado y el centro del
    //    estampado (libre): si el antebrazo pasa POR DELANTE, se distinguen.
    const enCaptura = (e, q) => [e.rect.x + (e.espejo ? 1 - q[0] : q[0]) * ANCHO * e.escala, e.rect.y + q[1] * ALTO * e.escala];
    const sobreTorso = (q) => q[0] > 0.37 && q[0] < 0.63 && q[1] > 0.26;
    const muestras = [];
    for (const e of escenas) {
      const pose = POSES.find((p) => p.id === e.pose);
      for (const [lado, co, mu] of [["izq", pose.ci, pose.mi], ["der", pose.cd, pose.md]]) {
        const antebrazo = [co[0] + (mu[0] - co[0]) * 0.85, co[1] + (mu[1] - co[1]) * 0.85];
        const mano = [mu[0] + (mu[0] - co[0]) * 0.35, mu[1] + (mu[1] - co[1]) * 0.35];
        if (!sobreTorso(antebrazo)) muestras.push({ e, lado, clase: "antebrazo", q: antebrazo });
        if (!sobreTorso(mano)) muestras.push({ e, lado, clase: "mano", q: mano });
        const puno = [co[0] + (mu[0] - co[0]) * 0.92, co[1] + (mu[1] - co[1]) * 0.92];
        if (sobreTorso(puno) && id.startsWith("buzo")) muestras.push({ e, lado, clase: "cruce", q: puno });
        // Axila: rejilla de puntos en un círculo alrededor de la articulación
        // del hombro (radio 9 % del ancho del cuadro), fuera del cuello y del
        // torso dibujado. Se cuenta la piel visible (recorte en la unión).
        const h = lado === "izq" ? TORSO_P.hi : TORSO_P.hd;
        // Codo: rejilla en un círculo de 45 px (cuadro de 1280) alrededor del
        // codo, fuera de la mano: la manga no debe separarse del brazo.
        if (id.startsWith("buzo")) {
          const rc = 45 / 1280;
          for (let gx = -rc; gx <= rc; gx += 0.004) for (let gy = -rc * 1.78; gy <= rc * 1.78; gy += 0.007) {
            const q = [co[0] + gx, co[1] + gy];
            if ((gx / rc) ** 2 + (gy / (rc * 1.78)) ** 2 > 1 || cercaDeMano(q, co, mu)) continue;
            muestras.push({ e, lado, clase: "codo", q });
          }
        }
        if (id.startsWith("buzo")) {
          const r = 0.09;
          for (let gx = -r; gx <= r; gx += 0.006) for (let gy = -r * 1.3; gy <= r * 1.3; gy += 0.008) {
            const q = [h[0] + gx, h[1] + gy];
            if ((gx / r) ** 2 + (gy / (r * 1.3)) ** 2 > 1 || Math.abs(q[0] - 0.5) < 0.08) continue;
            // Fuera de la mano (piel legítima si la muñeca está junto al hombro).
            if (cercaDeMano(q, co, mu)) continue;
            muestras.push({ e, lado, clase: "axila", q });
          }
        }
      }
      if (e.pose === "codo") muestras.push({ e, lado: "-", clase: "estampado", q: [0.5, 0.42] });
    }
    const colores = await evaluar(`window.__prueba.muestrear(${JSON.stringify(png)}, ${JSON.stringify(muestras.map((m) => enCaptura(m.e, m.q)))})`);
    muestras.forEach((m, k) => (m.color = colores[k]));
    for (const e of escenas) for (const lado of ["izq", "der"]) {
      const cd = muestras.filter((m) => m.e === e && m.lado === lado && m.clase === "codo");
      if (cd.length) {
        const pielCd = cd.filter((m) => distancia(m.color, piel) < 30).length;
        comprobar(`${id} · ${e.pose} · ${lado}: la manga no se separa del codo (piel visible alrededor del codo)`, pielCd === 0, `${pielCd} de ${cd.length} puntos con piel`);
      }
      const ax = muestras.filter((m) => m.e === e && m.lado === lado && m.clase === "axila");
      if (!ax.length) continue;
      const pielAx = ax.filter((m) => distancia(m.color, piel) < 30).length;
      comprobar(`${id} · ${e.pose} · ${lado}: unión hombro–axila–manga sin recorte (piel visible junto al hombro)`, pielAx === 0, `${pielAx} de ${ax.length} puntos con piel`);
    }
    for (const m of muestras) {
      const nombre = `${id} · ${m.e.pose} · ${m.lado}`;
      if (m.clase === "antebrazo") {
        if (id.startsWith("buzo")) comprobar(`${nombre}: la manga cubre el antebrazo junto a la muñeca`, distancia(m.color, piel) > 40 && distancia(m.color, fondo) > 25, `rgb(${m.color})`);
        else comprobar(`${nombre}: manga corta (antebrazo a la vista)`, distancia(m.color, piel) < 12, `rgb(${m.color})`);
      }
      if (m.clase === "mano") comprobar(`${nombre}: la mano queda a la vista`, distancia(m.color, piel) < 12, `rgb(${m.color})`);
      if (m.clase === "cruce") {
        const estampado = muestras.find((x) => x.e === m.e && x.clase === "estampado");
        if (estampado) comprobar(`${nombre}: el antebrazo pasa por delante del torso (tapa el estampado)`, distancia(m.color, estampado.color) > 60, `muñeca rgb(${m.color}) · estampado rgb(${estampado.color})`);
      }
    }
    await evaluar("window.__prueba.limpiar()");
  }

  // Detalle a tamaño real (cuello y puños) de los tres colores.
  console.log("\n--- Detalle a tamaño real ---");
  for (const id of PRENDAS.slice(0, 3)) {
    for (const indice of [0, 3]) {
      const e = await evaluar(`window.__prueba.escena(${JSON.stringify(id)}, ${indice}, { escala: 1 })`);
      await dormir(150);
      await capturar(`detalle-${id}-${e.pose}`, { x: e.rect.x, y: e.rect.y, width: e.rect.ancho, height: e.rect.alto });
      comprobar(`${id} · detalle ${e.pose}: visible`, e.visible === true);
      await evaluar("window.__prueba.limpiar()");
    }
  }

  // -------------------------------------------------------------------------
  // MOVIMIENTO: escenarios de tests/utils/movimientoSintetico.mjs enviados
  // cuadro a cuadro (30 FPS de cámara) a la capa REAL; se registra el puño
  // que llega al renderizador Three.js en cada dibujo.
  // -------------------------------------------------------------------------
  console.log("\n--- Movimiento (render real, cuadro a cuadro) ---");
  const MOVIMIENTOS = ["ladoALado", "subirBajar", "doblarEstirar", "cambioBrusco", "arranque", "parada"];
  // Fotograma a mitad de movimiento para la captura «antes / después».
  const CUADRO_CAPTURA = { ladoALado: 9, subirBajar: 8, doblarEstirar: 10, cambioBrusco: 13, arranque: 36, parada: 6 };
  // «Antes»: el suavizado general (One Euro 1,2 / 0,02 / 1) que usaba la
  // ronda anterior, con el mismo filtro (sin zona muerta).
  const ANTES = { minCorte: 1.2, beta: 0.02, corteDerivada: 1, zonaMuerta: 0 };
  for (const id of PRENDAS.slice(0, 3)) {
    for (const nombre of MOVIMIENTOS) {
      for (const variante of id === "buzo-negro-coach" ? ["despues", "antes"] : ["despues"]) {
        const opciones = variante === "antes" ? { escala: 0.75, suavizado: ANTES } : { escala: 0.75 };
        const ini = await evaluar(`window.__prueba.iniciarMovimiento(${JSON.stringify(id)}, ${JSON.stringify(nombre)}, ${JSON.stringify(opciones)})`);
        const pasos = [];
        for (let i = 0; i < ini.n; i += 1) {
          pasos.push(await evaluar(`window.__prueba.pasoMovimiento(${i})`));
          if (i === CUADRO_CAPTURA[nombre] && id === "buzo-negro-coach") {
            await capturar(`movimiento-${nombre}-${variante}`, { x: ini.rect.x, y: ini.rect.y, width: ini.rect.ancho, height: ini.rect.alto });
          }
        }
        const etiqueta = `${id} · ${nombre}${variante === "antes" ? " (ANTES, suavizado general)" : ""}`;
        const dibujados = pasos.filter((p) => p.dibujado);
        if (variante === "despues") comprobar(`${etiqueta}: se dibuja en cada cuadro`, dibujados.length === pasos.length && ini.estado.estado === "lista", `${dibujados.length}/${pasos.length}`);
        for (const lado of ["izq", "der"]) {
          const m = metricas(dibujados.map((p) => p.verdad[lado]), dibujados.map((p) => p.puno[lado]));
          const texto = `retraso ${m.retrasoMs} ms · error medio ${m.errorMedio.toFixed(1)} px · P95 ${m.errorP95.toFixed(1)} px`;
          if (variante === "antes") console.log(`INFO  - ${etiqueta} · ${lado}: ${texto}`);
          else comprobar(`${etiqueta} · ${lado}: el puño sigue a la muñeca (retraso ≤ 33 ms, P95 ≤ 8 px)`, m.retrasoMs <= 33 && m.errorP95 <= 8, texto);
        }
        if (variante === "despues") {
          // El primer dibujo incluye compilar el shader y subir la textura
          // (una vez al abrir la prenda): se informa aparte.
          const t = pasos.slice(1).map((p) => p.ms).sort((x, y) => x - y);
          const p95 = t[Math.floor(0.95 * (t.length - 1))];
          comprobar(`${etiqueta}: proceso por cuadro (deformar + dibujar) P95 < 16 ms`, p95 < 16, `mediana ${t[t.length >> 1].toFixed(1)} ms · P95 ${p95.toFixed(1)} ms · máx ${t.at(-1).toFixed(1)} ms · primer cuadro ${pasos[0].ms.toFixed(1)} ms`);
        }
        await evaluar("window.__prueba.limpiar()");
      }
    }
  }

  comprobar("sin excepciones en la página", excepciones.length === 0, excepciones.map((e) => e.texto).join(" | "));
  const errores = consola.filter((c) => c.tipo === "error");
  comprobar("sin errores de consola", errores.length === 0, errores.map((e) => e.texto.slice(0, 200)).join(" | "));
} finally {
  ws.close();
  chrome.kill();
  await vite.close();
  await dormir(500);
  try { rmSync(temporal, { recursive: true, force: true }); } catch { /* Chrome puede tardar en soltar el perfil */ }
}

if (fallos === 0) console.log("\n=== RESULTADO NAVEGADOR (buzo, render real): TODO OK ===");
else {
  console.log(`\n=== RESULTADO NAVEGADOR (buzo, render real): ${fallos} FALLO(S) ===`);
  process.exitCode = 1;
}
