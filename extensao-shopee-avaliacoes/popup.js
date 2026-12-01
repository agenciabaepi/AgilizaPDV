/* global JSZip, muxjs, chrome */
const $ = (id) => document.getElementById(id)

function status(texto, erro = false) {
  $('status').textContent = texto
  $('status').className = erro ? 'erro' : ''
}

/* ───────────────────────── Shopee ───────────────────────── */

/** shopee.com.br/Nome-i.SHOPID.ITEMID  ou  shopee.com.br/product/SHOPID/ITEMID */
function idsShopee(u) {
  if (!/(^|\.)shopee\.com\.br$/.test(u.hostname)) return null
  let m = u.pathname.match(/-i\.(\d+)\.(\d+)/)
  if (m) return { shopid: m[1], itemid: m[2] }
  m = u.pathname.match(/\/product\/(\d+)\/(\d+)/)
  if (m) return { shopid: m[1], itemid: m[2] }
  return null
}

/**
 * Executa dentro da página da Shopee (world MAIN): o fetch ali passa pelo
 * código de segurança da própria Shopee, que coloca os cabeçalhos que ela exige.
 */
async function buscarShopeeNaPagina(shopid, itemid, soMidia, maximo) {
  const nome = (document.title || '').replace(/\s*\|\s*Shopee.*$/i, '').trim()
  const todas = []
  let erroApi = null
  const limite = 50
  for (let offset = 0; todas.length < maximo && offset < 3000; offset += limite) {
    const params = new URLSearchParams({
      exclude_filter: '1',
      filter: soMidia ? '3' : '0',
      filter_size: '0',
      flag: '1',
      fold_filter: '0',
      itemid,
      limit: String(limite),
      offset: String(offset),
      relevant_reviews: 'false',
      request_source: '2',
      shopid,
      tag_filter: '',
      type: '0',
      variation_filters: '',
    })
    try {
      const resp = await fetch(`/api/v2/item/get_ratings?${params}`, { credentials: 'include' })
      const json = await resp.json()
      if (!resp.ok || (json.error && json.error !== 0)) {
        erroApi = `Shopee respondeu ${resp.status}${json.error ? ` (código ${json.error})` : ''}`
        break
      }
      const lista = (json.data && json.data.ratings) || []
      todas.push(...lista)
      if (lista.length < limite) break
    } catch (e) {
      erroApi = String(e && e.message ? e.message : e)
      break
    }
  }
  // Plano B: o que a própria página já carregou (captura.js).
  const capturadas = window.__agilizaAvaliacoes ? [...window.__agilizaAvaliacoes.values()] : []
  const vistos = new Set(todas.map((r) => String(r.cmtid)))
  for (const r of capturadas) {
    if (String(r.itemid) === String(itemid) && !vistos.has(String(r.cmtid))) todas.push(r)
  }
  return { nome, avaliacoes: todas, erroApi }
}

/**
 * Também roda na página (world MAIN). Para cada autor não anônimo, busca o perfil
 * na Shopee e devolve o nome que aparece nele (em vez do nome de usuário).
 */
async function buscarPerfisShopeeNaPagina(shopids) {
  const perfis = {}
  const fila = [...new Set(shopids.map(String))]
  const trabalhar = async () => {
    while (fila.length) {
      const id = fila.shift()
      try {
        const resp = await fetch(`/api/v4/shop/get_shop_detail?shopid=${encodeURIComponent(id)}`, {
          credentials: 'include',
        })
        const json = await resp.json()
        const d = json && json.data
        if (d) perfis[id] = { nome: (d.name || '').trim(), usuario: ((d.account && d.account.username) || '').trim() }
      } catch {}
    }
  }
  await Promise.all([trabalhar(), trabalhar(), trabalhar()])
  return perfis
}

const pareceAnonimo = (nome) => !nome || nome.includes('*')

/** Prefere o nome do perfil; cai para o nome de usuário só se não houver outro. */
function nomeDoAutor(r, perfis) {
  const candidatos = [
    r.author_name,
    r.author_nickname,
    r.nickname,
    r.author_shopid && perfis[String(r.author_shopid)] && perfis[String(r.author_shopid)].nome,
  ]
  for (const c of candidatos) {
    const nome = typeof c === 'string' ? c.trim() : ''
    if (nome && !pareceAnonimo(nome)) return nome
  }
  return (r.author_username || '').trim() || null
}

/** A Shopee já usou formatos diferentes para vídeo; aceita os conhecidos. */
function urlsVideoShopee(r) {
  const out = []
  for (const v of r.videos || []) if (v && v.url) out.push(v.url)
  for (const v of r.video_info_list || []) {
    const url =
      (v && v.default_format && v.default_format.url) ||
      (v && v.formats && v.formats[0] && v.formats[0].url) ||
      (v && v.url)
    if (url) out.push(url)
  }
  return [...new Set(out)]
}

const imagemShopee = (id) => (/^https?:\/\//.test(id) ? id : `https://down-br.img.susercontent.com/file/${id}`)

function normalizarShopee(r) {
  return {
    id: String(r.cmtid),
    autor: null, // preenchido depois, com o nome do perfil
    autor_usuario: r.author_username || null,
    nota: r.rating_star || 5,
    comentario: (r.comment || '').trim(),
    ts: r.ctime || 0,
    pais: 'BR',
    variacao: (r.product_items || []).map((p) => p.model_name).filter(Boolean).join(', ') || null,
    fontes: [
      ...(r.images || []).filter(Boolean).map((id) => ({ tipo: 'image', url: imagemShopee(id) })),
      ...urlsVideoShopee(r).map((url) => ({ tipo: 'video', url })),
    ],
    bruto: r,
  }
}

const SHOPEE = {
  id: 'shopee',
  nome: 'Shopee',
  ids: idsShopee,
  rotulo: (ids) => `Shopee · produto ${ids.itemid}`,
  arquivo: (ids) => `avaliacoes-shopee-${ids.itemid}.zip`,
  dicaErro:
    'Faça login na Shopee, recarregue a página do produto, role até as avaliações (passe algumas páginas) e tente de novo.',
  async buscar(aba, ids, { soMidia, quantas }) {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: aba.id },
      world: 'MAIN',
      func: buscarShopeeNaPagina,
      args: [ids.shopid, ids.itemid, soMidia, quantas],
    })
    return { nome: result.nome, erroApi: result.erroApi, avaliacoes: (result.avaliacoes || []).map(normalizarShopee) }
  },
  async completar(aba, lista) {
    const shopids = lista
      .filter((a) => a.bruto.author_shopid && !a.bruto.anonymous && !pareceAnonimo(a.autor_usuario))
      .map((a) => a.bruto.author_shopid)
    let perfis = {}
    if (shopids.length) {
      status('Buscando o nome de quem avaliou…')
      try {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: aba.id },
          world: 'MAIN',
          func: buscarPerfisShopeeNaPagina,
          args: [shopids],
        })
        perfis = result || {}
      } catch {}
    }
    for (const a of lista) a.autor = nomeDoAutor(a.bruto, perfis)
    return { perfis }
  },
}

/* ─────────────────────── Mercado Livre ─────────────────────── */

/**
 * www.mercadolivre.com.br/.../p/MLB123          → produto de catálogo
 * www.mercadolivre.com.br/.../up/MLBU123        → produto do vendedor
 * produto.mercadolivre.com.br/MLB-123-nome-_JM  → anúncio
 */
function idsMercadoLivre(u) {
  if (!/(^|\.)mercadolivre\.com\.br$/.test(u.hostname)) return null
  let m = u.pathname.match(/\/p\/(MLB\d+)/i)
  if (m) return { objectId: m[1].toUpperCase(), isItem: false }
  m = u.pathname.match(/\/up\/(MLBU\d+)/i)
  if (m) return { objectId: m[1].toUpperCase(), isItem: true }
  m = u.pathname.match(/\/(MLB)-?(\d{6,})/i)
  if (m) return { objectId: `MLB${m[2]}`, isItem: true }
  const wid = u.searchParams.get('wid')
  if (wid && /^MLB\d+$/i.test(wid)) return { objectId: wid.toUpperCase(), isItem: true }
  return null
}

/** Página de avaliações do Mercado Livre: 20 por vez (mais que isso ele recusa). */
async function buscarMercadoLivre(ids, quantas) {
  const todas = []
  let erroApi = null
  const limite = 20
  for (let offset = 0; todas.length < quantas && offset < 2000; offset += limite) {
    const params = new URLSearchParams({
      objectId: ids.objectId,
      siteId: 'MLB',
      isItem: String(ids.isItem),
      offset: String(offset),
      limit: String(limite),
    })
    try {
      const resp = await fetch(
        `https://www.mercadolivre.com.br/noindex/catalog/reviews/${ids.objectId}/search?${params}`,
        { credentials: 'include' }
      )
      const texto = await resp.text()
      let json = null
      try {
        json = JSON.parse(texto)
      } catch {}
      if (!resp.ok || !json) {
        erroApi = `Mercado Livre respondeu ${resp.status}`
        break
      }
      const lista = json.reviews || []
      todas.push(...lista)
      if (lista.length < limite) break
    } catch (e) {
      erroApi = String(e && e.message ? e.message : e)
      break
    }
  }
  return { avaliacoes: todas, erroApi }
}

function normalizarMercadoLivre(r) {
  const conteudo = (r.comment && r.comment.content) || {}
  const ev = (r.track_show && r.track_show.event_data && r.track_show.event_data.review) || {}
  const criada = ev.created_date ? Date.parse(ev.created_date) : NaN
  const fontes = []
  for (const m of r.media || []) {
    if (m.type === 'video' && m.url) fontes.push({ tipo: 'video', url: m.url, hls: /\.m3u8(\?|$)/.test(m.url) })
    else if (m.type === 'photo') {
      const url = (m.variations && m.variations[0] && m.variations[0].url) || m.url
      if (url) fontes.push({ tipo: 'image', url })
    }
  }
  return {
    id: String(r.id),
    autor: null, // o Mercado Livre não mostra quem avaliou
    autor_usuario: null,
    nota: r.rating || 5,
    comentario: (conteudo.text || '').trim(),
    ts: Number.isNaN(criada) ? 0 : Math.floor(criada / 1000),
    pais: (r.site_id || '').replace(/^ML/, '') || null, // MLB → B (Brasil), MLM → M (México)…
    variacao: r.variant || null,
    fontes,
    bruto: r,
  }
}

const MERCADO_LIVRE = {
  id: 'mercadolivre',
  nome: 'Mercado Livre',
  ids: idsMercadoLivre,
  rotulo: (ids) => `Mercado Livre · ${ids.objectId}`,
  arquivo: (ids) => `avaliacoes-mercadolivre-${ids.objectId}.zip`,
  dicaErro: 'Entre na sua conta do Mercado Livre, recarregue a página do produto e tente de novo.',
  async buscar(aba, ids, { quantas, soBrasil }) {
    // Dentro da aba do produto (com o login e os cookies dela); se não der, direto do popup.
    let r = { avaliacoes: [], erroApi: null }
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: aba.id },
        world: 'MAIN',
        func: buscarMercadoLivre,
        args: [ids, quantas],
      })
      r = result
    } catch (e) {
      r.erroApi = String(e && e.message ? e.message : e)
    }
    if (!r.avaliacoes.length) {
      const doPopup = await buscarMercadoLivre(ids, quantas)
      if (doPopup.avaliacoes.length) r = doPopup
    }
    let avaliacoes = r.avaliacoes.map(normalizarMercadoLivre)
    // O Mercado Livre mistura avaliações de outros países, traduzidas.
    if (soBrasil) avaliacoes = avaliacoes.filter((a) => a.bruto.site_id === 'MLB')
    const nome = (aba.title || '').replace(/\s*\|\s*Mercado Livre.*$/i, '').trim()
    return { nome, erroApi: r.erroApi, avaliacoes }
  },
  async completar() {
    return {}
  },
}

const SITES = [SHOPEE, MERCADO_LIVRE]

function siteDaUrl(url) {
  try {
    const u = new URL(url)
    for (const site of SITES) {
      const ids = site.ids(u)
      if (ids) return { site, ids }
    }
  } catch {}
  return null
}

/* ───────────────────────── Download ───────────────────────── */

function extensao(url, tipoConteudo, padrao) {
  if (tipoConteudo.includes('png')) return 'png'
  if (tipoConteudo.includes('webp')) return 'webp'
  if (tipoConteudo.includes('jpeg') || tipoConteudo.includes('jpg')) return 'jpg'
  if (tipoConteudo.includes('mp4')) return 'mp4'
  const m = url.split('?')[0].match(/\.([a-z0-9]{2,4})$/i)
  return m ? m[1].toLowerCase() : padrao
}

async function baixarArquivo(url) {
  const resp = await fetch(url)
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return { blob: await resp.blob(), tipo: resp.headers.get('content-type') || '' }
}

/**
 * Vídeo em HLS (lista .m3u8 + pedaços .ts): baixa os pedaços e junta num MP4.
 * Usa a qualidade mais alta até ~720p para não estourar o limite de 80 MB da loja.
 */
async function baixarHls(masterUrl) {
  const texto = async (url) => {
    const r = await fetch(url)
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.text()
  }
  let playlistUrl = masterUrl
  let playlist = await texto(masterUrl)
  if (playlist.includes('#EXT-X-STREAM-INF')) {
    const linhas = playlist.split('\n').map((l) => l.trim())
    const variantes = []
    linhas.forEach((l, i) => {
      if (!l.startsWith('#EXT-X-STREAM-INF')) return
      const banda = Number((l.match(/BANDWIDTH=(\d+)/) || [])[1] || 0)
      const uri = linhas.slice(i + 1).find((x) => x && !x.startsWith('#'))
      if (uri) variantes.push({ banda, url: new URL(uri, masterUrl).href })
    })
    if (!variantes.length) throw new Error('vídeo sem qualidades')
    variantes.sort((a, b) => a.banda - b.banda)
    const escolhida = [...variantes].reverse().find((v) => v.banda <= 3_000_000) || variantes[0]
    playlistUrl = escolhida.url
    playlist = await texto(playlistUrl)
  }
  const segmentos = playlist
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => new URL(l, playlistUrl).href)
  if (!segmentos.length) throw new Error('vídeo vazio')

  const transmuxer = new muxjs.mp4.Transmuxer({ remux: true })
  let init = null
  const partes = []
  transmuxer.on('data', (s) => {
    if (!init) init = new Uint8Array(s.initSegment)
    partes.push(new Uint8Array(s.data))
  })
  for (const url of segmentos) {
    const r = await fetch(url)
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    transmuxer.push(new Uint8Array(await r.arrayBuffer()))
    transmuxer.flush()
  }
  if (!init) throw new Error('não deu para converter o vídeo')
  return { blob: new Blob([init, ...partes], { type: 'video/mp4' }), tipo: 'video/mp4' }
}

/** Data mínima (em segundos) para o período escolhido. */
function inicioDoPeriodo(periodo) {
  if (!periodo) return 0
  const agora = new Date()
  let inicio
  if (periodo === 'mes') inicio = new Date(agora.getFullYear(), agora.getMonth(), 1)
  else if (periodo === 'ano') inicio = new Date(agora.getFullYear(), 0, 1)
  else inicio = new Date(agora.getTime() - Number(periodo) * 24 * 60 * 60 * 1000)
  return Math.floor(inicio.getTime() / 1000)
}

/* ───────────────────────── Tela ───────────────────────── */

async function iniciar() {
  const [aba] = await chrome.tabs.query({ active: true, currentWindow: true })
  const achado = aba && siteDaUrl(aba.url || '')
  if (!achado) {
    status('Abra a página de um produto na Shopee ou no Mercado Livre e clique de novo.', true)
    return
  }
  const { site, ids } = achado
  $('produto').textContent = site.rotulo(ids)
  $('linhaBrasil').hidden = site.id !== 'mercadolivre'
  $('baixar').disabled = false

  $('baixar').addEventListener('click', async () => {
    $('baixar').disabled = true
    const soMidia = $('soMidia').checked
    const soBrasil = $('soBrasil').checked
    const notaMin = Number($('notaMin').value)
    const maximo = Math.max(1, Math.min(500, Number($('maximo').value) || 30))
    const desde = inicioDoPeriodo($('periodo').value)
    try {
      status(`Buscando avaliações no ${site.nome}…`)
      // Com período, os sites não ordenam por data: busca mais para achar as do intervalo.
      const quantas = desde ? Math.min(1500, maximo * 10) : maximo * 3
      const result = await site.buscar(aba, ids, { soMidia, soBrasil, quantas })

      let lista = result.avaliacoes.filter((a) => a.nota >= notaMin)
      if (desde) lista = lista.filter((a) => a.ts >= desde)
      if (soMidia) lista = lista.filter((a) => a.fontes.length > 0)
      lista.sort((a, b) => b.ts - a.ts)
      lista = lista.slice(0, maximo)
      // A loja aceita até 6 mídias por avaliação, no máximo 1 vídeo: não baixa o que seria descartado.
      for (const a of lista) {
        const video = a.fontes.find((f) => f.tipo === 'video')
        a.fontes = [...(video ? [video] : []), ...a.fontes.filter((f) => f.tipo === 'image')].slice(0, 6)
      }

      if (lista.length === 0) {
        const dica = result.erroApi ? `\n\n${result.erroApi}. ${site.dicaErro}` : ''
        status(`Nenhuma avaliação encontrada com esses filtros.${dica}`, true)
        return
      }

      const extras = await site.completar(aba, lista)

      const zip = new JSZip()
      const pasta = zip.folder('midias')
      const saida = []
      const total = lista.reduce((n, a) => n + a.fontes.length, 0)
      let feitos = 0
      let falhas = 0
      $('progresso').style.display = 'block'
      $('progresso').max = Math.max(1, total)

      for (const a of lista) {
        const midias = []
        for (const [i, f] of a.fontes.entries()) {
          status(`Baixando mídias ${feitos + 1}/${total}${f.tipo === 'video' ? ' (vídeo, pode demorar)' : ''}…`)
          try {
            const { blob, tipo } = f.hls ? await baixarHls(f.url) : await baixarArquivo(f.url)
            const nomeArq = `${a.id}_${i + 1}.${extensao(f.url, tipo, f.tipo === 'video' ? 'mp4' : 'jpg')}`
            pasta.file(nomeArq, blob)
            midias.push({ tipo: f.tipo, arquivo: `midias/${nomeArq}` })
          } catch {
            falhas++
          }
          feitos++
          $('progresso').value = feitos
        }
        saida.push({
          id: a.id,
          autor: a.autor,
          autor_usuario: a.autor_usuario,
          nota: a.nota,
          comentario: a.comentario,
          data: a.ts ? new Date(a.ts * 1000).toISOString() : null,
          variacao: a.variacao,
          midias,
        })
      }

      zip.file(
        'avaliacoes.json',
        JSON.stringify(
          {
            origem: site.id,
            versao: 1,
            exportado_em: new Date().toISOString(),
            produto: { nome: result.nome, url: aba.url, ...ids },
            avaliacoes: saida,
          },
          null,
          2
        )
      )
      // Respostas originais do site, para conferir campos se algo vier estranho.
      zip.file('bruto.json', JSON.stringify({ avaliacoes: lista.map((a) => a.bruto), ...extras }, null, 2))

      status('Gerando o .zip…')
      const blob = await zip.generateAsync({ type: 'blob' })
      const url = URL.createObjectURL(blob)
      await chrome.downloads.download({ url, filename: site.arquivo(ids), saveAs: false })
      status(
        `Pronto: ${saida.length} avaliações, ${feitos - falhas} mídias${falhas ? ` (${falhas} falharam)` : ''}.\n` +
          'No painel, abra o produto › Avaliações › "Importar avaliações" e escolha esse .zip.'
      )
    } catch (e) {
      status(`Erro: ${e && e.message ? e.message : e}`, true)
    } finally {
      $('baixar').disabled = false
    }
  })
}

/* ─────────────────────── Versão nova ─────────────────────── */

const URL_VERSAO = 'https://agilizapdv.app/extensao-shopee/versao.json'

/** 1.10.0 > 1.9.3 */
function versaoMaior(a, b) {
  const pa = String(a).split('.').map(Number)
  const pb = String(b).split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d > 0
  }
  return false
}

async function verificarAtualizacao() {
  const atual = chrome.runtime.getManifest().version
  $('versaoAtual').textContent = `versão ${atual}`
  try {
    const resp = await fetch(URL_VERSAO, { cache: 'no-store' })
    if (!resp.ok) return
    const info = await resp.json()
    if (!info || !info.versao || !versaoMaior(info.versao, atual)) return
    $('novaVersao').textContent = info.versao
    $('novidades').textContent = info.novidades || ''
    $('baixarVersao').addEventListener('click', (e) => {
      e.preventDefault()
      const url = new URL(info.url || 'agiliza-avaliacoes-shopee.zip', URL_VERSAO).href
      chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` })
      chrome.downloads.download({ url })
    })
    $('atualizacao').hidden = false
  } catch {}
}

verificarAtualizacao()
iniciar()
