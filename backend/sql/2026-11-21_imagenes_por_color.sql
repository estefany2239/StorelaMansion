ALTER TABLE producto
  ADD COLUMN IF NOT EXISTS imagenes_por_color JSONB NOT NULL DEFAULT '{}'::jsonb;
