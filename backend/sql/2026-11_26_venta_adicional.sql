-- REQUIERE AUTORIZACIÓN. Ejecutar en la rama de producción de Neon, una sentencia a la vez. Primero correr los SELECT de verificación.

-- ============================================================
-- BLOQUE A: SELECT de verificación previos
-- ============================================================

SELECT column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'venta';

SELECT conname, pg_get_constraintdef(oid) AS definicion
  FROM pg_constraint
 WHERE conrelid = 'venta'::regclass;

SELECT indexname, indexdef
  FROM pg_indexes
 WHERE schemaname = 'public' AND tablename = 'venta';

SELECT column_name, data_type, is_nullable
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'pago';

SELECT column_name, data_type, is_nullable
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'comprobante_pago';

SELECT conname, pg_get_constraintdef(oid) AS definicion
  FROM pg_constraint
 WHERE conrelid = 'comprobante_pago'::regclass;

SELECT id_pedido, COUNT(*) AS ventas_por_pedido
  FROM venta
 GROUP BY id_pedido
HAVING COUNT(*) > 1;

-- ============================================================
-- BLOQUE B: Sentencias
-- ============================================================

-- 1) venta: agregar es_adicional
ALTER TABLE venta
  ADD COLUMN IF NOT EXISTS es_adicional BOOLEAN NOT NULL DEFAULT FALSE;

-- 2) Indice unico parcial nuevo y eliminacion del viejo
CREATE UNIQUE INDEX IF NOT EXISTS ux_venta_pedido_principal
  ON venta (id_pedido)
 WHERE es_adicional = FALSE;

DROP INDEX IF EXISTS ux_venta_id_pedido;

-- 3) pago: agregar id_venta
ALTER TABLE pago
  ADD COLUMN IF NOT EXISTS id_venta INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'pago_id_venta_fkey' AND conrelid = 'pago'::regclass
  ) THEN
    ALTER TABLE pago
      ADD CONSTRAINT pago_id_venta_fkey
      FOREIGN KEY (id_venta) REFERENCES venta(id_venta);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pago_id_venta ON pago (id_venta);

-- 4) comprobante_pago: agregar id_venta y recrear indices unicos
ALTER TABLE comprobante_pago
  ADD COLUMN IF NOT EXISTS id_venta INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'comprobante_pago_id_venta_fkey' AND conrelid = 'comprobante_pago'::regclass
  ) THEN
    ALTER TABLE comprobante_pago
      ADD CONSTRAINT comprobante_pago_id_venta_fkey
      FOREIGN KEY (id_venta) REFERENCES venta(id_venta);
  END IF;
END $$;

DROP INDEX IF EXISTS ux_comprobante_pago_pendiente;
CREATE UNIQUE INDEX IF NOT EXISTS ux_comprobante_pago_pendiente
  ON comprobante_pago (id_pedido)
 WHERE estado = 'Pendiente' AND id_venta IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_comprobante_pago_pendiente_venta
  ON comprobante_pago (id_venta)
 WHERE estado = 'Pendiente' AND id_venta IS NOT NULL;

DROP INDEX IF EXISTS ux_comprobante_pago_aprobado;
CREATE UNIQUE INDEX IF NOT EXISTS ux_comprobante_pago_aprobado
  ON comprobante_pago (id_pedido)
 WHERE estado = 'Aprobado' AND id_venta IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_comprobante_pago_aprobado_venta
  ON comprobante_pago (id_venta)
 WHERE estado = 'Aprobado' AND id_venta IS NOT NULL;

-- 5) Vista pedido_abonos: bloque comentado (definicion exacta no confirmada)
-- CREATE OR REPLACE VIEW pedido_abonos AS
-- SELECT
--   p.id_pedido,
--   p.id_usuario,
--   p.fecha,
--   p.estado AS estado_pedido,
--   COALESCE(p.metodo_pago, '') AS metodo_pago,
--   p.total,
--   COALESCE(SUM(pg.monto) FILTER (WHERE pg.id_venta IS NULL), 0) AS total_abonado,
--   p.total - COALESCE(SUM(pg.monto) FILTER (WHERE pg.id_venta IS NULL), 0) AS saldo_pendiente,
--   ...
--   ...
-- ;
-- -- VERIFICAR: definicion exacta de pedido_abonos no confirmada en el repositorio.

-- ============================================================
-- BLOQUE C: SELECT de verificacion posteriores
-- ============================================================

SELECT column_name, data_type, is_nullable, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'venta';

SELECT indexname, indexdef
  FROM pg_indexes
 WHERE schemaname = 'public' AND tablename = 'venta';

SELECT column_name, data_type, is_nullable
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'pago';

SELECT column_name, data_type, is_nullable
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'comprobante_pago';

SELECT id_pedido, COUNT(*) AS ventas_por_pedido
  FROM venta
 GROUP BY id_pedido;

-- ============================================================
-- BLOQUE D: Sentencias de reversa (comentadas)
-- ============================================================

-- ALTER TABLE venta DROP COLUMN IF EXISTS es_adicional;
-- DROP INDEX IF EXISTS ux_venta_pedido_principal;
-- CREATE INDEX IF NOT EXISTS ux_venta_id_pedido ON venta (id_pedido);
-- ALTER TABLE pago DROP COLUMN IF EXISTS id_venta;
-- ALTER TABLE comprobante_pago DROP COLUMN IF EXISTS id_venta;
-- DROP INDEX IF EXISTS ux_comprobante_pago_pendiente;
-- DROP INDEX IF EXISTS ux_comprobante_pago_pendiente_venta;
-- DROP INDEX IF EXISTS ux_comprobante_pago_aprobado;
-- DROP INDEX IF EXISTS ux_comprobante_pago_aprobado_venta;
