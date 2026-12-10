// PRUEBA VISUAL EN NAVEGADOR REAL del vestido (Vestido casual, producto
// 236, tipo «vestido»), con WebGL2 real y SIN cámara. Prueba LOCAL.
//
// Ejecutar desde frontend/:
//   node tests/navegador/vestidor-vestido.mjs [carpeta-de-capturas]
//
// - Vite de desarrollo en 127.0.0.1 con envDir = carpeta VACÍA y sin
//   vite.config.js; Chrome sin interfaz, perfil temporal y red bloqueada.
// - Lo REAL: obtenerPrendaVirtual, crearCapaPrenda, la capa y el
//   renderizador del vestido (pasada de la máscara con WebGL2), el
//   deformador, el seguimiento y las texturas de public/.
// - Cuerpo sintético dibujado en 2D DETRÁS (como el vídeo de la cámara).
// Comprueba por píxeles, en los tres colores, que: el vestido se dibuja con
// su textura; la mano y el antebrazo que cruzan por delante se VEN (la
// máscara borra el vestido ahí); los tirantes y el resto del vestido se
// conservan; y que no hay errores de sombreadores ni de consola.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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

const temporal = mkdtempSync(join(tmpdir(), "vestidor-vestido-"));
const envVacio = join(temporal, "env-vacio");
const perfil = join(temporal, "perfil-chrome");
mkdirSync(envVacio);
mkdirSync(perfil);

const { createServer } = await import("vite");
const HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Prueba visual vestido</title>
<style>body{margin:8px;background:#fff}#escenario{display:flex;flex-wrap:wrap;gap:8px;width:1580px}</style></head>
<body><div id="escenario"></div><script type="module" src="/tests/navegador/entrada-vestidor-vestido.js"></script></body></html>`;
const pagina = {
  name: "prueba-vestidor-vestido",
  configureServer(servidor) {
    servidor.middlewares.use(async (req, res, next) => {
      if (req.url !== "/__prueba/vestidor-vestido.html") return next();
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
  server: { host: "127.0.0.1", port: 5199, strictPort: false, hmr: false },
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
const peticiones = [];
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
    consola.push({ tipo: m.params.type, texto: m.params.args.map((a) => a.value ?? a.description ?? "").join(" ") });
  }
  if (m.method === "Runtime.exceptionThrown") excepciones.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
  if (m.method === "Network.requestWillBeSent") peticiones.push(m.params.request.url);
};
function enviar(method, params = {}) {
  const id = siguiente++;
  ws.send(JSON.stringify({ id, method, params }));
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
const capturar = async (nombre) => {
  const { data } = await enviar("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  if (CAPTURAS) {
    mkdirSync(CAPTURAS, { recursive: true });
    writeFileSync(join(CAPTURAS, `${nombre}.png`), Buffer.from(data, "base64"));
  }
  return data;
};
const distancia = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const punto = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

try {
  await enviar("Page.enable");
  await enviar("Runtime.enable");
  await enviar("Network.enable");
  await enviar("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1300, deviceScaleFactor: 1, mobile: false });
  await enviar("Page.navigate", { url: `${BASE}/__prueba/vestidor-vestido.html` });
  comprobar("la página de prueba carga", await esperar("window.__prueba?.lista === true", 60_000));
  comprobar("navegador con WebGL2", await evaluar("!!document.createElement('canvas').getContext('webgl2')"));
  const { POSES, TORSO, ANCHO, ALTO, PIEL, FONDO } = await evaluar("({ POSES: window.__prueba.POSES, TORSO: window.__prueba.TORSO, ANCHO: window.__prueba.ANCHO, ALTO: window.__prueba.ALTO, PIEL: window.__prueba.PIEL, FONDO: window.__prueba.FONDO })");
  const piel = hex(PIEL);
  const fondo = hex(FONDO);
  const indice = (id) => POSES.findIndex((p) => p.id === id);

  for (const [color, clave] of [["Cafe", "cafe"], ["Negro", "negro"], ["Gris", "gris"]]) {
    console.log(`\n--- Vestido casual · ${color} ---`);
    const escenas = [];
    for (let i = 0; i < POSES.length; i += 1) escenas.push(await evaluar(`window.__prueba.escena(${JSON.stringify(color)}, ${i})`));
    await dormir(250);
    const png = await capturar(`vestido-${clave}`);
    for (const e of escenas) {
      comprobar(`${color} · ${e.pose}: capa lista, vestido visible, lienzo WebGL`, e.estado.estado === "lista" && e.visible === true && e.lienzo && e.prenda === `vestido-casual-${clave}` && e.tipo === "vestido", JSON.stringify(e.estado));
    }
    comprobar(`${color}: textura de su color`, escenas[0].imagen === `/mi-vestidor/prendas/vestido-casual-${clave}-frente.webp`, escenas[0].imagen);

    // Coordenadas de la captura (la escena está en ESPEJO, como en la app).
    const enCaptura = (e, q) => [e.rect.x + (1 - q[0]) * ANCHO * e.escala, e.rect.y + q[1] * ALTO * e.escala];
    const deCuadro = (p) => [p.x / ANCHO, p.y / ALTO];
    const E = Object.fromEntries(escenas.map((e) => [e.pose, e]));
    const P = Object.fromEntries(POSES.map((p) => [p.id, p]));
    // Puntos (normalizados, sin espejo):
    const falda = [0.5, 0.64]; // centro de la falda (referencia del color del vestido)
    const pecho = [0.5, 0.34]; // centro del cuerpo del vestido
    const vientre = P["mano-vientre"];
    const antebrazoVientre = punto(vientre.ci, vientre.mi, 0.65); // antebrazo sobre el torso
    const manoVientre = punto(vientre.mi, [vientre.mi[0] + (vientre.mi[0] - vientre.ci[0]) * 0.3, vientre.mi[1] + (vientre.mi[1] - vientre.ci[1]) * 0.3], 0.5);
    const cruz = P["brazos-cruzados"];
    const cruceIzq = punto(cruz.ci, cruz.mi, 0.6);
    const cruceDer = punto(cruz.cd, cruz.md, 0.6);
    const cintura = P["manos-cintura"];
    const manoCintura = punto(cintura.mi, [cintura.mi[0] + (cintura.mi[0] - cintura.ci[0]) * 0.3, cintura.mi[1] + (cintura.mi[1] - cintura.ci[1]) * 0.3], 0.5);
    const tirante = (e, lado) => { const z = e.tirantes?.[lado]; return z ? deCuadro({ x: (z.a.x + z.b.x) / 2, y: (z.a.y + z.b.y) / 2 }) : null; };

    const consultas = [];
    const agregar = (nombre, e, q) => consultas.push({ nombre, e, q });
    for (const e of escenas) agregar(`${e.pose} · falda`, e, falda);
    for (const e of escenas) agregar(`${e.pose} · pecho`, e, pecho);
    agregar("mano-vientre · antebrazo", E["mano-vientre"], antebrazoVientre);
    agregar("mano-vientre · mano", E["mano-vientre"], manoVientre);
    agregar("reposo · mismo punto del antebrazo", E.reposo, antebrazoVientre);
    agregar("reposo · mismo punto de la mano", E.reposo, manoVientre);
    agregar("brazos-cruzados · antebrazo izq", E["brazos-cruzados"], cruceIzq);
    agregar("brazos-cruzados · antebrazo der", E["brazos-cruzados"], cruceDer);
    agregar("manos-cintura · mano izq", E["manos-cintura"], manoCintura);
    agregar("reposo · mismo punto de la mano en la cintura", E.reposo, manoCintura);
    for (const e of escenas) for (const lado of ["izq", "der"]) { const q = tirante(e, lado); if (q) agregar(`${e.pose} · tirante ${lado}`, e, q); }
    const rgb = await evaluar(`window.__prueba.muestrear(${JSON.stringify(png)}, ${JSON.stringify(consultas.map((c) => enCaptura(c.e, c.q)))})`);
    const valor = Object.fromEntries(consultas.map((c, i) => [c.nombre, rgb[i]]));
    const texto = (n) => `${n}=${valor[n]?.join(",")}`;
    // Clasificación: ¿es piel (el cuerpo de detrás) o el vestido?
    const esPiel = (c) => distancia(c, piel) < 40;
    const ref = valor["reposo · falda"];
    const esVestido = (c) => !esPiel(c) && distancia(c, fondo) > 12 && distancia(c, ref) < 70;

    comprobar(`${color}: la falda tiene el color del vestido (no piel ni fondo)`, !esPiel(ref) && distancia(ref, fondo) > 12, texto("reposo · falda"));
    for (const e of escenas) {
      comprobar(`${color} · ${e.pose}: falda y pecho se conservan`, esVestido(valor[`${e.pose} · falda`]) && esVestido(valor[`${e.pose} · pecho`]), `${texto(`${e.pose} · falda`)} ${texto(`${e.pose} · pecho`)}`);
      for (const lado of ["izq", "der"]) {
        const n = `${e.pose} · tirante ${lado}`;
        if (valor[n]) comprobar(`${color} · ${e.pose}: tirante ${lado} se conserva (no se borra)`, !esPiel(valor[n]) && distancia(valor[n], fondo) > 12, texto(n));
        else comprobar(`${color} · ${e.pose}: zona del tirante ${lado} calculada`, false);
      }
    }
    // La máscara: en reposo ese punto es vestido; con el brazo delante, piel.
    comprobar(`${color}: sin brazo delante, el vientre es vestido`, esVestido(valor["reposo · mismo punto del antebrazo"]) && esVestido(valor["reposo · mismo punto de la mano"]), `${texto("reposo · mismo punto del antebrazo")} ${texto("reposo · mismo punto de la mano")}`);
    comprobar(`${color}: mano sobre el vientre → antebrazo POR DELANTE del vestido`, esPiel(valor["mano-vientre · antebrazo"]), texto("mano-vientre · antebrazo"));
    comprobar(`${color}: mano sobre el vientre → mano POR DELANTE del vestido`, esPiel(valor["mano-vientre · mano"]), texto("mano-vientre · mano"));
    comprobar(`${color}: brazos cruzados → los dos antebrazos por delante`, esPiel(valor["brazos-cruzados · antebrazo izq"]) && esPiel(valor["brazos-cruzados · antebrazo der"]), `${texto("brazos-cruzados · antebrazo izq")} ${texto("brazos-cruzados · antebrazo der")}`);
    comprobar(`${color}: manos en la cintura → mano por delante (en reposo ahí hay vestido)`, esPiel(valor["manos-cintura · mano izq"]) && esVestido(valor["reposo · mismo punto de la mano en la cintura"]), `${texto("manos-cintura · mano izq")} ${texto("reposo · mismo punto de la mano en la cintura")}`);
    const ms = escenas.map((e) => e.estadisticas.msPromedio).filter(Number.isFinite);
    console.log(`INFO  - ${color}: proceso medio por cuadro (deformar + máscara + dibujar) ${Math.max(...ms).toFixed(2)} ms (peor escena)`);
    await evaluar("window.__prueba.limpiar()");
  }

  const sombreadores = consola.filter((c) => /shader|WebGLProgram|program not valid/i.test(c.texto));
  comprobar("sombreadores compilados sin errores (WebGL2 real)", sombreadores.length === 0, sombreadores.map((c) => c.texto.slice(0, 200)).join(" | "));
  comprobar("sin excepciones en la página", excepciones.length === 0, excepciones.join(" | "));
  const errores = consola.filter((c) => c.tipo === "error");
  comprobar("sin errores de consola", errores.length === 0, errores.map((e) => e.texto.slice(0, 200)).join(" | "));
  // Recursos de public/ (no el código fuente src/.../prendas/*.js).
  const recursos = peticiones.filter((u) => u.includes("/mi-vestidor/prendas/") && !u.includes("/src/"));
  comprobar("solo se piden recursos del vestido", recursos.length > 0 && recursos.every((u) => /vestido-casual-(cafe|negro|gris)/.test(u)), recursos.map((u) => u.split("/").pop()).join(" "));
  comprobar("sin peticiones fuera de 127.0.0.1", peticiones.every((u) => u.startsWith(BASE) || u.startsWith("data:") || u.startsWith("blob:")), peticiones.filter((u) => !u.startsWith(BASE) && !u.startsWith("data:") && !u.startsWith("blob:")).join(" "));
} finally {
  ws.close();
  chrome.kill();
  await vite.close();
  await dormir(500);
  try { rmSync(temporal, { recursive: true, force: true }); } catch { /* Chrome puede tardar en soltar el perfil */ }
}

if (fallos === 0) console.log("\n=== RESULTADO NAVEGADOR (vestido, render real): TODO OK ===");
else {
  console.log(`\n=== RESULTADO NAVEGADOR (vestido, render real): ${fallos} FALLO(S) ===`);
  process.exitCode = 1;
}
