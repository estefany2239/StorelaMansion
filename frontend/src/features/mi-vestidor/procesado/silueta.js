// Silueta de una prenda en su foto frontal (etapa E2: detección).
//
// Lógica pura: recibe una imagen RGBA con la forma de ImageData
// ({ width, height, data }) —en el navegador, canvas.getImageData; en las
// pruebas, la foto decodificada— y devuelve la máscara de la prenda y los
// problemas de calidad encontrados. No usa red ni almacenamiento.
//
// Fondo admitido:
// - transparente (canal alfa), como las fotos actuales de MI VESTIDOR;
// - liso y opaco (un solo color en todo el borde de la foto).
// Cualquier otro fondo se rechaza: no se intenta adivinar la prenda.

export const GRAVEDAD = Object.freeze({ BLOQUEA: "bloquea", AVISO: "aviso" });

export const CONFIG_SILUETA = Object.freeze({
  ladoMinimo: 300, // px: por debajo la foto no es apta
  anchoRecomendado: 800, // px: por debajo, aviso de resolución
  umbralAlfa: 128, // alfa desde el que un píxel es tela
  alfaFondo: 32, // alfa por debajo del cual el borde es transparente
  fraccionBordeFondo: 0.9, // parte del borde que debe ser fondo
  distanciaColorFondo: 40, // distancia RGB máxima al color del fondo liso
  areaMinima: 0.05, // fracción de la foto que debe ocupar la prenda
  otraPiezaRelevante: 0.05, // pieza secundaria (respecto a la principal) que se avisa
  bordeCortado: 0.01, // fracción del contorno tocando el borde de la foto
});

const problema = (codigo, gravedad, mensaje) => Object.freeze({ codigo, gravedad, mensaje });

/** Comprueba que la entrada tenga la forma de ImageData. Lanza TypeError si no. */
export function validarImagenRGBA(imagen) {
  const ancho = imagen?.width;
  const alto = imagen?.height;
  if (!Number.isInteger(ancho) || !Number.isInteger(alto) || ancho <= 0 || alto <= 0) {
    throw new TypeError("La imagen necesita width y height enteros positivos.");
  }
  if (!imagen.data || imagen.data.length !== ancho * alto * 4) {
    throw new TypeError("Los datos de la imagen deben ser RGBA (width × height × 4 valores).");
  }
}

// Índices de los píxeles del borde de la foto (una vez cada uno).
function indicesBorde(ancho, alto) {
  const indices = [];
  for (let x = 0; x < ancho; x += 1) {
    indices.push(x, (alto - 1) * ancho + x);
  }
  for (let y = 1; y < alto - 1; y += 1) {
    indices.push(y * ancho, y * ancho + ancho - 1);
  }
  return indices;
}

const mediana = (valores) => {
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)];
};

// Decide cómo separar la prenda del fondo mirando el borde de la foto.
function analizarFondo(datos, ancho, alto, cfg) {
  const borde = indicesBorde(ancho, alto);
  let transparentes = 0;
  let opacos = 0;
  for (const i of borde) {
    const alfa = datos[i * 4 + 3];
    if (alfa < cfg.alfaFondo) transparentes += 1;
    else if (alfa >= 224) opacos += 1;
  }
  if (transparentes / borde.length >= cfg.fraccionBordeFondo) return { modo: "alfa" };
  if (opacos / borde.length >= cfg.fraccionBordeFondo) {
    const color = [0, 1, 2].map((c) => mediana(borde.map((i) => datos[i * 4 + c])));
    const cerca = borde.filter((i) => distanciaColor(datos, i, color) <= cfg.distanciaColorFondo).length;
    if (cerca / borde.length >= cfg.fraccionBordeFondo) return { modo: "color", color };
  }
  return { modo: null };
}

function distanciaColor(datos, i, color) {
  const dr = datos[i * 4] - color[0];
  const dg = datos[i * 4 + 1] - color[1];
  const db = datos[i * 4 + 2] - color[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

// Componentes conexas (4 vecinos) de los píxeles con valor 1.
function etiquetarComponentes(mascara, ancho, alto) {
  const etiquetas = new Int32Array(ancho * alto);
  const areas = [0];
  const pila = new Int32Array(ancho * alto);
  for (let inicio = 0; inicio < mascara.length; inicio += 1) {
    if (!mascara[inicio] || etiquetas[inicio]) continue;
    const etiqueta = areas.length;
    let tope = 0;
    let area = 0;
    pila[tope++] = inicio;
    etiquetas[inicio] = etiqueta;
    while (tope) {
      const i = pila[--tope];
      area += 1;
      const x = i % ancho;
      const vecinos = [x > 0 ? i - 1 : -1, x < ancho - 1 ? i + 1 : -1, i >= ancho ? i - ancho : -1, i + ancho < mascara.length ? i + ancho : -1];
      for (const v of vecinos) {
        if (v >= 0 && mascara[v] && !etiquetas[v]) {
          etiquetas[v] = etiqueta;
          pila[tope++] = v;
        }
      }
    }
    areas.push(area);
  }
  return { etiquetas, areas };
}

// Rellena los huecos interiores (fondo no conectado con el borde de la foto).
function rellenarHuecos(mascara, ancho, alto) {
  const exterior = new Uint8Array(ancho * alto);
  const pila = [];
  for (const i of indicesBorde(ancho, alto)) {
    if (!mascara[i] && !exterior[i]) {
      exterior[i] = 1;
      pila.push(i);
    }
  }
  while (pila.length) {
    const i = pila.pop();
    const x = i % ancho;
    const vecinos = [x > 0 ? i - 1 : -1, x < ancho - 1 ? i + 1 : -1, i >= ancho ? i - ancho : -1, i + ancho < mascara.length ? i + ancho : -1];
    for (const v of vecinos) {
      if (v >= 0 && !mascara[v] && !exterior[v]) {
        exterior[v] = 1;
        pila.push(v);
      }
    }
  }
  const relleno = new Uint8Array(ancho * alto);
  for (let i = 0; i < relleno.length; i += 1) relleno[i] = exterior[i] ? 0 : 1;
  return relleno;
}

/**
 * Máscara de la prenda (la pieza más grande, con los huecos rellenos).
 * @returns {{
 *   modo: "alfa" | "color" | null,
 *   mascara: Uint8Array | null,   1 = prenda
 *   ancho, alto,
 *   caja: { x0, y0, x1, y1 } | null,   en píxeles, inclusiva
 *   area: number,                      fracción de la foto
 *   problemas: Array<{ codigo, gravedad, mensaje }>,
 * }}
 */
export function extraerSilueta(imagen, config = CONFIG_SILUETA) {
  validarImagenRGBA(imagen);
  const { width: ancho, height: alto, data: datos } = imagen;
  const problemas = [];
  const vacio = (codigo, mensaje) => ({
    modo: null, mascara: null, ancho, alto, caja: null, area: 0,
    problemas: [...problemas, problema(codigo, GRAVEDAD.BLOQUEA, mensaje)],
  });

  if (Math.min(ancho, alto) < config.ladoMinimo) {
    return vacio("resolucion-insuficiente", `La foto es muy pequeña (${ancho} × ${alto} px). Usa una de al menos ${config.ladoMinimo} px por lado.`);
  }
  if (ancho < config.anchoRecomendado) {
    problemas.push(problema("resolucion-baja", GRAVEDAD.AVISO, `La foto mide ${ancho} px de ancho: en pantallas grandes la prenda se verá borrosa.`));
  }

  const fondo = analizarFondo(datos, ancho, alto, config);
  if (!fondo.modo) {
    return vacio("fondo-no-uniforme", "No se pudo separar la prenda del fondo. Usa una foto con fondo transparente o de un solo color liso.");
  }

  const candidata = new Uint8Array(ancho * alto);
  for (let i = 0; i < candidata.length; i += 1) {
    const opaco = datos[i * 4 + 3] >= config.umbralAlfa;
    candidata[i] = fondo.modo === "alfa" ? (opaco ? 1 : 0) : opaco && distanciaColor(datos, i, fondo.color) > config.distanciaColorFondo ? 1 : 0;
  }

  const { etiquetas, areas } = etiquetarComponentes(candidata, ancho, alto);
  let principal = 0;
  for (let e = 1; e < areas.length; e += 1) if (areas[e] > (areas[principal] ?? 0)) principal = e;
  if (!principal) return vacio("sin-prenda", "No se encontró ninguna prenda en la foto.");
  const areaPrincipal = areas[principal];
  if (areaPrincipal / (ancho * alto) < config.areaMinima) {
    return vacio("prenda-pequena", "La prenda ocupa muy poco de la foto. Encuádrala para que llene la imagen.");
  }
  if (areas.some((a, e) => e !== principal && e > 0 && a >= areaPrincipal * config.otraPiezaRelevante)) {
    problemas.push(problema("varias-piezas", GRAVEDAD.AVISO, "Hay más de un objeto grande en la foto. Se analizó solo el más grande."));
  }

  const soloPrincipal = new Uint8Array(ancho * alto);
  for (let i = 0; i < soloPrincipal.length; i += 1) soloPrincipal[i] = etiquetas[i] === principal ? 1 : 0;
  const mascara = rellenarHuecos(soloPrincipal, ancho, alto);

  let x0 = ancho, y0 = alto, x1 = -1, y1 = -1, area = 0, tocaBorde = 0, contorno = 0;
  for (let y = 0; y < alto; y += 1) {
    for (let x = 0; x < ancho; x += 1) {
      const i = y * ancho + x;
      if (!mascara[i]) continue;
      area += 1;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const enBorde = x === 0 || y === 0 || x === ancho - 1 || y === alto - 1;
      if (enBorde || !mascara[i - 1] || !mascara[i + 1] || !mascara[i - ancho] || !mascara[i + ancho]) {
        contorno += 1;
        if (enBorde) tocaBorde += 1;
      }
    }
  }
  if (tocaBorde / contorno > config.bordeCortado) {
    problemas.push(problema("prenda-cortada", GRAVEDAD.BLOQUEA, "La prenda toca el borde de la foto: parte de ella puede estar cortada. Usa una foto con la prenda completa."));
  }

  return { modo: fondo.modo, mascara, ancho, alto, caja: { x0, y0, x1, y1 }, area: area / (ancho * alto), problemas };
}

/**
 * Tramos verticales de tela en una columna: [[yInicio, yFin], …] (inclusivos).
 * Ignora tramos de menos de `minimo` píxeles (pelusa del recorte).
 */
export function tramosColumna(silueta, x, minimo = 2) {
  const { mascara, ancho, alto } = silueta;
  const tramos = [];
  let inicio = -1;
  for (let y = 0; y <= alto; y += 1) {
    const tela = y < alto && mascara[y * ancho + x];
    if (tela && inicio < 0) inicio = y;
    if (!tela && inicio >= 0) {
      if (y - inicio >= minimo) tramos.push([inicio, y - 1]);
      inicio = -1;
    }
  }
  return tramos;
}

/** Luminancia (0..255) del píxel x, y. */
export const luminancia = (imagen, x, y) => {
  const i = (y * imagen.width + x) * 4;
  return 0.299 * imagen.data[i] + 0.587 * imagen.data[i + 1] + 0.114 * imagen.data[i + 2];
};
