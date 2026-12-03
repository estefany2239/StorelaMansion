import { formatearPorcentajeIva } from "../../utils/totales";
import "../../styles/totales.css";

const pesos = (valor) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(Number(valor) || 0);

/**
 * Desglose Subtotal / IVA (x%) / Envío / Total (+ filas extra como Abonado o
 * Saldo). Recibe valores ya calculados (por el servidor o por
 * utils/totales.js); no calcula nada. La fila de IVA solo aparece si
 * valorIva > 0, así los pedidos antiguos se ven igual que antes.
 *
 * props.totales: { subtotal, ivaPorcentaje, valorIva, costoEnvio,
 *                  envioPendiente, total }
 * props.extras:  [{ etiqueta, valor, clave? }] filas secundarias al final.
 */
export default function DesgloseTotales({
  totales,
  extras = [],
  mostrarEnvio = true,
  etiquetaTotal,
  textoEnvioPendiente = "Por confirmar",
  formatear = pesos,
  className = "",
}) {
  if (!totales) return null;
  const valorIva = Number(totales.valorIva) || 0;
  const envioPendiente = Boolean(totales.envioPendiente);
  const etiqueta =
    etiquetaTotal || (mostrarEnvio && envioPendiente ? "Total productos" : "Total");

  return (
    <dl className={`desglose-totales ${className}`.trim()}>
      <div className="desglose-totales__fila">
        <dt>Subtotal</dt>
        <dd>{formatear(totales.subtotal)}</dd>
      </div>
      {valorIva > 0 && (
        <div className="desglose-totales__fila desglose-totales__fila--iva">
          <dt>IVA ({formatearPorcentajeIva(totales.ivaPorcentaje)}%)</dt>
          <dd>{formatear(valorIva)}</dd>
        </div>
      )}
      {mostrarEnvio && (
        <div className="desglose-totales__fila">
          <dt>Envío</dt>
          <dd>
            {envioPendiente
              ? textoEnvioPendiente
              : totales.costoEnvio === null || totales.costoEnvio === undefined
                ? "—"
                : Number(totales.costoEnvio) > 0
                ? formatear(totales.costoEnvio)
                : "Sin costo"}
          </dd>
        </div>
      )}
      <div className="desglose-totales__fila desglose-totales__fila--total">
        <dt>{etiqueta}</dt>
        <dd>{formatear(totales.total)}</dd>
      </div>
      {extras.map(({ etiqueta: texto, valor, clave }) => (
        <div key={clave || texto} className="desglose-totales__fila desglose-totales__fila--secundaria">
          <dt>{texto}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}
