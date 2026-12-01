import { useState, useRef } from 'react';
import { User, Mail, Lock, ArrowRight, IdCard, Calendar, Phone, Eye, EyeOff, ChevronDown } from 'lucide-react';
import { registrarUsuario } from '../../../shared/services/api';
import TurnstileWidget from '../../../shared/components/TurnstileWidget';
import AuthLayout from '../../../shared/components/auth/AuthLayout';
import { useNotify } from '../../../shared/components/notifications/useNotify.js';
import useValidacionFormulario from '../../../shared/hooks/useValidacionFormulario';
// Reglas, cálculo de edad y mapeo de `campo` del backend viven en un
// módulo plano para que el formulario y las pruebas usen el mismo código.
import {
  REGLAS as REGLAS_REGISTER,
  CAMPOS_BACKEND,
  maxFechaNacimiento
} from '../../../shared/utils/validacionesRegistro';
import Tooltip from '../../../shared/components/tooltip/Tooltip';

const MENSAJE_DEMASIADOS_INTENTOS =
  'Demasiados intentos, intenta de nuevo en unos minutos.';

// Campo del registro con el estilo compartido de autenticación. Solo
// presentación: el error llega de useValidacionFormulario.
function CampoRegistro({ nombre, etiqueta, icono: Icono, error, pw = false, variante = '', children }) {
  return (
    <div className="auth-ui__campo">
      <label htmlFor={`campo-${nombre}`}>{etiqueta}</label>
      <div className={`auth-ui__input${pw ? ' auth-ui__input--pw' : ''}${variante ? ` auth-ui__input--${variante}` : ''}${error ? ' auth-ui__input--error' : ''}`}>
        <Icono size={18} className="auth-ui__icono" aria-hidden="true" />
        {children}
      </div>
      {error && (
        <div className="auth-ui__campo-error" id={`error-${nombre}`}>{error}</div>
      )}
    </div>
  );
}

// Atributos de accesibilidad del input según su error.
const ariaError = (nombre, error) => ({
  'aria-invalid': error ? true : undefined,
  'aria-describedby': error ? `error-${nombre}` : undefined
});

export default function Register({ onBackToLogin }) {
  const notify = useNotify();

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    telefono: '',
    tipoDocumento: '',
    documento: '',
    fechaNacimiento: '',
    password: '',
    confirmPassword: '',
    website: ''
  });

  // Instante en que se abrió el formulario. El backend exige que medien al
  // menos unos segundos entre aquí y el envío: una petición hecha a mano
  // contra la API no lo lleva (o lo lleva inventado) y se descarta.
  const [tsFormulario] = useState(() => Date.now());

  // Token de Turnstile: el botón de enviar no se habilita sin él, y cada
  // intento fallido lo gasta, así que el widget se vuelve a pintar.
  const [tokenTurnstile, setTokenTurnstile] = useState('');
  const [reiniciarCaptcha, setReiniciarCaptcha] = useState(0);

  // Evita que un doble clic (o un doble Enter) envíe dos registros.
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);

  // Cada contraseña controla su propia visibilidad.
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [mostrarConfirmPassword, setMostrarConfirmPassword] = useState(false);

  const {
    errores,
    manejarBlur,
    revisarCampo,
    validarTodo,
    setErrores,
  } = useValidacionFormulario(REGLAS_REGISTER);

  const handleChange = (e) => {
    const siguiente = { ...formData, [e.target.name]: e.target.value };
    setFormData(siguiente);

    // Si el campo ya fue tocado, su error se recalcula al instante.
    revisarCampo(e.target.name, e.target.value, siguiente);

    // Tipo y número de documento son un par: al cambiar uno se revisa
    // también el otro para que su error no quede desactualizado. Lo mismo
    // con contraseña y su confirmación.
    if (e.target.name === 'documento') {
      revisarCampo('tipoDocumento', siguiente.tipoDocumento, siguiente);
    } else if (e.target.name === 'tipoDocumento') {
      revisarCampo('documento', siguiente.documento, siguiente);
    } else if (e.target.name === 'password') {
      revisarCampo('confirmPassword', siguiente.confirmPassword, siguiente);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Si ya hay una petición en curso, se ignora el segundo envío.
    if (enviandoRef.current) return;

    // Valida todos los campos (documento, fecha/edad, teléfono, correo,
    // contraseñas) y enfoca el primer inválido.
    if (!validarTodo(formData)) return;

    enviandoRef.current = true;
    setEnviando(true);

    try {
      await registrarUsuario(
        formData.name.trim(),
        formData.email.trim(),
        formData.password,
        {
          telefono: formData.telefono.trim(),
          tipoDocumento: formData.tipoDocumento,
          documento: formData.documento.trim(),
          fechaNacimiento: formData.fechaNacimiento,
          website: formData.website,
          ts: tsFormulario,
          turnstileToken: tokenTurnstile
        }
      );

      notify(
        "¡Cuenta creada correctamente! Si no ves el correo de bienvenida, revisa tu carpeta de spam.",
        "success"
      );
      onBackToLogin();
    } catch (error) {
      // Cualquier envío fallido gasta el token: se limpia aquí y se pide
      // uno nuevo al widget (que se vuelve a pintar al cambiar `reiniciar`).
      setTokenTurnstile('');
      setReiniciarCaptcha((n) => n + 1);

      // Límite de peticiones del servidor: aviso claro en vez de un error
      // genérico o un mensaje sólo en la consola.
      if (error.status === 429) {
        notify(error.message || MENSAJE_DEMASIADOS_INTENTOS, 'error');
        return;
      }

      const campo = CAMPOS_BACKEND[error.campo];

      // El backend identificó el campo exacto (duplicados incluidos):
      // el mensaje se muestra bajo ese input, sin revelar datos de
      // otras cuentas.
      if (campo) {
        setErrores((actuales) => ({ ...actuales, [campo]: error.message }));
        window.setTimeout(() => {
          const elemento = document.getElementById(`campo-${campo}`);

          if (elemento) {
            elemento.scrollIntoView({
              block: "center",
              behavior: "smooth"
            });
            elemento.focus({ preventScroll: true });
          }
        }, 60);
        return;
      }

      notify(error.message, "error");
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <AuthLayout
      titulo="Crear cuenta"
      subtitulo="Únete a Store La Mansión"
      onVolver={onBackToLogin}
      dividida
      pie={
        <>
          ¿Ya tienes una cuenta?{' '}
          <button type="button" onClick={onBackToLogin} className="auth-ui__enlace auth-ui__enlace--fuerte">
            Inicia sesión
          </button>
        </>
      }
    >
      <form className="auth-ui__form" onSubmit={handleSubmit} noValidate>
        {/* Campo trampa: invisible para las personas, presente para los
            rellenadores automáticos. Si llega con texto, el servidor
            descarta el registro sin avisar (respuesta idéntica a la de un
            registro bien hecho). */}
        <input
          type="text"
          name="website"
          id="campo-website"
          value={formData.website}
          onChange={handleChange}
          autoComplete="off"
          tabIndex={-1}
          aria-hidden="true"
          className="auth-ui__trampa"
        />

        <section className="auth-ui__seccion">
          <h2 className="auth-ui__seccion-titulo">Datos personales</h2>

          <div className="auth-ui__fila">
            <CampoRegistro nombre="tipoDocumento" etiqueta="Tipo de documento" icono={IdCard} error={errores.tipoDocumento} variante="select">
              <select
                name="tipoDocumento"
                id="campo-tipoDocumento"
                value={formData.tipoDocumento}
                onChange={handleChange}
                onBlur={() =>
                  manejarBlur('tipoDocumento', formData.tipoDocumento, formData)
                }
                {...ariaError('tipoDocumento', errores.tipoDocumento)}
              >
                <option value="">Selecciona una opción</option>
                <option value="CC">CC — Cédula de ciudadanía</option>
                <option value="CE">CE — Cédula de extranjería</option>
                <option value="NIT">NIT</option>
                <option value="Pasaporte">Pasaporte</option>
              </select>
              <ChevronDown size={18} className="auth-ui__flecha" aria-hidden="true" />
            </CampoRegistro>

            <CampoRegistro nombre="documento" etiqueta="Número de documento" icono={IdCard} error={errores.documento}>
              <input
                type="text"
                name="documento"
                id="campo-documento"
                placeholder="Ej. 1234567890"
                autoComplete="off"
                maxLength={15}
                value={formData.documento}
                onChange={handleChange}
                onBlur={() =>
                  manejarBlur('documento', formData.documento, formData)
                }
                {...ariaError('documento', errores.documento)}
              />
            </CampoRegistro>
          </div>

          <div className="auth-ui__fila">
            <CampoRegistro nombre="name" etiqueta="Nombres completos" icono={User} error={errores.name}>
              <input
                type="text"
                name="name"
                id="campo-name"
                placeholder="Tu nombre completo"
                autoComplete="name"
                maxLength={100}
                value={formData.name}
                onChange={handleChange}
                onBlur={() =>
                  manejarBlur('name', formData.name, formData)
                }
                {...ariaError('name', errores.name)}
              />
            </CampoRegistro>

            <CampoRegistro nombre="fechaNacimiento" etiqueta="Fecha de nacimiento" icono={Calendar} error={errores.fechaNacimiento} variante="fecha">
              <input
                type="date"
                name="fechaNacimiento"
                id="campo-fechaNacimiento"
                autoComplete="bday"
                max={maxFechaNacimiento}
                value={formData.fechaNacimiento}
                onChange={handleChange}
                onBlur={() =>
                  manejarBlur('fechaNacimiento', formData.fechaNacimiento, formData)
                }
                {...ariaError('fechaNacimiento', errores.fechaNacimiento)}
              />
            </CampoRegistro>
          </div>
        </section>

        <section className="auth-ui__seccion">
          <h2 className="auth-ui__seccion-titulo">Contacto</h2>

          <div className="auth-ui__fila">
            <CampoRegistro nombre="telefono" etiqueta="Teléfono" icono={Phone} error={errores.telefono}>
              <input
                type="tel"
                name="telefono"
                id="campo-telefono"
                placeholder="Ej. 3001234567"
                autoComplete="tel-national"
                inputMode="numeric"
                maxLength={10}
                value={formData.telefono}
                onChange={handleChange}
                onBlur={() =>
                  manejarBlur('telefono', formData.telefono, formData)
                }
                {...ariaError('telefono', errores.telefono)}
              />
            </CampoRegistro>

            <CampoRegistro nombre="email" etiqueta="Correo electrónico" icono={Mail} error={errores.email}>
              <input
                type="email"
                name="email"
                id="campo-email"
                placeholder="tu@correo.com"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                onBlur={() =>
                  manejarBlur('email', formData.email, formData)
                }
                {...ariaError('email', errores.email)}
              />
            </CampoRegistro>
          </div>
        </section>

        <section className="auth-ui__seccion">
          <h2 className="auth-ui__seccion-titulo">Seguridad</h2>

          <div className="auth-ui__fila">
            <CampoRegistro nombre="password" etiqueta="Contraseña" icono={Lock} error={errores.password} pw>
              <input
                type={mostrarPassword ? 'text' : 'password'}
                name="password"
                id="campo-password"
                placeholder="Mínimo 8 caracteres"
                autoComplete="new-password"
                minLength={8}
                value={formData.password}
                onChange={handleChange}
                onBlur={() => manejarBlur('password', formData.password, formData)}
                {...ariaError('password', errores.password)}
              />
              <Tooltip texto={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                <button
                  type="button"
                  className="auth-ui__ojo"
                  aria-label={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={mostrarPassword}
                  onClick={() => setMostrarPassword((visible) => !visible)}
                >
                  {mostrarPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </Tooltip>
            </CampoRegistro>

            <CampoRegistro nombre="confirmPassword" etiqueta="Confirmar contraseña" icono={Lock} error={errores.confirmPassword} pw>
              <input
                type={mostrarConfirmPassword ? 'text' : 'password'}
                name="confirmPassword"
                id="campo-confirmPassword"
                placeholder="Repite tu contraseña"
                autoComplete="new-password"
                value={formData.confirmPassword}
                onChange={handleChange}
                onBlur={() =>
                  manejarBlur('confirmPassword', formData.confirmPassword, formData)
                }
                {...ariaError('confirmPassword', errores.confirmPassword)}
              />
              <Tooltip texto={mostrarConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                <button
                  type="button"
                  className="auth-ui__ojo"
                  aria-label={mostrarConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={mostrarConfirmPassword}
                  onClick={() => setMostrarConfirmPassword((visible) => !visible)}
                >
                  {mostrarConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </Tooltip>
            </CampoRegistro>
          </div>
        </section>

        <TurnstileWidget
          accion="registro"
          onChange={setTokenTurnstile}
          reiniciar={reiniciarCaptcha}
        />

        <button
          type="submit"
          className="auth-ui__enviar"
          disabled={!tokenTurnstile || enviando}
        >
          {enviando ? 'Registrando…' : 'Registrarse'} <ArrowRight size={18} aria-hidden="true" />
        </button>
      </form>
    </AuthLayout>
  );
}
