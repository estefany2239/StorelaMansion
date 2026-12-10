import { useEffect, useRef, useState } from "react";
import { ESTADO_CAPA } from "../render/capaCamiseta.js";
// La capa se elige por el tipo de la prenda (camiseta → crearCapaCamiseta,
// buzo → crearCapaBuzo); la camiseta conserva exactamente su capa.
import { crearCapaPrenda } from "../render/capaPrenda.js";

/**
 * Etapa 4: camiseta virtual sobre la cámara.
 *
 * Conecta la capa de la camiseta (render/capaCamiseta.js) con las
 * suscripciones YA existentes de las etapas 2 y 3, sin modificarlas:
 * - suscribirDeteccion (useDeteccionCorporal.suscribir): codos.
 * - suscribirTorso (useMedidasTorso.suscribir): hombros, caderas y validez.
 * La capa empareja ambos por marcaTiempo.
 *
 * Ciclo de vida (un efecto = una capa):
 * - Se crea solo si hay prenda virtual Y la detección está activa: Three.js,
 *   el JSON y la textura se descargan recién entonces.
 * - Se destruye (suscripciones, GPU, contexto WebGL y lienzo) al detener la
 *   cámara, cambiar de prenda, cerrar el modal o desmontar. En StrictMode el
 *   montaje doble crea y destruye una capa completa: nunca quedan dos.
 * - Los fallos de la capa solo cambian `estado`: la cámara sigue.
 *
 * @param contenedorRef  ref al <div> de la capa (CapaCamiseta).
 * @param opciones { prenda, activo, suscribirDeteccion, suscribirTorso,
 *                   sinTextura, alambre, abdomen }
 *   abdomen: forma del abdomen elegida (0 = recta … 1 = curva). Se aplica en
 *   vivo, sin recrear la capa, y solo vive en memoria.
 * @returns { estado: 'sin-prenda' | 'inactiva' | 'cargando' | 'lista' | 'error',
 *            error: { codigo, mensaje } | null,
 *            estadisticas (solo desarrollo) }
 */
export function useCamiseta(
  contenedorRef,
  { prenda, activo, suscribirDeteccion, suscribirTorso, sinTextura = false, alambre = false, abdomen = 0 },
) {
  // Estado informado por la capa actual; null mientras carga o sin capa.
  const [estadoCapa, setEstadoCapa] = useState(null);
  const [estadisticas, setEstadisticas] = useState(null);
  const capaRef = useRef(null);

  // Los modos de desarrollo se leen al crear la capa y se aplican en vivo
  // con establecerModo (cambiarlos no recrea la capa).
  const modoRef = useRef({ sinTextura, alambre });
  useEffect(() => {
    modoRef.current = { sinTextura, alambre };
    capaRef.current?.establecerModo({ sinTextura, alambre });
  }, [sinTextura, alambre]);

  // Forma del abdomen: igual que los modos, se lee al crear la capa y se
  // aplica en vivo (cambiarla no recrea la capa ni reinicia la cámara).
  const abdomenRef = useRef(abdomen);
  useEffect(() => {
    abdomenRef.current = abdomen;
    capaRef.current?.establecerAbdomen(abdomen);
  }, [abdomen]);

  useEffect(() => {
    const contenedor = contenedorRef.current;
    if (!prenda || !activo || !contenedor || !suscribirDeteccion || !suscribirTorso) return undefined;

    let capa;
    try {
      capa = crearCapaPrenda({
        contenedor,
        prenda,
        sinTextura: modoRef.current.sinTextura,
        alambre: modoRef.current.alambre,
        abdomen: abdomenRef.current,
        alCambiarEstado: (e) => {
          if (e.estado !== ESTADO_CAPA.DESTRUIDA) setEstadoCapa(e);
        },
      });
    } catch (error) {
      console.error("MI VESTIDOR — camiseta:", error?.name, error?.message);
      queueMicrotask(() => setEstadoCapa({ estado: ESTADO_CAPA.ERROR, codigo: "proceso", mensaje: "No se pudo preparar la prenda virtual." }));
      return undefined;
    }
    capaRef.current = capa;

    const desuscribirTorso = suscribirTorso(capa.torso);
    const desuscribirDeteccion = suscribirDeteccion(capa.deteccion);

    let intervalo;
    if (import.meta.env.DEV) {
      intervalo = setInterval(() => setEstadisticas(capa.estadisticas()), 500);
    }

    return () => {
      desuscribirTorso();
      desuscribirDeteccion();
      clearInterval(intervalo);
      capa.destruir();
      if (capaRef.current === capa) capaRef.current = null;
      setEstadoCapa(null);
      setEstadisticas(null);
    };
  }, [contenedorRef, prenda, activo, suscribirDeteccion, suscribirTorso]);

  let estado;
  if (!prenda) estado = "sin-prenda";
  else if (!activo) estado = "inactiva";
  else if (!estadoCapa) estado = "cargando";
  else estado = estadoCapa.estado === ESTADO_CAPA.LISTA ? "lista" : "error";

  return {
    estado,
    error: estado === "error" ? { codigo: estadoCapa.codigo, mensaje: estadoCapa.mensaje } : null,
    estadisticas: estado === "lista" ? estadisticas : null,
  };
}
