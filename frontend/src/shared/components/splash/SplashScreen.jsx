import { useCallback, useEffect, useState } from "react";
import { Store } from "lucide-react";

import { Corona } from "../../../public/Landing";
import { marcarSplashVisto } from "./splashSesion";

import "./SplashScreen.css";

/* =========================================================
   SPLASH SCREEN - STORE LA MANSIÓN
   Overlay de entrada de la tienda. La app se monta debajo; este
   componente solo la cubre y se retira del DOM al terminar
   (onTerminar). Cuándo mostrarlo lo decide App con debeMostrarSplash()
   (splashSesion.js): una vez por sesión de navegador.
   ========================================================= */

// Tiempos (ms). Secuencia ≈ 2,6 s + salida 0,5 s; si el catálogo no está
// listo se espera como máximo hasta 3,0 s, de modo que el total nunca
// pasa de 3,5 s.
const FIN_SECUENCIA = 2600;
const LIMITE_ESPERA = 3000;
const SALIDA = 500;
const SALIDA_RAPIDA = 250;
// prefers-reduced-motion: solo fade, ≈ 1,2 s en total.
const FIN_SECUENCIA_REDUCIDA = 800;
const SALIDA_REDUCIDA = 400;

const prefiereMenosMovimiento = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Curvas doradas de una esquina (la inferior derecha es la misma
   rotada 180°). Arcos paralelos de grosor decreciente. */
function CurvasEsquina({ idDegradado }) {
  const arcos = [
    { radio: 92, grosor: 0.8, opacidad: 0.55 },
    { radio: 112, grosor: 0.9, opacidad: 0.7 },
    { radio: 134, grosor: 3.2, opacidad: 1 },
    { radio: 150, grosor: 0.9, opacidad: 0.75 },
    { radio: 168, grosor: 0.7, opacidad: 0.5 },
    { radio: 190, grosor: 0.6, opacidad: 0.35 },
  ];

  return (
    <svg viewBox="0 0 240 240" preserveAspectRatio="xMinYMin meet" focusable="false">
      <defs>
        <linearGradient id={idDegradado} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f3dc8a" />
          <stop offset="45%" stopColor="#d4af37" />
          <stop offset="100%" stopColor="#8a6a1c" />
        </linearGradient>
      </defs>
      {arcos.map(({ radio, grosor, opacidad }) => {
        const control = radio * 0.75;
        return (
          <path
            key={radio}
            d={`M0 ${radio} C ${control} ${control}, ${control} ${control}, ${radio} 0`}
            fill="none"
            stroke={`url(#${idDegradado})`}
            strokeWidth={grosor}
            strokeLinecap="round"
            opacity={opacidad}
          />
        );
      })}
    </svg>
  );
}

export default function SplashScreen({ listo = true, onTerminar }) {
  const [reducido] = useState(prefiereMenosMovimiento);
  const [secuenciaTerminada, setSecuenciaTerminada] = useState(false);
  const [esperaAgotada, setEsperaAgotada] = useState(false);
  const [cerradoManual, setCerradoManual] = useState(false);

  // Se marca como visto al montarse (no en el render) para respetar
  // StrictMode y no depender de que la animación termine.
  useEffect(() => {
    marcarSplashVisto();
  }, []);

  // Línea de tiempo.
  useEffect(() => {
    const fin = setTimeout(
      () => setSecuenciaTerminada(true),
      reducido ? FIN_SECUENCIA_REDUCIDA : FIN_SECUENCIA
    );
    const limite = setTimeout(() => setEsperaAgotada(true), LIMITE_ESPERA);
    return () => {
      clearTimeout(fin);
      clearTimeout(limite);
    };
  }, [reducido]);

  // Con movimiento reducido no se espera al catálogo (≈ 1,2 s en total).
  const saliendo =
    cerradoManual ||
    (secuenciaTerminada && (reducido || listo || esperaAgotada));
  const duracionSalida = cerradoManual
    ? SALIDA_RAPIDA
    : reducido
      ? SALIDA_REDUCIDA
      : SALIDA;

  // Al empezar la salida, se desmonta cuando termina el fade.
  useEffect(() => {
    if (!saliendo) return undefined;
    const retirar = setTimeout(() => onTerminar?.(), duracionSalida);
    return () => clearTimeout(retirar);
  }, [saliendo, duracionSalida, onTerminar]);

  const cerrar = useCallback(() => setCerradoManual(true), []);

  // Escape / Enter lo cierran de inmediato.
  useEffect(() => {
    const alPulsar = (evento) => {
      if (evento.key === "Escape" || evento.key === "Enter") cerrar();
    };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [cerrar]);

  // Bloquea el scroll del body mientras está montado.
  useEffect(() => {
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, []);

  const clases = [
    "splash",
    reducido ? "splash--reducido" : "",
    saliendo ? "splash--saliendo" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={clases}
      role="status"
      aria-label="Cargando Store La Mansión"
      style={{ "--splash-salida": `${duracionSalida}ms` }}
      onClick={cerrar}
    >
      <div className="splash-curvas splash-curvas--arriba" aria-hidden="true">
        <CurvasEsquina idDegradado="splash-oro-arriba" />
      </div>
      <div className="splash-curvas splash-curvas--abajo" aria-hidden="true">
        <CurvasEsquina idDegradado="splash-oro-abajo" />
      </div>

      <div className="splash-centro" aria-hidden="true">
        <div className="splash-logo">
          <svg className="splash-aro" viewBox="0 0 100 100" focusable="false">
            <circle cx="50" cy="50" r="46" pathLength="100" />
          </svg>
          <Store className="splash-tienda" strokeWidth={1.6} />
          <span className="splash-corona">
            <Corona />
          </span>
        </div>

        <p className="splash-titulo">Store La Mansión</p>
        <span className="splash-linea" />
        <p className="splash-lema">Elegancia • Moda • Estilo</p>
      </div>
    </div>
  );
}
