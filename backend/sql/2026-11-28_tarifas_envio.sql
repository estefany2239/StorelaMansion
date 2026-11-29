-- =========================================================
-- Tarifas de envío por zona del Valle de Aburrá
--
-- NO APLICADA. Ejecutar a mano en Neon ANTES de probar: el checkout
-- (GET /api/envio/tarifa) y la creación de pedidos con Domicilio la
-- leen. Convención del proyecto: SQL idempotente, sin runner.
--
-- Reutiliza lo que ya existe:
--   * pedido.costo_envio / pedido.costo_envio_pendiente
--     (2026-10-22_pedido_costo_envio.sql): Transportadora se guarda con
--     costo_envio NULL y costo_envio_pendiente TRUE, y el admin la
--     cotiza con PATCH /api/domicilios/:id/costo-envio.
--   * domicilio.metodo_envio ('Domicilio' | 'Recoger en tienda' |
--     'Transportadora') ya guarda el tipo de envío.
--   * configuracion_negocio (2026-10-27_configuracion_negocio.sql): se
--     le añade envio_gratis_desde. Se repite su CREATE por si ese
--     archivo aún no se ejecutó (es idéntico e idempotente).
--
-- Nombres normalizados: minúsculas, sin tildes ni diéresis y con un
-- solo espacio ("MEDELLÍN" -> "medellin", "ITAGÜÍ" -> "itagui"). El
-- backend normaliza igual (services/tarifasEnvio.js).
-- =========================================================

BEGIN;

-- 1. Zonas ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS zona_envio (
  id_zona_envio SMALLINT PRIMARY KEY,
  nombre VARCHAR(50) NOT NULL UNIQUE,
  valor NUMERIC(12,2) NOT NULL CHECK (valor >= 0),
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO zona_envio (id_zona_envio, nombre, valor, activo) VALUES
  (1, 'Zona 1',  8000, TRUE),
  (2, 'Zona 2', 12000, TRUE),
  (3, 'Zona 3', 16000, TRUE)
ON CONFLICT (id_zona_envio) DO NOTHING;

-- 2. Municipio -> zona -------------------------------------------------
CREATE TABLE IF NOT EXISTS municipio_zona_envio (
  id_municipio_zona_envio SERIAL PRIMARY KEY,
  codigo_municipio VARCHAR(5) NOT NULL UNIQUE,      -- código DANE DIVIPOLA
  departamento VARCHAR(100) NOT NULL,               -- nombre visible
  municipio VARCHAR(100) NOT NULL,                  -- nombre visible
  departamento_normalizado VARCHAR(100) NOT NULL,
  municipio_normalizado VARCHAR(100) NOT NULL,
  id_zona_envio SMALLINT NOT NULL REFERENCES zona_envio (id_zona_envio),
  CONSTRAINT municipio_zona_envio_nombre_unico
    UNIQUE (departamento_normalizado, municipio_normalizado)
);

INSERT INTO municipio_zona_envio
  (codigo_municipio, departamento, municipio,
   departamento_normalizado, municipio_normalizado, id_zona_envio)
VALUES
  ('05001', 'Antioquia', 'Medellín',    'antioquia', 'medellin',    1),
  ('05266', 'Antioquia', 'Envigado',    'antioquia', 'envigado',    2),
  ('05360', 'Antioquia', 'Itagüí',      'antioquia', 'itagui',      2),
  ('05631', 'Antioquia', 'Sabaneta',    'antioquia', 'sabaneta',    2),
  ('05088', 'Antioquia', 'Bello',       'antioquia', 'bello',       2),
  ('05380', 'Antioquia', 'La Estrella', 'antioquia', 'la estrella', 3),
  ('05129', 'Antioquia', 'Caldas',      'antioquia', 'caldas',      3),
  ('05212', 'Antioquia', 'Copacabana',  'antioquia', 'copacabana',  3),
  ('05308', 'Antioquia', 'Girardota',   'antioquia', 'girardota',   3),
  ('05079', 'Antioquia', 'Barbosa',     'antioquia', 'barbosa',     3)
ON CONFLICT (codigo_municipio) DO NOTHING;

-- 3. Envío gratis (desactivado por defecto) ----------------------------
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

-- NULL = sin envío gratis. Con valor, el domicilio (solo zonas del Valle)
-- cuesta $0 cuando el subtotal de productos es >= a este valor.
ALTER TABLE configuracion_negocio
  ADD COLUMN IF NOT EXISTS envio_gratis_desde NUMERIC(12,2) NULL
    CHECK (envio_gratis_desde IS NULL OR envio_gratis_desde >= 0);

COMMIT;

-- Activar envío gratis (ejemplo, sustituir el valor):
--
-- UPDATE configuracion_negocio
--    SET envio_gratis_desde = 300000, actualizado_en = NOW()
--  WHERE id_configuracion = 1;
--
-- Desactivarlo:
--
-- UPDATE configuracion_negocio
--    SET envio_gratis_desde = NULL, actualizado_en = NOW()
--  WHERE id_configuracion = 1;
