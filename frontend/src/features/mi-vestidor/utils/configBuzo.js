import { CONFIG_CAMISETA } from "./configCamiseta.js";

// Configuración del BUZO virtual de MI VESTIDOR (manga larga).
//
// Solo datos. Parte de una COPIA de la configuración de la camiseta (no la
// modifica: CONFIG_CAMISETA sigue congelada e intacta) y cambia lo que es
// propio del buzo: el largo de la prenda y la manga larga articulada.
// La lógica está en anclajesBuzo.js, brazosBuzo.js y mallaBuzo.js.
// Como en la camiseta, son valores INICIALES de calibración.

export const CONFIG_BUZO = Object.freeze({
  ...CONFIG_CAMISETA,

  cuerpo: Object.freeze({
    ...CONFIG_CAMISETA.cuerpo,
    // El buzo llega a las caderas (la camiseta de referencia es un crop top:
    // 0,78). 1 = el canalé de la cintura sobre la línea de las caderas.
    largoPrenda: 1.0,
    // Hombro caído: la costura de la sisa queda más afuera de la articulación
    // que en la camiseta (0,15).
    ensancheHombro: 0.2,
  }),

  // Manga larga: 6 columnas × 30 filas por manga (7 × 31 = 217 vértices):
  // densidad suficiente para que el codo se doble en varias filas.
  // Filas: una de solape dentro del cuerpo, `filasHombro` en la copa de la
  // manga (de la costura hasta `tramoHombro`) y el resto, horizontales, hasta
  // el puño. Así la línea del codo es perpendicular a la manga.
  manga: Object.freeze({
    columnas: 6,
    filas: 30,
    solape: 0.03, // la raíz se mete este tanto en el cuerpo (tapa la unión)
    filasHombro: 4,
    tramoHombro: 0.14,
    // Copa de la manga: de la costura (t = 0, pegada al torso) al brazo
    // (t = zonaRaiz) la tela pasa gradualmente de una a otro.
    zonaRaiz: 0.12,
    // Brazo muy elevado (giro del brazo respecto al reposo entre `desde` y
    // `hasta` grados): la zona de la copa se reduce hasta `factor` ×
    // zonaRaiz, para que la copa siga al brazo y no cuelgue de la costura.
    // Axila: la columna interior de la manga (costura bajo el brazo) pasa
    // del costado del torso al brazo en `largo` (en t, en vez de zonaRaiz);
    // las columnas intermedias interpolan con (m / columnas)^curva. Cubre el
    // triángulo entre la sisa y el brazo al separarlo del cuerpo. curva 3:
    // con 2 o menos la tela bajo el brazo levantado se pliega (pruebas).
    // anclaje: al separar el brazo (de `desde` a `hasta` grados respecto
    // al reposo), la tela de la axila parte de la COSTURA de la sisa y no de
    // la manga colgante (que queda por debajo de la axila): sin «vela» bajo
    // el brazo levantado ni torso ensanchado, y sin volver a abrir el hueco.
    zonaAxila: Object.freeze({ largo: 0.5, curva: 3, anclaje: Object.freeze({ desde: 10, hasta: 80 }) }),
    // Codo: en ±ancho × min(brazo, antebrazo) alrededor del codo, el lado
    // exterior gira alrededor de la articulación (arco, no se separa del
    // brazo) y el interior mezcla los marcos de brazo y antebrazo (la tela
    // se recoge sin cruzarse). Sin esto, muesca y pliegues con el codo muy
    // doblado.
    mezclaCodo: Object.freeze({ ancho: 0.3 }),
    copaElevada: Object.freeze({ desde: 75, hasta: 140, factor: 0.25 }),
    // Codo: fracción del largo de la manga (de la axila al puño) donde se
    // dobla. NO es una medida de la foto (el codo no se ve en la prenda):
    // proporción anatómica media (brazo ≈ 55 % de hombro → muñeca, menos la
    // copa de la manga). Se calibra en cámara.
    codo: 0.47,
    // Redondeo del codo: radio de la curva (fracción del tramo más corto,
    // brazo o antebrazo). 0 = bisagra angulosa.
    radioCodo: 0.2,
    // Escala de cada tramo respecto a la foto (brazo hacia la cámara → menor).
    escalaMin: 0.55,
    escalaMax: 1.25,
    // Flexión máxima del antebrazo respecto al brazo (grados).
    flexionMax: 150,
  }),

  // Seguimiento de codos y muñecas (brazosBuzo.js). Mismo umbral, retención
  // y transición que la camiseta; suavizado PROPIO de los brazos.
  brazos: Object.freeze({
    ...CONFIG_CAMISETA.brazos,
    // One Euro 2D con zona muerta (crearFiltroBrazo). Medido con
    // tests/utils/movimientoSintetico.mjs a 30 FPS y 640 px, ruido de 1,5 y
    // 3,2 px: frente al suavizado general (1,2 Hz / 0,02 / 1 Hz) el error
    // del puño en movimiento rápido baja de ~27 a ~5 px (P95) y el temblor
    // en reposo también baja (0,41 → 0,25 px).
    suavizado: Object.freeze({
      minCorte: 0.8, // Hz, persona quieta: estable
      beta: 0.2, // apertura por px/s por encima de la zona muerta
      corteDerivada: 8, // Hz: la velocidad se estima en 1–2 cuadros
      zonaMuerta: 200, // px/s (cuadro de 640 px): por debajo, temblor
      anchoReferencia: 640,
    }),
    // Pérdida breve de un punto en pleno movimiento: se prolonga el
    // movimiento hasta 3 cuadros (la velocidad se reduce × 0,7 por cuadro).
    extrapolacion: Object.freeze({ cuadros: 3, decaimiento: 0.7 }),
  }),
});
