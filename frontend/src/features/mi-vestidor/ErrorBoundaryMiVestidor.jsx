import { Component } from "react";
import { X } from "lucide-react";
// Los estilos .mv-* se importan aquí (y no solo en MiVestidor.jsx) para
// que el mensaje de respaldo se vea bien incluso cuando falla la carga
// diferida de MiVestidor (por ejemplo, sin conexión): en ese caso
// MiVestidor.jsx nunca llega a cargarse y sus estilos tampoco.
import "./MiVestidor.css";

// Barrera de errores propia de MI VESTIDOR.
//
// React solo permite capturar errores de render con un componente de
// clase. A diferencia de ErrorBoundaryCartDrawer (que devuelve null),
// aquí se muestra un mensaje y un botón para cerrar: dentro de una
// ventana superpuesta, devolver null dejaría a la persona sin salida.
//
// Un error del probador nunca debe impedir navegar ni comprar
// (CONSTITUTION, sección 5): al cerrar, el detalle sigue intacto.
export default class ErrorBoundaryMiVestidor extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
    this.manejarTecla = this.manejarTecla.bind(this);
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    // Solo nombre y mensaje: nunca imágenes ni datos de la sesión.
    try {
      console.error("Error en MI VESTIDOR:", error?.name, error?.message);
    } catch {
      // no-op
    }
  }

  manejarTecla(evento) {
    if (evento.key === "Escape") {
      evento.stopPropagation();
      this.props.onCerrar?.();
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="mv-fondo" onKeyDown={this.manejarTecla}>
        <div
          className="mv-panel mv-panel--respaldo"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mv-respaldo-titulo"
        >
          <div className="mv-encabezado">
            <h2 id="mv-respaldo-titulo" className="mv-titulo">MI VESTIDOR</h2>
            <button
              type="button"
              className="mv-cerrar"
              aria-label="Cerrar MI VESTIDOR"
              onClick={() => this.props.onCerrar?.()}
              autoFocus
            >
              <X size={20} />
            </button>
          </div>
          <p className="mv-mensaje">
            MI VESTIDOR no está disponible en este momento. Puedes seguir comprando normalmente.
          </p>
        </div>
      </div>
    );
  }
}
