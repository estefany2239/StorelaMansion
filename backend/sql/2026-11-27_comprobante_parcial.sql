-- =========================================================
-- APROBACIÓN PARCIAL DE COMPROBANTES - 2026-11-27
-- =========================================================
-- NO se ejecuta automáticamente. Correr en Neon ANTES de desplegar el
-- backend que usa 'Parcial', monto_aprobado y nota_revision (la consulta
-- del historial de comprobantes las lee y fallaría sin estas columnas).
-- Idempotente: se puede correr más de una vez.
--
-- Cambios:
--   1) comprobante_pago.monto_aprobado / nota_revision.
--   2) CHECK de estado admite 'Parcial'.
--   3) CHECK: un 'Parcial' exige monto_aprobado > 0.
--   4) CHECK de intento pasa de 1..3 a 1..10 (los 'Parcial' no consumen
--      los 3 intentos, pero sí numeran; el backend mantiene el máximo de 3
--      intentos fallidos/pendientes y tope de 10).
--   5) notificacion_correo.tipo admite 'pago_parcial'.
-- Los índices únicos parciales (un Pendiente y un Aprobado por pedido o
-- venta) NO cambian: 'Parcial' no entra en ninguno.
-- =========================================================

-- Verificación previa (solo lectura)
SELECT conname, pg_get_constraintdef(oid) AS definicion
  FROM pg_constraint
 WHERE conrelid IN ('comprobante_pago'::regclass, 'notificacion_correo'::regclass);

BEGIN;

-- 1) Columnas nuevas
ALTER TABLE comprobante_pago
  ADD COLUMN IF NOT EXISTS monto_aprobado NUMERIC(12, 2);

ALTER TABLE comprobante_pago
  ADD COLUMN IF NOT EXISTS nota_revision TEXT;

-- 2) Estados permitidos
ALTER TABLE comprobante_pago
  DROP CONSTRAINT IF EXISTS comprobante_pago_estado_check;
ALTER TABLE comprobante_pago
  ADD CONSTRAINT comprobante_pago_estado_check
  CHECK (estado IN ('Pendiente', 'Aprobado', 'Rechazado', 'Parcial'));

-- 3) Coherencia del parcial
ALTER TABLE comprobante_pago
  DROP CONSTRAINT IF EXISTS comprobante_pago_parcial_check;
ALTER TABLE comprobante_pago
  ADD CONSTRAINT comprobante_pago_parcial_check
  CHECK (estado <> 'Parcial' OR (monto_aprobado IS NOT NULL AND monto_aprobado > 0));

ALTER TABLE comprobante_pago
  DROP CONSTRAINT IF EXISTS comprobante_pago_nota_revision_check;
ALTER TABLE comprobante_pago
  ADD CONSTRAINT comprobante_pago_nota_revision_check
  CHECK (nota_revision IS NULL OR char_length(nota_revision) <= 300);

-- 4) Número de intento
ALTER TABLE comprobante_pago
  DROP CONSTRAINT IF EXISTS comprobante_pago_intento_check;
ALTER TABLE comprobante_pago
  ADD CONSTRAINT comprobante_pago_intento_check
  CHECK (intento BETWEEN 1 AND 10);

-- 5) Tipo de notificación
ALTER TABLE notificacion_correo
  DROP CONSTRAINT IF EXISTS notificacion_correo_tipo_check;
ALTER TABLE notificacion_correo
  ADD CONSTRAINT notificacion_correo_tipo_check
  CHECK (tipo IN ('pago_aprobado', 'pago_rechazado', 'pago_parcial'));

COMMIT;

-- Verificación posterior (solo lectura)
SELECT column_name, data_type
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND table_name = 'comprobante_pago'
   AND column_name IN ('monto_aprobado', 'nota_revision');

SELECT conname, pg_get_constraintdef(oid) AS definicion
  FROM pg_constraint
 WHERE conrelid IN ('comprobante_pago'::regclass, 'notificacion_correo'::regclass);

-- Reversa (comentada; solo si no hay filas 'Parcial' ni intentos > 3):
-- ALTER TABLE notificacion_correo DROP CONSTRAINT IF EXISTS notificacion_correo_tipo_check;
-- ALTER TABLE notificacion_correo ADD CONSTRAINT notificacion_correo_tipo_check
--   CHECK (tipo IN ('pago_aprobado', 'pago_rechazado'));
-- ALTER TABLE comprobante_pago DROP CONSTRAINT IF EXISTS comprobante_pago_intento_check;
-- ALTER TABLE comprobante_pago ADD CONSTRAINT comprobante_pago_intento_check CHECK (intento BETWEEN 1 AND 3);
-- ALTER TABLE comprobante_pago DROP CONSTRAINT IF EXISTS comprobante_pago_parcial_check;
-- ALTER TABLE comprobante_pago DROP CONSTRAINT IF EXISTS comprobante_pago_nota_revision_check;
-- ALTER TABLE comprobante_pago DROP CONSTRAINT IF EXISTS comprobante_pago_estado_check;
-- ALTER TABLE comprobante_pago ADD CONSTRAINT comprobante_pago_estado_check
--   CHECK (estado IN ('Pendiente', 'Aprobado', 'Rechazado'));
-- ALTER TABLE comprobante_pago DROP COLUMN IF EXISTS nota_revision;
-- ALTER TABLE comprobante_pago DROP COLUMN IF EXISTS monto_aprobado;
