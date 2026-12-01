import { useState, useEffect } from "react";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ArrowRight
} from "lucide-react";

import { iniciarSesion } from "../../../shared/services/api";
import AuthLayout from "../../../shared/components/auth/AuthLayout";
import Tooltip from "../../../shared/components/tooltip/Tooltip";

export default function Login({
  onBackToHome,
  onNavigateRegister,
  onNavigateForgot,
  onLoginSuccess
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const [intentosFallidos, setIntentosFallidos] = useState(0);
  const [emailIntento, setEmailIntento] = useState("");
  const [tiempoBloqueo, setTiempoBloqueo] = useState(0);

  const [auditLog, setAuditLog] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("auditLoginLog")) || [];
    } catch {
      return [];
    }
  });

  const registrarAuditoria = (correo, resultado) => {
    const nuevoRegistro = {
      fecha: new Date().toISOString(),
      correo,
      resultado
    };
    const actualizado = [...auditLog, nuevoRegistro];
    setAuditLog(actualizado);
    localStorage.setItem("auditLoginLog", JSON.stringify(actualizado));
  };

  useEffect(() => {
    if (tiempoBloqueo <= 0) return;

    const intervalo = setInterval(() => {
      setTiempoBloqueo((anterior) => {
        if (anterior <= 1) {
          clearInterval(intervalo);
          setIntentosFallidos(0);
          setEmailIntento("");
          return 0;
        }
        return anterior - 1;
      });
    }, 1000);

    return () => clearInterval(intervalo);
  }, [tiempoBloqueo]);

  const guardarSesion = (usuario) => {
    localStorage.setItem("usuario", JSON.stringify(usuario));
    if (onLoginSuccess) onLoginSuccess(usuario);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (tiempoBloqueo > 0) {
      return;
    }

    if (emailIntento !== email) {
      setIntentosFallidos(0);
      setEmailIntento(email);
    }

    try {
      const data = await iniciarSesion(email, password);

      localStorage.setItem("token", data.token);
      registrarAuditoria(email, "Éxito");
      setIntentosFallidos(0);
      setEmailIntento("");
      guardarSesion(data.usuario);
    } catch (err) {
      registrarAuditoria(email, "Fallido");
      const nuevosIntentos = intentosFallidos + 1;
      setIntentosFallidos(nuevosIntentos);

      if (nuevosIntentos >= 3) {
        setTiempoBloqueo(60);
      }

      setError(err.message);
    }
  };

  // Solo presentación: con un error de credenciales ambos campos se marcan.
  const camposConError = Boolean(error);

  return (
    <AuthLayout
      titulo="Bienvenido de nuevo"
      subtitulo="Inicia sesión en tu cuenta para continuar"
      onVolver={onBackToHome}
      pie={
        <>
          ¿No tienes cuenta?{" "}
          <button type="button" onClick={onNavigateRegister} className="auth-ui__enlace auth-ui__enlace--fuerte">
            Crear cuenta
          </button>
        </>
      }
    >
          <form onSubmit={handleSubmit} className="auth-ui__form">

            <div className="auth-ui__campo">
              <label htmlFor="login-email">Usuario o correo</label>
              <div className={`auth-ui__input${camposConError ? " auth-ui__input--error" : ""}`}>
                <Mail size={18} className="auth-ui__icono" aria-hidden="true" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="tu@correo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={camposConError || undefined}
                  aria-describedby={camposConError ? "login-error" : undefined}
                  required
                />
              </div>
            </div>

            <div className="auth-ui__campo">
              <label htmlFor="login-password">Contraseña</label>
              <div className={`auth-ui__input auth-ui__input--pw${camposConError ? " auth-ui__input--error" : ""}`}>
                <Lock size={18} className="auth-ui__icono" aria-hidden="true" />
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Tu contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={camposConError || undefined}
                  aria-describedby={camposConError ? "login-error" : undefined}
                  required
                />
                <Tooltip texto={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>
                  <button
                    type="button"
                    className="auth-ui__ojo"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </Tooltip>
              </div>
              <div className="auth-ui__olvido">
                <button type="button" onClick={onNavigateForgot} className="auth-ui__enlace">
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
            </div>

            {error && (
              <div className="auth-ui__error" role="alert" id="login-error">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {tiempoBloqueo > 0 && (
              <div className="auth-ui__error" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <span>
                  Demasiados intentos fallidos. Intenta de nuevo en {tiempoBloqueo} segundos.
                </span>
              </div>
            )}

            <button
              type="submit"
              className="auth-ui__enviar"
              disabled={tiempoBloqueo > 0}
            >
              Iniciar sesión <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>
    </AuthLayout>
  );
}
