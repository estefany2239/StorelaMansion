// Página de PRUEBA (solo para tests/navegador/vestidor-admin.mjs).
//
// Monta la página REAL de Productos del panel con un backend SIMULADO en el
// propio navegador: window.fetch responde las rutas del panel que usa el
// formulario y rechaza cualquier otra URL externa. Cloudinary se sustituye
// por un módulo simulado (lo inyecta el servidor de prueba): nada sale de la
// máquina. Lo que sí es real: el formulario, AgregadorFotos, el Web Worker de
// preparación, el recorte RGBA, la codificación WebP y los estados.

import { createRoot } from "react-dom/client";
import Productos from "../../src/features/admin/productos/Productos.jsx";
import { adaptarPrendaVirtual } from "../../src/shared/hooks/useCatalogo.js";
import { obtenerPrendaVirtual } from "../../src/features/mi-vestidor/prendas/prendasVirtuales.js";
import { disponibilidadVestidor } from "../../src/features/mi-vestidor/utils/compatibilidad.js";
import { crearCapaCamiseta } from "../../src/features/mi-vestidor/render/capaCamiseta.js";
import { cuadroSintetico, COMPLEXIONES_REFERENCIA, POSES_REFERENCIA } from "../../src/features/admin/prendas-virtuales/automatico/validacionGeometria.js";

const API = "http://localhost:3000";
const llamadas = [];
const descargasCdn = [];
const backend = {
  productos: [],
  prendas: [],
  siguienteProducto: 501,
  siguientePrenda: 31,
  modoRegistro: "ok", // "ok" | "sin-tabla"
};

const responder = (estado, datos) =>
  new Response(JSON.stringify(datos), { status: estado, headers: { "Content-Type": "application/json" } });

const CATALOGOS = {
  categorias: [
    { id: "CAM", nombre: "Camisetas", generos: ["hombre", "mujer"], tipoTalla: "letra" },
    { id: "BUZ", nombre: "Buzos", generos: ["hombre", "mujer"], tipoTalla: "letra" },
  ],
  tallas: [{ nombre: "S", tipo: "letra" }, { nombre: "M", tipo: "letra" }, { nombre: "L", tipo: "letra" }],
  colores: [{ nombre: "Azul", hex: "#2a4b8d" }, { nombre: "Negro", hex: "#111111" }, { nombre: "Rosado", hex: "#f08fb8" }],
};

const fetchOriginal = window.fetch.bind(window);
window.fetch = async (url, opciones = {}) => {
  const u = new URL(String(url), location.href);
  if (u.origin === location.origin) return fetchOriginal(url, opciones);
  const metodo = (opciones.method || "GET").toUpperCase();
  const cuerpo = opciones.body ? JSON.parse(opciones.body) : null;
  // «CDN» simulado: entrega la textura que se «subió» (nunca sale a la red).
  if (u.origin === "https://res.cloudinary.com") {
    descargasCdn.push(u.pathname);
    const nombre = decodeURIComponent(u.pathname.split("/").pop());
    const subida = (window.__subidasCloudinary ?? []).find((s) => s.nombre === nombre);
    return subida ? new Response(subida.blob, { status: 200, headers: { "Content-Type": subida.blob.type } }) : new Response("", { status: 404 });
  }
  llamadas.push({ metodo, ruta: u.pathname, cuerpo, autorizada: Boolean(opciones.headers?.Authorization) });
  if (u.origin !== API) throw new TypeError(`Red bloqueada en la prueba: ${u.origin}`);

  if (metodo === "GET" && u.pathname === "/api/admin/productos") return responder(200, backend.productos);
  if (metodo === "GET" && u.pathname === "/api/admin/productos/catalogos") return responder(200, CATALOGOS);
  if (metodo === "POST" && u.pathname === "/api/admin/productos/completo") {
    const id = backend.siguienteProducto++;
    backend.productos.push({
      id: id * 10, id_producto: id, codigo: `P${id}`, nombre: cuerpo.nombre, categoria: cuerpo.categoria, genero: cuerpo.genero,
      precio: cuerpo.precio, stock: cuerpo.variantes.reduce((t, v) => t + v.stock, 0), estado: "Activo",
      imagen: cuerpo.imagen, imagenes: cuerpo.imagenes, imagenes_por_color: cuerpo.imagenes_por_color,
      variantes: cuerpo.variantes.map((v, i) => ({ id_variante: id * 10 + i, talla: v.talla, color: v.color, stock: v.stock })),
    });
    return responder(201, { id_producto: id, imagen: cuerpo.imagen, imagenes: cuerpo.imagenes, imagenes_por_color: cuerpo.imagenes_por_color, variantes: [] });
  }
  let m = /^\/api\/admin\/productos\/producto\/(\d+)$/.exec(u.pathname);
  if (m && metodo === "GET") {
    const p = backend.productos.find((x) => x.id_producto === Number(m[1]));
    if (!p) return responder(404, { error: "El producto no existe." });
    return responder(200, { ...p, variantes: p.variantes });
  }
  m = /^\/api\/admin\/prendas-virtuales\/producto\/(\d+)$/.exec(u.pathname);
  if (m && metodo === "GET") {
    return responder(200, { tablaDisponible: backend.modoRegistro !== "sin-tabla", prendas: backend.prendas.filter((p) => p.id_producto === Number(m[1])) });
  }
  if (m && metodo === "PUT") {
    if (backend.modoRegistro === "sin-tabla") {
      return responder(503, { error: "MI VESTIDOR todavía no está activado en la base de datos (falta la migración prenda_virtual).", codigo: "tabla-no-disponible" });
    }
    const fila = { id: backend.siguientePrenda++, id_producto: Number(m[1]), color: cuerpo.color, tipo: cuerpo.tipo, textura: cuerpo.texturaUrl, version: 1, informe: { avisos: cuerpo.preparacion.avisos }, anclajes: cuerpo.anclajes };
    backend.prendas.push(fila);
    return responder(201, fila);
  }
  m = /^\/api\/prendas-virtuales\/(\d+)\/anclajes$/.exec(u.pathname);
  if (m && metodo === "GET") {
    const p = backend.prendas.find((x) => x.id === Number(m[1]));
    return p ? responder(200, p.anclajes) : responder(404, { error: "Prenda virtual no encontrada." });
  }
  m = /^\/api\/admin\/prendas-virtuales\/(\d+)$/.exec(u.pathname);
  if (m && metodo === "DELETE") {
    backend.prendas = backend.prendas.filter((p) => p.id !== Number(m[1]));
    return responder(200, { eliminada: true });
  }
  return responder(404, { error: `Ruta no simulada: ${metodo} ${u.pathname}` });
};

localStorage.setItem("token", "token-de-prueba");

// Ayudas para el controlador de la prueba (CDP).
const valorNativo = (elemento, valor) => {
  const proto = elemento instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(elemento, valor);
  elemento.dispatchEvent(new Event(elemento instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
};
const botonConTexto = (texto) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().includes(texto));
const galeria = (color) =>
  [...document.querySelectorAll(".producto-fotos-aggregator")].find((s) => s.querySelector("label")?.textContent === `Color: ${color}`);

window.__prueba = {
  llamadas,
  backend,
  escribir: (selector, valor) => valorNativo(document.querySelector(selector), valor),
  escribirPorEtiqueta: (etiqueta, valor) => {
    const grupo = [...document.querySelectorAll(".producto-form-group")].find((g) => g.querySelector("label")?.textContent.trim() === etiqueta);
    const control = grupo?.querySelector("input, select");
    if (!control) throw new Error(`No hay campo «${etiqueta}»`);
    valorNativo(control, valor);
  },
  editarProducto: (indice = 0) => {
    const botones = [...document.querySelectorAll("button")].filter((b) => b.querySelector("svg.lucide-pencil"));
    if (!botones[indice]) throw new Error("No hay botón de editar");
    botones[indice].click();
  },
  descargasCdn,
  // TIENDA: la prenda registrada, tal como la verá el cliente. Fila del
  // catálogo → adaptarPrendaVirtual → obtenerPrendaVirtual →
  // disponibilidadVestidor → crearCapaCamiseta (anclajes desde la «API»,
  // textura desde el «CDN») → WebGL2, con cuadros corporales sintéticos.
  probarEnTienda: async () => {
    const fila = backend.prendas.at(-1);
    if (!fila) return { error: "No hay prenda registrada." };
    const resumenCatalogo = { id: fila.id, tipo: fila.tipo, textura: fila.textura, version: fila.version };
    const prendaCatalogo = adaptarPrendaVirtual(resumenCatalogo, fila.color);
    const producto = { id_producto: fila.id_producto, name: "Camiseta Prueba Vestidor", categoryId: "camisetas", color: fila.color, prendas_virtuales: [prendaCatalogo] };
    const disponibilidad = disponibilidadVestidor(producto, fila.color);
    const prenda = obtenerPrendaVirtual(producto, fila.color);
    const contenedor = document.createElement("div");
    contenedor.id = "escena-tienda";
    Object.assign(contenedor.style, { position: "fixed", left: "0", top: "0", width: "640px", height: "480px", background: "#6b6f76", zIndex: "99999" });
    document.body.appendChild(contenedor);
    const estados = [];
    const capa = crearCapaCamiseta({ contenedor, prenda, alCambiarEstado: (e) => estados.push(e.estado) });
    await capa.listo;
    let visible = false;
    for (let i = 0; i < 24; i += 1) {
      const t = 1000 + i * 33;
      const { medidas, puntos } = cuadroSintetico(COMPLEXIONES_REFERENCIA[1], POSES_REFERENCIA[0], t);
      capa.torso({ estado: "frontal", valido: true, anguloGiro: 0, metodoGiro: "profundidad", marcaTiempo: t, medidas });
      capa.deteccion({ puntos, puntosMundo: null, marcaTiempo: t, ancho: 640, alto: 480 });
      await new Promise((r) => requestAnimationFrame(r));
      visible = capa.visible;
    }
    return {
      disponible: disponibilidad.estado, prendaId: prenda?.id, origen: prenda?.origen, anclajes: prenda?.anclajes, imagen: prenda?.imagen,
      estados, estadoFinal: capa.estado, visible, estadisticas: capa.estadisticas(), lienzo: Boolean(contenedor.querySelector("canvas")),
    };
  },
  dialogo: () => document.querySelector(".confirm-dialog-card")?.textContent ?? null,
  clic: (texto) => {
    const b = botonConTexto(texto);
    if (!b) throw new Error(`No hay botón «${texto}»`);
    b.click();
  },
  agregarVariante: () => botonConTexto("Agregar variante").click(),
  rellenarVariante: (indice, { talla, color, stock }) => {
    const filas = [...document.querySelectorAll(".producto-talla-row")];
    const fila = filas[indice];
    const [selTalla, selColor] = fila.querySelectorAll("select");
    valorNativo(selTalla, talla);
    valorNativo(selColor, color);
    const stockInput = fila.querySelector('input[type="number"], .producto-talla-stock-control input');
    if (stockInput) valorNativo(stockInput, String(stock));
  },
  marcarEntradaArchivo: (color) => {
    document.querySelectorAll("[data-prueba-archivo]").forEach((e) => e.removeAttribute("data-prueba-archivo"));
    const entrada = galeria(color)?.querySelector('input[type="file"]');
    if (!entrada) return false;
    entrada.setAttribute("data-prueba-archivo", "si");
    return true;
  },
  estadoVestidor: (color) => {
    const g = galeria(color);
    const estado = g?.nextElementSibling?.classList.contains("vestidor-color") ? g.nextElementSibling : null;
    if (!estado) return null;
    return {
      estado: estado.getAttribute("data-estado") || "vacio",
      texto: estado.textContent,
      motivos: [...estado.querySelectorAll(".vestidor-color__motivos li")].map((li) => li.textContent),
    };
  },
  verEstado: (color) => {
    const g = galeria(color);
    g?.nextElementSibling?.scrollIntoView({ block: "center" });
  },
  textoPagina: () => document.body.innerText,
  subidas: () => window.__subidasCloudinary ?? [],
  // Decodifica la textura subida y mide su transparencia.
  analizarTextura: async (indice) => {
    const subida = (window.__subidasCloudinary ?? [])[indice];
    if (!subida) return null;
    const bitmap = await createImageBitmap(subida.blob);
    const lienzo = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = lienzo.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    let transparentes = 0;
    let opacos = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] === 0) transparentes += 1;
      else if (data[i] === 255) opacos += 1;
    }
    const total = bitmap.width * bitmap.height;
    const centro = data[((Math.floor(bitmap.height / 2) * bitmap.width + Math.floor(bitmap.width / 2)) * 4) + 3];
    return {
      tipo: subida.blob.type, bytes: subida.blob.size, ancho: bitmap.width, alto: bitmap.height,
      alfaEsquina: data[3], alfaCentro: centro, fraccionTransparente: transparentes / total, fraccionOpaca: opacos / total,
    };
  },
};

const USUARIO = { nombre: "Prueba", permisos: ["Productos:Consultar", "Productos:Crear", "Productos:Actualizar", "Productos:Eliminar", "Productos:Cambiar estado"] };
createRoot(document.getElementById("raiz")).render(<Productos user={USUARIO} />);
window.__prueba.lista = true;
