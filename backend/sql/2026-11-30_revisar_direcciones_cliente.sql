-- =========================================================================
-- REVISIÓN DE DIRECCIONES DE CLIENTES (2026-11-30) — NO EJECUTADO
-- =========================================================================
-- Contexto del diagnóstico:
--   * Las direcciones "de ejemplo" que veían los clientes en Configuración
--     ("Calle 45 # 20-10, Copacabana" y "Carrera 43A # 6S-45, El Poblado")
--     NO estaban en la base: eran datos de ejemplo del frontend guardados en
--     el localStorage del navegador. Ya se quitaron en el código.
--   * En la base no existe una tabla de direcciones múltiples. La única
--     dirección del cliente es la columna usuario.direccion, que solo se
--     escribe desde el panel (crear/editar cliente o usuario). El backend no
--     la rellena al registrarse ni al hacer un pedido (la dirección del
--     pedido vive en domicilio.direccion_entrega).
--   * La tabla usuario no tiene columna de fecha de creación conocida; el
--     orden por id_usuario sirve como aproximación (más alto = más reciente).
--
-- Úsalo para identificar direcciones de prueba en usuario.direccion.
-- =========================================================================


-- (A) Direcciones registradas por cliente ---------------------------------
SELECT
  u.id_usuario                            AS id,
  TRIM(CONCAT(u.nombres, ' ', u.apellidos)) AS cliente,
  u.correo,
  u.direccion,
  -- Origen: esta columna solo la escribe el panel de administración.
  'usuario.direccion (panel admin)'       AS origen,
  -- ¿Coincide con alguna dirección de entrega de sus pedidos?
  EXISTS (
    SELECT 1
    FROM pedido p
    JOIN domicilio d ON d.id_pedido = p.id_pedido
    WHERE p.id_usuario = u.id_usuario
      AND LOWER(TRIM(d.direccion_entrega)) = LOWER(TRIM(u.direccion))
  )                                       AS coincide_con_un_pedido
FROM usuario u
JOIN rol r ON r.id_rol = u.id_rol
WHERE r.nombre = 'Cliente'
  AND u.direccion IS NOT NULL
  AND TRIM(u.direccion) <> ''
ORDER BY u.id_usuario DESC;

-- Si la consulta falla por el JOIN de pedido/domicilio (nombres de columnas
-- distintos en tu base), usa esta versión simple:
-- SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, u.direccion
-- FROM usuario u JOIN rol r ON r.id_rol = u.id_rol
-- WHERE r.nombre = 'Cliente' AND COALESCE(TRIM(u.direccion), '') <> ''
-- ORDER BY u.id_usuario DESC;


-- (B) LIMPIEZA — COMENTADA, solo tras tu autorización ----------------------
-- No se borran filas de clientes: solo se vacía la dirección de los ids que
-- confirmes como de prueba. Reemplaza los ids de ejemplo por los reales.
--
-- BEGIN;
--
-- UPDATE usuario
-- SET direccion = NULL
-- WHERE id_usuario IN (0 /*, id2, id3 */)
--   AND id_rol = (SELECT MIN(id_rol) FROM rol WHERE nombre = 'Cliente');
--
-- -- Revisa el número de filas afectadas antes de confirmar:
-- -- COMMIT;   -- o ROLLBACK;
