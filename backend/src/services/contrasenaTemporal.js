// Generador ÚNICO de contraseñas temporales (invitaciones de usuarios del
// panel, clientes invitados y reenvíos). Sin dependencias de .env ni de la
// base: se puede probar de forma aislada (scripts/probarContrasenaTemporal.js).
//
// - Aleatoriedad criptográfica: crypto.randomInt (nunca Math.random).
// - 12 caracteres con al menos 1 mayúscula, 1 minúscula, 1 número y 1
//   especial; el resto sale del conjunto completo y luego se mezcla con
//   Fisher-Yates (también con crypto.randomInt).
// - Sin caracteres ambiguos (I, l, 1, O, 0, o) para leerla y copiarla del
//   correo sin errores.
// - Especiales seguros para HTML, URLs y copiar/pegar: ! @ # $ % * ? - _
//   (sin comillas, &, <, >, /, \ ni espacios).
// - Cumple la regla del sistema (mínimo 8 caracteres) con holgura.
//
// La clave generada nunca se registra en logs: solo viaja en el correo y en
// la base se guarda su hash (bcrypt, ver invitaciones.js).

import { randomInt } from 'node:crypto'

export const MAYUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
export const MINUSCULAS = 'abcdefghijkmnpqrstuvwxyz'
export const NUMEROS = '23456789'
export const ESPECIALES = '!@#$%*?-_'

const CONJUNTOS = [MAYUSCULAS, MINUSCULAS, NUMEROS, ESPECIALES]
const TODOS = CONJUNTOS.join('')

export const LONGITUD_TEMPORAL = 12

const caracterDe = (conjunto) => conjunto[randomInt(conjunto.length)]

export const generarContrasenaTemporal = (longitud = LONGITUD_TEMPORAL) => {
  const total = Math.max(longitud, CONJUNTOS.length)

  // Uno de cada categoría garantizado y el resto del conjunto completo.
  const caracteres = CONJUNTOS.map(caracterDe)
  while (caracteres.length < total) {
    caracteres.push(caracterDe(TODOS))
  }

  // Fisher-Yates: las posiciones de los obligatorios no son predecibles.
  for (let i = caracteres.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1)
    ;[caracteres[i], caracteres[j]] = [caracteres[j], caracteres[i]]
  }

  return caracteres.join('')
}
