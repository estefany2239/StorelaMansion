// Filtro «One Euro» (Casiez, Roussel y Vogel, CHI 2012) para suavizar
// valores que llegan en tiempo real con ruido, como los landmarks.
//
// Es un filtro de paso bajo cuya frecuencia de corte se adapta a la
// velocidad: con la persona quieta suaviza mucho (elimina el temblor) y
// cuando se mueve rápido suaviza poco (casi sin retraso). Una media móvil
// fija obliga a elegir entre temblor o retraso; este filtro reduce ambos.
//
// Parámetros:
// - minCorte (Hz): corte mínimo. Menor = más suave en reposo, más retraso.
// - beta: cuánto sube el corte con la velocidad. Mayor = menos retraso al
//   moverse. Está pensado para valores en PÍXELES por segundo.
// - corteDerivada (Hz): corte con el que se suaviza la velocidad.

export const OPCIONES_SUAVIZADO = { minCorte: 1.2, beta: 0.02, corteDerivada: 1.0 };

// Si dos cuadros llegan con la misma marca de tiempo (o desordenados), se
// supone el intervalo de un cuadro a 30 FPS para no dividir entre cero.
const DT_RESPALDO = 1 / 30;

const alfa = (corte, dt) => {
  const tau = 1 / (2 * Math.PI * corte);
  return 1 / (1 + tau / dt);
};

export function crearFiltroUnEuro(opciones = {}) {
  const { minCorte, beta, corteDerivada } = { ...OPCIONES_SUAVIZADO, ...opciones };
  let previo = null;
  let derivadaPrevia = 0;
  let tiempoPrevio = null;

  return {
    // valor: número; tiempoMs: marca de tiempo en milisegundos.
    filtrar(valor, tiempoMs) {
      if (previo === null || !Number.isFinite(previo)) {
        previo = valor;
        derivadaPrevia = 0;
        tiempoPrevio = tiempoMs;
        return valor;
      }
      let dt = (tiempoMs - tiempoPrevio) / 1000;
      if (!(dt > 0)) dt = DT_RESPALDO;
      else tiempoPrevio = tiempoMs;

      const derivada = (valor - previo) / dt;
      const derivadaSuave = derivadaPrevia + alfa(corteDerivada, dt) * (derivada - derivadaPrevia);
      const corte = minCorte + beta * Math.abs(derivadaSuave);
      const suave = previo + alfa(corte, dt) * (valor - previo);

      previo = suave;
      derivadaPrevia = derivadaSuave;
      return suave;
    },
    reiniciar() {
      previo = null;
      derivadaPrevia = 0;
      tiempoPrevio = null;
    },
  };
}
