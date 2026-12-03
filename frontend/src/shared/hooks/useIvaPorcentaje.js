import { useEffect, useState } from "react";
import { obtenerIvaVigente } from "../services/api";
import { normalizarPorcentajeIva } from "../utils/totales";

// Porcentaje de IVA vigente (GET /api/envio/iva), pedido una sola vez por
// carga de la app. Mientras llega (o si falla) se usa el valor por defecto
// de utils/totales.js; el servidor recalcula siempre al crear el pedido.
let promesa = null;
let valorCache = null;

const cargar = () => {
  if (!promesa) {
    promesa = obtenerIvaVigente()
      .then((valor) => {
        valorCache = normalizarPorcentajeIva(valor);
        return valorCache;
      })
      .catch(() => {
        promesa = null; // se reintenta en el próximo montaje
        return null;
      });
  }
  return promesa;
};

export function useIvaPorcentaje() {
  const [porcentaje, setPorcentaje] = useState(valorCache);

  useEffect(() => {
    if (valorCache !== null) return undefined;
    let activo = true;
    cargar().then((valor) => {
      if (activo && valor !== null) setPorcentaje(valor);
    });
    return () => {
      activo = false;
    };
  }, []);

  return normalizarPorcentajeIva(porcentaje);
}
