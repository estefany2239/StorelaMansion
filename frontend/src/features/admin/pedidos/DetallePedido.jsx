import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Plus,
  UserRound,
  X
} from "lucide-react";

import HistorialAbonos from "../abonos/HistorialAbonos";
import {
  DetalleColor,
  DetalleEstado,
  DetalleMiniatura,
  tonoEstado
} from "../shared/DetalleModal";
import Tooltip from "../../../shared/components/tooltip/Tooltip";
import DesgloseTotales from "../../../shared/components/totales/DesgloseTotales";
import { formatearPorcentajeIva } from "../../../shared/utils/totales";
import "../../../shared/styles/totales.css";
import "./DetallePedido.css";

/* =========================================================
   DETALLE DEL PEDIDO — VISTA DE PANTALLA COMPLETA
   Overlay fijo sobre la lista de Pedidos (la lista conserva
   filtros, página y búsqueda al volver). Solo presentación:
   todos los datos, acciones y reglas llegan por props desde
   Pedidos.jsx, igual que en el modal anterior.
   Escritorio ≥1280px: resumen arriba + 3 columnas (datos,
   productos, pagos) con scroll interno por columna.
   ========================================================= */

// Envío guardado en el pedido (pedido.costo_envio / costo_envio_pendiente).
// Pedidos históricos sin costo registrado se muestran con "—".
function textoEnvioPedido(pedido, formatearPrecio) {
  if (pedido.costoEnvioPendiente) {
    return pedido.metodoEnvio === "Transportadora"
      ? "Transportadora — por cotizar"
      : "Por confirmar";
  }
  if (pedido.metodoEnvio === "Recoger en tienda") return "Sin costo";
  if (pedido.costoEnvio === null || pedido.costoEnvio === undefined) return "—";
  return Number(pedido.costoEnvio) === 0 ? "Gratis" : formatearPrecio(pedido.costoEnvio);
}

// Chip de estado con el mismo tono que usa el resto del panel.
function ChipEstado({ estado }) {
  const tono = tonoEstado(estado) || "neutro";
  return <span className={`pdv-chip pdv-chip--${tono}`}>{estado || "—"}</span>;
}

// Tabla compacta de productos (del pedido o de una venta adicional).
function TablaProductos({ productos, formatearPrecio }) {
  return (
    <div className="pdv-tabla-wrap">
      <table className="pdv-tabla">
        <thead>
          <tr>
            <th>Producto</th>
            <th>Color</th>
            <th>Talla</th>
            <th className="num">Cant.</th>
            <th className="num">Precio unit.</th>
            <th className="num">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {productos.map((producto, index) => (
            <tr key={index}>
              <td>
                <span className="pdv-producto">
                  <DetalleMiniatura src={producto.imagen} alt={producto.nombre} />
                  <Tooltip texto={producto.nombre} soloSiRecortado>
                    <span className="pdv-producto-nombre">{producto.nombre}</span>
                  </Tooltip>
                </span>
              </td>
              <td><DetalleColor nombre={producto.color} /></td>
              <td>{producto.talla || "—"}</td>
              <td className="num">{producto.cantidad}</td>
              <td className="num">{formatearPrecio(producto.precio)}</td>
              <td className="num pdv-fuerte">
                {formatearPrecio(Number(producto.precio) * Number(producto.cantidad))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Par etiqueta / valor de la lista compacta.
function Dato({ etiqueta, children }) {
  return (
    <div className="pdv-dato">
      <dt>{etiqueta}</dt>
      <dd>{children || "—"}</dd>
    </div>
  );
}

// Bloque de una venta adicional (colapsable).
function VentaAdicional({ venta, formatearPrecio, abiertaInicial }) {
  const [abierta, setAbierta] = useState(abiertaInicial);
  const pagada = venta.estadoPago === "Pagada";
  const anulada = venta.estado === "Anulada";
  const estado = anulada ? "Anulada" : pagada ? "Pagada" : "Pendiente";
  return (
    <div className="pdv-venta">
      <button
        type="button"
        className="pdv-venta-cabecera"
        onClick={() => setAbierta((actual) => !actual)}
        aria-expanded={abierta}
      >
        <span className="pdv-venta-tag">Agregado · {venta.codigo}</span>
        <ChipEstado estado={estado} />
        <span className="pdv-venta-total">{formatearPrecio(venta.total)}</span>
        {abierta ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>
      {venta.tieneComprobantePendiente && !pagada && !anulada && (
        <div className="pdv-aviso">Comprobante pendiente de revisión</div>
      )}
      {abierta && (
        <>
          <TablaProductos productos={venta.productos || []} formatearPrecio={formatearPrecio} />
          {venta.valorIva > 0 && (
            <DesgloseTotales
              className="pdv-venta-desglose"
              totales={{
                subtotal: venta.subtotal,
                ivaPorcentaje: venta.ivaPorcentaje,
                valorIva: venta.valorIva,
                total: venta.total,
              }}
              mostrarEnvio={false}
              formatear={formatearPrecio}
            />
          )}
        </>
      )}
    </div>
  );
}

export default function DetallePedido({
  pedidoSeleccionado,
  pagosDetalle,
  correccionDetalle = null,
  puedeCambiarEstado,
  cerrarDetalle,
  setPedidoPagoAccion,
  cargandoPagos,
  errorPagos,
  puedeRegistrarAbono = false,
  motivoSinAbono = "",
  onRegistrarAbono,
  formularioAbonoAbierto = false,
  onCerrarFormularioAbono,
  formularioAbono = null,
  enviandoAbono = false,
  bloquearEscape = false,
  formatearPrecio,
  formatearFecha,
  etiquetaEstadoPago,
  montoPagoEsperado,
  pedidoCerrado = false,
  textoPedidoCerrado = "Pedido cerrado",
}) {
  const pedido = pedidoSeleccionado;
  const tituloRef = useRef(null);

  // Foco inicial en el encabezado (lectores de pantalla y teclado).
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);

  // Escape: cierra primero el sub-modal de abono; si no, vuelve a la lista.
  // Se ignora mientras hay otro modal encima (abonos, confirmar pago).
  useEffect(() => {
    const alPresionar = (evento) => {
      if (evento.key !== "Escape" || bloquearEscape) return;
      if (formularioAbonoAbierto) {
        onCerrarFormularioAbono?.();
        return;
      }
      cerrarDetalle();
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, [bloquearEscape, formularioAbonoAbierto, onCerrarFormularioAbono, cerrarDetalle]);

  const total = Number(pedido.total) || 0;
  const abonado = Number(pedido.totalPagado) || 0;
  const saldo = Number(pedido.saldo) || 0;
  const porcentaje = total > 0
    ? Math.min(100, Math.max(0, Math.round((abonado / total) * 100)))
    : 0;

  const ventas = pedido.ventasAdicionales || [];
  const totalVentas = ventas
    .filter((venta) => venta.estado !== "Anulada")
    .reduce((suma, venta) => suma + (Number(venta.total) || 0), 0);

  const hayDestinatario = pedido.nombreDestinatario || pedido.telefonoDestinatario;
  const modalidad = pedido.modalidad === "Pago anticipado" ? "Transferencia" : pedido.modalidad;
  const requiereVerificacion =
    pedido.estadoPago === "Pendiente de verificación" ||
    pedido.estadoPago === "Pago rechazado";

  const botonRegistrar = (clase) =>
    puedeRegistrarAbono && (
      <Tooltip texto={motivoSinAbono || "Registrar abono"}>
        <button
          type="button"
          className={clase}
          onClick={onRegistrarAbono}
          disabled={Boolean(motivoSinAbono) || formularioAbonoAbierto}
        >
          <Plus size={16} aria-hidden="true" />
          Registrar abono
        </button>
      </Tooltip>
    );

  return (
    <div
      className="pedido-detalle-vista"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pedido-detalle-titulo"
    >
      {/* ================= ENCABEZADO ================= */}
      <header className="pdv-encabezado">
        <button type="button" className="pdv-volver" onClick={cerrarDetalle}>
          <ArrowLeft size={18} aria-hidden="true" />
          Volver a pedidos
        </button>

        <div className="pdv-titulo">
          <h2 id="pedido-detalle-titulo" ref={tituloRef} tabIndex={-1}>
            Pedido {pedido.id}
          </h2>
          <ChipEstado estado={pedido.estado} />
        </div>

        <div className="pdv-acciones">
          <DetalleEstado
            estado={pedido.estadoPagoEtiqueta || etiquetaEstadoPago(pedido.estadoPago)}
            etiqueta="Pago"
          />
          {botonRegistrar("am-btn-gold pdv-btn-registrar")}
        </div>
      </header>

      {/* Regla del comprobante: sin uno aprobado no sale de "Registrado". */}
      {puedeCambiarEstado &&
        pedido.reglaComprobante &&
        !pedido.reglaComprobante.permitido && (
        <div className="pdv-aviso pdv-aviso--bloqueo" role="note">
          Aprueba primero el comprobante de pago para avanzar el estado del pedido.
          {pedido.reglaComprobante.hayPendiente &&
            " Hay un comprobante pendiente de revisión."}
        </div>
      )}

      <div className="pdv-cuerpo">
        {/* ================= RESUMEN (KPIs) ================= */}
        <div className="pdv-kpis" role="region" aria-label="Resumen de pagos">
          <div className="pdv-kpi">
            <span>Valor total</span>
            <strong>{formatearPrecio(total)}</strong>
          </div>
          <div className="pdv-kpi">
            <span>Total abonado</span>
            <strong>{formatearPrecio(abonado)}</strong>
          </div>
          <div className="pdv-kpi">
            <span>Saldo pendiente</span>
            {saldo > 0 ? (
              <strong className="pdv-saldo">{formatearPrecio(saldo)}</strong>
            ) : (
              <strong className="pdv-saldo pagado">
                <CheckCircle size={18} aria-hidden="true" />
                Pagado
              </strong>
            )}
          </div>
          <div className="pdv-kpi pdv-kpi--progreso">
            <span>{porcentaje}% abonado</span>
            <div
              className="pdv-progreso"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={porcentaje}
              aria-label="Porcentaje abonado"
            >
              <span style={{ width: `${porcentaje}%` }} />
            </div>
          </div>
        </div>

        <div className="pdv-columnas">
          {/* izquierda + central: en 2 columnas se apilan en la primera */}
          <div className="pdv-principal">
            {/* ================= IZQUIERDA ================= */}
            <div className="pdv-col pdv-col--izq">
              {pedido.estado === "Entregado" && (
                <div className="pdv-aviso pdv-aviso--info">
                  Este pedido se encuentra entregado. No puede ser modificado.
                </div>
              )}

              <div className="pdv-panel">
                <h3 className="pdv-panel-titulo">Cliente</h3>
                <div className="pdv-cliente">
                  <span className="pdv-cliente-avatar" aria-hidden="true">
                    <UserRound size={20} />
                  </span>
                  <div>
                    <strong>{pedido.cliente || "—"}</strong>
                    {pedido.idCliente && <small>{pedido.idCliente}</small>}
                  </div>
                </div>
                <dl className="pdv-datos">
                  <Dato etiqueta="Fecha">{formatearFecha(pedido.fecha)}</Dato>
                  <Dato etiqueta="Modalidad">{modalidad}</Dato>
                  <Dato etiqueta="Teléfono">{pedido.telefono}</Dato>
                  <Dato etiqueta="Correo">{pedido.clienteCorreo}</Dato>
                  <Dato etiqueta="Tipo documento">{pedido.tipoDocumento}</Dato>
                  <Dato etiqueta="Documento">{pedido.documento}</Dato>
                </dl>
              </div>

              <div className="pdv-panel">
                <h3 className="pdv-panel-titulo">Datos del pedido</h3>
                <dl className="pdv-datos">
                  <Dato etiqueta="Código">{pedido.id}</Dato>
                  <Dato etiqueta="Estado">{pedido.estado}</Dato>
                  <Dato etiqueta="Método de envío">{pedido.metodoEnvio}</Dato>
                  <Dato etiqueta="Envío">{textoEnvioPedido(pedido, formatearPrecio)}</Dato>
                  <Dato etiqueta="Método de pago">{pedido.metodoPago}</Dato>
                  {pedido.banco && <Dato etiqueta="Banco">{pedido.banco}</Dato>}
                  <Dato etiqueta="Dirección de entrega">{pedido.direccion}</Dato>
                  <Dato etiqueta="Departamento">{pedido.departamento}</Dato>
                  <Dato etiqueta="Ciudad o municipio">{pedido.municipio}</Dato>
                  <Dato etiqueta="Barrio">{pedido.barrio}</Dato>
                  {hayDestinatario && (
                    <Dato etiqueta="Destinatario">{pedido.nombreDestinatario}</Dato>
                  )}
                  {hayDestinatario && pedido.telefonoDestinatario && (
                    <Dato etiqueta="Teléfono destinatario">{pedido.telefonoDestinatario}</Dato>
                  )}
                </dl>
              </div>
            </div>

            {/* ================= CENTRAL ================= */}
            <div className="pdv-col pdv-col--cen">
              <div className="pdv-panel">
                <h3 className="pdv-panel-titulo">
                  Productos
                  <span className="pdv-panel-contador">{pedido.productos.length}</span>
                </h3>
                {pedido.productos.length > 0 ? (
                  <TablaProductos productos={pedido.productos} formatearPrecio={formatearPrecio} />
                ) : (
                  <p className="pdv-vacio">Sin productos.</p>
                )}
              </div>

              {/* Ventas adicionales: solo informativo, no cambia total,
                  abonado ni saldo del pedido. */}
              {ventas.length > 0 && (
                <div className="pdv-panel">
                  <h3 className="pdv-panel-titulo">
                    Ventas adicionales
                    <span className="pdv-panel-contador">{ventas.length}</span>
                  </h3>
                  <div className="pdv-ventas">
                    {ventas.map((venta, i) => (
                      <VentaAdicional
                        key={venta.idVenta}
                        venta={venta}
                        formatearPrecio={formatearPrecio}
                        abiertaInicial={ventas.length <= 2 || i === 0}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="pdv-totales" role="region" aria-label="Totales">
                <div>
                  <span>Subtotal</span>
                  <strong>{formatearPrecio(pedido.subtotal)}</strong>
                </div>
                {pedido.valorIva > 0 && (
                  <div className="fila-total-iva">
                    <span>IVA ({formatearPorcentajeIva(pedido.ivaPorcentaje)}%)</span>
                    <strong>{formatearPrecio(pedido.valorIva)}</strong>
                  </div>
                )}
                <div>
                  <span>Envío <small>(incluido)</small></span>
                  <strong>{textoEnvioPedido(pedido, formatearPrecio)}</strong>
                </div>
                <div>
                  <span>Valor del pedido</span>
                  <strong>{formatearPrecio(total)}</strong>
                </div>
                <div>
                  <span>Ventas adicionales{totalVentas > 0 && ventas.some((v) => v.valorIva > 0) ? " (con IVA)" : ""}</span>
                  <strong>{formatearPrecio(totalVentas)}</strong>
                </div>
                <div className="pdv-totales-general">
                  <span>Total general</span>
                  <strong className="valor-total-dorado">{formatearPrecio(pedido.totalGeneral ?? total)}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* ================= DERECHA: PAGOS ================= */}
          <div className="pdv-col pdv-col--der">
            <div className="pdv-panel pdv-panel--pagos">
              <h3 className="pdv-panel-titulo">
                Pagos
                {botonRegistrar("am-btn-outline pdv-btn-registrar pdv-btn-registrar--panel")}
              </h3>

              {/* Verificación del pago (misma lógica que el modal anterior) */}
              {requiereVerificacion && (
                <div className="pdv-verificacion">
                  <p>
                    Estado del pago: <strong>{etiquetaEstadoPago(pedido.estadoPago)}</strong>
                  </p>
                  <p>
                    Monto a registrar: <strong>{formatearPrecio(montoPagoEsperado(pedido))}</strong>
                  </p>
                  {puedeCambiarEstado && (
                    <div className="pdv-verificacion-acciones">
                      <Tooltip texto={pedidoCerrado ? textoPedidoCerrado : undefined}>
                        <button
                          type="button"
                          className={
                            "detalle-payment-confirm" +
                            (pedidoCerrado ? " pedido-accion-cerrada" : "")
                          }
                          aria-disabled={pedidoCerrado || undefined}
                          onClick={() => {
                            if (pedidoCerrado) return;
                            setPedidoPagoAccion({ pedido, accion: "confirmar" });
                          }}
                        >
                          Confirmar pago recibido
                        </button>
                      </Tooltip>
                      {pedido.estadoPago === "Pendiente de verificación" && (
                        <Tooltip texto={pedidoCerrado ? textoPedidoCerrado : undefined}>
                          <button
                            type="button"
                            className={
                              "detalle-payment-reject" +
                              (pedidoCerrado ? " pedido-accion-cerrada" : "")
                            }
                            aria-disabled={pedidoCerrado || undefined}
                            onClick={() => {
                              if (pedidoCerrado) return;
                              setPedidoPagoAccion({ pedido, accion: "rechazar" });
                            }}
                          >
                            Rechazar pago
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  )}
                </div>
              )}

              {cargandoPagos ? (
                <p className="pdv-vacio">Cargando pagos...</p>
              ) : errorPagos ? (
                <p className="pdv-error">{errorPagos}</p>
              ) : (
                <HistorialAbonos
                  abonos={pagosDetalle}
                  correccion={correccionDetalle}
                  variante="tarjetas"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ================= SUB-MODAL: REGISTRAR ABONO ================= */}
      {formularioAbonoAbierto && formularioAbono && (
        <div
          className="am-overlay"
          onClick={(evento) => {
            if (evento.target === evento.currentTarget) onCerrarFormularioAbono?.();
          }}
        >
          <div
            className="am-modal am-modal--sm pdv-submodal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pdv-submodal-titulo"
          >
            <header className="am-header pdv-submodal-header">
              <h3 id="pdv-submodal-titulo">Registrar abono · Pedido {pedido.id}</h3>
              <Tooltip texto="Cerrar">
                <button
                  type="button"
                  className="am-close"
                  onClick={onCerrarFormularioAbono}
                  disabled={enviandoAbono}
                >
                  <X size={21} />
                </button>
              </Tooltip>
            </header>
            <div className="am-body">
              <p className="pdv-submodal-saldo">
                Saldo pendiente: <strong>{formatearPrecio(saldo)}</strong>
              </p>
              {formularioAbono}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
