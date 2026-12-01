import { useState } from "react";
import { Banknote, Landmark, Loader2, Plus, Trash2, X } from "lucide-react";

import Tooltip from "../../../shared/components/tooltip/Tooltip";
import { registrarPagosEntrega } from "../../../shared/services/api";
import "./RegistrarPagoEntregaModal.css";

/* =========================================================
   REGISTRAR PAGO AL ENTREGAR (pago dividido)
   Una o varias líneas Método + Monto (+ Referencia en
   transferencia). El backend (POST /api/pedidos/:id/pagos-entrega)
   crea un abono por línea en una sola transacción y vuelve a
   validar que la suma no supere el saldo pendiente.
   ========================================================= */

const METODOS = ["Efectivo", "Transferencia"];
const MAX_LINEAS = 3;

const formatearPrecio = (valor) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  }).format(Number(valor) || 0);

// Mismo formato de escritura de montos que el módulo Abonos: solo cifras
// (pesos enteros), mostradas con separadores de miles.
const formatearEntradaMonto = (texto) => {
  const digitos = String(texto || "").replace(/\D/g, "").slice(0, 9);
  if (!digitos) return "";
  return new Intl.NumberFormat("es-CO").format(Number(digitos));
};

const parsearMonto = (texto) => {
  const digitos = String(texto || "").replace(/\D/g, "");
  return digitos ? Number(digitos) : 0;
};

let contadorLineas = 0;
const nuevaLinea = (metodo = "Efectivo", montoTexto = "") => {
  contadorLineas += 1;
  return { id: contadorLineas, metodo, montoTexto, referencia: "" };
};

const generarClaveIdempotencia = () => {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID().slice(0, 60);
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
};

// "Efectivo $300.000, Transferencia $300.000" (agrupa por método).
const resumirPagosPorMetodo = (pagos) => {
  const totales = new Map();
  pagos.forEach(({ metodo, monto }) => {
    totales.set(metodo, (totales.get(metodo) || 0) + Number(monto || 0));
  });
  return [...totales.entries()]
    .map(([metodo, monto]) => `${metodo} ${formatearPrecio(monto)}`)
    .join(", ");
};

export default function RegistrarPagoEntregaModal({ domicilio, onCerrar, onRegistrado }) {
  const total = Number(domicilio?.totalPedido) || 0;
  const abonado = Number(domicilio?.totalAbonado) || 0;
  const saldo = Math.max(0, Number(domicilio?.saldoPendiente) || 0);

  const [lineas, setLineas] = useState(() => [nuevaLinea()]);
  const [errores, setErrores] = useState({ general: "", lineas: {} });
  const [enviando, setEnviando] = useState(false);

  const suma = lineas.reduce((acc, linea) => acc + parsearMonto(linea.montoTexto), 0);
  const quedaria = saldo - suma;

  const limpiarErrorLinea = (id, campo) => {
    setErrores((prev) => {
      const lineaErr = prev.lineas[id];
      if (!lineaErr?.[campo] && !prev.general) return prev;
      return {
        general: "",
        lineas: { ...prev.lineas, [id]: { ...lineaErr, [campo]: "" } }
      };
    });
  };

  const actualizarLinea = (id, cambios, campoError) => {
    setLineas((prev) => prev.map((l) => (l.id === id ? { ...l, ...cambios } : l)));
    if (campoError) limpiarErrorLinea(id, campoError);
  };

  const agregarLinea = () => {
    if (lineas.length >= MAX_LINEAS) return;
    // Sugiere el otro método y el monto que falta para cubrir el saldo.
    const usado = lineas[lineas.length - 1]?.metodo;
    const otro = METODOS.find((m) => m !== usado) || "Efectivo";
    const falta = Math.max(0, saldo - suma);
    setLineas((prev) => [...prev, nuevaLinea(otro, falta > 0 ? formatearEntradaMonto(String(falta)) : "")]);
    setErrores((prev) => ({ ...prev, general: "" }));
  };

  const quitarLinea = (id) => {
    setLineas((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
    setErrores((prev) => ({ ...prev, general: "" }));
  };

  const pagarSaldoCon = (metodo) => {
    setLineas([nuevaLinea(metodo, formatearEntradaMonto(String(Math.round(saldo))))]);
    setErrores({ general: "", lineas: {} });
  };

  const cerrar = () => {
    if (!enviando) onCerrar?.();
  };

  const validar = () => {
    const erroresLineas = {};
    lineas.forEach((linea) => {
      const monto = parsearMonto(linea.montoTexto);
      const err = {};
      if (!METODOS.includes(linea.metodo)) err.metodo = "Selecciona el método.";
      if (!monto || monto <= 0) err.monto = "Escribe un monto mayor que 0.";
      else if (monto > saldo) err.monto = `No puede superar el saldo (${formatearPrecio(saldo)}).`;
      if (Object.keys(err).length > 0) erroresLineas[linea.id] = err;
    });

    let general = "";
    if (Object.keys(erroresLineas).length === 0 && suma > saldo) {
      general = `La suma de los pagos (${formatearPrecio(suma)}) supera el saldo pendiente (${formatearPrecio(saldo)}).`;
    }

    setErrores({ general, lineas: erroresLineas });
    return !general && Object.keys(erroresLineas).length === 0;
  };

  const confirmar = async (evento) => {
    evento?.preventDefault();
    if (enviando || !validar()) return;

    const cuerpo = lineas.map((linea) => ({
      metodo: linea.metodo,
      monto: parsearMonto(linea.montoTexto),
      referencia: linea.metodo === "Transferencia" ? linea.referencia.trim() : ""
    }));

    setEnviando(true);
    try {
      const respuesta = await registrarPagosEntrega(domicilio.idPedido, {
        lineas: cuerpo,
        claveIdempotencia: generarClaveIdempotencia()
      });
      const resumen = `Se registraron ${formatearPrecio(suma)}: ${resumirPagosPorMetodo(cuerpo)}`;
      onRegistrado?.(respuesta, resumen);
    } catch (error) {
      // "lineas.<i>.<campo>" -> error bajo el input de esa línea.
      const coincide = /^lineas\.(\d+)\.(\w+)$/.exec(error?.campo || "");
      const linea = coincide ? lineas[Number(coincide[1])] : null;
      if (linea) {
        setErrores({
          general: "",
          lineas: { [linea.id]: { [coincide[2]]: error.message } }
        });
      } else {
        setErrores({
          general: error?.message || "No se pudieron registrar los pagos",
          lineas: {}
        });
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="am-overlay" role="presentation">
      <div
        className="am-modal am-modal--md pago-entrega-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pago-entrega-titulo"
      >
        <div className="am-header">
          <h3 id="pago-entrega-titulo">
            Registrar pago {domicilio?.pedido ? `· ${domicilio.pedido}` : ""}
          </h3>
          <Tooltip texto="Cerrar">
            <button type="button" className="am-close" onClick={cerrar} disabled={enviando}>
              <X size={21} />
            </button>
          </Tooltip>
        </div>

        <form className="am-form-wrap" onSubmit={confirmar} noValidate>
          <div className="am-body">
            <div className="am-section-title">Estado de la cuenta</div>
            <div className="am-summary-row--3">
              <div className="am-summary-card">
                <span className="am-summary-label">Total del pedido</span>
                <span className="am-summary-value">{formatearPrecio(total)}</span>
              </div>
              <div className="am-summary-card">
                <span className="am-summary-label">Abonado</span>
                <span className="am-summary-value">{formatearPrecio(abonado)}</span>
              </div>
              <div className="am-summary-card">
                <span className="am-summary-label">Saldo pendiente</span>
                <span className="am-summary-value am-summary-value--gold">
                  {formatearPrecio(saldo)}
                </span>
              </div>
            </div>

            <div className="am-section-title">Pagos recibidos en la entrega</div>

            <div className="pago-entrega-atajos">
              <button
                type="button"
                className="am-btn-outline pago-entrega-atajo"
                onClick={() => pagarSaldoCon("Efectivo")}
                disabled={enviando}
              >
                <Banknote size={16} aria-hidden="true" />
                Pagar saldo en efectivo
              </button>
              <button
                type="button"
                className="am-btn-outline pago-entrega-atajo"
                onClick={() => pagarSaldoCon("Transferencia")}
                disabled={enviando}
              >
                <Landmark size={16} aria-hidden="true" />
                Pagar saldo por transferencia
              </button>
            </div>

            <div className="pago-entrega-lineas">
              {lineas.map((linea, indice) => {
                const err = errores.lineas[linea.id] || {};
                const esTransferencia = linea.metodo === "Transferencia";
                return (
                  <div className="pago-entrega-linea" key={linea.id}>
                    <div className="pago-entrega-linea-cabecera">
                      <span>Pago {indice + 1}</span>
                      {lineas.length > 1 && (
                        <Tooltip texto="Quitar línea">
                          <button
                            type="button"
                            className="pago-entrega-quitar"
                            onClick={() => quitarLinea(linea.id)}
                            disabled={enviando}
                          >
                            <Trash2 size={16} />
                          </button>
                        </Tooltip>
                      )}
                    </div>

                    <div className="am-form-grid">
                      <div className="am-field">
                        <label htmlFor={`pe-metodo-${linea.id}`}>Método</label>
                        <select
                          id={`pe-metodo-${linea.id}`}
                          className="am-select"
                          value={linea.metodo}
                          disabled={enviando}
                          onChange={(e) =>
                            actualizarLinea(linea.id, { metodo: e.target.value }, "metodo")
                          }
                        >
                          {METODOS.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                        {err.metodo && <span className="am-error">{err.metodo}</span>}
                      </div>

                      <div className="am-field">
                        <label htmlFor={`pe-monto-${linea.id}`}>Monto</label>
                        <input
                          id={`pe-monto-${linea.id}`}
                          className="am-input"
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="$ 0"
                          value={linea.montoTexto}
                          disabled={enviando}
                          aria-invalid={Boolean(err.monto)}
                          onChange={(e) =>
                            actualizarLinea(
                              linea.id,
                              { montoTexto: formatearEntradaMonto(e.target.value) },
                              "monto"
                            )
                          }
                        />
                        {err.monto && <span className="am-error">{err.monto}</span>}
                      </div>

                      {esTransferencia && (
                        <div className="am-field am-field--full">
                          <label htmlFor={`pe-ref-${linea.id}`}>Referencia (opcional)</label>
                          <input
                            id={`pe-ref-${linea.id}`}
                            className="am-input"
                            type="text"
                            maxLength={100}
                            autoComplete="off"
                            placeholder="Número o código de la transferencia"
                            value={linea.referencia}
                            disabled={enviando}
                            onChange={(e) =>
                              actualizarLinea(linea.id, { referencia: e.target.value })
                            }
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {lineas.length < MAX_LINEAS && (
              <button
                type="button"
                className="pago-entrega-agregar"
                onClick={agregarLinea}
                disabled={enviando}
              >
                <Plus size={16} aria-hidden="true" />
                Agregar otro método
              </button>
            )}

            <div className="pago-entrega-resumen" aria-live="polite">
              <div>
                <span>Suma de los pagos</span>
                <strong>{formatearPrecio(suma)}</strong>
              </div>
              <div className={quedaria < 0 ? "is-error" : ""}>
                <span>Quedaría pendiente</span>
                <strong>
                  {quedaria < 0
                    ? `Excede en ${formatearPrecio(-quedaria)}`
                    : formatearPrecio(quedaria)}
                </strong>
              </div>
            </div>

            {errores.general && (
              <p className="am-error pago-entrega-error" role="alert">
                {errores.general}
              </p>
            )}
          </div>

          <div className="am-footer">
            <button type="button" className="am-btn-ghost" onClick={cerrar} disabled={enviando}>
              Cancelar
            </button>
            <button type="submit" className="am-btn-gold" disabled={enviando}>
              {enviando ? (
                <>
                  <Loader2 size={17} className="pago-entrega-spinner" aria-hidden="true" />
                  Registrando...
                </>
              ) : (
                "Registrar pago"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
