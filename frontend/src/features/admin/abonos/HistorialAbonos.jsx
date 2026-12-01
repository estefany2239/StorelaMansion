import { Banknote, Landmark, QrCode, ReceiptText } from "lucide-react";
import "./Abonos.css";
import Tooltip from '../../../shared/components/tooltip/Tooltip';

const formatearPrecio = (valor) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  }).format(Number(valor) || 0);

// Fecha y hora por separado (dos líneas en la tabla).
const partirFechaHora = (valor) => {
  if (!valor) return { fecha: "—", hora: "" };

  const fecha = new Date(String(valor).replace(" ", "T"));

  if (Number.isNaN(fecha.getTime())) {
    return { fecha: String(valor), hora: "" };
  }

  const soloFecha = /^\d{4}-\d{2}-\d{2}$/.test(String(valor));

  return {
    fecha: fecha.toLocaleDateString("es-CO", { dateStyle: "medium" }),
    hora: soloFecha ? "" : fecha.toLocaleTimeString("es-CO", { timeStyle: "short" })
  };
};

/* =========================================================
   TABLA DE MOVIMIENTOS DE ABONOS
   La usan la ventana "Abonos del pedido" (Pedidos y módulo
   Abonos) y la sección "Historial de abonos" del detalle del
   pedido. Recibe el historial tal como lo devuelve
   GET /api/pedidos/:id/abonos (el más reciente primero). Solo
   presentación: no calcula saldos ni cambia estados.
   ========================================================= */

const ESTADO_CORRECCION = "Corrección solicitada";

// Nombre corto del método para mostrar; el texto completo va al tooltip.
// "Contra entrega - Abono 50% - QR" -> "Contra entrega · QR".
const metodoCorto =(metodo) => {
  const partes = String(metodo || "")
    .split(" - ")
    .map((parte) => parte.trim())
    .filter(Boolean);
  if (partes.length === 0) return "—";
  if (partes.length === 1) return partes[0];
  return `${partes[0]} · ${partes[partes.length - 1]}`;
};

const IconoMetodo = ({ metodo }) => {
  const texto = String(metodo || "");
  if (/\bQR\b/i.test(texto)) return <QrCode size={14} aria-hidden="true" />;
  if (/efectivo/i.test(texto) || /^contra entrega(\s*-\s*saldo)?$/i.test(texto.trim())) {
    return <Banknote size={14} aria-hidden="true" />;
  }
  return <Landmark size={14} aria-hidden="true" />;
};

// Método con icono y nombre corto; tooltip con el texto completo solo si
// se acortó.
const ChipMetodo = ({ metodo, children }) => {
  const corto = metodoCorto(metodo);
  const chip = (
    <span className="abonos-chip-metodo">
      <IconoMetodo metodo={metodo} />
      <span>{corto}</span>
      {children}
    </span>
  );
  return corto !== metodo && metodo ? <Tooltip texto={metodo}>{chip}</Tooltip> : chip;
};

// Estado real del movimiento: el del comprobante si viene de uno; un pago
// registrado directamente por el personal ya cuenta en el saldo (Aprobado).
const estadoDeAbono = (abono) => {
  const estado = abono.id_comprobante ? abono.estado_comprobante : null;
  switch (estado) {
    case "Parcial":
      return { texto: "Parcial", clase: "parcial" };
    case ESTADO_CORRECCION:
      return { texto: ESTADO_CORRECCION, clase: "correccion" };
    case "Pendiente":
      return { texto: "Pendiente", clase: "pendiente" };
    case "Rechazado":
      return { texto: "Rechazado", clase: "rechazado" };
    default:
      return { texto: "Aprobado", clase: "aprobado" };
  }
};

// Aviso de corrección solicitada en el último comprobante del pedido
// (campo "correccion" de GET /api/pedidos/:id/abonos). Se muestra aunque
// no se haya registrado ningún abono.
export function AvisoCorreccionComprobante({ correccion }) {
  if (!correccion?.motivo) return null;

  return (
    <div className="abonos-aviso-correccion" role="note">
      <span className="abonos-estado-chip correccion">
        {ESTADO_CORRECCION}
      </span>
      <p>
        <strong>Motivo:</strong> {correccion.motivo}
      </p>
      {Number(correccion.monto_abonado) > 0 && (
        <p>
          <strong>Abono registrado:</strong>{" "}
          {formatearPrecio(correccion.monto_abonado)}
        </p>
      )}
    </div>
  );
}

// Notas secundarias de un abono (aprobación parcial, motivo de corrección,
// observación). Se muestran con wrap normal, sin recortar.
const notasDeAbono = (abono) => {
  const notas = [];
  if (abono.estado_comprobante === "Parcial") {
    notas.push(`Aprobado parcial: ${formatearPrecio(abono.monto_aprobado_comprobante ?? abono.monto)}`);
  }
  if (abono.estado_comprobante === ESTADO_CORRECCION && abono.nota_revision_comprobante) {
    notas.push(abono.nota_revision_comprobante);
  }
  if (abono.observacion) notas.push(abono.observacion);
  return notas;
};

const referenciaDeAbono = (abono) =>
  abono.referencia
    ? abono.referencia
    : abono.id_comprobante
      ? `Comprobante ${String(abono.id_comprobante).slice(0, 8)}`
      : "";

// Variante compacta en tarjetas (panel "Pagos" del detalle del pedido):
// línea 1 valor + método + estado; línea 2 fecha, referencia y usuario;
// línea 3 notas si existen.
function ListaTarjetasAbonos({ movimientos }) {
  return (
    <ul className="abonos-tarjetas">
      {movimientos.map((abono) => {
        const { fecha, hora } = partirFechaHora(abono.fecha_hora || abono.fecha);
        const estado = estadoDeAbono(abono);
        const referencia = referenciaDeAbono(abono);
        const notas = notasDeAbono(abono);
        return (
          <li
            className="abonos-tarjeta"
            key={abono.id ?? `${abono.fecha_hora ?? abono.fecha}-${abono.monto}`}
          >
            <div className="abonos-tarjeta-linea">
              <strong className={`abonos-historial-valor ${estado.clase}`}>
                {formatearPrecio(abono.monto)}
              </strong>
              {abono.metodo && <ChipMetodo metodo={abono.metodo} />}
              <span className={`abonos-estado-chip ${estado.clase}`}>{estado.texto}</span>
            </div>
            <div className="abonos-tarjeta-meta">
              <span>{hora ? `${fecha} · ${hora}` : fecha}</span>
              {referencia && <span>Ref. {referencia}</span>}
              {abono.usuario && <span>{abono.usuario}</span>}
            </div>
            {notas.map((nota, i) => (
              <p className="abonos-tarjeta-nota" key={i}>{nota}</p>
            ))}
          </li>
        );
      })}
    </ul>
  );
}

export default function HistorialAbonos({
  abonos,
  correccion = null,
  className = "",
  variante = "tabla",
}) {

  const movimientos = Array.isArray(abonos) ? abonos : [];

  if (movimientos.length === 0) {
    return (
      <>
        <AvisoCorreccionComprobante correccion={correccion} />
        <div className="abonos-historial-vacio">
          <span className="abonos-historial-vacio-icono" aria-hidden="true">
            <ReceiptText size={26} />
          </span>
          {variante === "tarjetas"
            ? "Aún no hay abonos registrados"
            : "Aún no hay abonos registrados para este pedido"}
        </div>
      </>
    );
  }

  // Total por método (p. ej. pago dividido al entregar: Transferencia +
  // Efectivo).
  const porMetodo = new Map();
  movimientos.forEach((abono) => {
    const metodo = abono.metodo || "Sin método";
    porMetodo.set(metodo, (porMetodo.get(metodo) || 0) + (Number(abono.monto) || 0));
  });

  return (
    <>
    <AvisoCorreccionComprobante correccion={correccion} />

    <div className="abonos-historial-por-metodo">
      <span className="abonos-historial-por-metodo-titulo">Por método</span>
      {[...porMetodo.entries()].map(([metodo, monto]) => (
        <ChipMetodo key={metodo} metodo={metodo}>
          <strong>{formatearPrecio(monto)}</strong>
        </ChipMetodo>
      ))}
    </div>

    {variante === "tarjetas" ? (
      <ListaTarjetasAbonos movimientos={movimientos} />
    ) : (
    <div className={`abonos-historial ${className}`.trim()}>
      <table className="abonos-historial-table">
        <thead>
          <tr>
            <th>Fecha y hora</th>
            <th>Valor</th>
            <th>Método</th>
            <th>Referencia</th>
            <th>Estado</th>
            <th>Registrado por</th>
          </tr>
        </thead>

        <tbody>
          {movimientos.map((abono) => {
            const { fecha, hora } = partirFechaHora(abono.fecha_hora || abono.fecha);
            const estado = estadoDeAbono(abono);
            return (
              <tr key={abono.id ?? `${abono.fecha_hora ?? abono.fecha}-${abono.monto}`}>

                <td>
                  <span className="abonos-historial-fecha">{fecha}</span>
                  {hora && <span className="abonos-historial-hora">{hora}</span>}
                </td>

                <td>
                  <strong className={`abonos-historial-valor ${estado.clase}`}>
                    {formatearPrecio(abono.monto)}
                  </strong>
                </td>

                <td>
                  {abono.metodo ? <ChipMetodo metodo={abono.metodo} /> : "—"}
                </td>

                <td>
                  <div className="abonos-historial-referencia">
                    {abono.referencia ? (
                      <span>{abono.referencia}</span>
                    ) : abono.id_comprobante ? (
                      <span>
                        Comprobante {String(abono.id_comprobante).slice(0, 8)}
                      </span>
                    ) : (
                      <span className="abonos-historial-sin-referencia">—</span>
                    )}

                    {abono.estado_comprobante === "Parcial" && (
                      <small className="abonos-historial-nota">
                        Aprobado parcial:{" "}
                        {formatearPrecio(abono.monto_aprobado_comprobante ?? abono.monto)}
                      </small>
                    )}
                    {abono.estado_comprobante === ESTADO_CORRECCION &&
                      abono.nota_revision_comprobante && (
                      <small className="abonos-historial-nota">
                        {abono.nota_revision_comprobante}
                      </small>
                    )}
                    {abono.observacion && (
                      <small className="abonos-historial-nota">
                        {abono.observacion}
                      </small>
                    )}
                  </div>
                </td>

                <td>
                  <span className={`abonos-estado-chip ${estado.clase}`}>
                    {estado.texto}
                  </span>
                </td>

                <td>
                  <span className="abonos-historial-usuario">
                    {abono.usuario || "—"}
                  </span>
                </td>

              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    )}
    </>
  );
}
