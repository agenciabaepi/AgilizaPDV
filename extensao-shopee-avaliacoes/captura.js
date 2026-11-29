// Roda dentro da página da Shopee (world MAIN), antes dos scripts dela.
// Guarda as respostas de avaliações que a própria página busca, para servir de
// plano B quando a chamada direta da extensão for recusada pela Shopee.
;(() => {
  if (window.__agilizaAvaliacoes) return
  const guardadas = new Map()
  window.__agilizaAvaliacoes = guardadas

  const ehAvaliacoes = (url) => typeof url === 'string' && url.includes('get_ratings')

  const guardar = (json) => {
    const lista = json && json.data && Array.isArray(json.data.ratings) ? json.data.ratings : []
    for (const r of lista) {
      if (r && r.cmtid != null) guardadas.set(String(r.cmtid), r)
    }
  }

  const fetchOriginal = window.fetch
  window.fetch = async function (...args) {
    const resp = await fetchOriginal.apply(this, args)
    try {
      const url = typeof args[0] === 'string' ? args[0] : args[0] && args[0].url
      if (ehAvaliacoes(url)) resp.clone().json().then(guardar).catch(() => {})
    } catch {}
    return resp
  }

  const openOriginal = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    if (ehAvaliacoes(String(url))) {
      this.addEventListener('load', () => {
        try {
          guardar(typeof this.response === 'string' ? JSON.parse(this.response) : this.response)
        } catch {}
      })
    }
    return openOriginal.call(this, method, url, ...rest)
  }
})()
