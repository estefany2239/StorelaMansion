import { useState } from "react";
import {
  Clock,
  ChevronDown,
  ChevronUp,
  User,
  CalendarDays,
  Wallet,
  Scale,
  Layers,
  Hash,
  Truck,
  MapPin,
  UserRound,
  BadgeCheck,
  CreditCard,
  Landmark,
  Phone,
  FileText,
  IdCard,
  Mail,
  Map as MapIcon,
  Building,
  Home,
  ClipboardList
} from "lucide-react";

import HistorialAbonos from "../abonos/HistorialAbonos";
import DetalleModal, {
  DetalleColor,
  DetalleDato,
  DetalleEstado,
  DetalleMiniatura,
  DetalleSeccion
} from "../shared/DetalleModal";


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

// Tabla de productos (del pedido o de una venta adicional).
function TablaProductos({ productos, formatearPrecio }) {
  return (
    <div className="detalle-modal-tabla-wrap">
      <table className="detalle-modal-tabla">
        <thead>
          <tr>
            <th>PRODUCTO</th>
            <th>COLOR</th>
            <th>TALLA</th>
            <th className="num">CANTIDAD</th>
            <th className="num">PRECIO UNITARIO</th>
            <th className="num">SUBTOTAL</th>
          </tr>
        </thead>
        <tbody>
          {productos.map((producto, index) => (
            <tr key={index}>
              <td>
                <span className="detalle-modal-producto">
                  <DetalleMiniatura alt={producto.nombre} />
                  <span className="detalle-modal-producto-nombre">
                    {producto.nombre}
                  </span>
                </span>
              </td>
              <td><DetalleColor nombre={producto.color} /></td>
              <td>{producto.talla || "—"}</td>
              <td className="num">{producto.cantidad}</td>
              <td className="num">{formatearPrecio(producto.precio)}</td>
              <td className="num">
                {formatearPrecio(
                  Number(producto.precio) * Number(producto.cantidad)
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


export default function DetallePedido({
  pedidoSeleccionado,
  pagosDetalle,
  correccionDetalle = null,
  tienePermiso,
  user,
  puedeCambiarEstado,
  cerrarDetalle,
  setPedidoPagoAccion,
  cargandoPagos,
  errorPagos,
  mostrarFormularioAbono,
  setMostrarFormularioAbono,
  montoMinimoAbono,
  formularioAbono,
  setFormularioAbono,
  erroresAbono,
  enviandoAbono,
  enviarAbonoDetalle,
  formatearPrecio,
  formatearFecha,
  etiquetaEstadoPago,
  montoPagoEsperado,
  pedidoCerrado = false,
  textoPedidoCerrado = "Pedido cerrado",
}) {

  const [verMas, setVerMas] = useState(false);

  const puedeRegistrarAbono =
    tienePermiso(user, "Abonos", "Crear") &&
    pedidoSeleccionado.saldo > 0 &&
    pedidoSeleccionado.estado !== "Cancelado";

  const hayDestinatario =
    pedidoSeleccionado.nombreDestinatario ||
    pedidoSeleccionado.telefonoDestinatario;

  return (
    <DetalleModal
      titulo="Detalle del Pedido"
      onCerrar={cerrarDetalle}
      ancho="lg"
      // Conserva los estilos de las piezas interactivas (verificación de
      // pago, ventas adicionales, historial y formulario de abono).
      className="pedido-modal--detalle"
      cierreRapido={false}
      pie={
        <>
          <DetalleEstado estado={pedidoSeleccionado.estado} />
          {puedeRegistrarAbono && (
            <button
              type="button"
              className="detalle-registrar-abono-button"
              onClick={() => setMostrarFormularioAbono(true)}
              disabled={mostrarFormularioAbono}
            >
              Registrar Abono
            </button>
          )}
        </>
      }
    >
      {/* Resumen */}
      <div className="detalle-modal-top sin-foto">
        <div className="detalle-modal-avatar" aria-hidden="true">
          <ClipboardList size={30} />
        </div>
        <div className="detalle-modal-resumen">
          <h4 className="detalle-modal-nombre">Pedido {pedidoSeleccionado.id}</h4>
          <div className="detalle-modal-chips">
            <span className="detalle-estado-badge">
              <Clock size={14} />
              {pedidoSeleccionado.estado}
            </span>
          </div>
        </div>
      </div>

      <div className="detalle-modal-grid tres">
        <DetalleDato icono={User} etiqueta="Cliente">
          {pedidoSeleccionado.cliente}
          {pedidoSeleccionado.idCliente && (
            <small className="detalle-modal-sub">{pedidoSeleccionado.idCliente}</small>
          )}
        </DetalleDato>
        <DetalleDato icono={CalendarDays} etiqueta="Fecha">
          {formatearFecha(pedidoSeleccionado.fecha)}
        </DetalleDato>
        <DetalleDato icono={Layers} etiqueta="Modalidad">
          {/* Etiqueta igual al checkout; el valor guardado no cambia. */}
          {pedidoSeleccionado.modalidad === "Pago anticipado"
            ? "Transferencia"
            : pedidoSeleccionado.modalidad}
        </DetalleDato>
      </div>

      <div className="detalle-modal-grid">
        <DetalleDato icono={Wallet} etiqueta="Valor total" grande destacada>
          {formatearPrecio(pedidoSeleccionado.total)}
        </DetalleDato>
        <DetalleDato icono={Scale} etiqueta="Saldo pendiente" grande destacada>
          {formatearPrecio(pedidoSeleccionado.saldo)}
        </DetalleDato>
      </div>

      {/* Datos del pedido */}
      <DetalleSeccion
        titulo="Datos del pedido"
        acciones={
          <button
            type="button"
            className="detalle-ver-mas"
            onClick={() => setVerMas((v) => !v)}
          >
            {verMas ? "Ocultar datos" : "Ver más datos"}
            {verMas ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        }
      >
        <div className="detalle-modal-grid">
          <DetalleDato icono={Hash} etiqueta="ID Pedido">
            {pedidoSeleccionado.id}
          </DetalleDato>
          <DetalleDato icono={BadgeCheck} etiqueta="Estado">
            <span className="detalle-estado-badge">
              <Clock size={14} />
              {pedidoSeleccionado.estado}
            </span>
          </DetalleDato>
          <DetalleDato icono={Truck} etiqueta="Método de envío">
            {pedidoSeleccionado.metodoEnvio || "—"}
          </DetalleDato>
          <DetalleDato icono={Wallet} etiqueta="Envío">
            {textoEnvioPedido(pedidoSeleccionado, formatearPrecio)}
          </DetalleDato>
          <DetalleDato icono={CreditCard} etiqueta="Método de pago">
            {pedidoSeleccionado.metodoPago || "—"}
          </DetalleDato>
          <DetalleDato icono={MapPin} etiqueta="Dirección de entrega">
            {pedidoSeleccionado.direccion || "—"}
          </DetalleDato>
          {pedidoSeleccionado.banco && (
            <DetalleDato icono={Landmark} etiqueta="Banco">
              {pedidoSeleccionado.banco}
            </DetalleDato>
          )}
          {hayDestinatario && (
            <DetalleDato icono={UserRound} etiqueta="Destinatario">
              {pedidoSeleccionado.nombreDestinatario || "—"}
            </DetalleDato>
          )}
          {hayDestinatario && pedidoSeleccionado.telefonoDestinatario && (
            <DetalleDato icono={Phone} etiqueta="Teléfono destinatario">
              {pedidoSeleccionado.telefonoDestinatario}
            </DetalleDato>
          )}
        </div>

        {verMas && (
          <div className="detalle-modal-grid">
            <DetalleDato icono={FileText} etiqueta="Tipo documento">
              {pedidoSeleccionado.tipoDocumento || "—"}
            </DetalleDato>
            <DetalleDato icono={IdCard} etiqueta="Documento">
              {pedidoSeleccionado.documento || "—"}
            </DetalleDato>
            <DetalleDato icono={Phone} etiqueta="Teléfono">
              {pedidoSeleccionado.telefono || "—"}
            </DetalleDato>
            <DetalleDato icono={Mail} etiqueta="Correo">
              {pedidoSeleccionado.clienteCorreo || "—"}
            </DetalleDato>
            <DetalleDato icono={MapIcon} etiqueta="Departamento">
              {pedidoSeleccionado.departamento || "—"}
            </DetalleDato>
            <DetalleDato icono={Building} etiqueta="Ciudad o municipio">
              {pedidoSeleccionado.municipio || "—"}
            </DetalleDato>
            <DetalleDato icono={Home} etiqueta="Barrio">
              {pedidoSeleccionado.barrio || "—"}
            </DetalleDato>
          </div>
        )}
      </DetalleSeccion>

      {/* Productos */}
      <DetalleSeccion titulo="Productos">
        {pedidoSeleccionado.productos.length > 0 && (
          <TablaProductos
            productos={pedidoSeleccionado.productos}
            formatearPrecio={formatearPrecio}
          />
        )}
      </DetalleSeccion>

      {/* Ventas adicionales enlazadas (productos agregados después).
          Solo informativo: no cambia total, abonado ni saldo del pedido. */}
      {(pedidoSeleccionado.ventasAdicionales || []).length > 0 && (
        <DetalleSeccion titulo="Ventas adicionales">
          <div className="detalle-ventas-adicionales">
            {(pedidoSeleccionado.ventasAdicionales || []).map((venta) => {
              const pagada = venta.estadoPago === "Pagada";
              const anulada = venta.estado === "Anulada";
              return (
                <div className="detalle-venta-adicional" key={venta.idVenta}>
                  <div className="detalle-venta-adicional-head">
                    <span className="detalle-venta-adicional-tag">
                      Agregado · {venta.codigo}
                    </span>
                    <span className="detalle-venta-adicional-valor">
                      {formatearPrecio(venta.total)}
                      <span
                        className={`detalle-venta-adicional-estado ${
                          anulada ? "anulada" : pagada ? "pagada" : "pendiente"
                        }`}
                      >
                        {anulada ? "Anulada" : pagada ? "Pagada" : "Pendiente"}
                      </span>
                    </span>
                  </div>
                  {venta.tieneComprobantePendiente && !pagada && !anulada && (
                    <div className="detalle-venta-adicional-aviso">
                      Comprobante pendiente de revisión
                    </div>
                  )}
                  <TablaProductos
                    productos={venta.productos || []}
                    formatearPrecio={formatearPrecio}
                  />
                </div>
              );
            })}

            <div className="detalle-ventas-adicionales-totales">
              <div>
                <span>Ventas adicionales</span>
                <strong>
                  {formatearPrecio(
                    (pedidoSeleccionado.ventasAdicionales || [])
                      .filter((venta) => venta.estado !== "Anulada")
                      .reduce((suma, venta) => suma + (Number(venta.total) || 0), 0)
                  )}
                </strong>
              </div>
              <div>
                <span>Total general</span>
                <strong>{formatearPrecio(pedidoSeleccionado.totalGeneral ?? pedidoSeleccionado.total)}</strong>
              </div>
            </div>
          </div>
        </DetalleSeccion>
      )}

      {/* Historial de abonos */}
      <DetalleSeccion titulo="Historial de abonos">
        <div className="detalle-historial-wrap">
          {cargandoPagos ? (
            <div className="detalle-modal-vacio">Cargando pagos...</div>
          ) : errorPagos ? (
            <div className="detalle-modal-error">{errorPagos}</div>
          ) : (
            <div className="detalle-historial">
              <HistorialAbonos
                abonos={pagosDetalle}
                correccion={correccionDetalle}
              />
            </div>
          )}
        </div>
      </DetalleSeccion>

      {/* Verificación del pago */}
      {(pedidoSeleccionado.estadoPago === "Pendiente de verificación" ||
        pedidoSeleccionado.estadoPago === "Pago rechazado") && (
        <div className="detalle-payment-verification">
          <p className="detalle-payment-amount">
            Estado del pago: <strong>{etiquetaEstadoPago(pedidoSeleccionado.estadoPago)}</strong>
          </p>
          <p className="detalle-payment-amount">
            Monto a registrar:{" "}
            <strong>
              {formatearPrecio(montoPagoEsperado(pedidoSeleccionado))}
            </strong>
          </p>
          {puedeCambiarEstado && (
            <div className="detalle-payment-actions">
              <button
                type="button"
                className={
                  "detalle-payment-confirm" +
                  (pedidoCerrado ? " pedido-accion-cerrada" : "")
                }
                aria-disabled={pedidoCerrado || undefined}
                title={pedidoCerrado ? textoPedidoCerrado : undefined}
                onClick={() => {
                  if (pedidoCerrado) return;
                  setPedidoPagoAccion({
                    pedido: pedidoSeleccionado,
                    accion: "confirmar",
                  });
                }}
              >
                Confirmar pago recibido
              </button>
              {pedidoSeleccionado.estadoPago ===
                "Pendiente de verificación" && (
                <button
                  type="button"
                  className={
                    "detalle-payment-reject" +
                    (pedidoCerrado ? " pedido-accion-cerrada" : "")
                  }
                  aria-disabled={pedidoCerrado || undefined}
                  title={pedidoCerrado ? textoPedidoCerrado : undefined}
                  onClick={() => {
                    if (pedidoCerrado) return;
                    setPedidoPagoAccion({
                      pedido: pedidoSeleccionado,
                      accion: "rechazar",
                    });
                  }}
                >
                  Rechazar pago
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {pedidoSeleccionado.estado === "Entregado" && (
        <div className="pedido-delivered-info">
          Este pedido se encuentra entregado. No puede ser modificado.
        </div>
      )}

      {/* Registrar abono (formulario) */}
      {puedeRegistrarAbono && mostrarFormularioAbono && (
        <div className="detalle-section">
          <div className="pedido-abono-form">
            <div className="pedido-form-row">
              <div className="pedido-form-group">
                <label>MONTO</label>
                <input
                  type="number"
                  min={montoMinimoAbono}
                  max={pedidoSeleccionado.saldo}
                  value={formularioAbono.monto}
                  onChange={(e) =>
                    setFormularioAbono((actual) => ({
                      ...actual,
                      monto: e.target.value,
                    }))
                  }
                  placeholder={`Mínimo ${formatearPrecio(
                    montoMinimoAbono
                  )} · Saldo ${formatearPrecio(
                    pedidoSeleccionado.saldo
                  )}`}
                />
                {erroresAbono.monto && (
                  <span className="pedido-comprobante-error">
                    {erroresAbono.monto}
                  </span>
                )}
              </div>
              <div className="pedido-form-group">
                <label>MEDIO</label>
                <select
                  value={formularioAbono.metodo}
                  onChange={(e) =>
                    setFormularioAbono((actual) => ({
                      ...actual,
                      metodo: e.target.value,
                    }))
                  }
                >
                  <option value="Efectivo">Efectivo</option>
                  <option value="Transferencia">Transferencia</option>
                  <option value="Nequi">Nequi</option>
                  <option value="Bancolombia">Bancolombia</option>
                  <option value="QR">QR</option>
                </select>
              </div>
            </div>
            <div className="pedido-form-row">
              <div className="pedido-form-group">
                <label>REFERENCIA</label>
                <input
                  type="text"
                  value={formularioAbono.referencia}
                  onChange={(e) =>
                    setFormularioAbono((actual) => ({
                      ...actual,
                      referencia: e.target.value,
                    }))
                  }
                  placeholder="Número de referencia"
                />
              </div>
              <div className="pedido-form-group">
                <label>OBSERVACIÓN</label>
                <input
                  type="text"
                  value={formularioAbono.observacion}
                  onChange={(e) =>
                    setFormularioAbono((actual) => ({
                      ...actual,
                      observacion: e.target.value,
                    }))
                  }
                  placeholder="Observación (opcional)"
                />
              </div>
            </div>
            <div className="pedido-abono-form-actions">
              <button
                type="button"
                className="pedido-cancel-button"
                onClick={() => setMostrarFormularioAbono(false)}
                disabled={enviandoAbono}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="pedido-create-button"
                onClick={enviarAbonoDetalle}
                disabled={enviandoAbono}
              >
                {enviandoAbono ? "Guardando..." : "Guardar abono"}
              </button>
            </div>
          </div>
        </div>
      )}
    </DetalleModal>
  );
}
