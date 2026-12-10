import { useCallback, useEffect, useRef, useState } from "react";
import { RESTRICCIONES_CAMARA } from "../utils/configMediapipe.js";
import {
  comprobarSoporteCamara,
  ERROR_CAMARA_DESCONECTADA,
  traducirErrorCamara,
} from "../utils/erroresCamara.js";

/**
 * Ciclo de vida de la cámara de MI VESTIDOR.
 *
 * estado: 'inactiva' | 'solicitando' | 'activa' | 'error'
 *
 * Reglas (CONSTITUTION 5 y 6):
 * - La cámara SOLO se pide cuando se llama a iniciar(), y iniciar() solo se
 *   llama desde un clic. Nunca desde un useEffect: así tampoco hay doble
 *   solicitud por StrictMode.
 * - detener() libera todas las pistas y se puede llamar varias veces.
 * - Al desmontar (cerrar el probador, cambiar de producto, salir del
 *   detalle) la cámara se libera siempre.
 */
export function useCamara() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  // Número de solicitud: cada iniciar() o detener() lo incrementa. Si la
  // persona cierra mientras el navegador pregunta por el permiso, la
  // promesa se resuelve después con un número viejo y la pista recibida
  // se detiene de inmediato (evita cámaras "huérfanas").
  const solicitudRef = useRef(0);
  const montadoRef = useRef(false);
  const [estado, setEstado] = useState("inactiva");
  const [error, setError] = useState(null);

  // Detiene las pistas y desconecta el video. Sin estado de React: se puede
  // usar también en la limpieza del desmontaje.
  const liberar = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((pista) => {
        pista.onended = null;
        pista.stop();
      });
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {
        // no-op
      }
      video.srcObject = null;
    }
  }, []);

  const fallar = useCallback((errorTraducido) => {
    liberar();
    if (!montadoRef.current) return;
    setError(errorTraducido);
    setEstado("error");
  }, [liberar]);

  const detener = useCallback(() => {
    solicitudRef.current += 1; // invalida cualquier solicitud en curso
    liberar();
    if (!montadoRef.current) return;
    setError(null);
    setEstado("inactiva");
  }, [liberar]);

  const iniciar = useCallback(async () => {
    const problema = comprobarSoporteCamara(window);
    if (problema) {
      fallar(problema);
      return false;
    }

    const id = ++solicitudRef.current;
    liberar();
    setError(null);
    setEstado("solicitando");

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(RESTRICCIONES_CAMARA);
    } catch (e) {
      if (id === solicitudRef.current) fallar(traducirErrorCamara(e));
      return false;
    }

    // Se cerró o se detuvo mientras se esperaba el permiso.
    if (id !== solicitudRef.current || !montadoRef.current) {
      stream.getTracks().forEach((pista) => pista.stop());
      return false;
    }

    streamRef.current = stream;
    stream.getVideoTracks().forEach((pista) => {
      pista.onended = () => {
        if (streamRef.current === stream) fallar(ERROR_CAMARA_DESCONECTADA);
      };
    });

    const video = videoRef.current;
    if (!video) {
      fallar(traducirErrorCamara(null));
      return false;
    }
    video.srcObject = stream;
    try {
      await video.play();
    } catch (e) {
      if (id === solicitudRef.current) fallar(traducirErrorCamara(e));
      return false;
    }
    if (id !== solicitudRef.current) return false;

    setEstado("activa");
    return true;
  }, [fallar, liberar]);

  // Liberación garantizada al desmontar.
  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      solicitudRef.current += 1;
      liberar();
    };
  }, [liberar]);

  return { videoRef, estado, error, iniciar, detener };
}
