import { useState } from 'react';
import { ShoppingBag, Truck, ShieldCheck, Star, Maximize2, X } from "lucide-react";
import { getVariantesPorColor, getColoresUnicos, getTallasDisponibles, getVariantePorTalla, getVarianteBase, getColorStyle, normalizarColorNombre } from '../../shared/utils/catalogo';
import { esAgotado } from '../../shared/components/cart/cantidad';
import CantidadControl from '../../shared/components/cart/CantidadControl';
import BotonFavorito from '../../shared/components/favoritos/BotonFavorito';
import "./ProductDetailPage.css";

const normalizarTalla = (t) => String(t).trim().toUpperCase();

const NOMBRES_CATEGORIA = { busos: "Buzos" };
const nombreCategoria = (catKey) =>
  NOMBRES_CATEGORIA[catKey] || (catKey ? catKey.charAt(0).toUpperCase() + catKey.slice(1) : "");

export default function ProductDetailPage({ product, onBack, addToCart, catalogoCompleto, onIrALogin }) {
  const catalogo = catalogoCompleto || [];
  const variantes = getVariantesPorColor(product, catalogo);
  const tieneVariantes = variantes.length > 0;
  const tallasDisponibles = getTallasDisponibles(product, catalogo);
  const primeraTallaConStock = tallasDisponibles.find((talla) => {
    const variante = getVariantePorTalla(product, talla, catalogo);
    return Number(variante?.stock) > 0;
  });
  const tallaInicial = primeraTallaConStock || tallasDisponibles[0] || null;

  const [cantidad, setCantidad] = useState(1);
  const [visorAbierto, setVisorAbierto] = useState(false);
  const [imagenPrincipal, setImagenPrincipal] = useState(product?.image || product?.imagen);
  const [tallaSel, setTallaSel] = useState(tallaInicial);

  // Variante real de la talla seleccionada: de aquí salen id, stock,
  // imagen y etiqueta que viajan al carrito.
  const varianteSel =
    (tallaSel != null && getVariantePorTalla(product, tallaSel, catalogoCompleto)) ||
    getVarianteBase(product, catalogoCompleto) ||
    product;

  // Variante sin unidades: no se puede comprar.
  const agotado = esAgotado(varianteSel?.stock);

  // Cambia la talla y, si corresponde, la variante real asociada
  // (id_variante, stock e imagen). Al cambiar de variante la cantidad
  // vuelve a 1: cada stock se controla por separado.
  const seleccionarTalla = (talla) => {
    const variante =
      (talla != null && getVariantePorTalla(product, talla, catalogoCompleto)) ||
      getVarianteBase(product, catalogoCompleto) ||
      product;

    setTallaSel(talla);

    if (variante && variante.id !== varianteSel?.id) {
      setCantidad(1);
      if (variante.image) setImagenPrincipal(variante.image);
    }
  };

  if (!product) return null;

  const catKey = String(product.categoryId || "").toLowerCase();
  const isGorras =
    catKey === "gorras" ||
    String(product.name || "").toLowerCase().includes("gorra");

  const coloresActuales = getColoresUnicos(product, catalogo);

  const descripcion = product.description || product.descripcion || null;
  const mostrarRating = typeof product.rating !== "undefined" && product.rating !== null;
  const imagenes = Array.isArray(product.imagenes) && product.imagenes.length
    ? product.imagenes.filter(Boolean)
    : [product.image || product.imagen].filter(Boolean);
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
              <img className="pdp-main-image" src={imagenPrincipal || imagenes[0]} alt={product.name} />
              <button className="pdp-expand" type="button" aria-label="Ampliar imagen" onClick={() => setVisorAbierto(true)}><Maximize2 size={20} /></button>
            </div>
            <div className="pdp-thumbs">
              {imagenes.map((src, i) => (
                <button key={`${src}-${i}`} type="button" className={`pdp-thumb ${imagenPrincipal === src ? 'active' : ''}`} onClick={() => setImagenPrincipal(src)} title={`Ver imagen ${i + 1}`} aria-label={`Ver imagen ${i + 1}`}>
                  <img src={src} alt="" />
                </button>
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
                  {coloresActuales.map(({ clave, nombre, variante }) => {
                    const mismoColor = normalizarColorNombre(product.color) === clave;
                    return (
                      <button
                        key={clave}
                        type="button"
                        className={`pdp-color-btn ${mismoColor ? 'active' : ''}`}
                        title={nombre}
                        onClick={() => {
                          if (tieneVariantes && variante && !mismoColor) {
                            // navigate to this variant - signal via callback
                            window.dispatchEvent(new CustomEvent('pdp-navigate-variant', { detail: variante }));
                          }
                        }}
                        disabled={!tieneVariantes}
                      >
                        <span className="pdp-color-dot" style={getColorStyle(nombre)} aria-hidden="true" />
                        {nombre}
                      </button>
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
                    const varianteTalla = getVariantePorTalla(product, s, catalogo);
                    const stockInformado = varianteTalla?.stock !== null && varianteTalla?.stock !== undefined && varianteTalla?.stock !== '';
                    const disponible = Boolean(varianteTalla) && (!stockInformado || Number(varianteTalla.stock) > 0);
                    const activa = tallaSel != null && normalizarTalla(tallaSel) === normalizarTalla(s);
                    return (
                      <button
                        key={s}
                        type="button"
                        className={`pdp-size-btn${activa ? ' active' : ''}${disponible ? '' : ' disabled'}`}
                        disabled={!disponible}
                        title={disponible ? `Talla ${s}` : `Talla ${s} no disponible`}
                        onClick={() => seleccionarTalla(s)}
                      >
                        {s}
                      </button>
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

            <button
              className={`pdp-addtocart${agotado ? " is-agotado" : ""}`}
              disabled={agotado}
              title={agotado ? "Producto agotado: no hay unidades disponibles" : "Agregar al carrito"}
              onClick={agregar}
            >
              <ShoppingBag size={18} /> {agotado ? "Agotado" : "Agregar al carrito"}
            </button>
            </div>

            <div className="pdp-benefits">
              <div className="pdp-benefit"><Truck size={16} /><span>Envíos a todo el país</span></div>
              <div className="pdp-benefit"><ShieldCheck size={16} /><span>Pago seguro</span></div>
            </div>
          </div>
        </div>
      </div>
      {visorAbierto && <div className="pdp-lightbox" role="dialog" aria-modal="true" aria-label="Imagen del producto" onClick={() => setVisorAbierto(false)}><button type="button" className="pdp-lightbox-close" aria-label="Cerrar" onClick={() => setVisorAbierto(false)}><X size={24} /></button><img src={imagenPrincipal || imagenes[0]} alt={product.name} onClick={(e) => e.stopPropagation()} /></div>}
    </div>
  );
}
