-- =========================================================
-- MI VESTIDOR — ETAPA 3: PRENDAS VIRTUALES PREPARADAS DESDE EL PANEL
--
-- ESTADO: PREPARADO, NO EJECUTADO (decisión D4). Debe ejecutarlo una
-- persona responsable, primero en una copia de la base de datos.
--
-- Una fila = la representación virtual de UN producto en UN color, generada
-- automáticamente en el navegador del administrador a partir de la foto con
-- fondo blanco (frontend/src/features/admin/prendas-virtuales/automatico/).
-- Solo se guardan prendas APROBADAS por las validaciones automáticas
-- (decisión D2: no hay cola de revisión manual; lo rechazado no se guarda).
--
-- - textura_url: WebP RGBA subido a Cloudinary (carpeta
--   storelamansion/productos/...), sin transformaciones.
-- - anclajes:    JSON de anclajes versión 1 (mismo formato que los archivos
--   de public/mi-vestidor/prendas). El backend lo valida antes de guardarlo.
-- - version:     sube en cada reemplazo; la tienda la usa para no reutilizar
--   anclajes o texturas antiguos en caché.
-- - informe:     resumen de la preparación (avisos y geometría), sin la foto.
-- - creado_por / actualizado_por: quién la registró y quién la reemplazó por
--   última vez (NULL si nunca se reemplazó). Reemplazar exige el permiso
--   Productos:Actualizar (backend/src/routes/prendasVirtualesAdmin.js).
--
-- Las dos prendas locales de Clemont (producto 49) NO se guardan aquí: siguen
-- en public/mi-vestidor/prendas y tienen prioridad en la tienda.
--
-- El backend funciona sin esta tabla: el catálogo devuelve
-- prenda_virtual = null y las rutas de administración responden 503 con el
-- código «tabla-no-disponible» hasta que se ejecute este archivo.
--
-- PROTECCIÓN ANTE UNA TABLA PREVIA (I6)
-- Antes de crear nada se busca una relación llamada prenda_virtual en el
-- esquema actual (current_schema(), donde la crearía este archivo):
--   · No existe            → se crea normalmente, con sus comentarios.
--   · Existe y es COMPATIBLE (misma estructura que la de abajo: columnas,
--     tipos, NOT NULL, valores por defecto, clave primaria, índice único
--     (id_producto, id_color), claves foráneas con su ON DELETE y las cinco
--     restricciones CHECK por nombre) → NO se toca nada (ni datos, ni
--     estructura, ni comentarios); solo un NOTICE. Volver a ejecutar el
--     archivo es seguro.
--   · Existe y NO es compatible, no es una tabla, o hay otra prenda_virtual
--     visible en otro esquema del search_path → se ABORTA con un mensaje que
--     enumera las diferencias. Nunca se borra, modifica ni sobrescribe.
-- Después de crear la tabla se repite la misma comprobación sobre ella: si
-- la tabla recién creada no la superase (error de este archivo), se deshace
-- todo. Columnas adicionales son admitidas solo si aceptan NULL o tienen
-- valor por defecto (el backend no las rellena).
--
-- Todo va en UNA transacción (BEGIN … COMMIT): cualquier error deshace todo
-- (en PostgreSQL CREATE TABLE y COMMENT son transaccionales). En psql,
-- ejecútelo con ON_ERROR_STOP para que se detenga en el primer error:
--   psql "<cadena de la COPIA>" -v ON_ERROR_STOP=1 -f backend/sql/2026-12-07_prenda_virtual.sql
-- (sin esa opción psql sigue enviando órdenes que fallan con «current
-- transaction is aborted» y el COMMIT final se convierte en ROLLBACK: tampoco
-- queda nada a medias, pero la salida es más ruidosa).
--
-- La comprobación usa una función TEMPORAL (pg_temp), que se elimina antes
-- del COMMIT y desaparece igualmente al cerrar la sesión. El rol necesita el
-- privilegio TEMPORARY sobre la base de datos (PUBLIC lo tiene por defecto).
--
-- Reversión: DROP TABLE IF EXISTS prenda_virtual;
-- (solo borra las representaciones virtuales; los productos no se tocan. Las
-- texturas quedan en Cloudinary y habría que borrarlas allí.)
-- =========================================================

BEGIN;

-- ---------------------------------------------------------
-- 1. Comprobación de compatibilidad (solo lectura del catálogo del sistema).
--    Devuelve la lista de diferencias; vacía = compatible.
--    Debe coincidir con el CREATE TABLE del paso 3
--    (backend/tests/test-migracion-prenda-virtual.mjs lo comprueba).
-- ---------------------------------------------------------
CREATE FUNCTION pg_temp.prenda_virtual_incompatibilidades(tabla regclass)
RETURNS text[]
LANGUAGE plpgsql
AS $funcion$
DECLARE
  problemas text[] := ARRAY[]::text[];
  esperadas text[] := ARRAY[]::text[];
  esperado  record;
  actual    record;
BEGIN
  -- a) Columnas: nombre, tipo, NOT NULL y si necesita valor por defecto
  --    (las que el backend no envía en el INSERT).
  FOR esperado IN
    SELECT * FROM (VALUES
      ('id_prenda_virtual',   'integer',                  true,  true),
      ('id_producto',         'integer',                  true,  false),
      ('id_color',            'integer',                  true,  false),
      ('tipo',                'character varying(30)',    true,  false),
      ('textura_url',         'text',                     true,  false),
      ('anclajes',            'jsonb',                    true,  false),
      ('version',             'integer',                  true,  true),
      ('version_preparacion', 'character varying(40)',    true,  false),
      ('sha256_foto',         'character(64)',            false, false),
      ('informe',             'jsonb',                    true,  true),
      ('activa',              'boolean',                  true,  true),
      ('creado_por',          'integer',                  false, false),
      ('actualizado_por',     'integer',                  false, false),
      ('fecha_creacion',      'timestamp with time zone', true,  true),
      ('fecha_actualizacion', 'timestamp with time zone', true,  true)
    ) AS e(columna, tipo, no_nulo, con_defecto)
  LOOP
    esperadas := array_append(esperadas, esperado.columna);
    SELECT format_type(a.atttypid, a.atttypmod) AS tipo,
           a.attnotnull AS no_nulo,
           (a.atthasdef OR a.attidentity <> '') AS con_defecto
      INTO actual
      FROM pg_attribute a
     WHERE a.attrelid = tabla AND a.attname = esperado.columna
       AND a.attnum > 0 AND NOT a.attisdropped;
    IF NOT FOUND THEN
      problemas := array_append(problemas, format('falta la columna %s (%s)', esperado.columna, esperado.tipo));
      CONTINUE;
    END IF;
    IF actual.tipo <> esperado.tipo THEN
      problemas := array_append(problemas, format('la columna %s es %s; se esperaba %s', esperado.columna, actual.tipo, esperado.tipo));
    END IF;
    IF actual.no_nulo <> esperado.no_nulo THEN
      problemas := array_append(problemas, format('la columna %s tiene NOT NULL = %s; se esperaba %s', esperado.columna, actual.no_nulo, esperado.no_nulo));
    END IF;
    IF esperado.con_defecto AND NOT actual.con_defecto THEN
      problemas := array_append(problemas, format('la columna %s no tiene valor por defecto', esperado.columna));
    END IF;
  END LOOP;

  -- b) Columnas adicionales obligatorias: el INSERT del backend fallaría.
  FOR actual IN
    SELECT a.attname::text AS columna
      FROM pg_attribute a
     WHERE a.attrelid = tabla AND a.attnum > 0 AND NOT a.attisdropped
       AND a.attnotnull AND NOT a.atthasdef AND a.attidentity = '' AND a.attgenerated = ''
       AND a.attname::text <> ALL (esperadas)
  LOOP
    problemas := array_append(problemas, format('columna adicional obligatoria sin valor por defecto: %s', actual.columna));
  END LOOP;

  -- c) Clave primaria (id_prenda_virtual).
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
     WHERE con.conrelid = tabla AND con.contype = 'p'
       AND ARRAY(SELECT a.attname::text FROM unnest(con.conkey) AS k(n)
                   JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.n
                  ORDER BY 1) = ARRAY['id_prenda_virtual']
  ) THEN
    problemas := array_append(problemas, 'falta la clave primaria (id_prenda_virtual)');
  END IF;

  -- d) Índice único EXACTO (id_producto, id_color), sin condición ni
  --    expresiones: lo necesita ON CONFLICT (id_producto, id_color).
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
     WHERE i.indrelid = tabla AND i.indisunique AND i.indisvalid
       AND i.indpred IS NULL AND i.indexprs IS NULL AND i.indnatts = 2
       AND ARRAY(SELECT a.attname::text FROM unnest(i.indkey::int2[]) AS k(n)
                   JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.n
                  ORDER BY 1) = ARRAY['id_color', 'id_producto']
  ) THEN
    problemas := array_append(problemas, 'falta el índice único (id_producto, id_color)');
  END IF;

  -- e) Claves foráneas: columna → tabla(columna) y acción ON DELETE
  --    (c = CASCADE, n = SET NULL).
  FOR esperado IN
    SELECT * FROM (VALUES
      ('id_producto', 'producto', 'id_producto', 'c'),
      ('id_color',    'color',    'id_color',    'c'),
      ('creado_por',  'usuario',  'id_usuario',  'n'),
      ('actualizado_por', 'usuario', 'id_usuario', 'n')
    ) AS e(columna, tabla_ref, columna_ref, al_borrar)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint con
        JOIN pg_attribute a ON a.attrelid = con.conrelid  AND a.attnum = con.conkey[1]
        JOIN pg_attribute r ON r.attrelid = con.confrelid AND r.attnum = con.confkey[1]
       WHERE con.conrelid = tabla AND con.contype = 'f'
         AND cardinality(con.conkey) = 1
         AND a.attname = esperado.columna
         AND con.confrelid = to_regclass(esperado.tabla_ref)
         AND r.attname = esperado.columna_ref
         AND con.confdeltype::text = esperado.al_borrar
    ) THEN
      problemas := array_append(problemas, format('falta la clave foránea %s → %s(%s) con ON DELETE %s',
        esperado.columna, esperado.tabla_ref, esperado.columna_ref,
        CASE esperado.al_borrar WHEN 'c' THEN 'CASCADE' ELSE 'SET NULL' END));
    END IF;
  END LOOP;

  -- f) Restricciones CHECK (por nombre, validadas y sobre su columna).
  FOR esperado IN
    SELECT * FROM (VALUES
      ('prenda_virtual_tipo_valido',        'tipo'),
      ('prenda_virtual_textura_cloudinary', 'textura_url'),
      ('prenda_virtual_anclajes_objeto',    'anclajes'),
      ('prenda_virtual_version_positiva',   'version'),
      ('prenda_virtual_sha256',             'sha256_foto')
    ) AS e(nombre, columna)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint con
       WHERE con.conrelid = tabla AND con.contype = 'c' AND con.convalidated
         AND con.conname = esperado.nombre
         AND pg_get_constraintdef(con.oid) LIKE '%' || esperado.columna || '%'
    ) THEN
      problemas := array_append(problemas, format('falta la restricción CHECK %s (sobre %s)', esperado.nombre, esperado.columna));
    END IF;
  END LOOP;

  RETURN problemas;
END
$funcion$;

-- ---------------------------------------------------------
-- 2. ¿Existe ya prenda_virtual? Decide antes de crear nada.
-- ---------------------------------------------------------
DO $previa$
DECLARE
  esquema   text := current_schema();
  existente oid;
  clase     text;
  visible   regclass;
  problemas text[];
BEGIN
  -- Dos ejecuciones simultáneas de este archivo no se pisan.
  PERFORM pg_advisory_xact_lock(hashtext('storemansion.migracion.prenda_virtual'));

  IF esquema IS NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '3F000',
      MESSAGE = 'MI VESTIDOR: no hay esquema actual (search_path vacío). No se ha modificado nada.';
  END IF;

  SELECT c.oid, c.relkind::text INTO existente, clase
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = esquema AND c.relname = 'prenda_virtual';

  IF existente IS NULL THEN
    visible := to_regclass('prenda_virtual');
    IF visible IS NOT NULL THEN
      RAISE EXCEPTION USING
        ERRCODE = '42P07',
        MESSAGE = format('MI VESTIDOR: ya existe %s en otro esquema del search_path (el actual es %I). No se ha modificado nada.', visible, esquema),
        HINT = 'Ejecute la migración con el mismo search_path que usa la aplicación y revise de dónde viene esa relación.';
    END IF;
    PERFORM set_config('storemansion.prenda_virtual_existia', 'no', true);
    RAISE NOTICE 'MI VESTIDOR: %.prenda_virtual no existe; se creará.', esquema;
    RETURN;
  END IF;

  IF clase <> 'r' THEN
    RAISE EXCEPTION USING
      ERRCODE = '42P07',
      MESSAGE = format('MI VESTIDOR: ya existe %I.prenda_virtual pero no es una tabla normal (relkind %s). No se ha modificado nada.', esquema, clase),
      HINT = 'La migración nunca borra ni modifica objetos existentes. Revíselo a mano antes de volver a ejecutarla.';
  END IF;

  problemas := pg_temp.prenda_virtual_incompatibilidades(existente::regclass);
  IF cardinality(problemas) > 0 THEN
    RAISE EXCEPTION USING
      ERRCODE = '42P07',
      MESSAGE = format('MI VESTIDOR: ya existe la tabla %I.prenda_virtual y NO es compatible con esta migración (%s diferencia(s)). No se ha modificado nada.', esquema, cardinality(problemas)),
      DETAIL  = '- ' || array_to_string(problemas, E'\n- '),
      HINT    = 'La migración nunca borra ni modifica una tabla existente. Revise su origen y su contenido; si sobra, renómbrela o elimínela a mano (con respaldo) y vuelva a ejecutar este archivo.';
  END IF;

  PERFORM set_config('storemansion.prenda_virtual_existia', 'si', true);
  RAISE NOTICE 'MI VESTIDOR: %.prenda_virtual ya existe y es compatible; no se modifica nada.', esquema;
END
$previa$;

-- ---------------------------------------------------------
-- 3. Creación (no hace nada si el paso 2 encontró una tabla compatible).
-- ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS prenda_virtual (
  id_prenda_virtual   SERIAL PRIMARY KEY,
  id_producto         INTEGER NOT NULL
                      REFERENCES producto(id_producto) ON DELETE CASCADE,
  id_color            INTEGER NOT NULL
                      REFERENCES color(id_color) ON DELETE CASCADE,
  tipo                VARCHAR(30) NOT NULL
                      CONSTRAINT prenda_virtual_tipo_valido CHECK (tipo IN ('camiseta')),
  textura_url         TEXT NOT NULL
                      CONSTRAINT prenda_virtual_textura_cloudinary
                      CHECK (textura_url ~ '^https://res\.cloudinary\.com/[A-Za-z0-9_-]+/image/upload/'),
  anclajes            JSONB NOT NULL
                      CONSTRAINT prenda_virtual_anclajes_objeto
                      CHECK (jsonb_typeof(anclajes) = 'object' AND (anclajes->>'version') = '1'),
  version             INTEGER NOT NULL DEFAULT 1
                      CONSTRAINT prenda_virtual_version_positiva CHECK (version > 0),
  version_preparacion VARCHAR(40) NOT NULL,
  sha256_foto         CHAR(64)
                      CONSTRAINT prenda_virtual_sha256 CHECK (sha256_foto IS NULL OR sha256_foto ~ '^[0-9a-f]{64}$'),
  informe             JSONB NOT NULL DEFAULT '{}'::jsonb,
  activa              BOOLEAN NOT NULL DEFAULT TRUE,
  creado_por          INTEGER
                      REFERENCES usuario(id_usuario) ON DELETE SET NULL,
  actualizado_por     INTEGER
                      REFERENCES usuario(id_usuario) ON DELETE SET NULL,
  fecha_creacion      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT prenda_virtual_producto_color_unico UNIQUE (id_producto, id_color)
);

-- La restricción UNIQUE ya crea el índice (id_producto, id_color), que sirve
-- tanto al catálogo (JOIN por producto y color) como al panel (por producto).

-- ---------------------------------------------------------
-- 4. Verificación de la tabla resultante y comentarios (solo si se creó ahora).
-- ---------------------------------------------------------
DO $posterior$
DECLARE
  problemas text[] := pg_temp.prenda_virtual_incompatibilidades(
    to_regclass(format('%I.%I', current_schema(), 'prenda_virtual')));
BEGIN
  IF cardinality(problemas) > 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = 'MI VESTIDOR: la tabla prenda_virtual resultante no supera la comprobación de compatibilidad (error de esta migración). Se deshace todo.',
      DETAIL  = '- ' || array_to_string(problemas, E'\n- ');
  END IF;

  IF current_setting('storemansion.prenda_virtual_existia', true) = 'no' THEN
    COMMENT ON TABLE prenda_virtual IS
      'MI VESTIDOR: representación virtual aprobada automáticamente de un producto en un color.';
    COMMENT ON COLUMN prenda_virtual.version IS
      'Sube en cada reemplazo; invalida cachés de anclajes y textura.';
  END IF;
END
$posterior$;

DROP FUNCTION pg_temp.prenda_virtual_incompatibilidades(regclass);

COMMIT;

-- Comprobación (solo lectura), después de ejecutar:
-- SELECT column_name, data_type FROM information_schema.columns
--  WHERE table_name = 'prenda_virtual' ORDER BY ordinal_position;

-- =========================================================
-- I5 — COLORES EQUIVALENTES (PROPUESTA, NO ACTIVA)
--
-- El backend de MI VESTIDOR compara colores por nombre normalizado (sin
-- tildes, sin distinguir mayúsculas y sin espacios sobrantes) y responde 409
-- «color-ambiguo» si un producto tiene varios id_color equivalentes; nunca
-- elige uno al azar ni fusiona colores.
--
-- La tabla color NO tiene hoy un índice único: coloresAdmin.js solo impide
-- duplicados con LOWER(nombre) (no detecta tildes ni espacios internos).
-- No se añade aquí un índice único porque (1) no se han revisado los datos
-- existentes y (2) cambiaría el comportamiento del módulo Colores. Pasos:
--
-- 1. Revisión previa (solo lectura), en una copia:
-- SELECT translate(lower(regexp_replace(btrim(nombre), '\s+', ' ', 'g')),
--                  'áàäâãçéèëêíìïîñóòöôõúùüûýÿ',
--                  'aaaaaceeeeiiiinooooouuuuyy') AS nombre_normalizado,
--        array_agg(id_color ORDER BY id_color) AS ids,
--        array_agg(nombre ORDER BY id_color)   AS nombres
--   FROM color
--  GROUP BY 1
-- HAVING count(*) > 1
--  ORDER BY 1;
--
--    Productos afectados (varios id_color equivalentes en el mismo producto):
-- SELECT v.id_producto,
--        translate(lower(regexp_replace(btrim(co.nombre), '\s+', ' ', 'g')),
--                  'áàäâãçéèëêíìïîñóòöôõúùüûýÿ',
--                  'aaaaaceeeeiiiinooooouuuuyy') AS color_normalizado,
--        array_agg(DISTINCT co.id_color) AS ids
--   FROM producto_variante v JOIN color co ON co.id_color = v.id_color
--  GROUP BY 1, 2
-- HAVING count(DISTINCT co.id_color) > 1
--  ORDER BY 1, 2;
--
-- 2. Si hay duplicados, decidir a mano qué hacer con ellos (no se borran ni
--    fusionan automáticamente).
-- 3. Sin duplicados, crear el índice en una migración NUEVA y fuera de una
--    transacción (CONCURRENTLY no admite BEGIN), y adaptar coloresAdmin.js
--    para que responda 409 en vez de un error 23505:
-- CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS color_nombre_normalizado_uidx
--   ON color (
--     translate(
--       lower(regexp_replace(btrim(nombre), '\s+', ' ', 'g')),
--       'áàäâãçéèëêíìïîñóòöôõúùüûýÿ',
--       'aaaaaceeeeiiiinooooouuuuyy'
--     )
--   );
-- =========================================================
