import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ChevronDown, Package, PackageCheck, PackageMinus, XCircle } from 'lucide-react'
import { Layout } from '../components/Layout'
import { Alert, PageTitle } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useSyncDataRefresh } from '../hooks/useSyncDataRefresh'
import {
  agruparPorCategoria,
  carregarEstoqueBaixo,
  piorSituacao,
  SITUACOES,
  type ProdutoBaixo,
  type Situacao,
} from '../lib/estoque-baixo-pagina'
import type { Categoria } from '../vite-env'
import './EstoqueBaixo.css'

const VARIACOES_VISIVEIS = 6
const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const rotuloSituacao = (s: Situacao) => SITUACOES.find((x) => x.id === s)!.rotulo

function LinhaProduto({ p, categoria }: { p: ProdutoBaixo; categoria: string }) {
  const [aberto, setAberto] = useState(false)
  const [semImagem, setSemImagem] = useState(false)
  const pior = piorSituacao(p.itens)
  const simples = p.totalVariacoes === 0
  const item = p.itens[0]
  const visiveis = aberto ? p.itens : p.itens.slice(0, VARIACOES_VISIVEIS)

  return (
    <tr className={`eb-linha eb-linha--${pior}`}>
      <td>
        <Link to={`/produtos/${p.id}`} className="eb-produto">
          {p.imagem && !semImagem ? (
            <img className="eb-produto__foto" src={p.imagem} alt="" loading="lazy" onError={() => setSemImagem(true)} />
          ) : (
            <span className="eb-produto__foto eb-produto__foto--vazia" aria-hidden><Package size={16} /></span>
          )}
          <span className="eb-produto__texto">
            <strong>{p.nome}</strong>
            <span>{p.codigo != null ? `#${p.codigo}` : ''}{!simples && ` ${p.codigo != null ? '· ' : ''}${p.itens.length} de ${p.totalVariacoes} variações`}</span>
          </span>
        </Link>
      </td>
      <td className="eb-categoria">{categoria || '—'}</td>
      <td>
        {simples ? (
          <span className="eb-saldo"><b>{qtd(item.saldo)}</b> {p.unidade} <small>mínimo {qtd(item.minimo)}</small></span>
        ) : (
          <div className="eb-variacoes">
            {visiveis.map((i) => (
              <span key={i.id} className={`eb-variacao eb-variacao--${i.situacao}`} title={`${rotuloSituacao(i.situacao)}: ${qtd(i.saldo)} de ${qtd(i.minimo)}`}>
                {i.rotulo}
                <b>{qtd(i.saldo)}</b>
              </span>
            ))}
            {p.itens.length > VARIACOES_VISIVEIS && (
              <button type="button" className="eb-variacoes__mais" onClick={() => setAberto((v) => !v)}>
                {aberto ? 'Mostrar menos' : `+${p.itens.length - VARIACOES_VISIVEIS}`}
              </button>
            )}
          </div>
        )}
      </td>
      <td><span className={`eb-selo eb-selo--${pior}`}>{rotuloSituacao(pior)}</span></td>
    </tr>
  )
}

export function EstoqueBaixo() {
  const { session } = useAuth()
  const empresaId = session?.empresa_id ?? ''
  const syncRefreshKey = useSyncDataRefresh()
  const [produtos, setProdutos] = useState<ProdutoBaixo[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [situacao, setSituacao] = useState<Situacao | null>(null)
  const [grupoId, setGrupoId] = useState<string | null>(null)
  const [fechados, setFechados] = useState<Set<string>>(new Set())

  const carregar = useCallback(async () => {
    if (!empresaId) return
    try {
      const [lista, cats] = await Promise.all([
        carregarEstoqueBaixo(empresaId),
        window.electronAPI.categorias.list(empresaId),
      ])
      setProdutos(lista)
      setCategorias(cats)
      setErro('')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o estoque.')
    } finally {
      setCarregando(false)
    }
  }, [empresaId])

  useEffect(() => {
    void carregar()
  }, [carregar, syncRefreshKey])

  // A busca vale para os números do topo; a situação e o grupo filtram a lista.
  const encontrados = useMemo(() => {
    const termo = normalizar(busca.trim())
    if (!termo) return produtos
    return produtos.filter((p) =>
      normalizar(`${p.nome} ${p.codigo ?? ''} ${p.itens.map((i) => i.rotulo).join(' ')}`).includes(termo)
    )
  }, [produtos, busca])

  const contagem = (s: Situacao) => encontrados.filter((p) => piorSituacao(p.itens) === s).length
  const daSituacao = situacao ? encontrados.filter((p) => piorSituacao(p.itens) === situacao) : encontrados
  const grupos = useMemo(() => agruparPorCategoria(daSituacao, categorias), [daSituacao, categorias])
  const grupoAtivo = grupos.some((g) => g.id === grupoId) ? grupoId : null
  const visiveis = grupoAtivo === null ? grupos : grupos.filter((g) => g.id === grupoAtivo)

  const alternar = (id: string) =>
    setFechados((atual) => {
      const novo = new Set(atual)
      if (!novo.delete(id)) novo.add(id)
      return novo
    })

  return (
    <Layout>
      <PageTitle title="Estoque baixo" subtitle="O que precisa de reposição, organizado por categoria" />
      {erro && <Alert variant="error">{erro}</Alert>}

      <div className="produtos-cards-resumo" role="group" aria-label="Filtrar por situação">
        <button type="button" aria-pressed={situacao === null} className="produtos-card-resumo eb-resumo__item" onClick={() => setSituacao(null)}>
          <span className="produtos-card-resumo__icon eb-icone eb-icone--todos"><PackageMinus size={22} strokeWidth={1.8} /></span>
          <span className="produtos-card-resumo__content">
            <span className="produtos-card-resumo__label">Para repor</span>
            <span className="produtos-card-resumo__value">{carregando ? '—' : encontrados.length}</span>
          </span>
        </button>
        {SITUACOES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={situacao === s.id}
            className={`produtos-card-resumo eb-resumo__item eb-resumo__item--${s.id}`}
            onClick={() => setSituacao(situacao === s.id ? null : s.id)}
          >
            <span className={`produtos-card-resumo__icon eb-icone eb-icone--${s.id}`}>
              {s.id === 'zerado' ? <XCircle size={22} strokeWidth={1.8} /> : <AlertTriangle size={22} strokeWidth={1.8} />}
            </span>
            <span className="produtos-card-resumo__content">
              <span className="produtos-card-resumo__label">{s.rotulo}</span>
              <span className="produtos-card-resumo__value">{carregando ? '—' : contagem(s.id)}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="eb-filtros">
        <input
          className="input-el eb-busca"
          type="search"
          placeholder="Buscar produto, código ou variação"
          value={busca}
          onChange={(e) => setBusca(e.currentTarget.value)}
        />
        {grupos.length > 1 && (
          <div className="eb-chips" role="group" aria-label="Filtrar por grupo">
            <button type="button" className="eb-chip" aria-pressed={grupoAtivo === null} onClick={() => setGrupoId(null)}>
              Todos os grupos
            </button>
            {grupos.map((g) => (
              <button
                key={g.id}
                type="button"
                className="eb-chip"
                aria-pressed={grupoAtivo === g.id}
                onClick={() => setGrupoId(grupoAtivo === g.id ? null : g.id)}
              >
                {g.nome} <b>{g.produtos}</b>
              </button>
            ))}
          </div>
        )}
      </div>

      {carregando ? (
        <p className="eb-vazio">Carregando…</p>
      ) : visiveis.length === 0 && !erro ? (
        <div className="eb-vazio">
          <PackageCheck size={32} aria-hidden />
          <p>{produtos.length === 0 ? 'Nenhum produto com estoque baixo.' : 'Nada encontrado com esse filtro.'}</p>
        </div>
      ) : (
        visiveis.map((g) => {
          const fechado = fechados.has(g.id)
          return (
            <section key={g.id} className="eb-grupo">
              <button type="button" className="eb-grupo__titulo" aria-expanded={!fechado} onClick={() => alternar(g.id)}>
                <ChevronDown size={18} aria-hidden />
                <h2>{g.nome}</h2>
                <span>{g.produtos} {g.produtos === 1 ? 'produto' : 'produtos'}</span>
              </button>
              {!fechado && (
                <div className="table-wrap eb-tabela">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Produto</th>
                        <th>Categoria</th>
                        <th>Estoque</th>
                        <th>Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.secoes.flatMap((s) => s.produtos.map((p) => <LinhaProduto key={p.id} p={p} categoria={s.titulo} />))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )
        })
      )}
    </Layout>
  )
}
