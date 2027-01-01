import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { Input } from '../ui'
import { fetchLojaOnlineCategorias, fetchLojaOnlineColecoes, fetchLojaOnlineProdutos } from '../../lib/loja-online-api'
import { formatCurrency } from '../../lib/loja-online'

type Destino = 'nenhum' | 'produto' | 'categoria' | 'colecao' | 'pagina' | 'url'
type Opcao = { id: string; nome: string; imagem?: string | null; detalhe?: string }
export type BannerDestinos = { produtos: Opcao[]; categorias: Opcao[]; colecoes: Opcao[]; carregando: boolean }

const PAGINAS: Opcao[] = [
  { id: 'carrinho', nome: 'Carrinho' },
  { id: 'cadastro', nome: 'Criar conta' },
  { id: 'parceiros', nome: 'Parceiros' },
  { id: 'legal/trocas', nome: 'Trocas e devoluções' },
]

const vazio: BannerDestinos = { produtos: [], categorias: [], colecoes: [], carregando: true }

/** Produtos, categorias e coleções da loja, para escolher o destino do clique. */
export function useBannerDestinos(empresaId: string | null): BannerDestinos {
  const [destinos, setDestinos] = useState(vazio)
  useEffect(() => {
    if (!empresaId) return
    let cancelado = false
    setDestinos(vazio)
    void Promise.allSettled([
      fetchLojaOnlineProdutos(empresaId, false),
      fetchLojaOnlineCategorias(empresaId),
      fetchLojaOnlineColecoes(empresaId),
    ]).then(([p, c, k]) => {
      if (cancelado) return
      const lista = <T,>(r: PromiseSettledResult<T[]>) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : [])
      setDestinos({
        produtos: lista(p).map((x) => ({ id: x.id, nome: x.nome, imagem: x.imagem, detalhe: formatCurrency(x.preco) })),
        categorias: lista(c).map((x) => ({ id: x.id, nome: x.nome })),
        colecoes: lista(k).map((x) => ({ id: x.slug || x.id, nome: x.nome })),
        carregando: false,
      })
    })
    return () => {
      cancelado = true
    }
  }, [empresaId])
  return destinos
}

/** Lê o link salvo, inclusive os endereços completos colados antes de existir este campo. */
export function lerDestino(link: string | null | undefined): { tipo: Destino; id: string } {
  const texto = link?.trim() ?? ''
  if (!texto) return { tipo: 'nenhum', id: '' }
  const caminho = texto.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/?(#\/loja\/[^/?]+)?\/?/, '')
  const produto = caminho.match(/^produto\/([0-9a-f-]{36})\/?$/i)?.[1]
  if (produto) return { tipo: 'produto', id: produto }
  if (/^https?:/i.test(texto)) return { tipo: 'url', id: texto }
  const categoria = caminho.match(/^\?categoria=([^&]+)$/)?.[1]
  if (categoria) return { tipo: 'categoria', id: decodeURIComponent(categoria) }
  const colecao = caminho.match(/^colecao\/([^/?]+)$/)?.[1]
  if (colecao) return { tipo: 'colecao', id: decodeURIComponent(colecao) }
  if (PAGINAS.some((p) => p.id === caminho)) return { tipo: 'pagina', id: caminho }
  return { tipo: 'url', id: texto }
}

const montar: Record<'produto' | 'categoria' | 'colecao' | 'pagina', (id: string) => string> = {
  produto: (id) => `produto/${id}`,
  categoria: (id) => `?categoria=${encodeURIComponent(id)}`,
  colecao: (id) => `colecao/${encodeURIComponent(id)}`,
  pagina: (id) => id,
}

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function BannerLinkCampo({
  id,
  link,
  destinos,
  onChange,
}: {
  id: string
  link: string | null | undefined
  destinos: BannerDestinos
  onChange: (link: string | null) => void
}) {
  const lido = lerDestino(link)
  const [tipoEscolhido, setTipoEscolhido] = useState<Destino | null>(null)
  const [busca, setBusca] = useState('')
  const tipo = tipoEscolhido ?? lido.tipo
  const atual = tipo === lido.tipo ? lido.id : ''

  const achados = useMemo(() => {
    const q = semAcento(busca.trim())
    return destinos.produtos.filter((p) => !q || semAcento(p.nome).includes(q)).slice(0, 6)
  }, [destinos.produtos, busca])

  const trocarTipo = (novo: Destino) => {
    setTipoEscolhido(novo)
    setBusca('')
    if (novo !== lido.tipo) onChange(null)
  }

  const produto = tipo === 'produto' && atual ? destinos.produtos.find((p) => p.id === atual) : undefined
  const lista = tipo === 'categoria' ? destinos.categorias : tipo === 'colecao' ? destinos.colecoes : PAGINAS

  return (
    <div className="bn-link">
      <div className="bn-campo">
        <label className="input-label" htmlFor={`${id}-destino`}>Ao clicar, abrir</label>
        <select id={`${id}-destino`} className="input-el" value={tipo} onChange={(e) => trocarTipo(e.target.value as Destino)}>
          <option value="nenhum">Nada</option>
          <option value="produto">Um produto</option>
          <option value="categoria">Uma categoria</option>
          <option value="colecao">Uma coleção</option>
          <option value="pagina">Uma página da loja</option>
          <option value="url">Outro endereço</option>
        </select>
      </div>

      {tipo === 'produto' ? (
        atual ? (
          <div className="bn-campo">
            <span className="input-label">Produto</span>
            <div className="bn-produto">
              {produto?.imagem ? <img src={produto.imagem} alt="" /> : null}
              <span>
                {produto?.nome ?? (destinos.carregando ? 'Carregando…' : 'Produto não está mais na loja')}
                {produto?.detalhe ? <small>{produto.detalhe}</small> : null}
              </span>
              <button type="button" className="bn-icone" onClick={() => { setTipoEscolhido('produto'); onChange(null) }} aria-label="Trocar produto">
                <X size={16} />
              </button>
            </div>
          </div>
        ) : (
          <div className="bn-campo">
            <Input label="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do produto" />
            <div className="bn-achados">
              {achados.map((p) => (
                <button key={p.id} type="button" onClick={() => onChange(montar.produto(p.id))}>
                  {p.imagem ? <img src={p.imagem} alt="" loading="lazy" /> : <i />}
                  <span>{p.nome}</span>
                  <small>{p.detalhe}</small>
                </button>
              ))}
              {achados.length === 0 ? <p>{destinos.carregando ? 'Carregando produtos…' : 'Nenhum produto encontrado.'}</p> : null}
            </div>
          </div>
        )
      ) : null}

      {tipo === 'categoria' || tipo === 'colecao' || tipo === 'pagina' ? (
        <div className="bn-campo">
          <label className="input-label" htmlFor={`${id}-alvo`}>
            {tipo === 'categoria' ? 'Categoria' : tipo === 'colecao' ? 'Coleção' : 'Página'}
          </label>
          <select id={`${id}-alvo`} className="input-el" value={atual} onChange={(e) => onChange(e.target.value ? montar[tipo](e.target.value) : null)}>
            <option value="">{lista.length ? 'Escolha…' : destinos.carregando ? 'Carregando…' : 'Nada cadastrado ainda'}</option>
            {atual && !lista.some((o) => o.id === atual) ? <option value={atual}>Não encontrada na loja</option> : null}
            {lista.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </div>
      ) : null}

      {tipo === 'url' ? (
        <Input
          label="Endereço"
          value={link ?? ''}
          onChange={(e) => { setTipoEscolhido('url'); onChange(e.target.value) }}
          onBlur={() => {
            const t = link?.trim() ?? ''
            if (/^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(t)) onChange(`https://${t}`)
          }}
          placeholder="https://…"
          hint="Endereços de outros sites abrem em outra aba."
        />
      ) : null}
    </div>
  )
}
