-- =========================================================
-- AUDITORÍA DE PERMISOS DEL ROL ADMINISTRADOR (solo lectura)
-- Solo SELECT: no modifica nada. Ejecutar ANTES y DESPUÉS de
-- 2026-11-28_admin_todos_los_permisos.sql para comparar.
--
-- Esquema usado (según el código): permiso(id_permiso, nombre, estado)
-- con nombre = 'Módulo:Acción'; rol(id_rol, nombre, estado);
-- rol_permiso(id_rol, id_permiso).
-- =========================================================

-- (a) Catálogo completo con módulo y acción
SELECT p.id_permiso,
       split_part(p.nombre, ':', 1)                       AS modulo,
       substring(p.nombre FROM position(':' IN p.nombre) + 1) AS accion,
       p.nombre,
       p.estado
  FROM permiso p
 ORDER BY modulo, accion;

-- (a.2) Permisos del catálogo con nombre mal formado (sin "Módulo:Acción").
--       La pantalla de Roles los ignora, así que descuadran los totales.
SELECT p.id_permiso, p.nombre, p.estado
  FROM permiso p
 WHERE position(':' IN p.nombre) = 0
    OR split_part(p.nombre, ':', 1) = ''
    OR substring(p.nombre FROM position(':' IN p.nombre) + 1) = '';

-- (b) Permisos del catálogo que el rol Administrador NO tiene
SELECT p.id_permiso, p.nombre, p.estado
  FROM permiso p
 WHERE NOT EXISTS (
         SELECT 1
           FROM rol_permiso rp
           JOIN rol r ON r.id_rol = rp.id_rol
          WHERE r.nombre = 'Administrador'
            AND rp.id_permiso = p.id_permiso
       )
 ORDER BY p.nombre;

-- (b.2) Pares que el código usa (requierePrivilegio / frontend) y que
--       NO existen en el catálogo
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
SELECT pc.modulo, pc.accion, pc.modulo || ':' || pc.accion AS nombre
  FROM pares_codigo pc
 WHERE NOT EXISTS (
         SELECT 1 FROM permiso p WHERE p.nombre = pc.modulo || ':' || pc.accion
       )
 ORDER BY pc.modulo, pc.accion;

-- (c) Total de permisos por rol (todos y solo activos) frente al catálogo
SELECT r.id_rol,
       r.nombre,
       r.estado,
       COUNT(rp.id_permiso)                                   AS permisos_asignados,
       COUNT(rp.id_permiso) FILTER (WHERE p.estado = TRUE)    AS permisos_activos,
       (SELECT COUNT(*) FROM permiso)                         AS total_catalogo
  FROM rol r
  LEFT JOIN rol_permiso rp ON rp.id_rol = r.id_rol
  LEFT JOIN permiso p      ON p.id_permiso = rp.id_permiso
 GROUP BY r.id_rol, r.nombre, r.estado
 ORDER BY r.id_rol;

-- (c.2) Filas duplicadas en rol_permiso (por si la tabla no tiene clave única)
SELECT id_rol, id_permiso, COUNT(*) AS repeticiones
  FROM rol_permiso
 GROUP BY id_rol, id_permiso
HAVING COUNT(*) > 1;
