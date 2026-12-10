// PRUEBA EN NAVEGADOR REAL de MI VESTIDOR en el panel de Productos
// (etapa 3, T7). Prueba LOCAL: no usa ningún servicio real.
//
// Ejecutar desde frontend/:
//   node tests/navegador/vestidor-admin.mjs [carpeta-de-fotos] [carpeta-de-capturas]
//
// - Vite de desarrollo en 127.0.0.1 con envDir = carpeta VACÍA (no lee
//   frontend/.env) y sin vite.config.js (sin PWA ni service worker).
// - Chrome sin interfaz con un perfil TEMPORAL y la red bloqueada
//   (--host-resolver-rules: solo 127.0.0.1); se maneja por CDP con el
//   WebSocket de Node (sin dependencias nuevas).
// - Backend y Cloudinary SIMULADOS dentro de la página
//   (entrada-vestidor-admin.jsx). Sin backend local, sin base de datos.
// Lo REAL: la página de Productos, AgregadorFotos, el Web Worker, el recorte
// RGBA, la codificación WebP, los estados y el aviso de error.
//
// Fotos por defecto: las del prototipo A1 (clemont-rosada.png aprobada,
// coach-negro.png de manga larga, clemont-negra.png).

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const FRONTEND = resolve(AQUI, "../..");
const FOTOS = resolve(process.argv[2] ?? resolve(FRONTEND, "../../prototipo-a1-mi-vestidor/entradas"));
const CAPTURAS = process.argv[3] ? resolve(process.argv[3]) : null;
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

for (const foto of ["clemont-rosada.png", "coach-negro.png", "clemont-negra.png"]) {
  if (!existsSync(join(FOTOS, foto))) {
    console.log(`No se encuentra ${join(FOTOS, foto)}. Indica la carpeta de fotos como primer argumento.`);
    process.exit(2);
  }
}
if (!CHROME) {
  console.log("No se encontró Chrome ni Edge.");
  process.exit(2);
}

// ---------------------------------------------------------------------------
// Servidor Vite aislado
// ---------------------------------------------------------------------------
const temporal = mkdtempSync(join(tmpdir(), "vestidor-navegador-"));
const envVacio = join(temporal, "env-vacio");
const perfil = join(temporal, "perfil-chrome");
mkdirSync(envVacio);
mkdirSync(perfil);

const { createServer } = await import("vite");
const { default: react } = await import("@vitejs/plugin-react");
const HTML = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Prueba MI VESTIDOR</title></head>
<body><div id="raiz"></div><script type="module" src="/tests/navegador/entrada-vestidor-admin.jsx"></script></body></html>`;
const pruebas = {
  name: "prueba-vestidor-admin",
  enforce: "pre",
  resolveId(source) {
    if (/services\/cloudinary(\.js)?$/.test(source)) return "\0cloudinary-simulado";
    return null;
  },
  load(id) {
    if (id !== "\0cloudinary-simulado") return null;
    // Nunca se contacta Cloudinary: se guarda el archivo y se inventa una URL.
    return `
      export async function subirImagenCloudinary(archivo, { categoria, color, producto, onProgreso } = {}) {
        window.__subidasCloudinary = window.__subidasCloudinary || [];
        window.__subidasCloudinary.push({ nombre: archivo.name, blob: archivo, ctx: { categoria, color, producto } });
        onProgreso?.(100);
        const carpeta = [categoria, color].map((t) => String(t || "x").toLowerCase().replace(/[^a-z0-9]+/g, "-")).join("/");
        return "https://res.cloudinary.com/tienda-prueba/image/upload/v1/storelamansion/productos/" + carpeta + "/" + encodeURIComponent(archivo.name);
      }
      export const optimizarUrlCloudinary = (url) => url;`;
  },
  configureServer(servidor) {
    servidor.middlewares.use(async (req, res, next) => {
      if (req.url !== "/__prueba/vestidor-admin.html") return next();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(await servidor.transformIndexHtml(req.url, HTML));
    });
  },
};
const vite = await createServer({
  root: FRONTEND,
  configFile: false,
  envDir: envVacio,
  plugins: [react(), pruebas],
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
  "--window-size=1280,1600", "about:blank",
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
const elegirFoto = async (color, archivo) => {
  if (!(await evaluar(`window.__prueba.marcarEntradaArchivo(${JSON.stringify(color)})`))) throw new Error(`Sin galería para ${color}`);
  const { root } = await enviar("DOM.getDocument", { depth: 0 });
  const { nodeId } = await enviar("DOM.querySelector", { nodeId: root.nodeId, selector: "[data-prueba-archivo]" });
  await enviar("DOM.setFileInputFiles", { nodeId, files: [join(FOTOS, archivo)] });
};
const esperarEstadoFinal = async (color, ms = 90_000) => {
  const inicio = Date.now();
  const listo = await esperar(`["lista","no-apta","error"].includes(window.__prueba.estadoVestidor(${JSON.stringify(color)})?.estado)`, ms);
  return { listo, ms: Date.now() - inicio, estado: await evaluar(`window.__prueba.estadoVestidor(${JSON.stringify(color)})`) };
};
const capturar = async (nombre) => {
  if (!CAPTURAS) return;
  mkdirSync(CAPTURAS, { recursive: true });
  const { data } = await enviar("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(CAPTURAS, `${nombre}.png`), Buffer.from(data, "base64"));
};

try {
  await enviar("Page.enable");
  await enviar("Runtime.enable");
  await enviar("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  await enviar("Emulation.setDeviceMetricsOverride", { width: 1280, height: 1600, deviceScaleFactor: 1, mobile: false });
  await enviar("Page.navigate", { url: `${BASE}/__prueba/vestidor-admin.html` });
  comprobar("la página de Productos carga", await esperar("window.__prueba?.lista && document.body.innerText.includes('Registrar producto')", 60_000));
  comprobar("navegador con WebGL2, Worker, OffscreenCanvas y createImageBitmap", await evaluar(
    "typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function' && !!document.createElement('canvas').getContext('webgl2')"));

  // ---- Escenario 1: producto nuevo con dos colores ----
  console.log("\n--- Escenario 1: producto nuevo, Azul (foto apta) y Negro (manga larga) ---");
  await evaluar("window.__prueba.clic('Registrar producto')");
  await esperar("!!document.querySelector('#campo-nombre')");
  await evaluar(`(() => {
    const p = window.__prueba;
    p.escribir('#campo-nombre', 'Camiseta Prueba Vestidor');
    p.escribir('#campo-categoria', 'Camisetas');
  })()`);
  await dormir(200);
  await evaluar(`(() => {
    const p = window.__prueba;
    p.escribirPorEtiqueta('GÉNERO', 'mujer');
    p.escribirPorEtiqueta('PRECIO DE VENTA (COP)', '59000');
    p.agregarVariante();
  })()`);
  await dormir(200);
  await evaluar("window.__prueba.rellenarVariante(0, { talla: 'M', color: 'Azul', stock: 4 }); window.__prueba.agregarVariante()");
  await dormir(200);
  await evaluar("window.__prueba.rellenarVariante(1, { talla: 'M', color: 'Negro', stock: 2 })");
  comprobar("aparecen las galerías por color con el aviso de MI VESTIDOR", await esperar("window.__prueba.estadoVestidor('Azul')?.estado === 'vacio' && window.__prueba.estadoVestidor('Negro')?.estado === 'vacio'"));

  await elegirFoto("Azul", "clemont-rosada.png");
  comprobar("al elegir la foto aparece «Analizando»", await esperar("window.__prueba.estadoVestidor('Azul')?.estado === 'analizando'", 5_000));
  await capturar("1-analizando");
  const azul = await esperarEstadoFinal("Azul");
  comprobar("foto apta → «Lista para MI VESTIDOR»", azul.estado?.estado === "lista" && /Lista para MI VESTIDOR/.test(azul.estado.texto), `${azul.estado?.estado} en ${azul.ms} ms ${azul.estado?.motivos?.join(" | ") ?? ""}`);
  console.log(`        análisis de clemont-rosada.png en el navegador: ${azul.ms} ms`);

  await elegirFoto("Negro", "coach-negro.png");
  const negro = await esperarEstadoFinal("Negro");
  comprobar("foto de manga larga → «No apta» con el motivo", negro.estado?.estado === "no-apta" && negro.estado.motivos.some((m) => /manga larga/i.test(m)), negro.estado?.motivos?.join(" | "));
  console.log(`        análisis de coach-negro.png: ${negro.ms} ms · motivos: ${negro.estado?.motivos?.join(" | ")}`);
  comprobar("la foto de producto se sube igual en ambos colores (galería normal)", (await evaluar("window.__prueba.subidas().map((s) => s.nombre)")).join() === "clemont-rosada.png,coach-negro.png");
  await evaluar("window.__prueba.verEstado('Azul')");
  await capturar("2-lista-y-no-apta");

  comprobar("el Web Worker de preparación se ejecutó", trabajadores.some((t) => t.url.includes("trabajadorPreparacion")), trabajadores.map((t) => t.url).join(", "));
  comprobar("sin respaldo en el hilo principal (el worker no falló)", !consola.some((c) => c.texto.includes("se usa el hilo principal")));
  comprobar("sin excepciones en la página ni en el worker", excepciones.length === 0, excepciones.map((e) => e.texto).join(" | "));

  await evaluar("window.__prueba.clic('Crear producto')");
  comprobar("al guardar: se crea el producto y se registra la prenda", await esperar("window.__prueba.llamadas.some((l) => l.metodo === 'PUT' && l.ruta.startsWith('/api/admin/prendas-virtuales/producto/'))", 30_000));
  const llamadas = await evaluar("window.__prueba.llamadas");
  const post = llamadas.find((l) => l.metodo === "POST" && l.ruta === "/api/admin/productos/completo");
  const puts = llamadas.filter((l) => l.metodo === "PUT");
  comprobar("producto guardado con sus 2 colores", post?.cuerpo?.colores?.join() === "Azul,Negro");
  comprobar("registro solo del color apto (Azul), en el producto creado (501)", puts.length === 1 && puts[0].cuerpo.color === "Azul" && puts[0].ruta.endsWith("/501") && puts[0].autorizada);
  const reg = puts[0]?.cuerpo;
  comprobar("registro con anclajes v1, tipo camiseta, geometría válida y SHA-256", reg?.tipo === "camiseta" && reg.anclajes?.version === 1 && reg.preparacion?.decision === "aprobada" &&
    reg.preparacion.geometria?.valida === true && /^[0-9a-f]{64}$/.test(reg.preparacion.sha256 ?? ""));
  comprobar("textura subida antes del registro y su URL en el registro", /^https:\/\/res\.cloudinary\.com\/tienda-prueba\/.+\.webp$/.test(reg?.texturaUrl ?? ""), reg?.texturaUrl);
  const textura = await evaluar("window.__prueba.analizarTextura(2)");
  comprobar("textura codificada en WebP", textura?.tipo === "image/webp", JSON.stringify(textura));
  comprobar("textura RGBA: transparente fuera de la prenda y opaca en el centro", textura?.alfaEsquina === 0 && textura.alfaCentro === 255 && textura.fraccionTransparente > 0.15 && textura.fraccionOpaca > 0.4,
    `esquina ${textura?.alfaEsquina}, centro ${textura?.alfaCentro}, transparente ${(textura?.fraccionTransparente * 100).toFixed(1)} %, opaca ${(textura?.fraccionOpaca * 100).toFixed(1)} %`);
  comprobar("textura con las dimensiones de los anclajes (≤ 1024 px)", textura?.ancho === reg?.anclajes?.imagen?.ancho && textura.alto === reg.anclajes.imagen.alto && textura.ancho <= 1024, `${textura?.ancho}×${textura?.alto}`);
  console.log(`        textura: ${textura?.ancho}×${textura?.alto}, ${(textura?.bytes / 1024).toFixed(0)} KB WebP`);
  comprobar("toast de éxito con MI VESTIDOR", await esperar("document.body.innerText.includes('Producto creado con éxito') && document.body.innerText.includes('MI VESTIDOR: Azul registrado')", 5_000));
  await capturar("3-guardado");
  const externas = llamadas.filter((l) => !l.ruta.startsWith("/api/"));
  comprobar("ninguna petición fuera del backend simulado", externas.length === 0);

  // ---- Escenario 1b: la prenda recién registrada, en la tienda ----
  console.log("\n--- Escenario 1b: la prenda registrada, vista por el probador de la tienda (WebGL2) ---");
  const tienda = await evaluar("window.__prueba.probarEnTienda()");
  comprobar("catálogo → ficha: DISPONIBLE con la prenda del panel", tienda?.disponible === "disponible" && tienda.origen === "panel" && tienda.prendaId === "panel-31", JSON.stringify(tienda).slice(0, 300));
  comprobar("la prenda pide los anclajes a la ruta pública versionada", tienda?.anclajes === "http://localhost:3000/api/prendas-virtuales/31/anclajes?v=1");
  comprobar("la capa del probador carga anclajes y textura (estado «lista»)", tienda?.estadoFinal?.estado === "lista" && tienda.lienzo, JSON.stringify(tienda?.estadoFinal));
  comprobar("la prenda se dibuja sobre el cuerpo sintético", tienda?.visible === true && tienda.estadisticas?.cuadros > 0, JSON.stringify(tienda?.estadisticas));
  comprobar("la textura se descargó del «CDN» simulado", (await evaluar("window.__prueba.descargasCdn.length")) >= 1);
  await capturar("6-tienda-render");
  await evaluar("document.getElementById('escena-tienda')?.remove()");

  // ---- Escenario 2: edición: estado registrado y quitar ----
  console.log("\n--- Escenario 2: editar el producto ---");
  await dormir(3200); // el toast dura 3 s
  await evaluar("window.__prueba.editarProducto(0)");
  comprobar("al editar se muestra «Lista para MI VESTIDOR» (registrada)", await esperar("window.__prueba.estadoVestidor('Azul')?.estado === 'registrada'", 10_000));
  comprobar("al editar, Negro sin prenda (aviso para subir foto)", (await evaluar("window.__prueba.estadoVestidor('Negro')?.estado")) === "vacio");
  await evaluar("window.__prueba.verEstado('Azul')");
  await capturar("4-edicion-registrada");
  await evaluar("window.__prueba.clic('Quitar de MI VESTIDOR')");
  comprobar("«Quitar de MI VESTIDOR» elimina la prenda (DELETE)", await esperar("window.__prueba.llamadas.some((l) => l.metodo === 'DELETE') && window.__prueba.backend.prendas.length === 0", 5_000));
  comprobar("tras quitar, el color vuelve al aviso inicial", await esperar("window.__prueba.estadoVestidor('Azul')?.estado === 'vacio'", 3_000));
  await evaluar("window.__prueba.clic('Cancelar')").catch(() => {});
  await dormir(300);

  // ---- Escenario 3: el registro falla (migración sin ejecutar) ----
  console.log("\n--- Escenario 3: la base de datos no tiene la tabla (registro falla) ---");
  await evaluar("window.__prueba.backend.modoRegistro = 'sin-tabla'");
  await evaluar("window.__prueba.clic('Registrar producto')");
  await esperar("!!document.querySelector('#campo-nombre')");
  await evaluar("window.__prueba.escribir('#campo-nombre', 'Camiseta Sin Tabla'); window.__prueba.escribir('#campo-categoria', 'Camisetas')");
  await dormir(200);
  await evaluar("window.__prueba.escribirPorEtiqueta('GÉNERO', 'mujer'); window.__prueba.escribirPorEtiqueta('PRECIO DE VENTA (COP)', '45000'); window.__prueba.agregarVariante()");
  await dormir(200);
  await evaluar("window.__prueba.rellenarVariante(0, { talla: 'S', color: 'Negro', stock: 1 })");
  await esperar("window.__prueba.estadoVestidor('Negro')?.estado === 'vacio'");
  await elegirFoto("Negro", "clemont-negra.png");
  const negra = await esperarEstadoFinal("Negro");
  comprobar("Clemont negra (estudio) → «Lista para MI VESTIDOR»", negra.estado?.estado === "lista", `${negra.estado?.estado} ${negra.estado?.motivos?.join(" | ") ?? ""}`);
  const productosAntes = await evaluar("window.__prueba.backend.productos.length");
  await evaluar("window.__prueba.clic('Crear producto')");
  comprobar("aparece un aviso persistente de MI VESTIDOR", await esperar("(window.__prueba.dialogo() || '').includes('MI VESTIDOR')", 30_000));
  const dialogo = await evaluar("window.__prueba.dialogo()");
  comprobar("el aviso dice que el producto se guardó y por qué falló", /se guardó/.test(dialogo) && /no está activado|migración/.test(dialogo), dialogo);
  comprobar("el producto SÍ se guardó", (await evaluar("window.__prueba.backend.productos.length")) === productosAntes + 1);
  await capturar("5-aviso-registro-fallido");
  await evaluar("window.__prueba.clic('Entendido')");
  comprobar("el aviso se cierra", await esperar("window.__prueba.dialogo() === null", 3_000));

  comprobar("sin excepciones durante toda la prueba", excepciones.length === 0, excepciones.map((e) => e.texto).join(" | "));
  const errores = consola.filter((c) => c.tipo === "error");
  if (errores.length) console.log(`        errores de consola: ${errores.map((e) => e.texto.slice(0, 160)).join(" | ")}`);
} finally {
  ws.close();
  chrome.kill();
  await vite.close();
  await dormir(500);
  try { rmSync(temporal, { recursive: true, force: true }); } catch { /* Chrome puede tardar en soltar el perfil */ }
}

if (fallos === 0) {
  console.log("\n=== RESULTADO NAVEGADOR (panel de Productos, servicios simulados): TODO OK ===");
} else {
  console.log(`\n=== RESULTADO NAVEGADOR (panel de Productos, servicios simulados): ${fallos} FALLO(S) ===`);
  process.exitCode = 1;
}
