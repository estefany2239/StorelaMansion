-- =========================================================
-- IVA configurable sumado encima del valor de los productos
--
-- NO APLICADA. Revisar y ejecutar a mano en Neon cuando se autorice.
-- Convención del proyecto: SQL idempotente (se puede ejecutar más de una
-- vez), sin runner de migraciones. El backend ya funciona ANTES de correr
-- este archivo (usa 19 % por defecto y no escribe columnas inexistentes).
--
-- Regla de negocio:
--   * IVA (por defecto 19 %) sobre el SUBTOTAL DE PRODUCTOS; el envío no
--     lleva IVA.
--   * total = subtotal + valor_iva + costo_envio
--     (backend/src/services/calculoTotales.js es la única fuente de la
--     fórmula; el total se sigue GUARDANDO en pedido.total / venta.total).
--   * Pedidos y ventas antiguos NO cambian: no se recalcula ningún total.
--
-- Adaptación al esquema real:
--   * pedido YA tiene la columna iva NUMERIC(12,2) (siempre 0 hasta hoy).
--     Esa columna ES el valor del IVA del pedido ("valor_iva" en la API);
--     no se crea pedido.valor_iva para no tener dos columnas con el mismo
--     dato. Aquí solo se añade pedido.iva_porcentaje.
--   * venta no tenía columnas de impuesto: se añaden iva_porcentaje y
--     valor_iva (venta adicional y de mostrador guardan su propio IVA; la
--     venta principal copia el del pedido).
--   * No existe ningún CHECK que relacione subtotal y total en pedido ni en
--     venta (verificar con el SELECT del bloque A); no se crea ninguno.
-- =========================================================

-- ---------------------------------------------------------
-- BLOQUE A (opcional): verificación previa
-- ---------------------------------------------------------
-- SELECT column_name, data_type, column_default
--   FROM information_schema.columns
--  WHERE table_schema = 'public'
--    AND table_name IN ('pedido', 'venta', 'configuracion_negocio')
--  ORDER BY table_name, ordinal_position;
--
-- SELECT conrelid::regclass AS tabla, conname, pg_get_constraintdef(oid)
--   FROM pg_constraint
--  WHERE conrelid IN ('pedido'::regclass, 'venta'::regclass)
--    AND contype = 'c';

BEGIN;

-- ---------------------------------------------------------
-- 1) configuracion_negocio.iva_porcentaje
--    Se repite el CREATE por si 2026-10-27_configuracion_negocio.sql no se
--    ha ejecutado (idéntico e idempotente).
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS configuracion_negocio (
  id_configuracion SMALLINT PRIMARY KEY DEFAULT 1,
  nombre VARCHAR(150) NULL,
  nit VARCHAR(30) NULL,
  direccion VARCHAR(255) NULL,
  telefono VARCHAR(30) NULL,
  correo VARCHAR(150) NULL,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT configuracion_negocio_fila_unica
    CHECK (id_configuracion = 1)
);

INSERT INTO configuracion_negocio (id_configuracion)
VALUES (1)
ON CONFLICT (id_configuracion) DO NOTHING;

-- Porcentaje vigente para pedidos y ventas NUEVOS (19 por defecto).
ALTER TABLE configuracion_negocio
  ADD COLUMN IF NOT EXISTS iva_porcentaje NUMERIC(5,2) NOT NULL DEFAULT 19;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'configuracion_negocio_iva_porcentaje_check'
       AND conrelid = 'configuracion_negocio'::regclass
  ) THEN
    ALTER TABLE configuracion_negocio
      ADD CONSTRAINT configuracion_negocio_iva_porcentaje_check
      CHECK (iva_porcentaje >= 0 AND iva_porcentaje <= 100);
  END IF;
END $$;

-- ---------------------------------------------------------
-- 2) pedido.iva_porcentaje
--    DEFAULT 0: todos los pedidos existentes quedan "sin IVA" (su columna
--    iva ya es 0) y se siguen mostrando exactamente como hoy.
--    Pedidos nuevos: el backend guarda el porcentaje usado, iva = valor del
--    IVA y total = subtotal + iva + costo_envio (envío pendiente: no suma).
-- ---------------------------------------------------------
ALTER TABLE pedido
  ADD COLUMN IF NOT EXISTS iva_porcentaje NUMERIC(5,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'pedido_iva_porcentaje_check'
       AND conrelid = 'pedido'::regclass
  ) THEN
    ALTER TABLE pedido
      ADD CONSTRAINT pedido_iva_porcentaje_check
      CHECK (iva_porcentaje >= 0 AND iva_porcentaje <= 100);
  END IF;
END $$;

-- ---------------------------------------------------------
-- 3) venta.iva_porcentaje / venta.valor_iva
--    DEFAULT 0: las ventas existentes (principales, adicionales y de
--    mostrador) quedan sin IVA y con su total intacto.
-- ---------------------------------------------------------
ALTER TABLE venta
  ADD COLUMN IF NOT EXISTS iva_porcentaje NUMERIC(5,2) NOT NULL DEFAULT 0;

ALTER TABLE venta
  ADD COLUMN IF NOT EXISTS valor_iva NUMERIC(12,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'venta_iva_check'
       AND conrelid = 'venta'::regclass
  ) THEN
    ALTER TABLE venta
      ADD CONSTRAINT venta_iva_check
      CHECK (iva_porcentaje >= 0 AND iva_porcentaje <= 100 AND valor_iva >= 0);
  END IF;
END $$;

-- ---------------------------------------------------------
-- 4) Completar el desglose de lo creado con IVA ANTES de correr este SQL
--    (el backend ya cobra IVA aunque las columnas no existan). NO cambia
--    ningún total: solo llena el porcentaje/valor informativo.
--    Solo toca filas creadas desde 2026-12-01 que tienen IVA cobrado; los
--    pedidos y ventas anteriores (iva = 0 / total = suma de líneas) no
--    cumplen las condiciones y quedan intactos.
-- ---------------------------------------------------------
UPDATE pedido
   SET iva_porcentaje = ROUND(iva * 100 / subtotal, 2)
 WHERE iva > 0
   AND subtotal > 0
   AND iva_porcentaje = 0
   AND fecha >= DATE '2026-12-01';

-- Venta principal: copia el IVA de su pedido.
UPDATE venta v
   SET valor_iva = p.iva,
       iva_porcentaje = p.iva_porcentaje
  FROM pedido p
 WHERE p.id_pedido = v.id_pedido
   AND v.es_adicional = FALSE
   AND p.iva > 0
   AND v.valor_iva = 0;

-- Venta adicional o de mostrador: IVA = total - suma de sus líneas.
UPDATE venta v
   SET valor_iva = v.total - d.suma,
       iva_porcentaje = ROUND((v.total - d.suma) * 100 / d.suma, 2)
  FROM (
    SELECT id_venta, SUM(cantidad * precio_unitario) AS suma
      FROM detalle_venta
     GROUP BY id_venta
  ) d
 WHERE d.id_venta = v.id_venta
   AND (v.es_adicional = TRUE OR v.id_pedido IS NULL)
   AND v.valor_iva = 0
   AND d.suma > 0
   AND v.total > d.suma
   AND v.creado_en >= DATE '2026-12-01';

COMMIT;

-- ---------------------------------------------------------
-- Cambiar el porcentaje (solo afecta pedidos/ventas NUEVOS):
--
-- UPDATE configuracion_negocio
--    SET iva_porcentaje = 19, actualizado_en = NOW()
--  WHERE id_configuracion = 1;
-- ---------------------------------------------------------

-- ---------------------------------------------------------
-- BLOQUE B: verificación posterior (ejecutar a mano)
-- ---------------------------------------------------------
-- SELECT table_name, column_name, data_type, is_nullable, column_default
--   FROM information_schema.columns
--  WHERE table_schema = 'public'
--    AND ((table_name = 'configuracion_negocio' AND column_name = 'iva_porcentaje')
--      OR (table_name = 'pedido' AND column_name IN ('iva', 'iva_porcentaje'))
--      OR (table_name = 'venta'  AND column_name IN ('iva_porcentaje', 'valor_iva')))
--  ORDER BY table_name, column_name;
--
-- SELECT id_configuracion, iva_porcentaje FROM configuracion_negocio;
--
-- -- Pedidos antiguos: deben seguir con IVA 0 y el mismo total.
-- SELECT COUNT(*) AS pedidos_sin_iva FROM pedido WHERE iva = 0 AND iva_porcentaje = 0;
--
-- -- Pedidos nuevos: total = subtotal + iva + envío (debe devolver 0 filas).
-- SELECT id_pedido, subtotal, iva, iva_porcentaje, costo_envio, total
--   FROM pedido
--  WHERE iva > 0
--    AND total <> subtotal - descuento + iva + COALESCE(costo_envio, 0);
--
-- -- Ventas con IVA.
-- SELECT id_venta, id_pedido, es_adicional, total, iva_porcentaje, valor_iva
--   FROM venta
--  WHERE valor_iva > 0
--  ORDER BY id_venta DESC
--  LIMIT 20;

-- ---------------------------------------------------------
-- Reversa (comentada; no recalcula totales ya cobrados):
-- ALTER TABLE venta DROP CONSTRAINT IF EXISTS venta_iva_check;
-- ALTER TABLE venta DROP COLUMN IF EXISTS valor_iva;
-- ALTER TABLE venta DROP COLUMN IF EXISTS iva_porcentaje;
-- ALTER TABLE pedido DROP CONSTRAINT IF EXISTS pedido_iva_porcentaje_check;
-- ALTER TABLE pedido DROP COLUMN IF EXISTS iva_porcentaje;
-- ALTER TABLE configuracion_negocio DROP CONSTRAINT IF EXISTS configuracion_negocio_iva_porcentaje_check;
-- ALTER TABLE configuracion_negocio DROP COLUMN IF EXISTS iva_porcentaje;
-- ---------------------------------------------------------
