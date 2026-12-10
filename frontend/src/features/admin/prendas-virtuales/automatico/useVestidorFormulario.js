// MI VESTIDOR en el formulario de Productos (etapa 3, T7).
//
// Estado por COLOR de la prenda virtual:
//   analizando → lista (aprobada, se registra al guardar) | no-apta (motivos)
//   lista → registrando → registrada | error-registro
// El análisis empieza al elegir una foto en la galería de un color
// (AgregadorFotos → onArchivosSeleccionados) y corre en un Web Worker
// (preparacion.js). Nunca bloquea ni condiciona el guardado del producto.
//
// Reglas:
// - Solo categorías con tipo de prenda registrado (hoy, Camisetas).
// - Si se eligen varias fotos a la vez, se analizan en orden hasta la primera
//   aprobada (las demás suelen ser espalda o detalle).
// - Un color con prenda aprobada o registrada no se reemplaza con fotos
//   nuevas: hay que «Quitar» primero (evita que una foto de detalle subida
//   después borre la buena).

import { useCallback, useEffect, useRef, useState } from "react";
// La preparación (reglas, geometría, malla) se descarga solo cuando se elige
// una foto: así no entra en el paquete principal de la tienda.
const cargarPreparacion = () => import("./preparacion.js");
import {
  ESTADO_VESTIDOR_COLOR as ESTADO, claveColor, estadoDesdeResultado, registrarPrendasAprobadas, resumenRegistro,
} from "./registroVestidor.js";
import { obtenerTipoPorCategoria } from "../../../mi-vestidor/tipos/registroTipos.js";
import { categoriaCatalogo } from "../../../../shared/hooks/useCatalogo.js";
import {
  obtenerPrendasVirtualesAdmin, registrarPrendaVirtualAdmin, eliminarPrendaVirtualAdmin,
} from "../../../../shared/services/api.js";
import { subirImagenCloudinary } from "../../../../shared/services/cloudinary.js";

const ESPERA_ANALISIS_MS = 30_000;

export default function useVestidorFormulario({ categoria }) {
  const idCategoria = categoriaCatalogo(categoria);
  const compatible = Boolean(categoria) && obtenerTipoPorCategoria(idCategoria) !== null;

  // { [claveColor]: { estado, color, archivo, motivos, avisos, resultado, registrada } }
  const [colores, setColores] = useState({});
  const coloresRef = useRef({});
  const controladores = useRef(new Map()); // claveColor → AbortController
  const analisis = useRef(new Map()); // claveColor → Promise
  const [tablaDisponible, setTablaDisponible] = useState(null);

  // coloresRef es la fuente de verdad (se lee después de un await, antes de
  // que React vuelva a dibujar); el estado solo sirve para dibujar.
  const actualizar = useCallback((clave, cambio) => {
    const actuales = coloresRef.current;
    const siguiente = { ...actuales };
    if (cambio === null) delete siguiente[clave];
    else siguiente[clave] = { ...(actuales[clave] ?? {}), ...cambio };
    coloresRef.current = siguiente;
    setColores(siguiente);
  }, []);

  const cancelarTodo = useCallback(() => {
    controladores.current.forEach((c) => c.abort());
    controladores.current.clear();
    analisis.current.clear();
  }, []);

  useEffect(() => cancelarTodo, [cancelarTodo]);

  /** Analiza las fotos elegidas para un color. */
  const analizar = useCallback(
    (color, archivos) => {
      if (!compatible) return;
      const clave = claveColor(color);
      const lista = Array.from(archivos ?? []).filter(Boolean);
      if (!clave || !lista.length) return;
      const actual = coloresRef.current[clave]?.estado;
      if (actual === ESTADO.LISTA || actual === ESTADO.REGISTRADA || actual === ESTADO.REGISTRANDO) return;

      controladores.current.get(clave)?.abort();
      const control = new AbortController();
      controladores.current.set(clave, control);
      actualizar(clave, { estado: ESTADO.ANALIZANDO, color, archivo: lista[0].name ?? "", motivos: [], avisos: [], resultado: null });

      const tarea = (async () => {
        let ultimo = null;
        for (const archivo of lista) {
          actualizar(clave, { archivo: archivo.name ?? "" });
          let resultado;
          try {
            const { prepararFoto } = await cargarPreparacion();
            resultado = await prepararFoto(archivo, { categoria: idCategoria, signal: control.signal });
          } catch (error) {
            if (error?.name === "AbortError") return;
            ultimo = { estado: ESTADO.ERROR, archivo: archivo.name ?? "", motivos: [{ codigo: "error", mensaje: error?.message || "No se pudo analizar la foto." }], avisos: [], resultado: null };
            continue;
          }
          ultimo = estadoDesdeResultado(resultado, archivo.name ?? "");
          if (ultimo.estado === ESTADO.LISTA) break;
        }
        if (control.signal.aborted || !ultimo) return;
        actualizar(clave, { ...ultimo, color });
      })().finally(() => {
        if (controladores.current.get(clave) === control) {
          controladores.current.delete(clave);
          analisis.current.delete(clave);
        }
      });
      analisis.current.set(clave, tarea);
    },
    [compatible, idCategoria, actualizar],
  );

  /** Prendas ya registradas de un producto (al editar). */
  const cargarRegistradas = useCallback(
    async (idProducto) => {
      if (!idProducto) return;
      try {
        const { tablaDisponible: disponible, prendas } = await obtenerPrendasVirtualesAdmin(idProducto);
        setTablaDisponible(Boolean(disponible));
        for (const prenda of prendas ?? []) {
          const clave = claveColor(prenda.color);
          if (coloresRef.current[clave]) continue; // ya hay un análisis nuevo
          actualizar(clave, {
            estado: ESTADO.REGISTRADA, color: prenda.color, archivo: "", motivos: [],
            avisos: prenda.informe?.avisos ?? [], resultado: null, registrada: prenda,
          });
        }
      } catch {
        // Sin permiso o sin conexión: el formulario sigue funcionando.
        setTablaDisponible(null);
      }
    },
    [actualizar],
  );

  /**
   * Registra las prendas aprobadas de los colores indicados (después de
   * guardar el producto). Espera, como máximo 30 s, los análisis en curso.
   * Devuelve { mensaje, tipo } o null si no había nada que registrar.
   * Nunca lanza: cualquier fallo se informa en el resumen.
   */
  const registrarPendientes = useCallback(
    async (idProducto, { nombreProducto, colores: coloresProducto }) => {
      if (!compatible) return null;
      try {
        const enCurso = [...analisis.current.values()];
        if (enCurso.length) {
          await Promise.race([Promise.allSettled(enCurso), new Promise((r) => setTimeout(r, ESPERA_ANALISIS_MS))]);
        }
        const vigentes = new Map((coloresProducto ?? []).map((c) => [claveColor(c), c]));
        const candidatas = Object.entries(coloresRef.current)
          .filter(([clave, d]) => vigentes.has(clave) && (d.estado === ESTADO.LISTA || d.estado === ESTADO.ERROR_REGISTRO) && d.resultado)
          .map(([clave, d]) => ({ clave, color: vigentes.get(clave), resultado: d.resultado }));
        if (!candidatas.length) return null;
        candidatas.forEach(({ clave }) => actualizar(clave, { estado: ESTADO.REGISTRANDO }));
        const resultados = await registrarPrendasAprobadas(idProducto, candidatas, { categoria, nombreProducto }, {
          subirTextura: subirImagenCloudinary,
          registrar: registrarPrendaVirtualAdmin,
        });
        resultados.forEach((r, i) => {
          const { clave } = candidatas[i];
          if (r.ok) actualizar(clave, { estado: ESTADO.REGISTRADA, registrada: r.prenda, motivos: [] });
          else actualizar(clave, { estado: ESTADO.ERROR_REGISTRO, motivos: [{ codigo: "registro", mensaje: r.error }] });
        });
        return resumenRegistro(resultados);
      } catch (error) {
        return { mensaje: `El producto se guardó, pero MI VESTIDOR falló: ${error?.message || "error desconocido"}.`, tipo: "error" };
      }
    },
    [compatible, categoria, actualizar],
  );

  /** Quita el análisis de un color y, si estaba registrada, la prenda virtual. */
  const quitar = useCallback(
    async (color) => {
      const clave = claveColor(color);
      const datos = coloresRef.current[clave];
      controladores.current.get(clave)?.abort();
      if (datos?.registrada?.id) {
        await eliminarPrendaVirtualAdmin(datos.registrada.id); // lanza si falla: lo informa quien llama
      }
      actualizar(clave, null);
    },
    [actualizar],
  );

  const reiniciar = useCallback(() => {
    cancelarTodo();
    coloresRef.current = {};
    setColores({});
    setTablaDisponible(null);
  }, [cancelarTodo]);

  const estadoDe = useCallback((color) => colores[claveColor(color)] ?? null, [colores]);

  return { compatible, tablaDisponible, estadoDe, analizar, cargarRegistradas, registrarPendientes, quitar, reiniciar };
}
