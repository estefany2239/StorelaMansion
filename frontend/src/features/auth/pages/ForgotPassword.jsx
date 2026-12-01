import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Eye,
  EyeOff,
  Lock,
  Mail
} from "lucide-react";
import {
  solicitarCodigoRecuperacion,
  verificarCodigoRecuperacion,
  restablecerContrasena
} from "../../../shared/services/api";
import TurnstileWidget from "../../../shared/components/TurnstileWidget";
import AuthLayout from "../../../shared/components/auth/AuthLayout";
import Tooltip from "../../../shared/components/tooltip/Tooltip";

const SUBTITULOS = {
  correo: "Te enviaremos un código de verificación a tu correo",
  nueva: "Elige tu nueva contraseña",
  listo: "Tu contraseña fue actualizada"
};

function MensajeError({ children }) {
  return (
    <div className="auth-ui__error" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

export default function ForgotPassword({ onBackToLogin }) {
  const [paso, setPaso] = useState("correo");
  const [correo, setCorreo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [token, setToken] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  // Solo presentación: mostrar/ocultar las contraseñas del paso "nueva".
  const [verContrasenas, setVerContrasenas] = useState(false);

  // Turnstile sólo hace falta para pedir el código (y para reenviarlo):
  // verificar y restablecer no lo piden. El token es de un solo uso, así
  // que cada envío fallido obliga a pedir uno nuevo al widget.
  const [tokenTurnstile, setTokenTurnstile] = useState("");
  const [reiniciarCaptcha, setReiniciarCaptcha] = useState(0);

  const correoNormalizado = () => correo.trim().toLowerCase();

  // El token de Turnstile es de un solo uso: cada envío agota el suyo y el
  // widget se vuelve a pintar para ofrecer uno nuevo.
  const agotarToken = () => {
    setTokenTurnstile('');
    setReiniciarCaptcha((n) => n + 1);
  };

  const enviarSolicitud = async () => {
    setError("");
    setCargando(true);
    try {
      await solicitarCodigoRecuperacion(correoNormalizado(), tokenTurnstile);
      setTokenTurnstile("");
      setPaso("codigo");
    } catch (err) {
      setError(err.message);
      agotarToken();
    } finally {
      setCargando(false);
    }
  };

  const handleSubmitCorreo = async (e) => {
    e.preventDefault();
    await enviarSolicitud();
  };

  const handleReenviar = async () => {
    setError("");
    setCargando(true);
    try {
      await solicitarCodigoRecuperacion(correoNormalizado(), tokenTurnstile);
      setCodigo("");
      // El token quedó gastado en el servidor: otro nuevo para el próximo.
      agotarToken();
    } catch (err) {
      setError(err.message);
      agotarToken();
    } finally {
      setCargando(false);
    }
  };

  const handleSubmitCodigo = async (e) => {
    e.preventDefault();
    setError("");
    setCargando(true);
    try {
      const data = await verificarCodigoRecuperacion(correoNormalizado(), codigo.trim());
      setToken(data.token);
      setContrasena("");
      setConfirmar("");
      // El widget de esta pantalla se desmonta: sin token viejo.
      setTokenTurnstile("");
      setPaso("nueva");
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  };

  const handleSubmitNueva = async (e) => {
    e.preventDefault();
    setError("");

    if (contrasena.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres");
      return;
    }
    if (contrasena !== confirmar) {
      setError("Las contraseñas no coinciden");
      return;
    }

    setCargando(true);
    try {
      await restablecerContrasena(token, contrasena);
      setPaso("listo");
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  };

  const volverAlCodigo = () => {
    setError("");
    setCodigo("");
    setTokenTurnstile("");
    setPaso("codigo");
  };

  const cambiarCorreo = () => {
    setError("");
    setCodigo("");
    setToken("");
    setTokenTurnstile("");
    setPaso("correo");
  };

  const subtitulo =
    paso === "codigo"
      ? `Ingresa el código que enviamos a ${correo}`
      : SUBTITULOS[paso];

  const pie =
    paso === "correo" ? (
      <button type="button" onClick={onBackToLogin} className="auth-ui__enlace">
        <ArrowLeft size={14} aria-hidden="true" /> Volver a iniciar sesión
      </button>
    ) : paso === "nueva" ? (
      <button type="button" onClick={volverAlCodigo} className="auth-ui__enlace">
        <ArrowLeft size={14} aria-hidden="true" /> Volver a ingresar el código
      </button>
    ) : null;

  return (
    <AuthLayout
      titulo="Recupera tu contraseña"
      subtitulo={subtitulo}
      onVolver={onBackToLogin}
      pie={pie}
    >
      {paso === "correo" && (
        <form className="auth-ui__form" onSubmit={handleSubmitCorreo}>
          <div className="auth-ui__campo">
            <label htmlFor="recuperar-correo">Correo electrónico</label>
            <div className="auth-ui__input">
              <Mail size={18} className="auth-ui__icono" aria-hidden="true" />
              <input
                id="recuperar-correo"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="tu@correo.com"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                required
              />
            </div>
          </div>

          {error && <MensajeError>{error}</MensajeError>}

          <TurnstileWidget
            accion="recuperacion"
            onChange={setTokenTurnstile}
            reiniciar={reiniciarCaptcha}
          />

          <button
            type="submit"
            className="auth-ui__enviar"
            disabled={cargando || !tokenTurnstile}
          >
            {cargando ? "Enviando..." : "Enviar código"} <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
      )}

      {paso === "codigo" && (
        <form className="auth-ui__form" onSubmit={handleSubmitCodigo}>
          <div className="auth-ui__campo">
            <label htmlFor="recuperar-codigo">Código de verificación</label>
            <div className="auth-ui__input auth-ui__input--codigo">
              <input
                id="recuperar-codigo"
                name="codigo"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6 dígitos"
                maxLength={6}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
                required
              />
            </div>
          </div>

          {error && <MensajeError>{error}</MensajeError>}

          <button
            type="submit"
            className="auth-ui__enviar"
            disabled={cargando || codigo.length !== 6}
          >
            {cargando ? "Verificando..." : "Verificar código"} <ArrowRight size={18} aria-hidden="true" />
          </button>

          {/* El reenvío vuelve a llamar a solicitar, así que también
              pide Turnstile (token de un solo uso). */}
          <TurnstileWidget
            accion="recuperacion"
            onChange={setTokenTurnstile}
            reiniciar={reiniciarCaptcha}
          />

          <div className="auth-ui__fila-enlaces">
            <button
              type="button"
              onClick={handleReenviar}
              className="auth-ui__enlace auth-ui__enlace--fuerte"
              disabled={cargando || !tokenTurnstile}
            >
              Reenviar código
            </button>
            <button type="button" onClick={cambiarCorreo} className="auth-ui__enlace">
              Cambiar correo
            </button>
          </div>
        </form>
      )}

      {paso === "nueva" && (
        <form className="auth-ui__form" onSubmit={handleSubmitNueva}>
          {/* Campo oculto para que el gestor de contraseñas asocie la
              nueva contraseña con la cuenta. */}
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={correoNormalizado()}
            readOnly
            hidden
          />

          <div className="auth-ui__campo">
            <label htmlFor="recuperar-nueva">Nueva contraseña</label>
            <div className="auth-ui__input auth-ui__input--pw">
              <Lock size={18} className="auth-ui__icono" aria-hidden="true" />
              <input
                id="recuperar-nueva"
                name="new-password"
                type={verContrasenas ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Mínimo 8 caracteres"
                value={contrasena}
                onChange={(e) => setContrasena(e.target.value)}
                required
              />
              <Tooltip texto={verContrasenas ? "Ocultar contraseñas" : "Mostrar contraseñas"}>
                <button
                  type="button"
                  className="auth-ui__ojo"
                  onClick={() => setVerContrasenas((visible) => !visible)}
                  aria-label={verContrasenas ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                  aria-pressed={verContrasenas}
                >
                  {verContrasenas ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </Tooltip>
            </div>
          </div>

          <div className="auth-ui__campo">
            <label htmlFor="recuperar-confirmar">Confirmar contraseña</label>
            <div className="auth-ui__input auth-ui__input--pw">
              <Lock size={18} className="auth-ui__icono" aria-hidden="true" />
              <input
                id="recuperar-confirmar"
                name="confirm-password"
                type={verContrasenas ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Repite la contraseña"
                value={confirmar}
                onChange={(e) => setConfirmar(e.target.value)}
                required
              />
              <Tooltip texto={verContrasenas ? "Ocultar contraseñas" : "Mostrar contraseñas"}>
                <button
                  type="button"
                  className="auth-ui__ojo"
                  onClick={() => setVerContrasenas((visible) => !visible)}
                  aria-label={verContrasenas ? "Ocultar contraseñas" : "Mostrar contraseñas"}
                  aria-pressed={verContrasenas}
                >
                  {verContrasenas ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </Tooltip>
            </div>
          </div>

          {error && <MensajeError>{error}</MensajeError>}

          <button type="submit" className="auth-ui__enviar" disabled={cargando}>
            {cargando ? "Guardando..." : "Restablecer contraseña"} <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>
      )}

      {paso === "listo" && (
        <div className="auth-ui__form">
          <div className="auth-ui__exito" role="status">
            <CheckCircle size={18} aria-hidden="true" />
            <span>
              Tu contraseña fue actualizada correctamente. Ya puedes iniciar sesión con tu
              correo y tu nueva contraseña.
            </span>
          </div>
          <button type="button" onClick={onBackToLogin} className="auth-ui__enviar">
            Ir a iniciar sesión <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </AuthLayout>
  );
}
