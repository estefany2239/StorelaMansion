import { pool } from '../config/db.js'

// ============================================================
// ROL ADMINISTRADOR = ACCESO TOTAL
//
// El rol Administrador debe tener SIEMPRE todos los permisos del
// catálogo (`permiso`). requierePrivilegio no hace bypass por nombre
// de rol, así que la garantía se mantiene en los datos:
//   - al arrancar el backend se le asignan los permisos que le falten;
//   - rolesAdmin.js impide editarlo, desactivarlo o eliminarlo.
// ============================================================

export const ROL_ADMINISTRADOR = 'Administrador'

export const MENSAJE_ADMIN_ACCESO_TOTAL = 'El rol Administrador siempre tiene acceso total'

export const esRolAdministrador = (rol) =>
  Boolean(rol && String(rol.nombre || '').trim() === ROL_ADMINISTRADOR)

// Inserta en rol_permiso las combinaciones (Administrador, permiso) que
// falten. Idempotente: NOT EXISTS evita duplicados aunque la tabla no
// tenga clave única. Devuelve cuántas filas agregó.
export async function sincronizarPermisosAdministrador(db = pool) {
  const { rowCount } = await db.query(
    `INSERT INTO rol_permiso (id_rol, id_permiso)
     SELECT r.id_rol, p.id_permiso
       FROM rol r
       CROSS JOIN permiso p
      WHERE r.nombre = $1
        AND NOT EXISTS (
          SELECT 1 FROM rol_permiso rp
           WHERE rp.id_rol = r.id_rol AND rp.id_permiso = p.id_permiso
        )`,
    [ROL_ADMINISTRADOR]
  )
  return rowCount
}
