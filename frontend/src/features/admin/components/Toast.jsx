import { AlertTriangle, CheckCircle, XCircle } from "lucide-react";
import "./Toast.css";

const VARIANTES = {
  exito: { clase: "admin-toast-exito", Icono: CheckCircle },
  error: { clase: "admin-toast-error", Icono: XCircle },
  advertencia: { clase: "admin-toast-advertencia", Icono: AlertTriangle },
};

function Toast({ toast }) {
  if (!toast) return null;

  const { clase, Icono } = VARIANTES[toast.tipo] || VARIANTES.exito;

  return (
    <div
      className={`admin-toast ${clase}`}
      role={toast.tipo === "exito" ? "status" : "alert"}
    >
      <span className="admin-toast-icon" aria-hidden="true">
        <Icono size={20} />
      </span>
      <span className="admin-toast-message">{toast.mensaje}</span>
    </div>
  );
}

export default Toast;
