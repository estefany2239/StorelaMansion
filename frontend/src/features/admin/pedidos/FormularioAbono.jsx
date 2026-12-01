/* =========================================================
   FORMULARIO "REGISTRAR ABONO"
   Movido desde "Ver detalle" del pedido al modal "Abonos del
   pedido". Mismos campos (monto, medio, referencia,
   observación) y misma lógica: el estado y el envío
   (enviarAbono en Pedidos.jsx) no cambian; aquí solo se pinta.
   ========================================================= */

export default function FormularioAbono({
  formulario,
  setFormulario,
  errores,
  enviando,
  montoMinimo,
  saldo,
  formatearPrecio,
  onCancelar,
  onGuardar,
  mostrarTitulo = true,
  className = "",
}) {
  const cambiar = (campo) => (evento) =>
    setFormulario((actual) => ({
      ...actual,
      [campo]: evento.target.value,
    }));

  return (
    <form
      className={`pedido-abono-form ${className}`.trim()}
      onSubmit={(evento) => {
        evento.preventDefault();
        onGuardar();
      }}
      noValidate
    >
      {mostrarTitulo && (
        <div className="am-section-title pedido-abono-form-titulo">Registrar abono</div>
      )}

      <div className="am-form-grid">
        <div className="am-field">
          <label htmlFor="abono-monto">Monto</label>
          <input
            id="abono-monto"
            autoFocus={!mostrarTitulo}
            className="am-input"
            type="number"
            min={montoMinimo}
            max={saldo}
            value={formulario.monto}
            onChange={cambiar("monto")}
            disabled={enviando}
            aria-invalid={Boolean(errores.monto)}
            placeholder={`Mínimo ${formatearPrecio(montoMinimo)} · Saldo ${formatearPrecio(saldo)}`}
          />
          {errores.monto && <span className="am-error">{errores.monto}</span>}
        </div>

        <div className="am-field">
          <label htmlFor="abono-medio">Medio</label>
          <select
            id="abono-medio"
            className="am-select"
            value={formulario.metodo}
            onChange={cambiar("metodo")}
            disabled={enviando}
          >
            <option value="Efectivo">Efectivo</option>
            <option value="Transferencia">Transferencia</option>
            <option value="Nequi">Nequi</option>
            <option value="Bancolombia">Bancolombia</option>
            <option value="QR">QR</option>
          </select>
        </div>

        <div className="am-field">
          <label htmlFor="abono-referencia">Referencia</label>
          <input
            id="abono-referencia"
            className="am-input"
            type="text"
            value={formulario.referencia}
            onChange={cambiar("referencia")}
            disabled={enviando}
            placeholder="Número de referencia"
          />
        </div>

        <div className="am-field">
          <label htmlFor="abono-observacion">Observación</label>
          <input
            id="abono-observacion"
            className="am-input"
            type="text"
            value={formulario.observacion}
            onChange={cambiar("observacion")}
            disabled={enviando}
            placeholder="Observación (opcional)"
          />
        </div>
      </div>

      <div className="pedido-abono-form-actions">
        <button
          type="button"
          className="am-btn-ghost"
          onClick={onCancelar}
          disabled={enviando}
        >
          Cancelar
        </button>
        <button type="submit" className="am-btn-gold" disabled={enviando}>
          {enviando ? "Guardando..." : "Guardar abono"}
        </button>
      </div>
    </form>
  );
}
