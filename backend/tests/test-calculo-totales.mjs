// Prueba rápida de services/calculoTotales.js (sin red ni base de datos).
// Ejecutar: node tests/test-calculo-totales.mjs   (desde backend/)
//
// También compara la copia del frontend (frontend/src/shared/utils/totales.js)
// con la del backend para que el desglose en pantalla coincida con el servidor.

import {
  calcularTotales,
  sumarLineas,
  normalizarPorcentajeIva,
  IVA_PORCENTAJE_POR_DEFECTO,
} from '../src/services/calculoTotales.js'
import * as frontend from '../../frontend/src/shared/utils/totales.js'

let fallos = 0
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`${condicion ? 'OK   ' : 'FALLO'} - ${nombre}${detalle ? ' :: ' + detalle : ''}`)
  if (!condicion) fallos += 1
}
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// 1) Ejemplo de la regla: 185.000 + envío 8.000 al 19 %.
const ejemplo = calcularTotales({ subtotal: 185000, costoEnvio: 8000, ivaPorcentaje: 19 })
comprobar('185.000 -> IVA 35.150', ejemplo.valorIva === 35150, JSON.stringify(ejemplo))
comprobar('185.000 + 8.000 -> total 228.150', ejemplo.total === 228150)
comprobar('el envío no lleva IVA', ejemplo.costoEnvio === 8000 && ejemplo.subtotal === 185000)

// 2) Subtotal 0.
const cero = calcularTotales({ subtotal: 0, costoEnvio: 8000, ivaPorcentaje: 19 })
comprobar('subtotal 0 -> IVA 0, total = envío', cero.valorIva === 0 && cero.total === 8000, JSON.stringify(cero))

// 3) Porcentaje 0.
const sinIva = calcularTotales({ subtotal: 185000, costoEnvio: 8000, ivaPorcentaje: 0 })
comprobar('porcentaje 0 -> IVA 0, total 193.000', sinIva.valorIva === 0 && sinIva.total === 193000 && sinIva.ivaPorcentaje === 0)

// 4) Redondeo: 100.001 x 19 % = 19.000,19 -> 19.000.
const redondeo = calcularTotales({ subtotal: 100001, costoEnvio: 0, ivaPorcentaje: 19 })
comprobar('100.001 al 19 % -> IVA 19.000', redondeo.valorIva === 19000, JSON.stringify(redondeo))
comprobar('100.001 al 19 % -> total 119.001', redondeo.total === 119001)
// Mitad hacia arriba: 50 x 19 % = 9,5 -> 10; 150.050 x 19 % = 28.509,5 -> 28.510.
comprobar('redondeo mitad hacia arriba (9,5 -> 10)', calcularTotales({ subtotal: 50, ivaPorcentaje: 19 }).valorIva === 10)
comprobar('redondeo mitad hacia arriba (28.509,5 -> 28.510)', calcularTotales({ subtotal: 150050, ivaPorcentaje: 19 }).valorIva === 28510)
// Sin errores de flotante: 0,1 + 0,2.
comprobar('sin errores de flotante', calcularTotales({ subtotal: 0.1, costoEnvio: 0.2, ivaPorcentaje: 0 }).total === 0.3)

// 5) Envío null (transportadora pendiente): no suma, total parcial = productos + IVA.
const pendiente = calcularTotales({ subtotal: 185000, costoEnvio: null, ivaPorcentaje: 19 })
comprobar('envío null -> pendiente', pendiente.envioPendiente === true && pendiente.costoEnvio === null)
comprobar('envío null -> total 220.150', pendiente.total === 220150, JSON.stringify(pendiente))

// 6) IVA ya guardado (pedidos antiguos con iva 0): se respeta, no se recalcula.
const antiguo = calcularTotales({ subtotal: 185000, costoEnvio: 8000, valorIva: 0, ivaPorcentaje: 19 })
comprobar('pedido antiguo (valorIva 0) -> total sin IVA', antiguo.valorIva === 0 && antiguo.total === 193000)

// 7) Porcentaje por defecto y valores inválidos.
comprobar('por defecto 19', IVA_PORCENTAJE_POR_DEFECTO === 19 && calcularTotales({ subtotal: 100 }).valorIva === 19)
comprobar('porcentaje inválido -> 19', normalizarPorcentajeIva('abc') === 19 && normalizarPorcentajeIva(150) === 19 && normalizarPorcentajeIva(null) === 19)
comprobar('porcentaje decimal', calcularTotales({ subtotal: 100000, ivaPorcentaje: 19.5 }).valorIva === 19500)

// 8) Suma de líneas en enteros.
comprobar('sumarLineas', sumarLineas([{ precio: 92500, cantidad: 2 }, { precio: 0.1, cantidad: 3 }]) === 185000.3)

// 9) La copia del frontend da exactamente lo mismo.
const casos = [
  { subtotal: 185000, costoEnvio: 8000, ivaPorcentaje: 19 },
  { subtotal: 0, costoEnvio: 8000, ivaPorcentaje: 19 },
  { subtotal: 185000, costoEnvio: 8000, ivaPorcentaje: 0 },
  { subtotal: 100001, costoEnvio: 0, ivaPorcentaje: 19 },
  { subtotal: 185000, costoEnvio: null, ivaPorcentaje: 19 },
  { subtotal: 185000, costoEnvio: 8000, valorIva: 0 },
  { subtotal: 99999.99, costoEnvio: 12000, ivaPorcentaje: 19.5 },
  { subtotal: 50, ivaPorcentaje: 19 },
  { subtotal: 'x', costoEnvio: undefined, ivaPorcentaje: 'y' },
]
for (let i = 0; i < 500; i += 1) {
  casos.push({
    subtotal: Math.floor(Math.random() * 5000000) + (i % 3 === 0 ? 0.5 : 0),
    costoEnvio: i % 4 === 0 ? null : Math.floor(Math.random() * 20000),
    ivaPorcentaje: [0, 5, 19, 19.5, 100][i % 5],
  })
}
const distintos = casos.filter((caso) => !igual(calcularTotales(caso), frontend.calcularTotales(caso)))
comprobar('frontend = backend en ' + casos.length + ' casos', distintos.length === 0, distintos.length ? JSON.stringify(distintos[0]) : '')
comprobar('sumarLineas frontend = backend', frontend.sumarLineas([{ precio: 92500, cantidad: 2 }]) === sumarLineas([{ precio: 92500, cantidad: 2 }]))

console.log(fallos === 0 ? '\nTodas las pruebas pasaron.' : `\n${fallos} prueba(s) fallaron.`)
process.exit(fallos === 0 ? 0 : 1)
