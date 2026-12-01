// =========================================================
// TARJETA DE PRODUCTO DEL CATÁLOGO PÚBLICO
// =========================================================
// Componente único de tarjeta para todos los listados de la
// tienda (CategoryProductsView y TodosProductosView): foto con
// corazón de favorito, selector de talla, puntos de color,
// precio y botones Ver / Comprar. El detalle se abre con
// onVerDetalle y la compra pasa por addToCart (misma lógica
// que antes vivía inline en CategoryProductsView).
import { useEffect, useState } from "react";
import { Eye, ShoppingBag, X, Image } from "lucide-react";
import {
  getColorStyle,
  getColoresUnicos,
  getTallasDisponibles,
  getVariantePorTalla,
  getVarianteBase,
  getVarianteDeColor,
  getVariantesPorColor,
  normalizarColorNombre,
  obtenerFotosDeColor,
  TALLAS_ESTANDAR,
  nombreCategoria
} from "../../shared/utils/catalogo";
import { esAgotado } from "../../shared/components/cart/cantidad";
import BotonFavorito from "../../shared/components/favoritos/BotonFavorito";
import { urlImagen } from "../../shared/utils/imagenes";
import Tooltip from "../../shared/components/tooltip/Tooltip";

const normalizarTalla = (t) => String(t).trim().toUpperCase();

const tallasVisiblesPara = (tallas) => [
  ...TALLAS_ESTANDAR,
  ...tallas.filter((t) => !TALLAS_ESTANDAR.includes(normalizarTalla(t)))
];

export default function TarjetaProductoCatalogo({
  product,
  catalogo,
  onVerDetalle,
  addToCart,
  onIrALogin
}) {
  // Selector de talla abierto/cerrado (solo grupos con más de una talla)
  const [overlayAbierto, setOverlayAbierto] = useState(false);
  const colores = getColoresUnicos(product, catalogo).map(({ nombre }) => nombre);
  const [colorSeleccionado, setColorSeleccionado] = useState(product.color || colores[0] || '');
  useEffect(() => {
    if (colores.length && !colores.some((color) => normalizarColorNombre(color) === normalizarColorNombre(colorSeleccionado))) {
      setColorSeleccionado(product.color || colores[0]);
    }
  }, [product.grupoId, colores.map(normalizarColorNombre).join('|')]);
  const productoColor = { ...product, color: colorSeleccionado };
  const variantesColor = getVariantesPorColor(product, catalogo).filter(
    (variante) => normalizarColorNombre(variante.color) === normalizarColorNombre(colorSeleccionado)
  );
  // Variante del color elegido (nunca la primera de otro color).
  const varianteBaseColor =
    getVarianteDeColor(product, colorSeleccionado, null, catalogo) ||
    getVarianteBase(productoColor, catalogo) ||
    product;

  // Tallas reales del grupoId: si hay más de una se muestra el selector
  const tallas = getTallasDisponibles(productoColor, catalogo);
  const tallaUnica = tallas.length <= 1;
  const tallasNorm = new Set(tallas.map(normalizarTalla));
  const tallaPropia = product.size && tallasNorm.has(normalizarTalla(product.size)) &&
    normalizarColorNombre(product.color) === normalizarColorNombre(colorSeleccionado);
  // Variante de esta tarjeta sin unidades: no se compra.
  const agotado = variantesColor.length
    ? variantesColor.every((variante) => esAgotado(variante.stock))
    : esAgotado(varianteBaseColor.stock);

  const agregarTallaAlCarrito = (size) => {
    setOverlayAbierto(false);
    // Se agrega la fila real de esa talla/color (id_variante
    // y stock verdaderos), no solo la etiqueta de la talla.
    const variante =
      getVarianteDeColor(product, colorSeleccionado, size, catalogo) ||
      getVariantePorTalla(productoColor, size, catalogo) ||
      varianteBaseColor;
    addToCart({ ...variante, size: variante.size || size });
  };

  const manejarComprar = () => {
    if (agotado) return;
    if (tallaUnica) {
      if (tallas.length > 0) agregarTallaAlCarrito(tallas[0]);
      else addToCart({ ...varianteBaseColor });
    } else {
      setOverlayAbierto((prev) => !prev);
    }
  };

  const [imgError, setImgError] = useState(false);
  const imagenColor = obtenerFotosDeColor(product, colorSeleccionado)[0] || varianteBaseColor.image || product.image;
  const tieneImagen = imagenColor && !imgError;
  useEffect(() => setImgError(false), [colorSeleccionado, imagenColor]);

  return (
    <div className="catalog__product-card">
      <div className="product__img-wrap">
        {!tieneImagen && (
          <div className="product__img-placeholder" aria-hidden="true">
            <Image size={30} />
          </div>
        )}
        {tieneImagen && (
          <img
            className="product__img"
            src={urlImagen(imagenColor, { ancho: 600 })}
            alt={product.name}
            loading="lazy"
            onError={() => setImgError(true)}
          />
        )}
        <BotonFavorito
          idProducto={product.id_producto ?? product.grupoId}
          nombre={product.name}
          onIniciarSesion={onIrALogin}
        />

        {/* SELECCIÓN DE TALLA (solo si el grupo tiene más de una talla real) */}
        {tallaUnica ? null : (
          <div className={`product__size-overlay${overlayAbierto ? ' is-open' : ''}`}>
            <Tooltip texto="Cerrar selector de talla">
              <button
                type="button"
                className="product__size-overlay-close"
                onClick={(e) => { e.stopPropagation(); setOverlayAbierto(false); }}
                aria-label="Cerrar selector de talla"
              >
                <X size={13} />
              </button>
            </Tooltip>
            <span className="product__size-overlay-title">Elige una talla</span>
            <div className="product__size-overlay-sizes">
              {tallasVisiblesPara(tallas).map((s) => {
                const disponible = tallasNorm.has(normalizarTalla(s));
                const varianteTalla = disponible
                  ? getVariantePorTalla(productoColor, s, catalogo)
                  : null;
                // Talla real cuya variante no tiene unidades.
                const sinStock = disponible && esAgotado(varianteTalla?.stock);
                const activa = disponible && tallaPropia && normalizarTalla(product.size) === normalizarTalla(s);
                const puedeAgregar = disponible && !sinStock;
                return (
                  <Tooltip key={s} texto={!disponible ? `Talla ${s} no disponible` : sinStock ? `Talla ${s} agotada` : `Agregar en talla ${s}`}>
                    <button
                      type="button"
                      className={`product__size-btn${activa ? ' active' : ''}${puedeAgregar ? '' : ' disabled'}`}
                      disabled={!puedeAgregar}
                      onClick={(e) => { e.stopPropagation(); if (puedeAgregar) agregarTallaAlCarrito(s); }}
                    >
                      {s}
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="product__info">
        <h4>{product.name}</h4>
        {product.categoryId ? (
          <p className="product__category">{nombreCategoria(product.categoryId)}</p>
        ) : null}
        {/* Sin talla (perfumes, relojes, accesorios, etc.) no
            se muestra la línea "Talla:" */}
        {tallas.length > 1 ? (
          <p className="product__details">
            Tallas: {tallas.join(" · ")}
          </p>
        ) : tallas.length === 1 ? (
          <p className="product__details">
            Talla: {tallas[0]}
          </p>
        ) : null}
        {/* PUNTOS DE COLOR DE LOS DISPONIBLES EN EL GRUPO */}
        {(() => {
          if (colores.length === 0) return null;
          return (
            <div className="product__color-dots">
              {colores.map(c => (
                <Tooltip key={c} texto={c}><button type="button" className={`product__color-dot${normalizarColorNombre(c) === normalizarColorNombre(colorSeleccionado) ? ' is-active' : ''}`} style={getColorStyle(c)} aria-label={`Seleccionar color ${c}`} aria-pressed={normalizarColorNombre(c) === normalizarColorNombre(colorSeleccionado)} onClick={(event) => { event.preventDefault(); event.stopPropagation(); setColorSeleccionado(c); setOverlayAbierto(false); }} /></Tooltip>
              ))}
            </div>
          );
        })()}
        <span className="product__details-divider" />
        <span className="product__card-price">{product.price}</span>
        <div className="product__footer">
          <div className="product__btn-pair">
            {/* BOTÓN VER DETALLE */}
            <Tooltip texto="Ver detalle">
              <button
                type="button"
                className="product__view-btn"
                onClick={() => onVerDetalle?.()}
              >
                <Eye size={15} /> Ver
              </button>
            </Tooltip>

            {/* BOTÓN COMPRAR / CARRITO */}
            <Tooltip texto={agotado ? "Producto agotado: no hay unidades disponibles" : tallaUnica ? (tallas.length > 0 ? `Agregar en talla ${tallas[0]}` : "Agregar al carrito") : "Elegir talla"}>
              <button
                type="button"
                className={`product__add-btn${agotado ? " is-agotado" : ""}`}
                onClick={manejarComprar}
                disabled={agotado}
              >
                <ShoppingBag size={16} /> {agotado ? "Agotado" : tallaUnica ? "Comprar" : "Elige talla"}
              </button>
            </Tooltip>
          </div>
        </div>
      </div>
    </div>
  );
}
