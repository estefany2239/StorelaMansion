// Prueba rápida del generador de contraseñas temporales. Sin red, sin base
// de datos y sin .env. No imprime ninguna contraseña generada.
//
// Uso (desde la carpeta backend):
//   node scripts/probarContrasenaTemporal.js

import {
  ESPECIALES,
  LONGITUD_TEMPORAL,
  MAYUSCULAS,
  MINUSCULAS,
  NUMEROS,
  generarContrasenaTemporal,
} from '../src/services/contrasenaTemporal.js'

const CANTIDAD = 5000
const EXCLUIDOS = /[Il1O0o"'&<>/\\\s]/
const PERMITIDO = new RegExp(
  `^[${[MAYUSCULAS, MINUSCULAS, NUMEROS, ESPECIALES]
    .join('')
    .replace(/[-\\\]^]/g, '\\$&')}]+$`
)
const REGLA_SISTEMA_MINIMO = 8 // backend/src/routes/auth.js y formularios

const contiene = (clave, conjunto) => [...clave].some((c) => conjunto.includes(c))

const fallos = {
  longitud: 0,
  mayuscula: 0,
  minuscula: 0,
  numero: 0,
  especial: 0,
  excluidos: 0,
  fueraDelConjunto: 0,
  reglaSistema: 0,
}
const vistas = new Set()

for (let i = 0; i < CANTIDAD; i += 1) {
  const clave = generarContrasenaTemporal()
  if (clave.length !== LONGITUD_TEMPORAL) fallos.longitud += 1
  if (!contiene(clave, MAYUSCULAS)) fallos.mayuscula += 1
  if (!contiene(clave, MINUSCULAS)) fallos.minuscula += 1
  if (!contiene(clave, NUMEROS)) fallos.numero += 1
  if (!contiene(clave, ESPECIALES)) fallos.especial += 1
  if (EXCLUIDOS.test(clave)) fallos.excluidos += 1
  if (!PERMITIDO.test(clave)) fallos.fueraDelConjunto += 1
  if (clave.length < REGLA_SISTEMA_MINIMO) fallos.reglaSistema += 1
  vistas.add(clave)
}

const repetidas = CANTIDAD - vistas.size
const totalFallos = Object.values(fallos).reduce((a, b) => a + b, 0) + repetidas

console.log(`Contraseñas generadas: ${CANTIDAD} (longitud ${LONGITUD_TEMPORAL})`)
for (const [regla, cantidad] of Object.entries(fallos)) {
  console.log(`  ${cantidad === 0 ? 'OK ' : 'MAL'} ${regla}: ${cantidad} fallos`)
}
console.log(`  ${repetidas === 0 ? 'OK ' : 'MAL'} repetidas: ${repetidas}`)
console.log(totalFallos === 0 ? 'RESULTADO: todo correcto' : 'RESULTADO: hay fallos')

process.exitCode = totalFallos === 0 ? 0 : 1
