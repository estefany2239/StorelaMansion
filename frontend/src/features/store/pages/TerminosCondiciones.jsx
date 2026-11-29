/* =========================================================
   TÉRMINOS Y CONDICIONES — página pública (/terminos-y-condiciones)

   NOTA PARA EL DUEÑO: este texto es una BASE de referencia y debe ser
   revisado y ajustado por un asesor legal antes de considerarse
   definitivo. Los datos entre corchetes [así] deben completarse.
   ========================================================= */

import { ArrowLeft } from "lucide-react";

import NavbarCategoria from "../../categories/NavbarCategoria";
import Footer from "../../../shared/components/footer/Footer";

import "./TerminosCondiciones.css";

// Fecha de la última revisión del texto (zona horaria de Bogotá).
// Actualízala cada vez que cambie el contenido.
const ULTIMA_ACTUALIZACION = "28 de noviembre de 2026";

const CORREO_CONTACTO = "contacto@storelamansion.com";

const SECCIONES = [
  {
    id: "aceptacion",
    titulo: "Aceptación de los términos",
    contenido: (
      <>
        <p>
          Estos Términos y Condiciones regulan el uso de la tienda virtual de Store La Mansión
          y las compras que se realicen a través de ella.
        </p>
        <p>
          Al navegar por la tienda, crear una cuenta o confirmar un pedido, el cliente declara
          que ha leído, entendido y aceptado estos términos. Si no está de acuerdo con ellos,
          debe abstenerse de realizar compras.
        </p>
      </>
    ),
  },
  {
    id: "cuenta",
    titulo: "Cuenta y datos del cliente",
    contenido: (
      <>
        <p>Para realizar un pedido es necesario registrarse e iniciar sesión.</p>
        <ul>
          <li>El cliente debe suministrar información veraz, completa y actualizada.</li>
          <li>
            El cliente es responsable de mantener la confidencialidad de su contraseña y de
            toda actividad realizada desde su cuenta.
          </li>
          <li>
            Si detecta un uso no autorizado de su cuenta, debe informarlo de inmediato a
            través de los canales de contacto.
          </li>
          <li>
            Store La Mansión puede suspender cuentas cuando detecte información falsa o un uso
            contrario a estos términos.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "productos",
    titulo: "Productos, precios e IVA",
    contenido: (
      <ul>
        <li>Todos los precios se expresan en pesos colombianos (COP) e incluyen el IVA.</li>
        <li>
          Las imágenes de los productos son de referencia; el color y los detalles pueden
          variar levemente según la pantalla o el lote de fabricación.
        </li>
        <li>
          Los colores y las tallas están sujetos a disponibilidad de inventario al momento de
          registrar el pedido.
        </li>
        <li>
          Los precios y promociones pueden cambiar sin previo aviso. El precio aplicable es el
          que se muestra al confirmar el pedido.
        </li>
        <li>El costo de envío se informa por separado en el resumen del pedido.</li>
      </ul>
    ),
  },
  {
    id: "pedido",
    titulo: "Proceso de pedido",
    contenido: (
      <ul>
        <li>
          El pedido queda registrado cuando el cliente pulsa «Confirmar y pagar» después de
          aceptar estos términos.
        </li>
        <li>
          Al registrarse el pedido, las unidades se descuentan del inventario disponible.
        </li>
        <li>
          El cliente puede consultar el estado de sus pedidos en la sección «Mis pedidos».
        </li>
        <li>
          Un pedido puede cancelarse según el estado en que se encuentre. Cuando ya está en
          preparación, en camino o entregado, la cancelación puede no estar disponible.
        </li>
        <li>
          Store La Mansión puede cancelar un pedido cuando no se reciba el pago, el
          comprobante no sea válido o existan errores evidentes de precio o inventario. En ese
          caso se informará al cliente.
        </li>
      </ul>
    ),
  },
  {
    id: "pagos",
    titulo: "Métodos de pago",
    contenido: (
      <>
        <p>La tienda ofrece los siguientes métodos de pago:</p>
        <ul>
          <li>
            <strong>Transferencia:</strong> el cliente paga el valor total del pedido mediante
            transferencia y adjunta el comprobante correspondiente.
          </li>
          <li>
            <strong>Contra entrega:</strong> el cliente realiza un abono anticipado del 50 %
            del valor del pedido y paga el saldo restante al recibirlo.
          </li>
        </ul>
        <p>
          El pedido no se despacha hasta que el pago o el abono anticipado haya sido aprobado
          por la tienda.
        </p>
      </>
    ),
  },
  {
    id: "comprobantes",
    titulo: "Comprobantes de pago",
    contenido: (
      <ul>
        <li>Cada comprobante enviado es revisado por el equipo de Store La Mansión.</li>
        <li>
          El comprobante puede ser aprobado, aprobado con una corrección solicitada (por
          ejemplo, si el valor no coincide) o rechazado, indicando el motivo.
        </li>
        <li>
          Si un comprobante es rechazado o requiere corrección, el cliente puede subir un nuevo
          comprobante desde «Mis pedidos».
        </li>
        <li>
          Se permite un máximo de 3 intentos de envío de comprobante por pedido. Superado ese
          límite, el cliente deberá comunicarse con la tienda.
        </li>
        <li>Los abonos aprobados se reflejan en el historial del pedido.</li>
      </ul>
    ),
  },
  {
    id: "envios",
    titulo: "Envíos y entregas",
    contenido: (
      <ul>
        <li>El costo de envío se calcula según la ubicación de entrega seleccionada.</li>
        <li>
          Los tiempos de entrega son estimados y no constituyen una garantía, ya que pueden
          verse afectados por la transportadora, el clima u otras causas externas.
        </li>
        <li>
          El cliente es responsable de que los datos de entrega (nombre, teléfono, dirección y
          barrio) sean correctos. Los costos derivados de datos erróneos pueden ser asumidos por
          el cliente.
        </li>
        <li>
          Cuando esté disponible, el cliente puede elegir recoger su pedido en la tienda.
        </li>
      </ul>
    ),
  },
  {
    id: "devoluciones",
    titulo: "Cambios, devoluciones y retracto",
    contenido: (
      <>
        <p>
          Las solicitudes de cambio o devolución se reciben dentro de un plazo de [plazo en días
          para cambios y devoluciones] contados desde la entrega, siempre que el producto esté
          sin uso, con sus etiquetas y empaque original. [Condiciones adicionales de cambios y
          devoluciones definidas por la tienda].
        </p>
        <p>
          En las compras realizadas a distancia, el cliente puede ejercer el derecho de retracto
          previsto en el artículo 47 de la Ley 1480 de 2011 (Estatuto del Consumidor), dentro de
          los cinco (5) días hábiles siguientes a la entrega del producto, en los términos y con
          las excepciones que establece la ley.
        </p>
        <p>
          Para solicitar un cambio, una devolución o el retracto, escribe a{" "}
          <a href={`mailto:${CORREO_CONTACTO}`}>{CORREO_CONTACTO}</a> indicando el número de
          pedido.
        </p>
      </>
    ),
  },
  {
    id: "garantias",
    titulo: "Garantías",
    contenido: (
      <>
        <p>
          Los productos cuentan con la garantía legal de calidad, idoneidad y seguridad
          establecida en la Ley 1480 de 2011. La garantía cubre defectos de fabricación y no
          aplica para daños causados por uso indebido, lavado o cuidado inadecuado, o desgaste
          normal.
        </p>
        <p>Término de garantía ofrecido por la tienda: [término de garantía].</p>
      </>
    ),
  },
  {
    id: "datos",
    titulo: "Protección de datos personales",
    contenido: (
      <>
        <p>
          Store La Mansión trata los datos personales de sus clientes conforme a la Ley 1581 de
          2012 y sus normas reglamentarias.
        </p>
        <p>Los datos se utilizan para las siguientes finalidades:</p>
        <ul>
          <li>Gestionar pedidos, pagos y comprobantes.</li>
          <li>Coordinar los envíos y entregas.</li>
          <li>Enviar comunicaciones relacionadas con el estado de los pedidos.</li>
        </ul>
        <p>
          Como titular, el cliente tiene derecho a conocer, actualizar, rectificar y suprimir sus
          datos, así como a revocar la autorización otorgada, cuando proceda.
        </p>
        <p>
          Para ejercer estos derechos puede escribir a{" "}
          <a href={`mailto:${CORREO_CONTACTO}`}>{CORREO_CONTACTO}</a>. [Enlace o referencia a la
          política de tratamiento de datos personales, si existe].
        </p>
      </>
    ),
  },
  {
    id: "propiedad",
    titulo: "Propiedad intelectual",
    contenido: (
      <p>
        La marca Store La Mansión, el logotipo, las fotografías, los textos y el diseño de la
        tienda son propiedad de Store La Mansión o de sus respectivos titulares, y no pueden
        reproducirse, distribuirse ni modificarse sin autorización previa y por escrito.
      </p>
    ),
  },
  {
    id: "modificaciones",
    titulo: "Modificaciones de los términos",
    contenido: (
      <p>
        Store La Mansión puede modificar estos términos en cualquier momento. Los cambios rigen
        desde su publicación en esta página y no afectan los pedidos registrados antes de la
        modificación. La fecha de la última actualización se indica al inicio del documento.
      </p>
    ),
  },
  {
    id: "contacto",
    titulo: "Contacto",
    contenido: (
      <>
        <p>Para dudas, solicitudes o reclamos relacionados con estos términos:</p>
        <ul>
          <li>
            <strong>Correo:</strong>{" "}
            <a href={`mailto:${CORREO_CONTACTO}`}>{CORREO_CONTACTO}</a>
          </li>
          <li>
            <strong>Teléfono / WhatsApp:</strong> [teléfono de contacto]
          </li>
          <li>
            <strong>Ubicación:</strong> Medellín, Colombia. [Dirección física, si aplica]
          </li>
          <li>
            <strong>Razón social y NIT:</strong> [razón social] — [NIT]
          </li>
        </ul>
      </>
    ),
  },
];

export default function TerminosCondiciones({
  tema,
  user,
  onAlternarTema,
  onIrALogin,
  onNavigate,
  onLogout,
  onNavigateSection,
  onVerCategoria,
  cartCount,
  onCartClick,
  onIrATienda,
}) {
  // Scroll suave a la sección (scroll-margin-top deja espacio al navbar fijo).
  const irASeccionTerminos = (id) => (evento) => {
    const destino = document.getElementById(`terminos-${id}`);
    if (!destino) return;
    evento.preventDefault();
    const reducirMovimiento = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    destino.scrollIntoView({ behavior: reducirMovimiento ? "auto" : "smooth", block: "start" });
    destino.focus({ preventScroll: true });
  };

  const volver = () => {
    // Con historial previo del sitio se vuelve atrás; si se abrió en una
    // pestaña nueva (sin historial), se lleva a la tienda.
    if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) {
      window.history.back();
      return;
    }
    if (onIrATienda) onIrATienda();
    else window.location.assign("/");
  };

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

      <div className="terminos-page">
        <div className="terminos-layout">
          <nav className="terminos-indice" aria-label="Índice de los términos y condiciones">
            <span className="terminos-indice-titulo">Contenido</span>
            <ol>
              {SECCIONES.map((seccion, indice) => (
                <li key={seccion.id}>
                  <a href={`#terminos-${seccion.id}`} onClick={irASeccionTerminos(seccion.id)}>
                    <span className="terminos-indice-numero">{indice + 1}.</span>
                    {seccion.titulo}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="terminos-contenido">
            <button type="button" className="terminos-volver" onClick={volver}>
              <ArrowLeft size={16} aria-hidden="true" />
              Volver
            </button>

            <header className="terminos-encabezado">
              <h1>Términos y Condiciones</h1>
              <p className="terminos-actualizacion">
                Última actualización: {ULTIMA_ACTUALIZACION}
              </p>
            </header>

            {SECCIONES.map((seccion, indice) => (
              <section
                key={seccion.id}
                id={`terminos-${seccion.id}`}
                className="terminos-seccion"
                tabIndex={-1}
                aria-labelledby={`terminos-${seccion.id}-titulo`}
              >
                <h2 id={`terminos-${seccion.id}-titulo`}>
                  {indice + 1}. {seccion.titulo}
                </h2>
                {seccion.contenido}
              </section>
            ))}
          </article>
        </div>
      </div>

      <Footer tema={tema} onNavigateSection={onNavigateSection} onVerCategoria={onVerCategoria} />
    </div>
  );
}
