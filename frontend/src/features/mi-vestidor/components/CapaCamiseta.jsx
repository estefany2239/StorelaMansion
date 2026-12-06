/**
 * Contenedor de la camiseta virtual (etapa 4).
 *
 * Ocupa la misma caja que el video y tiene el mismo espejo CSS, así la
 * prenda (dibujada en coordenadas de cámara SIN espejo) queda alineada con
 * el cuerpo. El lienzo WebGL lo crea y retira la capa (useCamiseta); el
 * atributo data-visible lo controla la capa en cada cuadro, sin renders de
 * React. Es decorativo: no recibe foco ni clics.
 */
export default function CapaCamiseta({ ref }) {
  return <div ref={ref} className="mv-capa-camiseta" aria-hidden="true" />;
}
