ALTER TABLE producto
  ADD COLUMN IF NOT EXISTS imagenes JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE producto
   SET imagenes = jsonb_build_array(imagen)
 WHERE imagen IS NOT NULL
   AND btrim(imagen) <> ''
   AND (imagenes IS NULL OR imagenes = '[]'::jsonb);
