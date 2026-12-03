import { ArrowRight, CheckCircle } from "lucide-react";
import NavbarCategoria from "../../categories/NavbarCategoria";
import Footer from "../../../shared/components/footer/Footer";
import DesgloseTotales from "../../../shared/components/totales/DesgloseTotales";
import { desgloseGuardado } from "../../../shared/utils/totales";

import "./CompraExitosa.css";

const formatearPrecio = (valor) =>
  "$" + Number(valor || 0).toLocaleString("es-CO");

export default function CompraExitosa({
  onVerMisPedidos,
  onSeguirComprando,
  pedido,
  user,
  tema = "claro",
  onAlternarTema,
  onIrALogin,
  onNavigate,
  onLogout,
  onNavigateSection,
  onVerCategoria,
  cartCount = 0,
  onCartClick,
}) {
  // Solo se muestran los datos que devolvió la creación del pedido.
  const numeroPedido = pedido?.id;
  const totalNumero = Number(pedido?.total);
  const tieneTotal =
    pedido?.total !== undefined &&
    pedido?.total !== null &&
    Number.isFinite(totalNumero);
  const tieneResumen = Boolean(numeroPedido) || tieneTotal;

  return (
    <div className="landing categoria-pagina" data-tema={tema}>
      <NavbarCategoria
        tema={tema}
        user={user}
        onAlternarTema={onAlternarTema}
        onIrALogin={onIrALogin}
        onNavigate={onNavigate}
        onLogout={onLogout}
        onNavigateSection={onNavigateSection}
        onVerCategoria={onVerCategoria}
        cartCount={cartCount}
        onCartClick={onCartClick}
      />
      <section className="compra-exitosa-section" style={{ paddingTop: 110 }}>
        <div className="compra-exitosa-card">
          <div className="compra-exitosa-icon" aria-hidden="true">
            <CheckCircle size={64} strokeWidth={1.6} />
          </div>

          <h2 className="compra-exitosa-title">¡Pedido registrado!</h2>

          <p className="compra-exitosa-copy">
            Muchas gracias por tu compra en{" "}
            <strong>Store La Mansión</strong>. Tu pedido fue registrado y el pago
            queda en estado <strong>Pendiente de verificación</strong>: la tienda
            lo revisará y te contactará cuando lo confirme.
          </p>

          {tieneResumen && (
            <div className="compra-exitosa-resumen">
              {numeroPedido && <span>Pedido #{numeroPedido}</span>}
              {numeroPedido && tieneTotal && (
                <span className="compra-exitosa-resumen-sep" aria-hidden="true">
                  ·
                </span>
              )}
              {tieneTotal && (
                <span>
                  Total <strong>{formatearPrecio(totalNumero)} COP</strong>
                </span>
              )}
            </div>
          )}

          {tieneTotal && (
            <DesgloseTotales
              className="compra-exitosa-desglose"
              totales={desgloseGuardado(pedido)}
              extras={[
                { etiqueta: "Abonado", valor: formatearPrecio(pedido?.monto_pagado ?? pedido?.total_abonado ?? 0) },
                { etiqueta: "Saldo", valor: formatearPrecio(pedido?.saldo ?? pedido?.saldo_pendiente ?? totalNumero) },
              ]}
            />
          )}

          <div className="compra-exitosa-acciones">
            <button
              type="button"
              className="compra-exitosa-btn"
              onClick={onVerMisPedidos}
            >
              Ver mis pedidos
              <ArrowRight size={17} aria-hidden="true" />
            </button>

            {onSeguirComprando && (
              <button
                type="button"
                className="compra-exitosa-btn-sec"
                onClick={onSeguirComprando}
              >
                Seguir comprando
              </button>
            )}
          </div>
        </div>
      </section>

      <Footer tema={tema} onNavigateSection={onNavigateSection} onVerCategoria={onVerCategoria} />
    </div>
  );
}
