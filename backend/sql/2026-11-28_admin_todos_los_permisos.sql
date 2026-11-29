-- =========================================================
-- ROL ADMINISTRADOR = TODOS LOS PERMISOS (idempotente)
-- Ejecutar DESPUÉS de revisar 2026-11-28_auditoria_admin.sql.
-- Se puede correr varias veces: no duplica filas.
--
-- Nota: no consta en el repositorio si permiso.nombre o
-- (rol_permiso.id_rol, id_permiso) tienen restricción UNIQUE. Por eso,
-- además de ON CONFLICT DO NOTHING, cada INSERT lleva NOT EXISTS: así es
-- idempotente aunque la restricción no exista.
-- Si permiso tiene otras columnas NOT NULL sin valor por defecto
-- (p. ej. descripcion), el INSERT (a) fallará y no se aplicará nada:
-- añadir esa columna al INSERT.
-- =========================================================

BEGIN;

-- (a) Permisos que el código usa y faltan en el catálogo
--     (nombres exactos de requierePrivilegio('Módulo', 'Acción'))
WITH pares_codigo (modulo, accion) AS (
  VALUES
     ('Abonos', 'Actualizar')
    ,('Abonos', 'Consultar')
    ,('Abonos', 'Crear')
    ,('Categorías', 'Actualizar')
    ,('Categorías', 'Cambiar estado')
    ,('Categorías', 'Consultar')
    ,('Categorías', 'Crear')
    ,('Categorías', 'Eliminar')
    ,('Clientes', 'Actualizar')
    ,('Clientes', 'Cambiar estado')
    ,('Clientes', 'Consultar')
    ,('Clientes', 'Crear')
    ,('Clientes', 'Eliminar')
    ,('Colores', 'Actualizar')
    ,('Colores', 'Consultar')
    ,('Colores', 'Crear')
    ,('Colores', 'Eliminar')
    ,('Compras', 'Actualizar')
    ,('Compras', 'Anular')
    ,('Compras', 'Aplicar saldo')
    ,('Compras', 'Cerrar')
    ,('Compras', 'Confirmar')
    ,('Compras', 'Consultar')
    ,('Compras', 'Crear')
    ,('Compras', 'Registrar pago')
    ,('Compras', 'Registrar recepcion')
    ,('Dashboard', 'Consultar')
    ,('Domicilios', 'Actualizar')
    ,('Domicilios', 'Cambiar estado')
    ,('Domicilios', 'Consultar')
    ,('Domicilios', 'Crear')
    ,('Pedidos', 'Actualizar')
    ,('Pedidos', 'Cambiar estado')
    ,('Pedidos', 'Consultar')
    ,('Pedidos', 'Crear')
    ,('Productos', 'Actualizar')
    ,('Productos', 'Cambiar estado')
    ,('Productos', 'Consultar')
    ,('Productos', 'Crear')
    ,('Productos', 'Eliminar')
    ,('Proveedores', 'Actualizar')
    ,('Proveedores', 'Cambiar estado')
    ,('Proveedores', 'Consultar')
    ,('Proveedores', 'Crear')
    ,('Roles', 'Actualizar')
    ,('Roles', 'Cambiar estado')
    ,('Roles', 'Consultar')
    ,('Roles', 'Crear')
    ,('Roles', 'Eliminar')
    ,('Tallas', 'Actualizar')
    ,('Tallas', 'Consultar')
    ,('Tallas', 'Crear')
    ,('Tallas', 'Eliminar')
    ,('Usuarios', 'Actualizar')
    ,('Usuarios', 'Cambiar estado')
    ,('Usuarios', 'Consultar')
    ,('Usuarios', 'Crear')
    ,('Usuarios', 'Eliminar')
    ,('Ventas', 'Cambiar estado')
    ,('Ventas', 'Consultar')
    ,('Ventas', 'Crear')
)
INSERT INTO permiso (nombre, estado)
SELECT pc.modulo || ':' || pc.accion, TRUE
  FROM pares_codigo pc
 WHERE NOT EXISTS (
         SELECT 1 FROM permiso p WHERE p.nombre = pc.modulo || ':' || pc.accion
       )
ON CONFLICT DO NOTHING;

-- (b) Rol Administrador: todas las combinaciones con el catálogo
INSERT INTO rol_permiso (id_rol, id_permiso)
SELECT r.id_rol, p.id_permiso
  FROM rol r
 CROSS JOIN permiso p
 WHERE r.nombre = 'Administrador'
   AND NOT EXISTS (
         SELECT 1 FROM rol_permiso rp
          WHERE rp.id_rol = r.id_rol AND rp.id_permiso = p.id_permiso
       )
ON CONFLICT DO NOTHING;

-- (c) El rol Administrador queda activo
UPDATE rol SET estado = TRUE
 WHERE nombre = 'Administrador' AND estado IS DISTINCT FROM TRUE;

-- (d) Todo permiso nuevo del catálogo se asigna solo al Administrador
CREATE OR REPLACE FUNCTION fn_permiso_asignar_administrador()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO rol_permiso (id_rol, id_permiso)
  SELECT r.id_rol, NEW.id_permiso
    FROM rol r
   WHERE r.nombre = 'Administrador'
     AND NOT EXISTS (
           SELECT 1 FROM rol_permiso rp
            WHERE rp.id_rol = r.id_rol AND rp.id_permiso = NEW.id_permiso
         );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_permiso_asignar_administrador ON permiso;
CREATE TRIGGER trg_permiso_asignar_administrador
AFTER INSERT ON permiso
FOR EACH ROW
EXECUTE FUNCTION fn_permiso_asignar_administrador();

COMMIT;
