import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ShoppingBag, Truck, ShieldCheck, Star, Maximize2, X, Camera } from "lucide-react";
import { getColoresUnicos, getTallasDisponibles, getVariantePorTalla, getVarianteBase, getVarianteDeColor, getColorStyle, normalizarColorNombre, obtenerFotosDeColor } from '../../shared/utils/catalogo';
import { esAgotado } from '../../shared/components/cart/cantidad';
import CantidadControl from '../../shared/components/cart/CantidadControl';
import BotonFavorito from '../../shared/components/favoritos/BotonFavorito';
import { urlImagen } from '../../shared/utils/imagenes';
import "./ProductDetailPage.css";
import Tooltip from "../../shared/components/tooltip/Tooltip";
import { disponibilidadVestidor } from '../mi-vestidor/utils/compatibilidad';
import ErrorBoundaryMiVestidor from '../mi-vestidor/ErrorBoundaryMiVestidor';

// MI VESTIDOR se carga de forma diferida: su código solo se descarga al
// pulsar «Probar en MI VESTIDOR». Se declara FUERA del componente: si se
// declarara dentro, cada render crearía un componente distinto y React
// desmontaría y volvería a montar el probador, perdiendo su estado.
const MiVestidor = lazy(() => import('../mi-vestidor/MiVestidor'));

const normalizarTalla = (t) => String(t).trim().toUpperCase();

const NOMBRES_CATEGORIA = { busos: "Buzos" };
const nombreCategoria = (catKey) =>
  NOMBRES_CATEGORIA[catKey] || (catKey ? catKey.charAt(0).toUpperCase() + catKey.slice(1) : "");

export default function ProductDetailPage({ product, onBack, addToCart, catalogoCompleto, onIrALogin }) {
  const catalogo = catalogoCompleto || [];
  const [colorSeleccionado, setColorSeleccionado] = useState(product?.color || '');
  const productoColor = { ...product, color: colorSeleccionado || product?.color || '' };
  const coloresActuales = getColoresUnicos(product, catalogo);
  const tallasDisponibles = getTallasDisponibles(productoColor, catalogo);
  const primeraTallaConStock = tallasDisponibles.find((talla) => {
    const variante = getVariantePorTalla(productoColor, talla, catalogo);
    return Number(variante?.stock) > 0;
  });
  const tallaInicial = primeraTallaConStock || tallasDisponibles[0] || null;

  const [cantidad, setCantidad] = useState(1);
  const [visorAbierto, setVisorAbierto] = useState(false);
  const [imagenPrincipal, setImagenPrincipal] = useState(obtenerFotosDeColor(product, product?.color, { optimizarCloudinary: false })[0] || product?.image || product?.imagen);
  const [tallaSel, setTallaSel] = useState(tallaInicial);
  const [fotosFallidas, setFotosFallidas] = useState({});

  // MI VESTIDOR: ventana superpuesta. Es una capa sobre el detalle (no una
  // vista nueva), así que color, talla y cantidad se conservan al cerrar.
  const [vestidorAbierto, setVestidorAbierto] = useState(false);
  const botonVestidorRef = useRef(null);
  const vestidorFueAbiertoRef = useRef(false);

  // Bloqueo del scroll mientras la ventana está abierta. Vive aquí (y no
  // en MiVestidor) para cubrir también la carga diferida y el mensaje de
  // error. El dueño real del scroll es <html>: index.css le aplica
  // `overflow-x: clip` y eso impide que el overflow del body pase a la
  // ventana, así que bloquear solo el body no detiene el desplazamiento.
  // Se bloquean ambos y la limpieza restaura los valores previos exactos
  // al cerrar o si el detalle se desmonta.
  useEffect(() => {
    if (!vestidorAbierto) return undefined;
    const raiz = document.documentElement;
    const body = document.body;
    const previo = { raiz: raiz.style.overflow, body: body.style.overflow };
    raiz.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    return () => {
      raiz.style.overflow = previo.raiz;
      body.style.overflow = previo.body;
    };
  }, [vestidorAbierto]);

  // Al cerrar, el foco vuelve al botón de apertura solo si sigue en el
  // documento, no está deshabilitado y es visible. Si el detalle se
  // desmonta, este efecto no se ejecuta y no hay nada que restaurar.
  useEffect(() => {
    if (vestidorAbierto) {
      vestidorFueAbiertoRef.current = true;
      return;
    }
    if (!vestidorFueAbiertoRef.current) return;
    vestidorFueAbiertoRef.current = false;
    const boton = botonVestidorRef.current;
    if (boton && boton.isConnected && !boton.disabled && boton.getClientRects().length > 0) {
      boton.focus({ preventScroll: true });
    }
  }, [vestidorAbierto]);

  useEffect(() => {
    setColorSeleccionado(product?.color || '');
    setImagenPrincipal(obtenerFotosDeColor(product, product?.color, { optimizarCloudinary: false })[0] || product?.image || product?.imagen || '');
    setTallaSel(tallaInicial);
    setCantidad(1);
    setFotosFallidas({});
  }, [product?.id_producto ?? product?.id]);

  // Variante real de la talla seleccionada: de aquí salen id, stock,
  // imagen y etiqueta que viajan al carrito.
  // Siempre del COLOR elegido: getVariantePorTalla podía caer en una
  // variante de otro color cuando ese color no tenía la talla.
  const varianteSel =
    getVarianteDeColor(productoColor, colorSeleccionado || product?.color, tallaSel, catalogoCompleto) ||
    (tallaSel != null && getVariantePorTalla(productoColor, tallaSel, catalogoCompleto)) ||
    getVarianteBase(productoColor, catalogoCompleto) ||
    product;

  // Variante sin unidades: no se puede comprar.
  const agotado = esAgotado(varianteSel?.stock);

  // Cambia la talla y, si corresponde, la variante real asociada
  // (id_variante, stock e imagen). Al cambiar de variante la cantidad
  // vuelve a 1: cada stock se controla por separado.
  const seleccionarTalla = (talla) => {
    const variante =
      (talla != null && getVariantePorTalla(productoColor, talla, catalogoCompleto)) ||
      getVarianteBase(productoColor, catalogoCompleto) ||
      product;

    setTallaSel(talla);

    if (variante && variante.id !== varianteSel?.id) {
      setCantidad(1);
    }
  };

  if (!product) return null;

  const catKey = String(product.categoryId || "").toLowerCase();

  // MI VESTIDOR: disponibilidad del producto en el COLOR elegido (el mismo
  // que recibe el probador). Se recalcula en cada render, así un cambio de
  // color actualiza el botón al instante. La cámara solo se puede abrir si
  // la prenda está disponible.
  const colorVestidor = colorSeleccionado || product?.color;
  const vestidor = disponibilidadVestidor(product, colorVestidor);
  const otrosColoresVestidor = vestidor.compatible && !vestidor.disponible
    ? coloresActuales
      .filter(({ clave, nombre }) =>
        clave !== normalizarColorNombre(colorVestidor) && disponibilidadVestidor(product, nombre).disponible)
      .map(({ nombre }) => nombre)
    : [];
  const abrirVestidor = () => {
    if (vestidor.disponible) setVestidorAbierto(true);
  };

  const isGorras =
    catKey === "gorras" ||
    String(product.name || "").toLowerCase().includes("gorra");

  const seleccionarColor = (color) => {
    if (normalizarColorNombre(color) === normalizarColorNombre(colorSeleccionado)) return;
    const siguienteProducto = { ...product, color };
    const tallasColor = getTallasDisponibles(siguienteProducto, catalogoCompleto);
    const tallaConStock = tallasColor.find((talla) => Number(getVariantePorTalla(siguienteProducto, talla, catalogoCompleto)?.stock) > 0);
    setColorSeleccionado(color);
    setTallaSel(tallaConStock || tallasColor[0] || null);
    setCantidad(1);
    const fotos = obtenerFotosDeColor(product, color, { optimizarCloudinary: false });
    setImagenPrincipal(fotos[0] || product.image || product.imagen || '');
    setFotosFallidas({});
  };

  const descripcion = product.description || product.descripcion || null;
  const mostrarRating = typeof product.rating !== "undefined" && product.rating !== null;
  const todasLasImagenes = obtenerFotosDeColor(product, colorSeleccionado, { optimizarCloudinary: false });
  const imagenes = todasLasImagenes.filter((foto) => !fotosFallidas[foto]);
  const fotoActiva = imagenPrincipal || imagenes[0] || '';
  const manejarErrorImagen = (foto, evento, ancho = 1000) => {
    const imagen = evento.currentTarget;
    const srcOptimizado = urlImagen(foto, { ancho });
    if (srcOptimizado !== foto && imagen.dataset.intentoSinOptimizar !== '1') {
      imagen.dataset.intentoSinOptimizar = '1';
      imagen.src = foto;
      return;
    }

    setFotosFallidas((actuales) => ({ ...actuales, [foto]: true }));
    if (imagenPrincipal === foto) {
      setImagenPrincipal(todasLasImagenes.find((otra) => otra !== foto && !fotosFallidas[otra]) || '');
    }
  };
  const destacado = Boolean(product.destacado || product.featured || product.isFeatured);
  const agregar = () => addToCart({
    ...varianteSel,
    quantity: cantidad,
    ...(varianteSel.size ? { size: varianteSel.size } : {}),
  });

  return (
    <div className="pdp-section detalle-producto">
      <div className="pdp-container">
        <button className="pdp-back-btn" onClick={onBack}>
          <span className="pdp-back-arrow" aria-hidden="true">←</span>
          <span>Volver</span>
        </button>

        <div className="pdp-grid">
          <div className="pdp-gallery">
            <div className="pdp-main-wrap">
              {fotoActiva && <img key={`${normalizarColorNombre(colorSeleccionado)}-${fotoActiva}`} className="pdp-main-image" src={urlImagen(fotoActiva, { ancho: 1000 })} alt={product.name} onError={(evento) => manejarErrorImagen(fotoActiva, evento, 1000)} />}
              <Tooltip texto="Ampliar imagen"><button className="pdp-expand" type="button" aria-label="Ampliar imagen" onClick={() => setVisorAbierto(true)}><Maximize2 size={20} /></button></Tooltip>
            </div>
            <div className="pdp-thumbs">
              {imagenes.map((src, i) => (
                <Tooltip key={`${src}-${i}`} texto={`Ver imagen ${i + 1}`}>
                  <button type="button" className={`pdp-thumb ${imagenPrincipal === src ? 'active' : ''}`} onClick={() => setImagenPrincipal(src)} aria-label={`Ver imagen ${i + 1}`}>
                    <img src={urlImagen(src, { ancho: 200 })} alt="" onError={(evento) => manejarErrorImagen(src, evento, 200)} />
                  </button>
                </Tooltip>
              ))}
            </div>
          </div>

          <div className="pdp-info">
            {destacado && <div className="pdp-featured"><Star size={15} fill="currentColor" /> Producto destacado</div>}
            <div className="pdp-title-row">
              <h1 className="pdp-name">{product.name}</h1>
              <BotonFavorito
                idProducto={product.id_producto ?? product.grupoId}
                nombre={product.name}
                variante="contorno"
                className="pdp-favorite"
                onIniciarSesion={onIrALogin}
              />
            </div>
            <div className="pdp-price">{product.priceFormatted || product.price}</div>

            {mostrarRating && (
              <div className="pdp-rating">★ {Number(product.rating).toFixed(1)}</div>
            )}

            {descripcion && (
              <div className="pdp-description">
                <p>{descripcion}</p>
              </div>
            )}

            {!descripcion && (
              <div className="pdp-description">
                <p>Producto {nombreCategoria(catKey)} de alta calidad. Diseño moderno y acabado cuidado.</p>
              </div>
            )}

            {coloresActuales.length > 0 && (
              <div className="pdp-group">
                <div className="pdp-label">Color</div>
                <div className="pdp-colors">
                  {coloresActuales.map(({ clave, nombre }) => {
                    const mismoColor = normalizarColorNombre(colorSeleccionado) === clave;
                    return (
                      <Tooltip key={clave} texto={nombre} soloSiRecortado>
                        <button
                          type="button"
                          className={`pdp-color-btn ${mismoColor ? 'active' : ''}`}
                          onClick={() => seleccionarColor(nombre)}
                        >
                          <span className="pdp-color-dot" style={getColorStyle(nombre)} aria-hidden="true" />
                          {nombre}
                        </button>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sin tallas reales (gorras, perfumes, relojes, etc.) no se
                muestra la fila de tallas */}
            {isGorras || tallasDisponibles.length === 0 ? null : (
              <div className="pdp-group">
                <div className="pdp-label">Talla</div>
                <div className="pdp-sizes">
                  {tallasDisponibles.map((s) => {
                    const varianteTalla = getVariantePorTalla(productoColor, s, catalogo);
                    const stockInformado = varianteTalla?.stock !== null && varianteTalla?.stock !== undefined && varianteTalla?.stock !== '';
                    const disponible = Boolean(varianteTalla) && (!stockInformado || Number(varianteTalla.stock) > 0);
                    const activa = tallaSel != null && normalizarTalla(tallaSel) === normalizarTalla(s);
                    return (
                      <Tooltip key={s} texto={disponible ? `Talla ${s}` : `Talla ${s} no disponible`}>
                        <button
                          type="button"
                          className={`pdp-size-btn${activa ? ' active' : ''}${disponible ? '' : ' disabled'}`}
                          disabled={!disponible}
                          onClick={() => seleccionarTalla(s)}
                        >
                          {s}
                        </button>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pdp-purchase-row"><div className="pdp-group pdp-quantity-group">
              <div className="pdp-label">Cantidad</div>
              <CantidadControl
                className="pdp-qty"
                cantidad={cantidad}
                stock={varianteSel.stock}
                onChange={setCantidad}
              />
            </div>

            <Tooltip texto={agotado ? "Producto agotado: no hay unidades disponibles" : undefined}>
              <button
                className={`pdp-addtocart${agotado ? " is-agotado" : ""}`}
                disabled={agotado}
                onClick={agregar}
              >
                <ShoppingBag size={18} /> {agotado ? "Agotado" : "Agregar al carrito"}
              </button>
            </Tooltip>
            </div>

            {vestidor.disponible && (
              <button
                ref={botonVestidorRef}
                type="button"
                className="pdp-vestidor-btn"
                aria-haspopup="dialog"
                onClick={abrirVestidor}
              >
                <Camera size={18} aria-hidden="true" /> Probar en MI VESTIDOR
              </button>
            )}
            {vestidor.compatible && !vestidor.disponible && (
              <p className="pdp-vestidor-aviso" role="status">
                <Camera size={16} aria-hidden="true" />
                <span>
                  {otrosColoresVestidor.length > 0
                    ? `Este color aún no está disponible en MI VESTIDOR. Puedes probarla en ${new Intl.ListFormat('es', { type: 'disjunction' }).format(otrosColoresVestidor)}.`
                    : 'Esta prenda aún no está disponible para probar en MI VESTIDOR.'}
                </span>
              </p>
            )}

            <div className="pdp-benefits">
              <div className="pdp-benefit"><Truck size={16} /><span>Envíos a todo el país</span></div>
              <div className="pdp-benefit"><ShieldCheck size={16} /><span>Pago seguro</span></div>
            </div>
          </div>
        </div>
      </div>
      {visorAbierto && <div className="pdp-lightbox" role="dialog" aria-modal="true" aria-label="Imagen del producto" onClick={() => setVisorAbierto(false)}><Tooltip texto="Cerrar" lado="bottom"><button type="button" className="pdp-lightbox-close" aria-label="Cerrar" onClick={() => setVisorAbierto(false)}><X size={24} /></button></Tooltip><img src={urlImagen(imagenPrincipal || imagenes[0], { ancho: 1000 })} alt={product.name} onError={(evento) => manejarErrorImagen(imagenPrincipal || imagenes[0], evento, 1000)} onClick={(e) => e.stopPropagation()} /></div>}
      {vestidorAbierto && vestidor.disponible && (
        <ErrorBoundaryMiVestidor onCerrar={() => setVestidorAbierto(false)}>
          <Suspense
            fallback={
              <div className="mv-fondo" role="status" aria-live="polite">
                <div className="mv-cargando">Cargando MI VESTIDOR…</div>
              </div>
            }
          >
            <MiVestidor
              product={product}
              colorSeleccionado={colorSeleccionado}
              onCerrar={() => setVestidorAbierto(false)}
            />
          </Suspense>
        </ErrorBoundaryMiVestidor>
      )}
    </div>
  );
}
