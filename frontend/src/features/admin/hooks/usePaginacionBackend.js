import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export default function usePaginacionBackend(cargar, filtrosIniciales = {}, opciones = {}) {
  const { limite = 6, busquedaInicial = '', debounceMs = 400 } = opciones
  const [pagina, setPagina] = useState(1)
  const [filtros, setFiltrosState] = useState(filtrosIniciales)
  const [busqueda, setBusquedaState] = useState(busquedaInicial)
  const [datos, setDatos] = useState([])
  const [paginacion, setPaginacion] = useState({ pagina: 1, limite, total: 0, totalPaginas: 1 })
  const [resumen, setResumen] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState(null)
  const [busquedaAplicada, setBusquedaAplicada] = useState(busquedaInicial)
  const secuencia = useRef(0)

  useEffect(() => {
    const temporizador = setTimeout(() => {
      setBusquedaAplicada(busqueda)
      setPagina(1)
    }, debounceMs)
    return () => clearTimeout(temporizador)
  }, [busqueda, debounceMs])

  const filtrosClave = useMemo(() => JSON.stringify(filtros), [filtros])
  useEffect(() => { setPagina(1) }, [filtrosClave])

  const actualizar = useCallback((nuevos) => {
    setFiltrosState((actuales) => ({ ...actuales, ...(typeof nuevos === 'function' ? nuevos(actuales) : nuevos) }))
    setPagina(1)
  }, [])
  const cambiarBusqueda = useCallback((valor) => setBusquedaState(valor), [])

  const recargar = useCallback(async () => {
    const id = ++secuencia.current
    setCargando(true)
    setError(null)
    try {
      const respuesta = await cargar({ ...filtros, busqueda: busquedaAplicada, pagina, limite })
      if (id !== secuencia.current) return
      const filas = Array.isArray(respuesta) ? respuesta : (respuesta?.datos ?? respuesta?.data ?? [])
      const pag = respuesta?.paginacion ?? { pagina, limite, total: filas.length, totalPaginas: 1 }
      if (filas.length === 0 && pagina > 1) {
        setPagina(pagina - 1)
        return
      }
      setDatos(filas)
      setPaginacion({ pagina: pag.pagina ?? pagina, limite: pag.limite ?? limite, total: pag.total ?? filas.length, totalPaginas: pag.totalPaginas ?? pag.paginas ?? 1 })
      setResumen(respuesta?.resumen ?? null)
    } catch (e) {
      if (id === secuencia.current) setError(e)
    } finally {
      if (id === secuencia.current) setCargando(false)
    }
  }, [cargar, filtrosClave, busquedaAplicada, pagina, limite])

  useEffect(() => { recargar() }, [recargar])
  return { pagina, setPagina, filtros, setFiltros: actualizar, busqueda, setBusqueda: cambiarBusqueda, datos, paginacion, resumen, cargando, error, recargar }
}
