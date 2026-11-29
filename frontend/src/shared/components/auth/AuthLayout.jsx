import { ArrowLeft } from "lucide-react";

import { Corona } from "../../../public/Landing";
import FOTO_TIENDA from "../../../assets/img/login-fondo.jpg";

import "./AuthLayout.css";

/* =========================================================
   LAYOUT DE AUTENTICACIÓN DE LA TIENDA
   Foto de fondo en dos capas (difuminada en cover + nítida completa con
   bordes fundidos), botón de volver arriba a la izquierda y tarjeta de
   vidrio centrada con la marca, el título y el contenido de cada vista.
   Siempre oscuro, independiente del tema del sitio.

   Props:
     titulo, subtitulo  encabezado de la tarjeta (subtitulo opcional)
     children           formulario / contenido de la vista
     pie                enlaces al final de la tarjeta (opcional)
     onVolver           acción del botón superior
     textoVolver        texto del botón superior ("Volver al inicio")
     amplia             tarjeta ancha (≈ 560px) con scroll interno
   ========================================================= */

export default function AuthLayout({
  titulo,
  subtitulo,
  children,
  pie,
  onVolver,
  textoVolver = "Volver al inicio",
  amplia = false,
}) {
  return (
    <div className="auth-ui" style={{ "--auth-ui-foto": `url(${FOTO_TIENDA})` }}>
      <div className="auth-ui__fondo" aria-hidden="true">
        <div className="auth-ui__foto-fondo" />
        <div className="auth-ui__foto" />
        <div className="auth-ui__velo" />
      </div>

      {onVolver && (
        <button type="button" className="auth-ui__volver" onClick={onVolver}>
          <ArrowLeft size={18} aria-hidden="true" />
          {textoVolver}
        </button>
      )}

      <div className="auth-ui__panel">
        <div className={`auth-ui__tarjeta${amplia ? " auth-ui__tarjeta--amplia" : ""}`}>
          <div className="auth-ui__marca" aria-hidden="true">
            <Corona className="auth-ui__corona" />
            <span>Store La Mansión</span>
          </div>

          <header className="auth-ui__encabezado">
            <h1>{titulo}</h1>
            {subtitulo && <p>{subtitulo}</p>}
          </header>

          {children}

          {pie && (
            <>
              <div className="auth-ui__separador" role="presentation" />
              <div className="auth-ui__pie">{pie}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
