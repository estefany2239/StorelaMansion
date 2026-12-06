import { useCallback, useEffect, useRef, useState } from "react";
import { crearProcesadorTorso, ESTADO_TORSO } from "../utils/medidasTorso.js";

// Cada cuánto se actualizan los valores de depuración en pantalla (solo en
// desarrollo): 4 veces por segundo basta para leerlos.
const INTERVALO_DEPURACION_MS = 250;

/**
 * Etapa 3: orientación frontal y medidas del torso.
 *
 * Se SUSCRIBE a useDeteccionCorporal (no lo modifica): en cada cuadro
 * analizado calcula orientación y medidas con crearProcesadorTorso.
 *
 * Igual que la detección, los datos de cada cuadro NO van al estado de
 * React (sería renderizar 30 veces por segundo):
 * - medidasRef.current: últimas medidas válidas, o null si la persona no
 *   está de frente o el torso está incompleto.
 * - suscribir(fn): fn(salida) en cada cuadro, con la salida completa del
 *   procesador ({ estado, valido, anguloGiro, metodoGiro, marcaTiempo,
 *   medidas }). Pensado para la futura camiseta.
 * - estadoTorso (estado de React): solo cambia cuando cambia el estado
 *   confirmado, para el indicador visual.
 * - depuracion: valores para mostrar en pantalla, SOLO en desarrollo
 *   (siempre null en producción).
 *
 * @param {Function} suscribirDeteccion  `suscribir` de useDeteccionCorporal.
 * @param {{activo: boolean}} opciones   true mientras la detección está activa.
 */
export function useMedidasTorso(suscribirDeteccion, { activo = false } = {}) {
  const [estadoTorso, setEstadoTorso] = useState(ESTADO_TORSO.SIN_PERSONA);
  const [depuracion, setDepuracion] = useState(null);
  const medidasRef = useRef(null);
  const suscriptoresRef = useRef(new Set());

  const suscribir = useCallback((fn) => {
    suscriptoresRef.current.add(fn);
    return () => suscriptoresRef.current.delete(fn);
  }, []);

  useEffect(() => {
    if (!activo || !suscribirDeteccion) return undefined;

    const procesador = crearProcesadorTorso();
    let estadoPrevio = null;
    let ultimaDepuracion = 0;

    const desuscribir = suscribirDeteccion((resultado) => {
      const salida = procesador.procesar(resultado);
      medidasRef.current = salida.medidas;

      suscriptoresRef.current.forEach((fn) => {
        try {
          fn(salida);
        } catch (e) {
          console.error("MI VESTIDOR — medidas:", e?.name, e?.message);
        }
      });

      if (salida.estado !== estadoPrevio) {
        estadoPrevio = salida.estado;
        setEstadoTorso(salida.estado);
      }

      if (import.meta.env.DEV) {
        const ahora = performance.now();
        if (ahora - ultimaDepuracion >= INTERVALO_DEPURACION_MS) {
          ultimaDepuracion = ahora;
          setDepuracion({
            anguloGiro: salida.anguloGiro,
            metodoGiro: salida.metodoGiro,
            dimensiones: salida.medidas?.dimensiones ?? null,
            inclinacion: salida.medidas?.inclinacion ?? null,
          });
        }
      }
    });

    // Al detenerse la cámara o desmontarse: sin datos viejos.
    return () => {
      desuscribir();
      procesador.reiniciar();
      medidasRef.current = null;
      setEstadoTorso(ESTADO_TORSO.SIN_PERSONA);
      setDepuracion(null);
    };
  }, [activo, suscribirDeteccion]);

  return {
    estadoTorso: activo ? estadoTorso : ESTADO_TORSO.SIN_PERSONA,
    medidasRef,
    suscribir,
    depuracion: activo ? depuracion : null,
  };
}
