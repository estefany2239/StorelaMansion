// MI VESTIDOR — worker de la revalidación geométrica (I3).
// Carga las reglas del frontend con import() dinámico y evalúa los anclajes
// fuera del hilo principal. Cualquier fallo (frontend/ ausente, importación
// rota, excepción en las reglas) se devuelve como { ok: false } y el
// servidor responde 503 sin escribir nada (cierre seguro).

import { parentPort, workerData } from 'node:worker_threads'
import { cargarReglas, evaluarAnclajes } from './revalidacionPrenda.js'

try {
  const reglas = await cargarReglas(new URL(workerData.raiz))
  const inicio = performance.now()
  const resultado = evaluarAnclajes(reglas, workerData.anclajes, {
    tipoPrenda: workerData.tipoPrenda,
    versionPreparacion: workerData.versionPreparacion,
  })
  resultado.ms = Math.round(performance.now() - inicio)
  parentPort.postMessage({ ok: true, resultado })
} catch (error) {
  parentPort.postMessage({ ok: false, error: `${error?.code ?? ''} ${error?.message ?? error}`.trim() })
}
