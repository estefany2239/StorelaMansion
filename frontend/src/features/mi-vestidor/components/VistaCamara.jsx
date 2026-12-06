import { useEffect, useRef } from "react";
import { dibujarEsqueleto } from "../utils/dibujarPuntos.js";

/**
 * Video en vivo + canvas con el esqueleto.
 *
 * - <video> y <canvas> ocupan la misma caja y usan object-fit: contain.
 *   El canvas toma el tamaño REAL del video (videoWidth × videoHeight), así
 *   que ambos se escalan igual y los puntos quedan alineados con el cuerpo.
 * - El efecto espejo se aplica con CSS al contenedor (.mv-espejo), a video
 *   y canvas a la vez: los puntos se dibujan en las coordenadas originales
 *   de MediaPipe sin convertirlas.
 * - El dibujo ocurre en la suscripción a cada cuadro, fuera del render de
 *   React (ver useDeteccionCorporal).
 */
export default function VistaCamara({ videoRef, suscribir, visible }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !suscribir) return undefined;
    const ctx = canvas.getContext("2d");
    const desuscribir = suscribir((resultado, conexiones) => {
      if (canvas.width !== resultado.ancho) canvas.width = resultado.ancho;
      if (canvas.height !== resultado.alto) canvas.height = resultado.alto;
      dibujarEsqueleto(ctx, resultado.puntos, conexiones, {
        ancho: canvas.width,
        alto: canvas.height,
      });
    });
    return () => {
      desuscribir();
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [suscribir]);

  // Al ocultarse (cámara detenida) se borra el último esqueleto dibujado:
  // nunca queda una imagen fija simulando que la detección sigue activa.
  useEffect(() => {
    if (visible) return;
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  }, [visible]);

  return (
    <div className={`mv-espejo${visible ? " is-visible" : ""}`} aria-hidden={!visible}>
      <video
        ref={videoRef}
        className="mv-video"
        playsInline
        muted
        autoPlay
        disablePictureInPicture
        aria-label="Vista de tu cámara en modo espejo"
      />
      <canvas ref={canvasRef} className="mv-lienzo" aria-hidden="true" />
    </div>
  );
}
