// Pruebas de la etapa 4 de MI VESTIDOR: anclajes, malla 2D deformable y
// brazos de la camiseta virtual (lógica pura, sin navegador, cámara ni
// Three.js). Usa los JSON REALES de las camisetas Negra y Rosada Clemont.
// Incluye la superficie 2,5D, las normales y el sombreado (etapa C1).
// Se ejecutan con: node tests/test-malla-camiseta.mjs

import { existsSync, readFileSync } from 'node:fs'
import {
  CONFIG_CAMISETA,
  FORMA_ABDOMEN_INICIAL,
  FORMAS_ABDOMEN,
  obtenerPrendaVirtual,
  PRENDAS_VIRTUALES,
  valorFormaAbdomen,
} from '../src/features/mi-vestidor/utils/configCamiseta.js'
import { ErrorAnclajes, normalizarAnclajes } from '../src/features/mi-vestidor/utils/anclajesCamiseta.js'
import {
  anguloEnMarco,
  crearEmparejador,
  crearSeguidorBrazos,
  MODO_BRAZO,
} from '../src/features/mi-vestidor/utils/brazosCamiseta.js'
import {
  calcularMarcoCuerpo,
  calcularPosiciones,
  construirPerfil,
  construirTopologia,
  crearDeformadorCamiseta,
  envolverPunto,
  limiteSuperiorCaderas,
  mapearPunto,
  perfilAbdomen,
} from '../src/features/mi-vestidor/utils/mallaCamiseta.js'
import { PUNTO } from '../src/features/mi-vestidor/utils/puntosCorporales.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (nombre, actual, esperado) =>
  comprobar(nombre, actual === esperado, `actual=${actual} esperado=${esperado}`)
const cerca = (nombre, actual, esperado, tol = 1e-6) =>
  comprobar(nombre, Math.abs(actual - esperado) <= tol, `actual=${actual} esperado=${esperado}`)
const lanza = (nombre, fn, Tipo = Error) => {
  try {
    fn()
    comprobar(nombre, false, 'no lanzó error')
  } catch (e) {
    comprobar(nombre, e instanceof Tipo, `${e?.name}: ${e?.message}`)
  }
}

const RUTA_JSON = new URL('../public/mi-vestidor/prendas/anclajes-camiseta-negra-clemont.json', import.meta.url)
const JSON_REAL = JSON.parse(readFileSync(RUTA_JSON, 'utf8'))
const copia = () => JSON.parse(JSON.stringify(JSON_REAL))
const RAD = Math.PI / 180

// Dimensiones de una imagen a partir de su cabecera (PNG o WebP).
const dimensionesImagen = (b) => {
  if (b.readUInt32BE(0) === 0x89504e47) return { formato: 'PNG', ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) }
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null
  const tipo = b.toString('ascii', 12, 16)
  if (tipo === 'VP8X') return { formato: 'WebP', ancho: 1 + b.readUIntLE(24, 3), alto: 1 + b.readUIntLE(27, 3) }
  if (tipo === 'VP8L') {
    const v = b.readUInt32LE(21)
    return { formato: 'WebP', ancho: (v & 0x3fff) + 1, alto: ((v >> 14) & 0x3fff) + 1 }
  }
  if (tipo === 'VP8 ') return { formato: 'WebP', ancho: b.readUInt16LE(26) & 0x3fff, alto: b.readUInt16LE(28) & 0x3fff }
  return null
}
const ANCHO = 640
const ALTO = 480

// Cuerpo sintético de proporciones adultas habituales (coordenadas SIN
// espejo: el hombro izquierdo, 11, queda a la derecha de la imagen).
// Hombros 140 px de ancho, caderas 110 px, torso 200 px.
const CUERPO = {
  hombroIzq: { x: 390, y: 140 },
  hombroDer: { x: 250, y: 140 },
  caderaIzq: { x: 375, y: 340 },
  caderaDer: { x: 265, y: 340 },
}

// Transforma los 4 puntos (giro en grados alrededor de un centro, escala,
// desplazamiento) y arma `medidas` con el formato de la etapa 3.
const transformar = (p, { giro = 0, escala = 1, dx = 0, dy = 0, centro = { x: 320, y: 240 } } = {}) => {
  const c = Math.cos(giro * RAD)
  const s = Math.sin(giro * RAD)
  const x = (p.x - centro.x) * escala
  const y = (p.y - centro.y) * escala
  return { x: centro.x + x * c - y * s + dx, y: centro.y + x * s + y * c + dy }
}
const crearMedidas = (opciones = {}, cuerpo = CUERPO) => {
  const n = (p) => {
    const t = transformar(p, opciones)
    return { x: t.x / ANCHO, y: t.y / ALTO }
  }
  return {
    posicion: {
      hombroIzq: n(cuerpo.hombroIzq),
      hombroDer: n(cuerpo.hombroDer),
      caderaIzq: n(cuerpo.caderaIzq),
      caderaDer: n(cuerpo.caderaDer),
    },
    cuadro: { ancho: ANCHO, alto: ALTO },
  }
}

const ANCLAJES = normalizarAnclajes(JSON_REAL, { invertirTexturaU: true })
const TOPO = construirTopologia(ANCLAJES)
const C = CONFIG_CAMISETA
// Densidad de la malla (etapa C1: configurable). Las pruebas se derivan de
// ella: filas de hombros, axilas y bajo, columnas centrales y bordes.
const COLS = C.cuerpo.columnas
const F_HOMBRO = C.cuerpo.filasCuello
const F_AXILA = F_HOMBRO + C.cuerpo.filasHombroAxila
const F_BAJO = F_AXILA + C.cuerpo.filasAxilaFondo
const CENTRO = COLS / 2
// Columnas centrales: ±1/8 del ancho alrededor del centro (zona del logo).
const COLS_CENTRO = Array.from({ length: COLS / 4 + 1 }, (_, k) => CENTRO - COLS / 8 + k)
const MC = C.manga.columnas
const MF = C.manga.filas
const V_CUERPO = (COLS + 1) * (F_BAJO + 1)
const V_MANGA = (MC + 1) * (MF + 1)
// Fila a 2/3 del tramo hombros → axilas (zona alta del logo).
const F_PECHO = F_HOMBRO + (2 * (F_AXILA - F_HOMBRO)) / 3
// Densidad anterior a la etapa C1 (8 columnas, 2 + 3 + 5 filas, mangas 2 × 4).
const CONFIG_DENSIDAD_ANTERIOR = {
  ...C,
  cuerpo: { ...C.cuerpo, columnas: 8, filasCuello: 2, filasHombroAxila: 3, filasAxilaFondo: 5 },
  manga: { ...C.manga, columnas: 2 },
}

console.log('--- Producto piloto ---')
{
  const prenda = obtenerPrendaVirtual({ id_producto: 49 }, 'Negro')
  igual('producto 49 + Negro → camiseta-negra-clemont', prenda?.id, 'camiseta-negra-clemont')
  igual('color con espacios y minúsculas', obtenerPrendaVirtual({ id_producto: 49 }, ' negro ')?.id, 'camiseta-negra-clemont')
  igual('id_producto como texto "49"', obtenerPrendaVirtual({ id_producto: '49' }, 'Negro')?.id, 'camiseta-negra-clemont')
  igual('producto 49 con otro color → null', obtenerPrendaVirtual({ id_producto: 49 }, 'Blanco'), null)
  igual('otro producto negro → null', obtenerPrendaVirtual({ id_producto: 50 }, 'Negro'), null)
  igual('sin color → null', obtenerPrendaVirtual({ id_producto: 49 }, ''), null)
  igual('sin producto → null', obtenerPrendaVirtual(null, 'Negro'), null)
  // id_variante 49 coincide numéricamente: NO debe usarse como producto.
  igual('usa id_producto, no id (variante)', obtenerPrendaVirtual({ id: 49, id_producto: 12 }, 'Negro'), null)
  comprobar('rutas del recurso en public/mi-vestidor/prendas', /mi-vestidor\/prendas\/camiseta-negra-clemont\.webp$/.test(prenda.imagen) && /anclajes-camiseta-negra-clemont\.json$/.test(prenda.anclajes))

  // Variante rosada del MISMO producto 49 (id_variante 215): se distingue
  // de la negra solo por el color.
  const rosada = obtenerPrendaVirtual({ id_producto: 49 }, 'Rosado')
  igual('producto 49 + Rosado → camiseta-rosada-clemont', rosada?.id, 'camiseta-rosada-clemont')
  igual('Rosado con espacios y minúsculas', obtenerPrendaVirtual({ id_producto: 49 }, ' rosado ')?.id, 'camiseta-rosada-clemont')
  igual('otro producto rosado → null', obtenerPrendaVirtual({ id_producto: 28 }, 'Rosado'), null)
  comprobar(
    'rutas de la rosada en public/mi-vestidor/prendas (foto frontal nueva)',
    /mi-vestidor\/prendas\/camiseta-rosada-clemont\.webp$/.test(rosada?.imagen) &&
      /mi-vestidor\/prendas\/camiseta-rosada-clemont-frente\.webp$/.test(rosada?.imagenFrente) &&
      /anclajes-camiseta-rosada-clemont\.json$/.test(rosada?.anclajes),
  )
  comprobar('negra y rosada: mismo producto 49', prenda.idProducto === 49 && rosada?.idProducto === 49)
  comprobar('negra y rosada: identificadores diferentes', rosada?.id !== prenda.id, `${prenda.id} / ${rosada?.id}`)
  comprobar('negra y rosada: imágenes diferentes', rosada?.imagen !== prenda.imagen, `${prenda.imagen} / ${rosada?.imagen}`)
  comprobar('negra y rosada: anclajes diferentes', rosada?.anclajes !== prenda.anclajes, `${prenda.anclajes} / ${rosada?.anclajes}`)
  comprobar('identificadores únicos en PRENDAS_VIRTUALES', new Set(PRENDAS_VIRTUALES.map((p) => p.id)).size === PRENDAS_VIRTUALES.length)
}

console.log('\n--- Anclajes ---')
{
  igual('JSON real: versión 1', JSON_REAL.version, 1)
  igual('dimensiones de la imagen', `${ANCLAJES.imagen.ancho}x${ANCLAJES.imagen.alto}`, '1024x787')
  // Con inversión: «izquierdo» de la imagen = izquierdo de la persona.
  cerca('invertir=true: hombro izq. de la persona = hombroIzquierdo de la imagen', ANCLAJES.izq.hombro.x, 0.1791)
  cerca('invertir=true: manga izq. punta superior', ANCLAJES.izq.manga.puntaSuperior.x, 0.0091)
  const sinInvertir = normalizarAnclajes(JSON_REAL, { invertirTexturaU: false })
  cerca('invertir=false: lados intercambiados', sinInvertir.izq.hombro.x, 0.8209)
  igual('no modifica el JSON recibido', JSON_REAL.cuerpo.hombroIzquierdo.x, 0.1791)

  lanza('versión incorrecta', () => normalizarAnclajes({ ...copia(), version: 2 }), ErrorAnclajes)
  lanza('lados distintos de "imagen"', () => normalizarAnclajes({ ...copia(), lados: 'persona' }), ErrorAnclajes)
  lanza('sin dimensiones de imagen', () => normalizarAnclajes({ ...copia(), imagen: null }), ErrorAnclajes)
  lanza('no es un objeto', () => normalizarAnclajes(null), ErrorAnclajes)
  {
    const j = copia()
    delete j.mangas.derecha
    lanza('falta una manga', () => normalizarAnclajes(j), ErrorAnclajes)
  }
  {
    const j = copia()
    j.cuerpo.axilaIzquierda.x = 1.5
    lanza('punto fuera de 0..1', () => normalizarAnclajes(j), ErrorAnclajes)
  }
  {
    const j = copia()
    j.mangas.izquierda.raizSuperior.x = 0.25
    lanza('raíz de manga que no coincide con el hombro', () => normalizarAnclajes(j), ErrorAnclajes)
  }
  {
    const j = copia()
    j.cuerpo.dobladilloDerecho.y = 0.4
    lanza('orden vertical incorrecto', () => normalizarAnclajes(j), ErrorAnclajes)
  }
  {
    const j = copia()
    const a = j.cuerpo.hombroIzquierdo
    j.cuerpo.hombroIzquierdo = j.cuerpo.hombroDerecho
    j.cuerpo.hombroDerecho = a
    lanza('lados de la imagen invertidos en el JSON', () => normalizarAnclajes(j), ErrorAnclajes)
  }
}

console.log('\n--- Superficie frontal (etapa A) ---')
{
  const f = ANCLAJES.frente
  comprobar('bloque «frente» leído', f !== null)
  igual('frente.recurso', f.recurso, 'camiseta-negra-clemont-frente.webp')
  igual('cuello delantero: 19 puntos', f.cuello.length, 19)
  igual('bajo delantero: 19 puntos', f.bajo.length, 19)
  cerca('vInferior = punto más bajo del bajo delantero', f.vInferior, 0.942)
  comprobar('vInferior por encima del bajo trasero (limiteInferior)', f.vInferior < ANCLAJES.vInferior)
  {
    const j = copia()
    delete j.frente
    igual('sin bloque «frente» → frente null (JSON anteriores siguen siendo válidos)', normalizarAnclajes(j).frente, null)
  }
  const conFrente = (cambio) => {
    const j = copia()
    cambio(j.frente)
    return () => normalizarAnclajes(j)
  }
  lanza('frente sin recurso', conFrente((fr) => delete fr.recurso), ErrorAnclajes)
  lanza('polilínea con menos de 3 puntos', conFrente((fr) => (fr.cuello = fr.cuello.slice(0, 2))), ErrorAnclajes)
  lanza('polilínea con x desordenada', conFrente((fr) => fr.bajo.reverse()), ErrorAnclajes)
  lanza('punto de la polilínea fuera de 0..1', conFrente((fr) => (fr.bajo[3].y = 1.2)), ErrorAnclajes)
  lanza('cuello por debajo de los hombros', conFrente((fr) => (fr.cuello[9].y = 0.3)), ErrorAnclajes)
  lanza('bajo por encima de las axilas', conFrente((fr) => (fr.bajo[9].y = 0.4)), ErrorAnclajes)
  lanza('bajo por debajo de limiteInferior', conFrente((fr) => (fr.bajo[0].y = 0.99)), ErrorAnclajes)
  lanza('bajo que no llega a los dobladillos', conFrente((fr) => fr.bajo.forEach((p) => (p.y = Math.min(p.y, 0.9)))), ErrorAnclajes)

  // Camiseta rosada: su propio corte (foto frontal neutral 1482×1061; bajo
  // delantero curvo, más alto en el centro).
  const jsonRosa = JSON.parse(readFileSync(new URL('../public/mi-vestidor/prendas/anclajes-camiseta-rosada-clemont.json', import.meta.url), 'utf8'))
  const rosa = normalizarAnclajes(jsonRosa)
  const topoRosa = construirTopologia(rosa)
  cerca('rosada: malla termina en su bajo delantero', topoRosa.vFilas[F_BAJO], 0.9161)
  igual(`rosada: misma topología (${TOPO.numVertices} vértices)`, topoRosa.numVertices, TOPO.numVertices)
  comprobar('rosada: UV entre 0 y 1', topoRosa.uvs.every((v) => v >= 0 && v <= 1))

  // La malla cubre todo el contorno frontal: el cuello delantero queda entre
  // el borde superior y la línea de hombros, y el bajo delantero por encima
  // de la última fila.
  for (const [nombre, a, topo] of [['negra', ANCLAJES, TOPO], ['rosada', rosa, topoRosa]]) {
    const ys = (pts) => pts.map((p) => p.y)
    comprobar(`${nombre}: cuello delantero dentro de la malla (bajo la fila 0 y sobre los hombros)`,
      Math.min(...ys(a.frente.cuello)) >= topo.vFilas[0] && Math.max(...ys(a.frente.cuello)) < topo.vFilas[F_HOMBRO])
    comprobar(`${nombre}: bajo delantero dentro de la malla`, Math.max(...ys(a.frente.bajo)) <= topo.vFilas[F_BAJO] + 1e-9)
  }

  // Configuración ↔ JSON ↔ archivos: cada prenda dibuja su imagen frontal.
  for (const prenda of PRENDAS_VIRTUALES) {
    const json = JSON.parse(readFileSync(new URL(`../public${prenda.anclajes}`, import.meta.url), 'utf8'))
    comprobar(`${prenda.id}: imagenFrente = frente.recurso del JSON`, prenda.imagenFrente?.endsWith(`/${json.frente?.recurso}`), prenda.imagenFrente)
    comprobar(`${prenda.id}: imagen original = recurso del JSON`, prenda.imagen.endsWith(`/${json.recurso}`))
    comprobar(`${prenda.id}: imagen frontal distinta de la original`, prenda.imagenFrente !== prenda.imagen)
    comprobar(`${prenda.id}: la imagen frontal existe`, existsSync(new URL(`../public${prenda.imagenFrente}`, import.meta.url)))
    comprobar(`${prenda.id}: la imagen original existe`, existsSync(new URL(`../public${prenda.imagen}`, import.meta.url)))
    // Imágenes y anclajes alineados: ambas imágenes miden lo que dice el JSON
    // (el renderizador rechaza una proporción distinta).
    for (const [tipo, ruta] of [['original', prenda.imagen], ['frontal', prenda.imagenFrente]]) {
      const dim = dimensionesImagen(readFileSync(new URL(`../public${ruta}`, import.meta.url)))
      igual(`${prenda.id}: imagen ${tipo} ${dim?.formato} = ${json.imagen.ancho}×${json.imagen.alto} del JSON`, dim && `${dim.ancho}×${dim.alto}`, `${json.imagen.ancho}×${json.imagen.alto}`)
    }
  }
}

console.log('\n--- Topología ---')
{
  igual(`${V_CUERPO + 2 * V_MANGA} vértices (${V_CUERPO} cuerpo + ${V_MANGA} + ${V_MANGA})`, TOPO.numVertices, V_CUERPO + 2 * V_MANGA)
  igual('triángulos: 2 por celda', TOPO.numTriangulos, 2 * (COLS * F_BAJO + 2 * MC * MF))
  igual(`cuerpo: ${V_CUERPO} vértices`, TOPO.regiones.cuerpo.cantidad, V_CUERPO)
  igual(`manga: ${V_MANGA} vértices`, TOPO.regiones.mangaIzq.cantidad, V_MANGA)
  igual('densidad por defecto (C1): cuerpo 16 columnas × 17 filas', `${COLS}×${F_BAJO}`, '16×17')
  {
    // La densidad es configurable: con la anterior se obtiene la malla de antes.
    const anterior = construirTopologia(ANCLAJES, CONFIG_DENSIDAD_ANTERIOR)
    igual('densidad anterior → 129 vértices', anterior.numVertices, 129)
    igual('densidad anterior → 192 triángulos', anterior.numTriangulos, 192)
  }
  comprobar('índices dentro de rango', TOPO.indices.every((i) => i < TOPO.numVertices))
  let degenerados = 0
  let mezclados = 0
  const region = (i) => (i < V_CUERPO ? 0 : i < V_CUERPO + V_MANGA ? 1 : 2)
  for (let t = 0; t < TOPO.indices.length; t += 3) {
    const [a, b, c] = TOPO.indices.slice(t, t + 3)
    if (a === b || b === c || a === c) degenerados += 1
    if (region(a) !== region(b) || region(b) !== region(c)) mezclados += 1
  }
  igual('sin triángulos degenerados', degenerados, 0)
  igual('las tres regiones no comparten triángulos', mezclados, 0)
  comprobar('UV entre 0 y 1', TOPO.uvs.every((v) => v >= 0 && v <= 1))
  cerca('fila 0 = borde superior del cuello', TOPO.vFilas[0], 0.029)
  cerca('fila de hombros = línea de hombros', TOPO.vFilas[F_HOMBRO], 0.2063)
  cerca('fila de axilas = línea de axilas', TOPO.vFilas[F_AXILA], 0.5089)
  // Etapa A: la malla termina en el bajo DELANTERO (punto más bajo de
  // frente.bajo), no en el bajo trasero (limiteInferior 0.972).
  cerca('última fila = punto más bajo del bajo delantero', TOPO.vFilas[F_BAJO], 0.942)
  {
    const j = copia()
    delete j.frente
    cerca('sin bloque «frente»: última fila = limiteInferior (compatibilidad)', construirTopologia(normalizarAnclajes(j)).vFilas[F_BAJO], 0.972)
  }
  // Fila de hombros: columna 0 = lado derecho de la persona.
  cerca('hombro der. (col 0) = u 0.8209', TOPO.uvs[2 * (F_HOMBRO * (COLS + 1) + 0)], 0.8209, 1e-6)
  cerca('hombro izq. (última col.) = u 0.1791', TOPO.uvs[2 * (F_HOMBRO * (COLS + 1) + COLS)], 0.1791, 1e-6)
  cerca('axila izq. (fila de axilas, última col.) = u 0.2172', TOPO.uvs[2 * (F_AXILA * (COLS + 1) + COLS)], 0.2172, 1e-6)
  // Punta de la manga izquierda: última fila, primera columna.
  const nPunta = TOPO.regiones.mangaIzq.inicio + MF * (MC + 1)
  cerca('punta superior de la manga izq. (u)', TOPO.uvs[2 * nPunta], 0.0091, 1e-6)
  cerca('punta superior de la manga izq. (v)', TOPO.uvs[2 * nPunta + 1], 0.5089, 1e-6)
}

// Posiciones de un cuerpo (sin límite de cambio entre cuadros).
const posicionesDe = (medidas, brazos = null) => {
  const marco = calcularMarcoCuerpo(medidas, TOPO)
  const salida = new Float32Array(TOPO.numVertices * 3)
  const ok = calcularPosiciones(TOPO, marco, marco.escalas, brazos, C, salida)
  return { marco, salida, ok }
}
const punto = (salida, n) => ({ x: salida[3 * n], y: salida[3 * n + 1] })
const indiceCuerpo = (fila, col) => fila * (COLS + 1) + col
const limitar01 = (t) => Math.min(1, Math.max(0, t))

console.log('\n--- Deformación del torso ---')
{
  const { marco, salida, ok } = posicionesDe(crearMedidas())
  comprobar('posiciones finitas', ok)
  // Costuras de los hombros: el centro de la articulación + 15 % del ancho.
  const hi = punto(salida, indiceCuerpo(F_HOMBRO, COLS))
  const hd = punto(salida, indiceCuerpo(F_HOMBRO, 0))
  cerca('costura hombro izq. x = 390 + 0,15·140', hi.x, 411, 1e-3)
  // La esquina del hombro sube elevacionHombro × ancho de hombros (0,08 · 140).
  cerca('costura hombro izq. y = 140 − 0,08·140 (elevación del hombro)', hi.y, 140 - 0.08 * 140, 1e-3)
  cerca('costura hombro der. y (misma elevación)', hd.y, 140 - 0.08 * 140, 1e-3)
  cerca('costura hombro der. x = 250 − 0,15·140', hd.x, 229, 1e-3)
  // Crop top: el dobladillo queda en el 78 % del tramo hombros → caderas.
  const ratio = marco.escalas.kV / marco.escalas.kH
  comprobar('proporción vertical/horizontal sin recortar en este cuerpo', ratio > 1 / 1.2 && ratio < 1.2, `kV/kH=${ratio.toFixed(3)}`)
  const bajo = mapearPunto(TOPO.textura.uCentro, TOPO.textura.vDobladillo, marco, marco.escalas, TOPO, C, { x: 0, y: 0 })
  cerca('dobladillo en la cintura: y = 140 + 0,78·200', bajo.y, 296, 1e-3)
  comprobar('el dobladillo queda por encima de las caderas', bajo.y < 340)
  // Espejo (D3): u y x de cámara van en sentidos opuestos; con el espejo CSS
  // quedan en el mismo sentido y el logo se lee.
  const izq = punto(salida, indiceCuerpo(F_PECHO, COLS - COLS / 8))
  const der = punto(salida, indiceCuerpo(F_PECHO, COLS / 8))
  comprobar('u creciente → x de cámara decreciente (logo legible tras el espejo)', TOPO.uvs[2 * indiceCuerpo(F_PECHO, COLS / 8)] > TOPO.uvs[2 * indiceCuerpo(F_PECHO, COLS - COLS / 8)] && der.x < izq.x)
  // El cuello alto sube por encima de la línea de hombros.
  comprobar('el borde del cuello queda por encima de los hombros', punto(salida, indiceCuerpo(0, CENTRO)).y < 140)
}
{
  // Inclinar solo las caderas no mueve la fila de hombros.
  const base = posicionesDe(crearMedidas()).salida
  const caderasInclinadas = posicionesDe(
    crearMedidas({}, { ...CUERPO, caderaIzq: { x: 375, y: 355 }, caderaDer: { x: 265, y: 325 } }),
  )
  let maxDif = 0
  for (let col = 0; col <= COLS; col += 1) {
    const a = punto(base, indiceCuerpo(F_HOMBRO, col))
    const b = punto(caderasInclinadas.salida, indiceCuerpo(F_HOMBRO, col))
    maxDif = Math.max(maxDif, Math.hypot(a.x - b.x, a.y - b.y))
  }
  comprobar('inclinar caderas no mueve la fila de hombros', maxDif < 1.5, `máx ${maxDif.toFixed(3)} px`)
  const filaBaja = (s) => punto(s, indiceCuerpo(F_BAJO, 0)).y - punto(s, indiceCuerpo(F_BAJO, COLS)).y
  comprobar('…pero sí inclina la parte baja', Math.abs(filaBaja(caderasInclinadas.salida) - filaBaja(base)) > 3)
}
{
  // Cuerpo girado 10° en el plano de la imagen: la fila de hombros también.
  const { salida } = posicionesDe(crearMedidas({ giro: 10 }))
  const a = punto(salida, indiceCuerpo(F_HOMBRO, 0))
  const b = punto(salida, indiceCuerpo(F_HOMBRO, COLS))
  cerca('inclinación de 10° → fila de hombros a 10°', Math.atan2(b.y - a.y, b.x - a.x) / RAD, 10, 1e-3)
}
{
  // Acercarse al doble: todo el cuerpo escala ×2 alrededor del mismo centro.
  const centro = { x: 320, y: 240 }
  const base = posicionesDe(crearMedidas({ centro })).salida
  const doble = posicionesDe(crearMedidas({ escala: 2, centro })).salida
  let maxErr = 0
  for (let n = 0; n < V_CUERPO; n += 1) {
    const a = punto(base, n)
    const b = punto(doble, n)
    maxErr = Math.max(maxErr, Math.hypot(centro.x + (a.x - centro.x) * 2 - b.x, centro.y + (a.y - centro.y) * 2 - b.y))
  }
  comprobar('escala ×2 → malla ×2', maxErr < 1e-2, `error máx ${maxErr.toFixed(4)} px`)
  const movido = posicionesDe(crearMedidas({ dx: 37, dy: -12 })).salida
  const a = punto(base, indiceCuerpo(F_AXILA, CENTRO - 1))
  const b = punto(movido, indiceCuerpo(F_AXILA, CENTRO - 1))
  comprobar('desplazar el cuerpo desplaza la malla', Math.abs(b.x - a.x - 37) < 1e-3 && Math.abs(b.y - a.y + 12) < 1e-3)
}
{
  // Proporciones extremas (etapa 2, paso 1): límites asimétricos. El largo
  // sigue al torso aunque los hombros sean anchos; solo se frena una
  // compresión mayor que 1/anisotropiaMin o un estiramiento mayor que
  // anisotropiaMax (1,2, sin cambios).
  const kVLibre = (marco) => (C.cuerpo.largoPrenda * marco.largoTorso) / TOPO.textura.largoHombroDobladillo
  igual('anisotropiaMin configurada (1,6)', C.cuerpo.anisotropiaMin, 1.6)
  igual('anisotropiaMax sin cambios (1,2)', C.cuerpo.anisotropiaMax, 1.2)
  // Hombros anchos (hombros = torso = 200 px): antes se recortaba a 1/1,2 y
  // la prenda se alargaba; ahora el largo depende solo del torso.
  const ancho = crearMedidas({}, {
    hombroIzq: { x: 420, y: 140 }, hombroDer: { x: 220, y: 140 },
    caderaIzq: { x: 400, y: 340 }, caderaDer: { x: 240, y: 340 },
  })
  const m = calcularMarcoCuerpo(ancho, TOPO)
  cerca('hombros anchos: el largo sigue al torso (sin límite)', m.escalas.kV, kVLibre(m), 1e-12)
  comprobar('hombros anchos: proporción dentro de 1/1,6 … 1,2', m.escalas.kV / m.escalas.kH > 1 / 1.6 && m.escalas.kV / m.escalas.kH < 1.2,
    `kV/kH=${(m.escalas.kV / m.escalas.kH).toFixed(4)}`)
  // Compresión extrema (torso de 100 px con hombros de 200 px).
  const aplastado = calcularMarcoCuerpo(crearMedidas({}, {
    hombroIzq: { x: 420, y: 140 }, hombroDer: { x: 220, y: 140 },
    caderaIzq: { x: 400, y: 240 }, caderaDer: { x: 240, y: 240 },
  }), TOPO)
  cerca('compresión extrema limitada a 1/1,6', aplastado.escalas.kV / aplastado.escalas.kH, 1 / 1.6, 1e-9)
  // Estiramiento extremo (hombros de 60 px, torso de 200 px): límite superior intacto.
  const estrecho = calcularMarcoCuerpo(crearMedidas({}, {
    hombroIzq: { x: 350, y: 140 }, hombroDer: { x: 290, y: 140 },
    caderaIzq: { x: 345, y: 340 }, caderaDer: { x: 295, y: 340 },
  }), TOPO)
  cerca('estiramiento extremo sigue limitado a 1,2', estrecho.escalas.kV / estrecho.escalas.kH, 1.2, 1e-9)
  // Sin anisotropiaMin (configuraciones antiguas): comportamiento anterior.
  const sinMin = { ...C, cuerpo: { ...C.cuerpo, anisotropiaMin: undefined } }
  cerca('sin anisotropiaMin → límite simétrico 1/1,2 anterior', calcularMarcoCuerpo(ancho, TOPO, sinMin).escalas.kV / m.escalas.kH, 1 / 1.2, 1e-9)
  igual('medidas sin cuadro → marco null', calcularMarcoCuerpo({ posicion: crearMedidas().posicion }, TOPO), null)
  const conNaN = crearMedidas()
  conNaN.posicion.hombroIzq = { x: Number.NaN, y: 0.3 }
  igual('medidas con NaN → marco null', calcularMarcoCuerpo(conNaN, TOPO), null)
  const sinAncho = crearMedidas({}, { ...CUERPO, hombroDer: CUERPO.hombroIzq })
  igual('hombros superpuestos → marco null', calcularMarcoCuerpo(sinAncho, TOPO), null)
}

{
  // Caderas anchas (etapa 2, paso 2): límite superior progresivo 15 % → 40 %
  // desde r = 1,10; inferior intacto; amplitud extra solo bajo las axilas.
  const cc = C.cuerpo
  igual('limiteCaderas sin cambios (15 %)', cc.limiteCaderas, 0.15)
  igual('limiteCaderasAmplias 40 %', cc.limiteCaderasAmplias, 0.4)
  igual('umbralCaderasAmplias 1,10', cc.umbralCaderasAmplias, 1.1)
  igual('relacionCaderasPlena 1,50', cc.relacionCaderasPlena, 1.5)
  cerca('r 1,00 → límite 15 %', limiteSuperiorCaderas(1.0, cc), 0.15, 1e-12)
  cerca('r 1,10 → límite 15 % (umbral)', limiteSuperiorCaderas(1.1, cc), 0.15, 1e-12)
  cerca('r 1,30 → límite 27,5 % (progresivo)', limiteSuperiorCaderas(1.3, cc), 0.275, 1e-12)
  cerca('r 1,50 → límite 40 %', limiteSuperiorCaderas(1.5, cc), 0.4, 1e-12)
  cerca('r 3,00 → límite 40 % (tope)', limiteSuperiorCaderas(3, cc), 0.4, 1e-12)
  cerca('r NaN → límite base', limiteSuperiorCaderas(Number.NaN, cc), 0.15, 1e-12)
  const rs = Array.from({ length: 61 }, (_, i) => 0.9 + i * 0.01)
  comprobar('límite creciente con r', rs.every((r, i) => i === 0 || limiteSuperiorCaderas(r, cc) >= limiteSuperiorCaderas(rs[i - 1], cc)))
  const sinAmplias = { ...C, cuerpo: { ...cc, limiteCaderasAmplias: undefined } }
  cerca('sin limiteCaderasAmplias → límite base (anterior)', limiteSuperiorCaderas(1.4, sinAmplias.cuerpo), 0.15, 1e-12)

  const caderas = (semiancho) => ({ ...CUERPO, caderaIzq: { x: 320 + semiancho, y: 340 }, caderaDer: { x: 320 - semiancho, y: 340 } })
  const relacion = (m) => (m.anchoCaderas * cc.anchoCadera) / TOPO.textura.anchoDobladillo / m.escalas.kH

  // Cuerpo habitual y caderas estrechas: nada cambia.
  for (const [nombre, medidas] of [['cuerpo habitual', crearMedidas()], ['caderas estrechas', crearMedidas({}, caderas(40))]]) {
    const m = calcularMarcoCuerpo(medidas, TOPO)
    igual(`${nombre}: kCadAmplio = kCad`, m.escalas.kCadAmplio, m.escalas.kCad)
    const a = new Float32Array(TOPO.numVertices * 3)
    const b = new Float32Array(TOPO.numVertices * 3)
    calcularPosiciones(TOPO, m, m.escalas, null, C, a)
    calcularPosiciones(TOPO, calcularMarcoCuerpo(medidas, TOPO, sinAmplias), calcularMarcoCuerpo(medidas, TOPO, sinAmplias).escalas, null, sinAmplias, b)
    comprobar(`${nombre}: malla idéntica a la anterior`, a.every((v, i) => v === b[i]))
  }
  const estrechas = calcularMarcoCuerpo(crearMedidas({}, caderas(40)), TOPO)
  cerca('caderas estrechas: límite inferior intacto (−15 %)', estrechas.escalas.kCadAmplio / estrechas.escalas.kH, 0.85, 1e-9)

  // Caderas anchas (148 px con hombros de 140 px: r ≈ 1,31).
  const medidasAnchas = crearMedidas({}, caderas(74))
  const m = calcularMarcoCuerpo(medidasAnchas, TOPO)
  const r = relacion(m)
  comprobar('caderas anchas: r entre 1,10 y 1,50', r > 1.1 && r < 1.5, `r=${r.toFixed(3)}`)
  cerca('caderas anchas: kCad con el límite base (+15 %)', m.escalas.kCad / m.escalas.kH, 1.15, 1e-9)
  cerca('caderas anchas: kCadAmplio con el límite progresivo', m.escalas.kCadAmplio / m.escalas.kH, Math.min(r, 1 + limiteSuperiorCaderas(r, cc)), 1e-9)
  const extremas = calcularMarcoCuerpo(crearMedidas({}, caderas(140)), TOPO)
  cerca('caderas extremas: tope del 40 %', extremas.escalas.kCadAmplio / extremas.escalas.kH, 1.4, 1e-9)

  const nueva = new Float32Array(TOPO.numVertices * 3)
  const vieja = new Float32Array(TOPO.numVertices * 3)
  calcularPosiciones(TOPO, m, m.escalas, null, C, nueva)
  const mv = calcularMarcoCuerpo(medidasAnchas, TOPO, sinAmplias)
  calcularPosiciones(TOPO, mv, mv.escalas, null, sinAmplias, vieja)
  const difFila = (f) => Math.max(...Array.from({ length: COLS + 1 }, (_, c) => {
    const n = indiceCuerpo(f, c)
    return Math.hypot(nueva[3 * n] - vieja[3 * n], nueva[3 * n + 1] - vieja[3 * n + 1])
  }))
  comprobar('caderas anchas: escote, hombros, pecho y axilas sin cambios',
    Array.from({ length: F_AXILA + 1 }, (_, f) => difFila(f)).every((d) => d === 0))
  let difMangas = 0
  for (let n = V_CUERPO; n < TOPO.numVertices; n += 1) {
    difMangas = Math.max(difMangas, Math.hypot(nueva[3 * n] - vieja[3 * n], nueva[3 * n + 1] - vieja[3 * n + 1]))
  }
  comprobar('caderas anchas: mangas sin cambios', difMangas === 0, `${difMangas.toFixed(4)} px`)
  const anchoFila = (P, f) => {
    const a = 3 * indiceCuerpo(f, 0)
    const b = 3 * indiceCuerpo(f, COLS)
    return Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1])
  }
  const ganancia = Array.from({ length: F_BAJO - F_AXILA + 1 }, (_, i) => anchoFila(nueva, F_AXILA + i) - anchoFila(vieja, F_AXILA + i))
  comprobar('caderas anchas: el ensanche crece hacia el dobladillo', ganancia.every((g, i) => i === 0 || g >= ganancia[i - 1] - 1e-9))
  const extraEsperado = (m.escalas.kCadAmplio - m.escalas.kCad) * cc.influenciaCaderas
  const anchoBajoTex = Math.abs(TOPO.uvs[2 * indiceCuerpo(F_BAJO, COLS)] - TOPO.uvs[2 * indiceCuerpo(F_BAJO, 0)]) * TOPO.textura.ancho
  comprobar('caderas anchas: el dobladillo es más ancho', ganancia.at(-1) > 0.5 * extraEsperado * anchoBajoTex,
    `+${ganancia.at(-1).toFixed(2)} px`)

  // Camiseta rosada: mismo comportamiento con su propio corte.
  const topoR = construirTopologia(normalizarAnclajes(JSON.parse(readFileSync(new URL('../public/mi-vestidor/prendas/anclajes-camiseta-rosada-clemont.json', import.meta.url), 'utf8')), { invertirTexturaU: true }))
  const mr = calcularMarcoCuerpo(medidasAnchas, topoR)
  const mrv = calcularMarcoCuerpo(medidasAnchas, topoR, sinAmplias)
  const pr = new Float32Array(topoR.numVertices * 3)
  const prv = new Float32Array(topoR.numVertices * 3)
  calcularPosiciones(topoR, mr, mr.escalas, null, C, pr)
  calcularPosiciones(topoR, mrv, mrv.escalas, null, sinAmplias, prv)
  comprobar('rosada: hasta las axilas sin cambios', pr.slice(0, 3 * (F_AXILA + 1) * (COLS + 1)).every((v, i) => v === prv[i]))
  comprobar('rosada: el dobladillo es más ancho', anchoFila(pr, F_BAJO) > anchoFila(prv, F_BAJO) + 1)

  // Deformador (con límite de cambio entre cuadros): kCadAmplio también se limita.
  const d = crearDeformadorCamiseta(ANCLAJES)
  comprobar('deformador: caderas habituales → anchas sin errores',
    d.actualizar(d.marco(crearMedidas()), null) && d.actualizar(d.marco(medidasAnchas), null) && d.posiciones.every(Number.isFinite))
}

{
  // Forma del abdomen (etapa 2, paso 3): elegida por la persona, 0 … 1.
  igual('tres formas: recta, ligeramente curva, curva', FORMAS_ABDOMEN.map((f) => f.etiqueta).join(' / '), 'Recta / Ligeramente curva / Curva')
  igual('valores 0 / 0,5 / 1', FORMAS_ABDOMEN.map((f) => f.valor).join(' '), '0 0.5 1')
  igual('opción inicial: recta', FORMA_ABDOMEN_INICIAL, 'recta')
  igual('valor de la opción inicial = 0', valorFormaAbdomen(FORMA_ABDOMEN_INICIAL), 0)
  igual('forma desconocida → 0 (recta)', valorFormaAbdomen('otra'), 0)
  const ca = C.abdomen
  igual('perfil nulo en las axilas', perfilAbdomen(0, ca), 0)
  igual('perfil nulo hasta «inicio»', perfilAbdomen(ca.inicio, ca), 0)
  igual('perfil máximo en «pico»', perfilAbdomen(ca.pico, ca), 1)
  cerca('perfil en el dobladillo = restoBajo', perfilAbdomen(1, ca), ca.restoBajo, 1e-12)
  const muestras = Array.from({ length: 101 }, (_, i) => perfilAbdomen(i / 100, ca))
  comprobar('perfil continuo (sin saltos > 0,05 entre muestras)', muestras.every((p, i) => i === 0 || Math.abs(p - muestras[i - 1]) < 0.05))

  // Posiciones con una forma dada (sin límite entre cuadros).
  const conAbdomen = (topo, medidas, abdomen, config = C) => {
    const marco = calcularMarcoCuerpo(medidas, topo, config)
    const salida = new Float32Array(topo.numVertices * 3)
    const ok = calcularPosiciones(topo, marco, { ...marco.escalas, abdomen }, null, config, salida)
    return { salida, ok, marco }
  }
  const anchoFila = (P, f) => {
    const a = 3 * indiceCuerpo(f, 0)
    const b = 3 * indiceCuerpo(f, COLS)
    return Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1])
  }
  const topoRosa = construirTopologia(normalizarAnclajes(JSON.parse(readFileSync(new URL('../public/mi-vestidor/prendas/anclajes-camiseta-rosada-clemont.json', import.meta.url), 'utf8')), { invertirTexturaU: true }))
  const caderasAnchas = crearMedidas({}, { ...CUERPO, caderaIzq: { x: 394, y: 340 }, caderaDer: { x: 246, y: 340 } })
  const hombrosAnchos = crearMedidas({}, { ...CUERPO, hombroIzq: { x: 420, y: 140 }, hombroDer: { x: 220, y: 140 } })
  const finCuerpo = 3 * V_CUERPO

  for (const [prenda, topo] of [['negra', TOPO], ['rosada', topoRosa]]) {
    for (const [cuerpo, medidas] of [['habitual', crearMedidas()], ['caderas anchas', caderasAnchas], ['hombros anchos', hombrosAnchos]]) {
      const sinValor = conAbdomen(topo, medidas, undefined).salida
      const recta = conAbdomen(topo, medidas, 0).salida
      comprobar(`${prenda} · ${cuerpo} · recta = comportamiento anterior (idéntico)`, recta.every((v, i) => v === sinValor[i]))
      for (const [forma, valor] of [['ligeramente curva', 0.5], ['curva', 1]]) {
        const { salida: p, ok } = conAbdomen(topo, medidas, valor)
        const nombre = `${prenda} · ${cuerpo} · ${forma}`
        comprobar(`${nombre}: posiciones finitas`, ok)
        comprobar(`${nombre}: escote, hombros, pecho/logo y axilas sin cambios`,
          p.slice(0, 3 * (F_AXILA + 1) * (COLS + 1)).every((v, i) => v === recta[i]))
        comprobar(`${nombre}: mangas sin cambios`, p.slice(finCuerpo).every((v, i) => v === recta[finCuerpo + i]))
        const ganancia = Array.from({ length: F_BAJO - F_AXILA + 1 }, (_, i) => anchoFila(p, F_AXILA + i) / anchoFila(recta, F_AXILA + i))
        const maxima = Math.max(...ganancia)
        // El extra es valor · ensancheMax · kH; la fila más estrecha posible
        // mide (1 − limiteCaderas · influenciaCaderas) · kH, de ahí el máximo relativo.
        const maxRelativo = 1 + (valor * ca.ensancheMax) / (1 - C.cuerpo.limiteCaderas * C.cuerpo.influenciaCaderas)
        comprobar(`${nombre}: ensancha bajo las axilas (máx. ≤ ×${maxRelativo.toFixed(3)})`,
          maxima > 1 + 0.03 * valor && maxima <= maxRelativo + 1e-6, `máx ×${maxima.toFixed(3)}`)
        comprobar(`${nombre}: redondeado, no falda (el bajo crece menos que el abdomen)`, ganancia.at(-1) < maxima - 1e-3,
          `bajo ×${ganancia.at(-1).toFixed(3)}`)
        let pliegues = 0
        for (let f = 0; f <= F_BAJO; f += 1) {
          for (let c = 0; c < COLS; c += 1) {
            const a = punto(p, indiceCuerpo(f, c))
            const b = punto(p, indiceCuerpo(f, c + 1))
            if (Math.abs(b.x - a.x) < 1e-6 && Math.abs(b.y - a.y) < 1e-6) pliegues += 1
            if (f < F_BAJO && punto(p, indiceCuerpo(f + 1, c)).y <= a.y) pliegues += 1
          }
        }
        igual(`${nombre}: sin pliegues ni filas cruzadas`, pliegues, 0)
        const centro = (P) => punto(P, indiceCuerpo(F_BAJO, CENTRO)).y
        const costura = (P) => punto(P, indiceCuerpo(F_BAJO, 0)).y
        comprobar(`${nombre}: el centro del bajo sube un poco; las costuras no`,
          centro(p) < centro(recta) && centro(recta) - centro(p) < 0.04 * (centro(recta) - punto(recta, indiceCuerpo(F_HOMBRO, CENTRO)).y) &&
            Math.abs(costura(p) - costura(recta)) < 1e-3,
          `sube ${(centro(recta) - centro(p)).toFixed(2)} px`)
      }
    }
  }
  // Las correcciones anteriores siguen activas con la forma curva.
  const mAnchos = conAbdomen(TOPO, hombrosAnchos, 1).marco
  cerca('hombros anchos + curva: el largo sigue al torso (paso 1)', mAnchos.escalas.kV, (C.cuerpo.largoPrenda * mAnchos.largoTorso) / TOPO.textura.largoHombroDobladillo, 1e-12)
  const mCad = conAbdomen(TOPO, caderasAnchas, 1).marco
  comprobar('caderas anchas + curva: límite progresivo de caderas activo (paso 2)', mCad.escalas.kCadAmplio > mCad.escalas.kCad)

  // Tope del ensanche total (caderas + abdomen ≤ (1 + ensancheTotalMax) · kH).
  // Caderas extremas: kCadAmplio = 1,4 · kH → solo caderas, el bajo usa
  // 1,2 · kH; con curva sumaría 1,26 · kH y el tope lo deja en 1,25 · kH.
  const sinTope = { ...C, abdomen: { ...ca, ensancheTotalMax: undefined } }
  const extremas = crearMedidas({}, { ...CUERPO, caderaIzq: { x: 460, y: 340 }, caderaDer: { x: 180, y: 340 } })
  const mExt = conAbdomen(TOPO, extremas, 1).marco
  cerca('caderas extremas: kCadAmplio en el 40 % (paso 2)', mExt.escalas.kCadAmplio / mExt.escalas.kH, 1.4, 1e-9)
  const soloCaderas = conAbdomen(TOPO, extremas, 0).salida
  const conTope = conAbdomen(TOPO, extremas, 1).salida
  const libre = conAbdomen(TOPO, extremas, 1, sinTope).salida
  const filasBajas = Array.from({ length: F_BAJO - F_AXILA + 1 }, (_, i) => F_AXILA + i)
  cerca('caderas extremas + curva: bajo limitado a 1,25 / 1,20 del de solo caderas',
    anchoFila(conTope, F_BAJO) / anchoFila(soloCaderas, F_BAJO), (1 + ca.ensancheTotalMax) / 1.2, 1e-6)
  comprobar('sin el tope el bajo sería más ancho', anchoFila(libre, F_BAJO) > anchoFila(conTope, F_BAJO) + 1)
  comprobar('con tope: ninguna fila más ancha que sin tope', filasBajas.every((f) => anchoFila(conTope, f) <= anchoFila(libre, f) + 1e-6))
  comprobar('con tope: ninguna fila más estrecha que solo caderas', filasBajas.every((f) => anchoFila(conTope, f) >= anchoFila(soloCaderas, f) - 1e-6))
  // Caderas anchas moderadas + curva: lejos del tope, el abdomen se suma entero.
  const moderadas = conAbdomen(TOPO, caderasAnchas, 1).salida
  comprobar('caderas anchas + curva (sin llegar al tope): igual que sin tope',
    moderadas.every((v, i) => v === conAbdomen(TOPO, caderasAnchas, 1, sinTope).salida[i]))

  // Deformador: establecerAbdomen, transición y reinicio.
  const d = crearDeformadorCamiseta(ANCLAJES)
  igual('deformador: abdomen inicial 0', d.abdomen, 0)
  d.establecerAbdomen(1)
  d.actualizar(d.marco(crearMedidas()), null)
  igual('primera aparición: valor elegido sin transición', d.abdomen, 1)
  d.establecerAbdomen(0)
  d.actualizar(d.marco(crearMedidas()), null)
  cerca('cambio en vivo: un paso por cuadro', d.abdomen, 1 - ca.pasoTransicion, 1e-12)
  d.reiniciar()
  igual('reiniciar (prenda oculta) → valor elegido', d.abdomen, 0)
  d.establecerAbdomen(7)
  d.reiniciar()
  igual('valor fuera de rango → limitado a 1', d.abdomen, 1)
}

{
  // Calibración de altura: desplazamientoVertical (fracción del torso).
  const configBaja = { ...C, cuerpo: { ...C.cuerpo, desplazamientoVertical: 0.1 } }
  const marco = calcularMarcoCuerpo(crearMedidas(), TOPO, configBaja)
  const a = mapearPunto(TOPO.textura.uCentro, TOPO.textura.vHombro, marco, marco.escalas, TOPO, C, { x: 0, y: 0 })
  const b = mapearPunto(TOPO.textura.uCentro, TOPO.textura.vHombro, marco, marco.escalas, TOPO, configBaja, { x: 0, y: 0 })
  cerca('desplazamientoVertical 0,1 → la prenda baja 0,1 · 200 px', b.y - a.y, 20, 1e-3)
  igual('desplazamientoVertical por defecto: 0', C.cuerpo.desplazamientoVertical, 0)
}

console.log('\n--- Elevación de la esquina del hombro ---')
{
  // Misma prenda con y sin elevación: solo debe cambiar la zona del hombro.
  const sinElevacion = { ...C, cuerpo: { ...C.cuerpo, elevacionHombro: 0 } }
  const posiciones = (config, brazos = null, medidas = crearMedidas()) => {
    const marco = calcularMarcoCuerpo(medidas, TOPO, config)
    const s = new Float32Array(TOPO.numVertices * 3)
    calcularPosiciones(TOPO, marco, marco.escalas, brazos, config, s)
    return { s, marco }
  }
  igual('valor inicial: 0,08 × ancho de hombros', C.cuerpo.elevacionHombro, 0.08)
  const antes = posiciones(sinElevacion).s
  const despues = posiciones(C).s
  const mover = (n) => {
    const a = punto(antes, n)
    const b = punto(despues, n)
    return { dx: b.x - a.x, dy: b.y - a.y }
  }
  // Sin elevación, la costura vuelve a la línea de los puntos del hombro (geometría anterior).
  cerca('elevación 0 → costura en y = 140 (geometría anterior)', punto(antes, indiceCuerpo(F_HOMBRO, COLS)).y, 140, 1e-3)

  // 1) Cuello: columnas centrales de las filas del cuello y del hombro, sin movimiento.
  let maxCuello = 0
  for (let fila = 0; fila <= F_HOMBRO; fila += 1) for (const col of COLS_CENTRO) {
    const m = mover(indiceCuerpo(fila, col))
    maxCuello = Math.max(maxCuello, Math.hypot(m.dx, m.dy))
  }
  comprobar('el cuello no se desplaza (filas del cuello y hombros, columnas centrales)', maxCuello < 1e-4, `máx ${maxCuello.toFixed(5)} px`)
  const cuello = (config) => {
    const { marco } = posiciones(config)
    return mapearPunto(0.5, ANCLAJES.cuelloCentro.y, marco, marco.escalas, TOPO, config, { x: 0, y: 0 })
  }
  const c0 = cuello(sinElevacion)
  const c1 = cuello(C)
  cerca('centro del cuello del JSON sin cambios', Math.hypot(c1.x - c0.x, c1.y - c0.y), 0, 1e-4)

  // 2) Desde la línea de axilas hacia abajo (largo, ancho, logo bajo): sin movimiento.
  let maxBajo = 0
  for (let fila = F_AXILA; fila <= F_BAJO; fila += 1) for (let col = 0; col <= COLS; col += 1) {
    const m = mover(indiceCuerpo(fila, col))
    maxBajo = Math.max(maxBajo, Math.hypot(m.dx, m.dy))
  }
  comprobar('axila, cintura y bajo sin movimiento (largo y ancho iguales)', maxBajo < 1e-4, `máx ${maxBajo.toFixed(5)} px`)
  // Logo: zona central entre hombros y axilas.
  let maxLogo = 0
  for (let fila = F_HOMBRO; fila <= F_AXILA; fila += 1) for (const col of COLS_CENTRO) {
    const m = mover(indiceCuerpo(fila, col))
    maxLogo = Math.max(maxLogo, Math.hypot(m.dx, m.dy))
  }
  comprobar('zona central (logo) sin movimiento', maxLogo < 1e-4, `máx ${maxLogo.toFixed(5)} px`)

  // 3) Costura del hombro: sube exactamente 0,08 · 140 = 11,2 px, sin moverse en horizontal.
  for (const [nombre, col] of [['izq.', COLS], ['der.', 0]]) {
    const m = mover(indiceCuerpo(F_HOMBRO, col))
    cerca(`esquina del hombro ${nombre}: sube 11,2 px`, -m.dy, 11.2, 1e-3)
    cerca(`esquina del hombro ${nombre}: sin cambio horizontal (ancho igual)`, m.dx, 0, 1e-4)
  }
  // Ancho en la línea de hombros: igual.
  const ancho = (s) => punto(s, indiceCuerpo(F_HOMBRO, COLS)).x - punto(s, indiceCuerpo(F_HOMBRO, 0)).x
  cerca('ancho en la línea de hombros sin cambios', ancho(despues), ancho(antes), 1e-4)

  // 4) Desvanecimiento progresivo: hacia el cuello (columnas) y hacia la axila (filas).
  const subida = (fila, col) => -mover(indiceCuerpo(fila, col)).dy
  const haciaCuello = [COLS, COLS - COLS / 8, COLS - COLS / 4, COLS - (3 * COLS) / 8].map((col) => subida(F_HOMBRO, col))
  comprobar(
    'hacia el cuello disminuye de forma progresiva',
    haciaCuello[0] > haciaCuello[1] && haciaCuello[1] > haciaCuello[2] && haciaCuello[2] >= haciaCuello[3] && haciaCuello[3] < 1e-4,
    haciaCuello.map((v) => v.toFixed(2)).join(' > ') + ' px',
  )
  const haciaAxila = [0, 1, 2, 3].map((k) => F_HOMBRO + (k * (F_AXILA - F_HOMBRO)) / 3).map((fila) => subida(fila, COLS))
  comprobar(
    'hacia la axila disminuye de forma progresiva',
    haciaAxila[0] > haciaAxila[1] && haciaAxila[1] > haciaAxila[2] && haciaAxila[2] > haciaAxila[3] && haciaAxila[3] < 1e-4,
    haciaAxila.map((v) => v.toFixed(2)).join(' > ') + ' px',
  )
  // Sin escalones: la pendiente que la elevación añade entre vértices vecinos
  // de una fila (separados ~23 px) es moderada (< 20°), sin quiebres bruscos.
  let maxPendiente = 0
  for (let fila = 0; fila <= F_BAJO; fila += 1) for (let col = 0; col < COLS; col += 1) {
    const a = punto(despues, indiceCuerpo(fila, col))
    const b = punto(despues, indiceCuerpo(fila, col + 1))
    const dif = Math.abs(subida(fila, col) - subida(fila, col + 1))
    maxPendiente = Math.max(maxPendiente, Math.atan2(dif, Math.abs(b.x - a.x)) * (180 / Math.PI))
  }
  comprobar('pendiente añadida entre vecinos < 20°', maxPendiente < 20, `máx ${maxPendiente.toFixed(1)}°`)

  // 5) La raíz de la manga acompaña: sus vértices de raíz suben igual que el cuerpo en la misma UV.
  const region = TOPO.regiones.mangaIzq
  let maxRaiz = 0
  for (let m = 0; m <= MC; m += 1) {
    const n = region.inicio + m
    const { marco } = posiciones(C)
    const esperado = mapearPunto(TOPO.uvs[2 * n], TOPO.uvs[2 * n + 1], marco, marco.escalas, TOPO, C, { x: 0, y: 0 })
    const real = punto(despues, n)
    maxRaiz = Math.max(maxRaiz, Math.hypot(real.x - esperado.x, real.y - esperado.y))
  }
  comprobar('la raíz de la manga sigue a la costura elevada', maxRaiz < 1e-3, `máx ${maxRaiz.toFixed(5)} px`)
  // La raíz superior de la manga está un 4 % del largo hacia dentro (solape): sube casi lo mismo que la esquina.
  cerca('la raíz superior de la manga sube lo mismo que la esquina del cuerpo (±0,1 px)', -mover(region.inicio).dy, subida(F_HOMBRO, COLS), 0.1)

  // 6) Sin huecos entre cuerpo y mangas: la raíz de cada manga queda sobre el
  //    borde del cuerpo o por dentro (solape), en las tres poses.
  const distanciaAlBorde = (s, p, col, signo) => {
    // Borde exterior del cuerpo entre la fila de hombros y la de axilas; signo > 0 = hacia fuera.
    let mejor = Infinity
    for (let fila = F_HOMBRO; fila < F_AXILA; fila += 1) {
      const a = punto(s, indiceCuerpo(fila, col))
      const b = punto(s, indiceCuerpo(fila + 1, col))
      const ab = { x: b.x - a.x, y: b.y - a.y }
      const L = Math.hypot(ab.x, ab.y)
      const t = limitar01(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / (L * L))
      const q = { x: a.x + ab.x * t, y: a.y + ab.y * t }
      const d = Math.hypot(p.x - q.x, p.y - q.y)
      const lado = Math.sign((p.x - q.x) * signo) || 1
      if (d < Math.abs(mejor)) mejor = d * lado
    }
    return mejor
  }
  const poses = [
    ['brazos abajo', { izq: { angulo: 5, escorzo: 1 }, der: { angulo: 5, escorzo: 1 } }],
    ['brazos a los lados', { izq: { angulo: 80, escorzo: 1 }, der: { angulo: 80, escorzo: 1 } }],
    ['brazos levantados', { izq: { angulo: 110, escorzo: 1 }, der: { angulo: 110, escorzo: 1 } }],
  ]
  for (const [nombre, brazos] of poses) {
    for (const [config, etiqueta] of [[sinElevacion, 'antes'], [C, 'ahora']]) {
      const { s } = posiciones(config, brazos)
      let peor = -Infinity
      for (const [reg, col, signo] of [[TOPO.regiones.mangaIzq, COLS, 1], [TOPO.regiones.mangaDer, 0, -1]]) {
        for (let m = 0; m <= MC; m += 1) peor = Math.max(peor, distanciaAlBorde(s, punto(s, reg.inicio + m), col, signo))
      }
      comprobar(`sin hueco cuerpo–manga, ${nombre} (${etiqueta})`, peor <= 1e-3, `raíz a ${peor.toFixed(2)} px del borde (≤ 0 = solapada)`)
    }
  }
}

console.log('\n--- Mangas ---')
{
  const medidas = crearMedidas()
  const { marco, salida: reposo } = posicionesDe(medidas)
  const region = TOPO.regiones.mangaIzq
  // La raíz (filas con t ≤ 0) queda pegada al cuerpo: igual que sin girar.
  const raizSinGiro = mapearPunto(TOPO.uvs[2 * region.inicio], TOPO.uvs[2 * region.inicio + 1], marco, marco.escalas, TOPO, C, { x: 0, y: 0 })
  const brazos90 = { izq: { angulo: 90, escorzo: 1 }, der: { angulo: 90, escorzo: 1 } }
  const { salida: arriba } = posicionesDe(medidas, brazos90)
  const r = punto(arriba, region.inicio)
  comprobar('la raíz de la manga no gira', Math.hypot(r.x - raizSinGiro.x, r.y - raizSinGiro.y) < 1e-3)

  // Centro del puño (punto medio de la última fila de la manga).
  const centroPuno = (salida, reg) => {
    const ultima = reg.inicio + MF * (MC + 1)
    const a = punto(salida, ultima)
    const b = punto(salida, ultima + MC)
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
  // Distancia (px) del centro del puño a la recta del brazo (sale del hombro
  // con el ángulo dado en el marco del torso) y avance a lo largo de ella.
  const respectoAlBrazo = (salida, reg, afuera, hombro, grados) => {
    const d = {
      x: marco.abajo.x * Math.cos(grados * RAD) + afuera.x * Math.sin(grados * RAD),
      y: marco.abajo.y * Math.cos(grados * RAD) + afuera.y * Math.sin(grados * RAD),
    }
    const c = centroPuno(salida, reg)
    const v = { x: c.x - hombro.x, y: c.y - hombro.y }
    return { distancia: Math.abs(v.x * d.y - v.y * d.x), avance: v.x * d.x + v.y * d.y }
  }
  const casos = [
    ['brazo izq. a 90°: el puño queda sobre el brazo', arriba, region, marco.afueraIzq, marco.hombroIzq, 90],
    ['brazo der. a 90°: el puño queda sobre el brazo', arriba, TOPO.regiones.mangaDer, marco.afueraDer, marco.hombroDer, 90],
    ['sin datos de brazos: puño sobre el brazo en reposo', reposo, region, marco.afueraIzq, marco.hombroIzq, C.brazos.anguloReposo],
  ]
  const { salida: brazoAbajo } = posicionesDe(medidas, { izq: { angulo: 0, escorzo: 1 }, der: { angulo: 0, escorzo: 1 } })
  casos.push(['brazo caído (0°): puño sobre el brazo', brazoAbajo, region, marco.afueraIzq, marco.hombroIzq, 0])
  const { salida: cruzado } = posicionesDe(medidas, { izq: { angulo: -15, escorzo: 1 }, der: { angulo: -15, escorzo: 1 } })
  casos.push(['brazo hacia dentro (−15°): puño sobre el brazo', cruzado, region, marco.afueraIzq, marco.hombroIzq, -15])
  const { salida: levantado } = posicionesDe(medidas, { izq: { angulo: 110, escorzo: 1 }, der: { angulo: 110, escorzo: 1 } })
  casos.push(['brazo levantado (110°): puño sobre el brazo', levantado, region, marco.afueraIzq, marco.hombroIzq, 110])
  for (const [nombre, s, reg, afuera, hombro, grados] of casos) {
    const r = respectoAlBrazo(s, reg, afuera, hombro, grados)
    comprobar(nombre, r.distancia < 1e-2 && r.avance > 0, `distancia ${r.distancia.toFixed(4)} px, avance ${r.avance.toFixed(1)} px`)
  }
  // El largo de la manga no cambia al girar (sin escorzo).
  const pivoteIzq = mapearPunto(region.pivoteUV.x, region.pivoteUV.y, marco, marco.escalas, TOPO, C, { x: 0, y: 0 })
  const largoManga = (s) => {
    const c = centroPuno(s, region)
    return Math.hypot(c.x - pivoteIzq.x, c.y - pivoteIzq.y)
  }
  cerca('el largo de la manga se conserva al girar', largoManga(arriba) / largoManga(brazoAbajo), 1, 1e-3)
  // El ángulo de la manga sigue al del brazo (crece de forma monótona).
  const anguloManga = (s) => anguloEnMarco({ x: centroPuno(s, region).x - pivoteIzq.x, y: centroPuno(s, region).y - pivoteIzq.y }, marco.abajo, marco.afueraIzq)
  comprobar(
    'ángulo de la manga creciente con el del brazo',
    anguloManga(cruzado) < anguloManga(brazoAbajo) && anguloManga(brazoAbajo) < anguloManga(reposo) && anguloManga(reposo) < anguloManga(arriba) && anguloManga(arriba) < anguloManga(levantado),
    [cruzado, brazoAbajo, reposo, arriba, levantado].map((s) => anguloManga(s).toFixed(1)).join(' < '),
  )
  comprobar('la manga izquierda queda a la derecha de la imagen', punto(arriba, region.inicio + MF * (MC + 1)).x > 390)
  comprobar('la manga derecha queda a la izquierda de la imagen', punto(arriba, TOPO.regiones.mangaDer.inicio + MF * (MC + 1)).x < 250)

  // Escorzo: la punta se acerca a la raíz.
  const pivote = mapearPunto(region.pivoteUV.x, region.pivoteUV.y, marco, marco.escalas, TOPO, C, { x: 0, y: 0 })
  const dist = (s) => {
    const p = punto(s, region.inicio + MF * (MC + 1) + MC / 2)
    return Math.hypot(p.x - pivote.x, p.y - pivote.y)
  }
  const { salida: corta } = posicionesDe(medidas, { izq: { angulo: 90, escorzo: 0.6 }, der: { angulo: 90, escorzo: 0.6 } })
  cerca('escorzo 0,6 → punta al 60 % de la distancia', dist(corta) / dist(arriba), 0.6, 1e-3)
}
{
  // Inclinar el torso sin mover el brazo respecto a él: mismo ángulo de manga.
  const brazos = { izq: { angulo: 45, escorzo: 1 }, der: { angulo: 45, escorzo: 1 } }
  const m0 = crearMedidas()
  const m1 = crearMedidas({ giro: 12 })
  const a = posicionesDe(m0, brazos)
  const b = posicionesDe(m1, brazos)
  const ang = ({ marco, salida }) => {
    const reg = TOPO.regiones.mangaIzq
    const piv = mapearPunto(reg.pivoteUV.x, reg.pivoteUV.y, marco, marco.escalas, TOPO, C, { x: 0, y: 0 })
    const p = punto(salida, reg.inicio + MF * (MC + 1) + MC / 2)
    return anguloEnMarco({ x: p.x - piv.x, y: p.y - piv.y }, marco.abajo, marco.afueraIzq)
  }
  cerca('girar el torso 12° no cambia el ángulo de la manga en el marco del torso', ang(a), ang(b), 1e-3)
}

console.log('\n--- Brazos ---')
{
  const marco = calcularMarcoCuerpo(crearMedidas(), TOPO)
  const resultadoCon = (codoIzq, codoDer) => {
    const puntos = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }))
    if (codoIzq) puntos[PUNTO.CODO_IZQ] = { x: codoIzq.x / ANCHO, y: codoIzq.y / ALTO, z: 0, visibility: codoIzq.vis ?? 0.9 }
    if (codoDer) puntos[PUNTO.CODO_DER] = { x: codoDer.x / ANCHO, y: codoDer.y / ALTO, z: 0, visibility: codoDer.vis ?? 0.9 }
    return puntos
  }
  // Codo a 120 px del hombro en distintas direcciones.
  const desde = (h, gradosAfuera, lado) => {
    const sx = lado === 'izq' ? 1 : -1
    return { x: h.x + sx * 120 * Math.sin(gradosAfuera * RAD), y: h.y + 120 * Math.cos(gradosAfuera * RAD) }
  }
  const medir = (gIzq, gDer) => {
    const seg = crearSeguidorBrazos()
    return seg.actualizar(resultadoCon(desde(marco.hombroIzq, gIzq, 'izq'), desde(marco.hombroDer, gDer, 'der')), 0, marco)
  }
  const r0 = medir(0, 0)
  cerca('codo bajo el hombro → 0°', r0.izq.angulo, 0, 1e-6)
  igual('modo codo', r0.izq.modo, MODO_BRAZO.CODO)
  cerca('codo horizontal hacia fuera (izq.) → 90°', medir(90, 0).izq.angulo, 90, 1e-6)
  cerca('codo horizontal hacia fuera (der.) → 90°', medir(0, 90).der.angulo, 90, 1e-6)
  cerca('brazo levantado → límite de 110°', medir(160, 0).izq.angulo, 110, 1e-9)
  cerca('brazo cruzado → límite de −15°', medir(-60, 0).izq.angulo, -15, 1e-9)
  cerca('escorzo: 120 px / (140 · 0,85) → 1', medir(0, 0).izq.escorzo, 1, 1e-9)

  // Visibilidad baja: retención, reposo gradual y recuperación gradual.
  const seg = crearSeguidorBrazos()
  const codo90 = desde(marco.hombroIzq, 90, 'izq')
  let t = 0
  for (let i = 0; i < 10; i += 1, t += 33) seg.actualizar(resultadoCon(codo90, null), t, marco)
  const invisible = { ...codo90, vis: 0.2 }
  const modos = []
  let ultimo
  for (let i = 0; i < 6; i += 1, t += 33) {
    ultimo = seg.actualizar(resultadoCon(invisible, null), t, marco)
    modos.push(ultimo.izq.modo)
  }
  comprobar('codo poco visible: se retiene 6 cuadros', modos.every((m) => m === MODO_BRAZO.RETENIDO), modos.join(','))
  cerca('…con el último ángulo', ultimo.izq.angulo, 90, 0.5)
  const primerReposo = seg.actualizar(resultadoCon(invisible, null), (t += 33), marco)
  igual('7.º cuadro sin codo → reposo', primerReposo.izq.modo, MODO_BRAZO.REPOSO)
  comprobar('el paso a reposo es gradual (no salta)', primerReposo.izq.angulo < 90 && primerReposo.izq.angulo > C.brazos.anguloReposo, `${primerReposo.izq.angulo.toFixed(1)}°`)
  let r
  for (let i = 0; i < 30; i += 1) r = seg.actualizar(resultadoCon(invisible, null), (t += 33), marco)
  cerca('tras 1 s llega a la pose de reposo', r.izq.angulo, C.brazos.anguloReposo, 1e-6)
  const vuelta = seg.actualizar(resultadoCon(codo90, null), (t += 33), marco)
  comprobar('al recuperar el codo vuelve gradualmente', vuelta.izq.angulo > C.brazos.anguloReposo && vuelta.izq.angulo < 90, `${vuelta.izq.angulo.toFixed(1)}°`)
  for (let i = 0; i < 30; i += 1) r = seg.actualizar(resultadoCon(codo90, null), (t += 33), marco)
  cerca('…y termina siguiendo el codo', r.izq.angulo, 90, 0.5)

  // Sin landmarks o con NaN: reposo y sin NaN.
  const segNulo = crearSeguidorBrazos()
  const sinPuntos = segNulo.actualizar(null, 0, marco)
  igual('sin landmarks → reposo', sinPuntos.izq.modo, MODO_BRAZO.REPOSO)
  const conNaN = resultadoCon(null, null)
  conNaN[PUNTO.CODO_IZQ] = { x: Number.NaN, y: 0.5, visibility: 0.9 }
  const rNaN = crearSeguidorBrazos().actualizar(conNaN, 0, marco)
  comprobar('codo con NaN → reposo sin NaN', rNaN.izq.modo === MODO_BRAZO.REPOSO && Number.isFinite(rNaN.izq.angulo))

  // Salto enorme en un cuadro: se descarta una vez y se acepta si se repite.
  const estricto = crearSeguidorBrazos({ ...C.brazos, saltoMax: 5 })
  const abajo = desde(marco.hombroIzq, 0, 'izq')
  const fuera = desde(marco.hombroIzq, 90, 'izq')
  estricto.actualizar(resultadoCon(abajo, null), 0, marco)
  const s1 = estricto.actualizar(resultadoCon(fuera, null), 33, marco)
  cerca('salto mayor que saltoMax: se conserva el ángulo una vez', s1.izq.angulo, 0, 1e-6)
  const s2 = estricto.actualizar(resultadoCon(fuera, null), 66, marco)
  comprobar('si el salto se repite, se acepta', s2.izq.angulo > 5, `${s2.izq.angulo.toFixed(1)}°`)

  // Temblor: el filtro One Euro reduce la variación del ángulo.
  const ruidoso = crearSeguidorBrazos()
  let semilla = 7
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647 - 0.5) * 12 // ±6 px
  const crudos = []
  const filtrados = []
  for (let i = 0; i < 120; i += 1) {
    const c = { x: codo90.x + azar(), y: codo90.y + azar() }
    crudos.push(Math.atan2(c.x - marco.hombroIzq.x, c.y - marco.hombroIzq.y) / RAD)
    filtrados.push(ruidoso.actualizar(resultadoCon(c, null), i * 33, marco).izq.angulo)
  }
  const desviacion = (v) => {
    const m = v.reduce((a, b) => a + b, 0) / v.length
    return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length)
  }
  const dCrudo = desviacion(crudos.slice(20))
  const dFiltro = desviacion(filtrados.slice(20))
  comprobar('temblor del codo reducido por el filtro', dFiltro < dCrudo * 0.6, `crudo ${dCrudo.toFixed(2)}° → filtrado ${dFiltro.toFixed(2)}°`)
}

console.log('\n--- Emparejador por marcaTiempo ---')
{
  const pares = []
  const e = crearEmparejador((s, r) => pares.push([s.marcaTiempo, r.marcaTiempo]))
  e.torso({ marcaTiempo: 10 })
  e.deteccion({ marcaTiempo: 10 })
  e.deteccion({ marcaTiempo: 20 })
  e.torso({ marcaTiempo: 20 })
  igual('empareja en cualquier orden, una vez por cuadro', JSON.stringify(pares), '[[10,10],[20,20]]')
  e.torso({ marcaTiempo: 30 })
  e.deteccion({ marcaTiempo: 31 })
  igual('marcas distintas → no empareja', pares.length, 2)
  e.torso({ marcaTiempo: 31 })
  igual('descarta el dato antiguo y empareja el nuevo', JSON.stringify(pares[2]), '[31,31]')
  e.deteccion({ marcaTiempo: 40 })
  e.reiniciar()
  e.torso({ marcaTiempo: 40 })
  igual('reiniciar vacía lo pendiente', pares.length, 3)
  e.torso({ marcaTiempo: Number.NaN })
  e.deteccion(null)
  igual('ignora entradas inválidas', pares.length, 3)
}

console.log('\n--- Superficie 2,5D (etapa C1) ---')
// Misma densidad sin volumen ni sombreado: la referencia «plana».
const CONFIG_PLANO = { ...C, volumen: { ...C.volumen, activo: false }, sombreado: { ...C.sombreado, activo: false } }
// La malla ANTERIOR a C1: densidad anterior y sin volumen.
const CONFIG_ANTERIOR = { ...CONFIG_DENSIDAD_ANTERIOR, volumen: CONFIG_PLANO.volumen, sombreado: CONFIG_PLANO.sombreado }
const JSON_ROSA = JSON.parse(readFileSync(new URL('../public/mi-vestidor/prendas/anclajes-camiseta-rosada-clemont.json', import.meta.url), 'utf8'))
const PRENDAS = [['negra', ANCLAJES], ['rosada', normalizarAnclajes(JSON_ROSA, { invertirTexturaU: true })]]
const POSES = [
  ['reposo', null],
  ['brazos levantados', { izq: { angulo: 110, escorzo: 1 }, der: { angulo: 110, escorzo: 1 } }],
]
const posicionesCon = (topo, config, brazos = null, medidas = crearMedidas()) => {
  const marco = calcularMarcoCuerpo(medidas, topo, config)
  const salida = new Float32Array(topo.numVertices * 3)
  const profundidad = new Float32Array(topo.numVertices)
  const ok = calcularPosiciones(topo, marco, marco.escalas, brazos, config, salida, profundidad)
  return { marco, salida, profundidad, ok }
}
// Componentes de un desplazamiento en el marco del torso.
const enMarco = (marco, dx, dy) => ({ lateral: dx * marco.afueraIzq.x + dy * marco.afueraIzq.y, eje: dx * marco.abajo.x + dy * marco.abajo.y })
{
  const P = TOPO.perfil
  comprobar('perfil de la sección activo por defecto', P !== null)
  cerca('perfil: f(0) = 0 (centro)', P.f[0], 0, 1e-12)
  cerca('perfil: f(1) = 1 (la costura queda en la costura)', P.f[P.f.length - 1], 1, 1e-12)
  let creciente = true
  for (let i = 1; i < P.f.length; i += 1) if (!(P.f[i] > P.f[i - 1] && P.profundidad[i] <= P.profundidad[i - 1])) creciente = false
  comprobar('perfil continuo y monótono (sin pliegues)', creciente)
  cerca('profundidad 0 en la costura', P.profundidad[P.profundidad.length - 1], 0, 1e-12)
  comprobar('frente casi plano: el centro se amplía ≤ 6 %', P.ampliacionCentro > 1 && P.ampliacionCentro <= 1.06, `×${P.ampliacionCentro.toFixed(4)}`)
  comprobar('compresión junto a la costura moderada (≥ 0,6)', P.compresionBorde >= 0.6 && P.compresionBorde < 1, `×${P.compresionBorde.toFixed(3)}`)
  igual('volumen inactivo → malla plana (sin perfil)', construirPerfil({ ...C.volumen, activo: false }), null)
  igual('anguloBorde 0 → malla plana (sin perfil)', construirPerfil({ ...C.volumen, anguloBorde: 0 }), null)
  igual('sin bloque volumen → malla plana', construirPerfil(undefined), null)

  // Envoltura en UV: costuras y centro fijos; u monótona en cada fila.
  const e = { u: 0, z: 0, xi: 0 }
  let costuras = 0
  let centro = 0
  let monotona = true
  for (let fila = 0; fila <= F_BAJO; fila += 1) {
    let previa = null
    for (let col = 0; col <= COLS; col += 1) {
      const n = indiceCuerpo(fila, col)
      const u = TOPO.uvs[2 * n]
      envolverPunto(u, TOPO.uvs[2 * n + 1], TOPO, e)
      if (col === 0 || col === COLS) costuras = Math.max(costuras, Math.abs(e.u - u))
      if (col === CENTRO) centro = Math.max(centro, Math.abs(e.u - u))
      if (previa !== null && !(e.u < previa)) monotona = false // columna 0 = u mayor
      previa = e.u
    }
  }
  comprobar('las costuras laterales no se mueven (u, precisión Float32)', costuras < 1e-7, `máx ${costuras.toExponential(2)}`)
  comprobar('el centro de la prenda no se mueve (u)', centro < 1e-9)
  comprobar('u envuelta monótona en todas las filas (sin pliegues)', monotona)
  envolverPunto(0.0091, 0.5089, TOPO, e)
  comprobar('fuera de las costuras (mangas) no se envuelve', Math.abs(e.u - 0.0091) < 1e-12 && e.z === 0)
  envolverPunto(0.3, TOPO.textura.vSuperior, TOPO, e)
  comprobar('borde superior del cuello sin envolver (forma del cuello alto)', Math.abs(e.u - 0.3) < 1e-12 && e.z === 0)
}
for (const [nombre, anclajes] of PRENDAS) {
  const topo = construirTopologia(anclajes, C)
  const plano = construirTopologia(anclajes, CONFIG_PLANO)
  for (const [pose, brazos] of POSES) {
    const a = posicionesCon(plano, CONFIG_PLANO, brazos)
    const b = posicionesCon(topo, C, brazos)
    comprobar(`${nombre}, ${pose}: posiciones finitas`, a.ok && b.ok)
    let silueta = 0
    let vertical = 0
    let minRatio = Infinity
    let maxRatio = 0
    let maxSalto = 1
    let logoMin = Infinity
    let logoMax = 0
    for (let fila = 0; fila <= F_BAJO; fila += 1) {
      let ratioPrevio = null
      for (let col = 0; col <= COLS; col += 1) {
        const n = indiceCuerpo(fila, col)
        const d = enMarco(b.marco, b.salida[3 * n] - a.salida[3 * n], b.salida[3 * n + 1] - a.salida[3 * n + 1])
        vertical = Math.max(vertical, Math.abs(d.eje))
        if (col === 0 || col === COLS) silueta = Math.max(silueta, Math.hypot(d.lateral, d.eje))
        if (col === COLS) continue
        // Separación entre columnas vecinas (a lo ancho del torso), nueva / plana.
        const m = indiceCuerpo(fila, col + 1)
        const sep = (s) => enMarco(b.marco, s[3 * m] - s[3 * n], s[3 * m + 1] - s[3 * n + 1]).lateral
        const ratio = sep(b.salida) / sep(a.salida)
        minRatio = Math.min(minRatio, ratio)
        maxRatio = Math.max(maxRatio, ratio)
        if (ratioPrevio !== null) maxSalto = Math.max(maxSalto, ratio / ratioPrevio, ratioPrevio / ratio)
        ratioPrevio = ratio
        // Zona del diseño central: mitad central del ancho, de hombros al bajo.
        if (fila >= F_HOMBRO && col >= COLS / 4 && col < (3 * COLS) / 4) {
          logoMin = Math.min(logoMin, ratio)
          logoMax = Math.max(logoMax, ratio)
        }
      }
    }
    comprobar(`${nombre}, ${pose}: contorno (columnas exteriores) sin cambios`, silueta < 1e-3, `máx ${silueta.toFixed(5)} px`)
    comprobar(`${nombre}, ${pose}: la envoltura no mueve nada a lo largo del torso`, vertical < 1e-3, `máx ${vertical.toFixed(5)} px`)
    comprobar(`${nombre}, ${pose}: sin pliegues (separación > 0,5 de la plana)`, minRatio > 0.5, `mín ×${minRatio.toFixed(3)}`)
    comprobar(`${nombre}, ${pose}: transición suave entre columnas (salto ≤ 12 %)`, maxSalto <= 1.12, `máx ×${maxSalto.toFixed(3)}`)
    comprobar(`${nombre}, ${pose}: diseño central casi sin deformar (escala 0,97–1,07)`, logoMin >= 0.97 && logoMax <= 1.07, `×${logoMin.toFixed(3)} … ×${logoMax.toFixed(3)}`)
  }
  // Cuello y bajo delanteros: los puntos del JSON solo se desplazan a lo
  // ancho y poco; sus centros y extremos no se mueven.
  const a = posicionesCon(plano, CONFIG_PLANO)
  const b = posicionesCon(topo, C)
  const anchoPrenda = b.marco.escalas.kH * topo.textura.anchoHombros
  for (const borde of ['cuello', 'bajo']) {
    const pts = anclajes.frente[borde]
    let maxLat = 0
    let maxEje = 0
    const desp = pts.map((p) => {
      const pa = mapearPunto(p.x, p.y, a.marco, a.marco.escalas, plano, CONFIG_PLANO, { x: 0, y: 0 })
      const pb = mapearPunto(p.x, p.y, b.marco, b.marco.escalas, topo, C, { x: 0, y: 0 })
      const d = enMarco(b.marco, pb.x - pa.x, pb.y - pa.y)
      maxLat = Math.max(maxLat, Math.abs(d.lateral))
      maxEje = Math.max(maxEje, Math.abs(d.eje))
      return Math.hypot(d.lateral, d.eje)
    })
    comprobar(`${nombre}: ${borde} delantero sin desplazamiento vertical`, maxEje < 1e-3, `máx ${maxEje.toFixed(5)} px`)
    comprobar(`${nombre}: ${borde} delantero: desplazamiento lateral ≤ 2 % del ancho de la prenda`, maxLat <= 0.02 * anchoPrenda, `máx ${maxLat.toFixed(2)} px de ${anchoPrenda.toFixed(0)} px`)
    const medio = desp[(desp.length - 1) / 2]
    comprobar(`${nombre}: centro del ${borde} delantero fijo`, medio < 0.05, `${medio.toFixed(3)} px`)
  }
}
{
  // Malla anterior (129 vértices, plana) frente a la nueva, en cuerpos sintéticos.
  const anterior = construirTopologia(ANCLAJES, CONFIG_ANTERIOR)
  const cuerpos = [
    ['cuerpo base', crearMedidas()],
    ['cuerpo ancho', crearMedidas({}, { ...CUERPO, hombroIzq: { x: 410, y: 140 }, hombroDer: { x: 230, y: 140 }, caderaIzq: { x: 390, y: 340 }, caderaDer: { x: 250, y: 340 } })],
    ['cuerpo girado 10° y cercano', crearMedidas({ giro: 10, escala: 1.4 })],
  ]
  for (const [nombreCuerpo, medidas] of cuerpos) {
    for (const [pose, brazos] of POSES) {
      const viejo = posicionesCon(anterior, CONFIG_ANTERIOR, brazos, medidas)
      const nuevoMarco = calcularMarcoCuerpo(medidas, TOPO, C)
      let silueta = 0
      let interior = 0
      const cols = anterior.regiones.cuerpo.columnas
      const semiancho = (nuevoMarco.escalas.kH * TOPO.textura.anchoHombros) / 2
      for (let n = 0; n < anterior.regiones.cuerpo.cantidad; n += 1) {
        const p = mapearPunto(anterior.uvs[2 * n], anterior.uvs[2 * n + 1], nuevoMarco, nuevoMarco.escalas, TOPO, C, { x: 0, y: 0 })
        const d = Math.hypot(p.x - viejo.salida[3 * n], p.y - viejo.salida[3 * n + 1])
        const col = n % (cols + 1)
        if (col === 0 || col === cols) silueta = Math.max(silueta, d)
        else interior = Math.max(interior, d)
      }
      comprobar(`anterior vs. nueva, ${nombreCuerpo}, ${pose}: misma silueta`, silueta < 1e-3, `máx ${silueta.toFixed(5)} px`)
      comprobar(
        `anterior vs. nueva, ${nombreCuerpo}, ${pose}: interior desplazado ≤ 6 % del semiancho`,
        interior <= 0.06 * semiancho,
        `máx ${interior.toFixed(2)} px (semiancho ${semiancho.toFixed(0)} px)`,
      )
    }
  }
}

console.log('\n--- Normales (etapa C1) ---')
const normalesDe = (config = C, brazos = null, medidas = crearMedidas(), anclajes = ANCLAJES) => {
  const d = crearDeformadorCamiseta(anclajes, config)
  const marco = d.marco(medidas)
  d.actualizar(marco, brazos)
  return { d, marco, N: d.normales, S: d.sombras }
}
const normal = (N, n) => ({ x: N[3 * n], y: N[3 * n + 1], z: N[3 * n + 2] })
const anguloEntre = (a, b) => Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)) * (180 / Math.PI)
for (const [pose, brazos] of POSES) {
  const { d, marco, N } = normalesDe(C, brazos)
  let unitarias = true
  let haciaCamara = true
  for (let n = 0; n < d.topologia.numVertices; n += 1) {
    const v = normal(N, n)
    if (Math.abs(Math.hypot(v.x, v.y, v.z) - 1) > 1e-5) unitarias = false
    if (!(v.z > 0)) haciaCamara = false
  }
  comprobar(`${pose}: normales unitarias (cuerpo y mangas)`, unitarias)
  comprobar(`${pose}: todas las normales miran hacia la cámara`, haciaCamara)
  let simetria = 0
  let maxVecinas = 0
  let centroLateral = 0
  let bordeMin = Infinity
  for (let fila = 0; fila <= F_BAJO; fila += 1) {
    for (let col = 0; col <= COLS; col += 1) {
      const v = normal(N, indiceCuerpo(fila, col))
      const w = normal(N, indiceCuerpo(fila, COLS - col))
      simetria = Math.max(simetria, Math.abs(v.x + w.x), Math.abs(v.y - w.y))
      if (col < COLS) maxVecinas = Math.max(maxVecinas, anguloEntre(v, normal(N, indiceCuerpo(fila, col + 1))))
      if (fila < F_BAJO) maxVecinas = Math.max(maxVecinas, anguloEntre(v, normal(N, indiceCuerpo(fila + 1, col))))
      if (col === CENTRO) centroLateral = Math.max(centroLateral, Math.abs(v.x * marco.afueraIzq.x + v.y * marco.afueraIzq.y))
    }
    if (TOPO.vFilas[fila] >= TOPO.textura.vEnvolturaCompleta) {
      // Donde la envoltura es completa, en las costuras la normal se inclina
      // hacia FUERA (cada lado, el suyo), cerca del anguloBorde configurado.
      const izq = normal(N, indiceCuerpo(fila, COLS))
      const der = normal(N, indiceCuerpo(fila, 0))
      bordeMin = Math.min(bordeMin, izq.x * marco.afueraIzq.x + izq.y * marco.afueraIzq.y, der.x * marco.afueraDer.x + der.y * marco.afueraDer.y)
    }
  }
  comprobar(`${pose}: normales simétricas en un cuerpo simétrico`, simetria < 2e-3, `máx ${simetria.toExponential(2)}`)
  comprobar(`${pose}: centro de la prenda de frente (sin inclinación lateral)`, centroLateral < 1e-3, `máx ${centroLateral.toExponential(2)}`)
  comprobar(
    `${pose}: costados inclinados hacia fuera (≥ 60 % de anguloBorde ${C.volumen.anguloBorde}°)`,
    bordeMin >= Math.sin(0.6 * C.volumen.anguloBorde * RAD),
    `mín ${(Math.asin(bordeMin) / RAD).toFixed(1)}°`,
  )
  comprobar(`${pose}: normales vecinas sin saltos bruscos (< 15°)`, maxVecinas < 15, `máx ${maxVecinas.toFixed(1)}°`)
}
{
  const { d, N } = normalesDe(CONFIG_PLANO)
  let maxDesvio = 0
  for (let n = 0; n < d.topologia.regiones.cuerpo.cantidad; n += 1) maxDesvio = Math.max(maxDesvio, 1 - N[3 * n + 2])
  comprobar('volumen inactivo → cuerpo plano (normales (0, 0, 1))', maxDesvio < 1e-6)

  // Relieve torácico: solo inclina normales (no mueve la tela) y es suave.
  const sinRelieve = { ...C, volumen: { ...C.volumen, relieve: { ...C.volumen.relieve, profundidad: 0 } } }
  const r0 = normalesDe(sinRelieve)
  const r1 = normalesDe(C)
  let mov = 0
  for (let n = 0; n < r0.d.posiciones.length; n += 1) mov = Math.max(mov, Math.abs(r0.d.posiciones[n] - r1.d.posiciones[n]))
  comprobar('el relieve no mueve la tela en la imagen', mov < 1e-4, `máx ${mov.toExponential(2)} px`)
  let maxInclinacion = 0
  let arriba = 0
  let abajo = 0
  const filaRelieve = (t) => {
    // fila más cercana a la fracción t del tramo hombros → dobladillo
    let mejor = 0
    let dist = Infinity
    for (let fila = 0; fila <= F_BAJO; fila += 1) {
      const tf = (TOPO.vFilas[fila] - TOPO.textura.vHombro) / (TOPO.textura.vDobladillo - TOPO.textura.vHombro)
      if (Math.abs(tf - t) < dist) {
        dist = Math.abs(tf - t)
        mejor = fila
      }
    }
    return mejor
  }
  for (let fila = 0; fila <= F_BAJO; fila += 1) {
    const a = normal(r0.N, indiceCuerpo(fila, CENTRO))
    const b = normal(r1.N, indiceCuerpo(fila, CENTRO))
    maxInclinacion = Math.max(maxInclinacion, anguloEntre(a, b))
  }
  arriba = normal(r1.N, indiceCuerpo(filaRelieve(C.volumen.relieve.centro - C.volumen.relieve.ancho), CENTRO)).y
  abajo = normal(r1.N, indiceCuerpo(filaRelieve(C.volumen.relieve.centro + C.volumen.relieve.ancho), CENTRO)).y
  comprobar('relieve: encima del centro mira hacia arriba y debajo hacia abajo', arriba < 0 && abajo > 0, `ny ${arriba.toFixed(3)} / ${abajo.toFixed(3)}`)
  comprobar('relieve suave y neutro (inclinación ≤ 10°)', maxInclinacion > 0 && maxInclinacion <= 10, `máx ${maxInclinacion.toFixed(1)}°`)
}

console.log('\n--- Sombreado (etapa C1) ---')
for (const [nombre, anclajes] of PRENDAS) {
  for (const [pose, brazos] of POSES) {
    const { d, S } = normalesDe(C, brazos, crearMedidas(), anclajes)
    const sc = C.sombreado
    let dentro = true
    for (let n = 0; n < d.topologia.numVertices; n += 1) {
      if (!(S[2 * n] >= sc.minimo - 1e-6 && S[2 * n] <= sc.maximo + 1e-6)) dentro = false
      if (!(S[2 * n + 1] >= 0 && S[2 * n + 1] <= sc.brillo * sc.intensidad + 1e-6)) dentro = false
    }
    comprobar(`${nombre}, ${pose}: factores dentro de [mínimo, máximo] y brillo acotado`, dentro)
    const centro = S[2 * indiceCuerpo(F_AXILA, CENTRO)]
    const lado = S[2 * indiceCuerpo(F_AXILA, 0)]
    comprobar(`${nombre}, ${pose}: el centro conserva su color (±3 %)`, Math.abs(centro - 1) <= 0.03, `×${centro.toFixed(3)}`)
    comprobar(`${nombre}, ${pose}: los costados se oscurecen suavemente (5–25 %)`, lado <= 0.95 && lado >= 0.75, `×${lado.toFixed(3)}`)
    const ultima = (reg) => reg.inicio + MF * (MC + 1)
    const reg = d.topologia.regiones.mangaIzq
    const alta = S[2 * ultima(reg)]
    const baja = S[2 * (ultima(reg) + MC)]
    comprobar(`${nombre}, ${pose}: manga más clara en su parte alta que en la baja`, alta > baja, `×${alta.toFixed(3)} > ×${baja.toFixed(3)}`)
  }
}
{
  igual('sombreado inactivo → el deformador no entrega sombras', crearDeformadorCamiseta(ANCLAJES, CONFIG_PLANO).sombras, null)
  const sinIntensidad = { ...C, sombreado: { ...C.sombreado, intensidad: 0 } }
  const { S } = normalesDe(sinIntensidad)
  let neutro = true
  for (let n = 0; n < S.length; n += 2) if (S[n] !== 1 || S[n + 1] !== 0) neutro = false
  comprobar('intensidad 0 → colores exactos (factor 1, brillo 0)', neutro)
  const suave = { ...C, sombreado: { ...C.sombreado, intensidad: 0.4 } }
  const lado = (config) => normalesDe(config).S[2 * indiceCuerpo(F_AXILA, 0)]
  comprobar('la intensidad es ajustable (0,4 oscurece menos que la de por defecto)', lado(suave) > lado(C) && lado(suave) < 1)
  const { S: S2 } = normalesDe(C)
  let simetria = 0
  for (let fila = 0; fila <= F_BAJO; fila += 1) {
    for (let col = 0; col <= COLS; col += 1) simetria = Math.max(simetria, Math.abs(S2[2 * indiceCuerpo(fila, col)] - S2[2 * indiceCuerpo(fila, COLS - col)]))
  }
  comprobar('sombreado simétrico en un cuerpo simétrico', simetria < 2e-3, `máx ${simetria.toExponential(2)}`)
  // Al limitar el cambio de escala entre cuadros, las sombras se recalculan con las posiciones.
  const d = crearDeformadorCamiseta(ANCLAJES)
  d.actualizar(d.marco(crearMedidas()), null)
  const antes = Float32Array.from(d.sombras)
  d.actualizar(d.marco(crearMedidas({ giro: 8 })), null)
  comprobar('sombras actualizadas en cada cuadro (mismo arreglo)', d.sombras.some((v, i) => Math.abs(v - antes[i]) > 1e-6))
}
{
  // Cálculo de la malla por cuadro (posiciones + normales + sombreado) < 0,5 ms.
  const d = crearDeformadorCamiseta(ANCLAJES)
  const marcos = Array.from({ length: 50 }, (_, i) => d.marco(crearMedidas({ giro: (i % 9) - 4, dx: i % 7 })))
  const brazos = { izq: { angulo: 60, escorzo: 0.9 }, der: { angulo: 30, escorzo: 1 } }
  for (let i = 0; i < 500; i += 1) d.actualizar(marcos[i % 50], brazos) // calentamiento
  const inicio = performance.now()
  for (let i = 0; i < 10000; i += 1) d.actualizar(marcos[i % 50], brazos)
  const porCuadro = (performance.now() - inicio) / 10000
  comprobar(`malla de ${d.topologia.numVertices} vértices con normales y sombreado: < 0,5 ms por cuadro`, porCuadro < 0.5, `${(porCuadro * 1000).toFixed(1)} µs/cuadro`)
}

console.log('\n--- Deformador (límite entre cuadros) ---')
{
  const d = crearDeformadorCamiseta(ANCLAJES)
  const m1 = d.marco(crearMedidas())
  comprobar('primer cuadro válido', d.actualizar(m1, null))
  const ancho1 = d.posiciones[3 * indiceCuerpo(F_HOMBRO, COLS)] - d.posiciones[3 * indiceCuerpo(F_HOMBRO, 0)]
  const m2 = d.marco(crearMedidas({ escala: 1.5 }))
  d.actualizar(m2, null)
  const ancho2 = d.posiciones[3 * indiceCuerpo(F_HOMBRO, COLS)] - d.posiciones[3 * indiceCuerpo(F_HOMBRO, 0)]
  cerca('un salto de escala ×1,5 se limita a +8 % en un cuadro', ancho2 / ancho1, 1.08, 1e-3)
  d.reiniciar()
  d.actualizar(m2, null)
  const ancho3 = d.posiciones[3 * indiceCuerpo(F_HOMBRO, COLS)] - d.posiciones[3 * indiceCuerpo(F_HOMBRO, 0)]
  cerca('tras reiniciar no se limita', ancho3 / ancho1, 1.5, 1e-3)
  igual('marco null → no dibuja', d.actualizar(null, null), false)
}

console.log('\n--- Rendimiento ---')
{
  const d = crearDeformadorCamiseta(ANCLAJES)
  const seg = crearSeguidorBrazos()
  const cuadros = Array.from({ length: 100 }, (_, i) => crearMedidas({ giro: (i % 9) - 4, dx: i % 7 }))
  const puntos = Array.from({ length: 33 }, () => ({ x: 0.6, y: 0.5, z: 0, visibility: 0.9 }))
  const inicio = performance.now()
  for (let i = 0; i < 10000; i += 1) {
    const marco = d.marco(cuadros[i % 100])
    const brazos = seg.actualizar(puntos, i * 33, marco)
    d.actualizar(marco, brazos)
  }
  const ms = performance.now() - inicio
  const porCuadro = ms / 10000
  comprobar(`10 000 cuadros (marco + brazos + ${d.topologia.numVertices} vértices con sombreado): < 0,5 ms por cuadro`, porCuadro < 0.5, `${ms.toFixed(1)} ms en total, ${(porCuadro * 1000).toFixed(1)} µs/cuadro`)
}

console.log(`\n=== RESULTADO MALLA CAMISETA: ${fallos === 0 ? 'TODO OK' : fallos + ' FALLO(S)'} ===`)
if (fallos) process.exit(1)
