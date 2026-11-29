export function leerParametrosPaginacion(req, { limitePorDefecto = 6, limiteMaximo = 50 } = {}) {
  const leerPositivo = (valor, respaldo) => {
    const numero = Number(valor)
    return Number.isSafeInteger(numero) && numero > 0 ? numero : respaldo
  }
  const pagina = leerPositivo(req?.query?.pagina, 1)
  const limiteSolicitado = leerPositivo(req?.query?.limite ?? req?.query?.porPagina, limitePorDefecto)
  const limite = Math.min(limiteSolicitado, limiteMaximo)
  return { pagina, limite, offset: (pagina - 1) * limite }
}

export function armarRespuestaPaginada(datos, total, pagina, limite) {
  const totalSeguro = Math.max(0, Number(total) || 0)
  const limiteSeguro = Math.max(1, Number(limite) || 1)
  const paginaSegura = Math.max(1, Number(pagina) || 1)
  return {
    datos: Array.isArray(datos) ? datos : [],
    paginacion: {
      pagina: paginaSegura,
      limite: limiteSeguro,
      total: totalSeguro,
      totalPaginas: Math.max(1, Math.ceil(totalSeguro / limiteSeguro)),
    },
  }
}
