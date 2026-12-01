import { useState } from "react";
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  ArrowRight
} from "lucide-react";

import { cambiarContrasena } from "../../../shared/services/api";
import AuthLayout from "../../../shared/components/auth/AuthLayout";
import Tooltip from "../../../shared/components/tooltip/Tooltip";

// Pantalla "Establecer nueva contraseña". Se muestra después de iniciar
// sesión con la contraseña temporal de una invitación (el backend marca
// cambioContrasena). No existe un enlace directo hacia esta vista: solo se
// llega con una sesión iniciada.
export default function CambiarContrasena({
  usuario,
  onContrasenaCambiada,
  onCancelar
}) {
  const [contrasenaActual, setContrasenaActual] = useState("");
  const [contrasenaNueva, setContrasenaNueva] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [verContrasenas, setVerContrasenas] = useState(false);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!contrasenaActual) {
      setError("Ingresa la contraseña temporal con la que iniciaste sesión.");
      return;
    }
    if (contrasenaNueva.length < 8) {
      setError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (contrasenaNueva !== confirmacion) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setEnviando(true);
    try {
      const data = await cambiarContrasena(contrasenaActual, contrasenaNueva);
      onContrasenaCambiada(data.usuario);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  const botonOjo = (
    <Tooltip texto={verContrasenas ? "Ocultar contraseñas" : "Mostrar contraseñas"}>
      <button
        type="button"
        className="auth-ui__ojo"
        onClick={() => setVerContrasenas(!verContrasenas)}
        aria-label={verContrasenas ? "Ocultar contraseñas" : "Mostrar contraseñas"}
        aria-pressed={verContrasenas}
      >
        {verContrasenas ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </Tooltip>
  );

  return (
    <AuthLayout
      titulo="Establecer nueva contraseña"
      subtitulo={`Hola ${usuario?.nombre ?? ""}. Usa tu contraseña temporal para crear una contraseña propia y completar tu activación.`}
      onVolver={onCancelar}
      textoVolver="Cerrar sesión"
    >
      <form onSubmit={handleSubmit} className="auth-ui__form">
        {/* Asocia la nueva contraseña con la cuenta en el gestor de
            contraseñas del navegador. */}
        {usuario?.correo && (
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={usuario.correo}
            readOnly
            hidden
          />
        )}

        <div className="auth-ui__campo">
          <label htmlFor="cambiar-actual">Contraseña temporal</label>
          <div className="auth-ui__input auth-ui__input--pw">
            <KeyRound size={18} className="auth-ui__icono" aria-hidden="true" />
            <input
              id="cambiar-actual"
              name="current-password"
              type={verContrasenas ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Contraseña que recibiste"
              value={contrasenaActual}
              onChange={(e) => setContrasenaActual(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="auth-ui__campo">
          <label htmlFor="cambiar-nueva">Nueva contraseña</label>
          <div className="auth-ui__input auth-ui__input--pw">
            <KeyRound size={18} className="auth-ui__icono" aria-hidden="true" />
            <input
              id="cambiar-nueva"
              name="new-password"
              type={verContrasenas ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
              value={contrasenaNueva}
              onChange={(e) => setContrasenaNueva(e.target.value)}
              required
            />
            {botonOjo}
          </div>
        </div>

        <div className="auth-ui__campo">
          <label htmlFor="cambiar-confirmar">Confirmar nueva contraseña</label>
          <div className="auth-ui__input auth-ui__input--pw">
            <KeyRound size={18} className="auth-ui__icono" aria-hidden="true" />
            <input
              id="cambiar-confirmar"
              name="confirm-password"
              type={verContrasenas ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Repite la nueva contraseña"
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
              required
            />
          </div>
        </div>

        {error && (
          <div className="auth-ui__error" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          className="auth-ui__enviar"
          disabled={enviando}
        >
          {enviando ? "Guardando..." : "Guardar contraseña"} <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form>
    </AuthLayout>
  );
}
