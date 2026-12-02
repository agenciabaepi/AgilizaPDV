import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ClipboardCopy, Minus, Package, PenLine, Plus, Search, Trash2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { useAuth } from '../hooks/useAuth'
import { PageTitle, Button, Alert, ConfirmDialog, useOperationToast } from '../components/ui'
import {
  adicionarItemListaCompras,
  atualizarItemListaCompras,
  buscarProdutosParaLista,
  listarListaCompras,
  removerItensListaCompras,
  type ItemListaCompras,
  type ProdutoParaLista,
} from '../lib/lista-compras-api'

type Modo = 'produto' | 'texto'

const UNIDADES = ['UN', 'CX', 'PCT', 'KG', 'G', 'L', 'ML', 'M', 'DZ', 'FD']

function formatQtd(q: number): string {
  return Number.isInteger(q) ? String(q) : q.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
}

function lerQtd(v: string): number {
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function ListaCompras() {
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const empresaId = session && 'empresa_id' in session ? String(session.empresa_id ?? '') : ''
  const nomeUsuario = session && 'nome' in session ? String((session as { nome?: string }).nome ?? '') : ''
  const op = useOperationToast()

  const [itens, setItens] = useState<ItemListaCompras[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  const [modo, setModo] = useState<Modo>('produto')
  const [busca, setBusca] = useState('')
  const [resultados, setResultados] = useState<ProdutoParaLista[]>([])
  const [buscando, setBuscando] = useState(false)
  const [produto, setProduto] = useState<ProdutoParaLista | null>(null)
  const [descricao, setDescricao] = useState('')
  const [quantidade, setQuantidade] = useState('1')
  const [unidade, setUnidade] = useState('UN')
  const [observacao, setObservacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [confirmarLimpar, setConfirmarLimpar] = useState(false)
  const buscaRef = useRef<HTMLInputElement>(null)
  const descricaoRef = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    if (!empresaId) return
    setCarregando(true)
    try {
      setItens(await listarListaCompras(empresaId))
      setErro('')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar a lista de compras.')
    } finally {
      setCarregando(false)
    }
  }, [empresaId])

  useEffect(() => {
    void carregar()
  }, [carregar])

  // Busca de produto cadastrado (espera o usuário parar de digitar).
  useEffect(() => {
    if (modo !== 'produto' || produto || !empresaId) return
    const termo = busca.trim()
    if (termo.length < 2) {
      setResultados([])
      return
    }
    setBuscando(true)
    const t = window.setTimeout(() => {
      buscarProdutosParaLista(empresaId, termo)
        .then(setResultados)
        .catch(() => setResultados([]))
        .finally(() => setBuscando(false))
    }, 250)
    return () => window.clearTimeout(t)
  }, [busca, modo, produto, empresaId])

  const escolherProduto = (p: ProdutoParaLista) => {
    setProduto(p)
    setBusca('')
    setResultados([])
    if (p.unidade) setUnidade(String(p.unidade).toUpperCase())
  }

  const trocarModo = (m: Modo) => {
    setModo(m)
    setProduto(null)
    setBusca('')
    setResultados([])
    window.setTimeout(() => (m === 'produto' ? buscaRef.current : descricaoRef.current)?.focus(), 50)
  }

  const textoItem = modo === 'produto' ? produto?.nome ?? '' : descricao.trim()
  const qtdNum = lerQtd(quantidade)
  const podeAdicionar = !!textoItem && qtdNum > 0 && !salvando

  const adicionar = async () => {
    if (!podeAdicionar) return
    // Mesmo produto ainda pendente: soma na quantidade em vez de repetir a linha.
    const existente =
      modo === 'produto' && produto
        ? itens.find((i) => !i.comprado && i.produto_id === produto.id && i.unidade === unidade)
        : null
    setSalvando(true)
    try {
      if (existente) {
        const nova = existente.quantidade + qtdNum
        await atualizarItemListaCompras(existente.id, { quantidade: nova })
        setItens((prev) => prev.map((i) => (i.id === existente.id ? { ...i, quantidade: nova } : i)))
        op.saved(`${existente.descricao}: quantidade agora ${formatQtd(nova)} ${unidade}.`)
      } else {
        const novo = await adicionarItemListaCompras(empresaId, {
          produto_id: modo === 'produto' ? produto?.id ?? null : null,
          descricao: textoItem,
          quantidade: qtdNum,
          unidade,
          observacao,
          criado_por: nomeUsuario || null,
        })
        setItens((prev) => [novo, ...prev])
      }
      setProduto(null)
      setDescricao('')
      setQuantidade('1')
      setObservacao('')
      setErro('')
      window.setTimeout(() => (modo === 'produto' ? buscaRef.current : descricaoRef.current)?.focus(), 50)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível adicionar o item.')
    } finally {
      setSalvando(false)
    }
  }

  const alterar = async (item: ItemListaCompras, patch: Partial<ItemListaCompras>) => {
    const anterior = itens
    setItens((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)))
    try {
      await atualizarItemListaCompras(item.id, patch)
    } catch (e) {
      setItens(anterior)
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a alteração.')
    }
  }

  const remover = async (ids: string[]) => {
    const anterior = itens
    setItens((prev) => prev.filter((i) => !ids.includes(i.id)))
    try {
      await removerItensListaCompras(ids)
    } catch (e) {
      setItens(anterior)
      setErro(e instanceof Error ? e.message : 'Não foi possível remover.')
    }
  }

  const pendentes = useMemo(() => itens.filter((i) => !i.comprado), [itens])
  const comprados = useMemo(() => itens.filter((i) => i.comprado), [itens])

  const copiarLista = async () => {
    const linhas = pendentes.map(
      (i) => `• ${formatQtd(i.quantidade)} ${i.unidade} — ${i.descricao}${i.observacao ? ` (${i.observacao})` : ''}`
    )
    const texto = `Lista de compras\n\n${linhas.join('\n')}`
    try {
      await navigator.clipboard.writeText(texto)
      op.saved('Lista copiada. É só colar no WhatsApp ou onde quiser.')
    } catch {
      setErro('Não foi possível copiar a lista.')
    }
  }

  const renderItem = (i: ItemListaCompras) => (
    <li key={i.id} className={`lista-compras-item${i.comprado ? ' lista-compras-item--comprado' : ''}`}>
      <button
        type="button"
        className="lista-compras-check"
        aria-label={i.comprado ? `Desmarcar ${i.descricao}` : `Marcar ${i.descricao} como comprado`}
        aria-pressed={i.comprado}
        onClick={() => void alterar(i, { comprado: !i.comprado })}
      >
        {i.comprado ? <Check size={16} /> : null}
      </button>
      <div className="lista-compras-item-info">
        <span className="lista-compras-item-nome">
          {i.produto_id ? <Package size={13} aria-label="Produto cadastrado" /> : <PenLine size={13} aria-label="Escrito à mão" />}
          {i.descricao}
        </span>
        {(i.observacao || i.criado_por) && (
          <span className="lista-compras-item-obs">
            {[i.observacao, i.criado_por ? `por ${i.criado_por}` : ''].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
      {!i.comprado ? (
        <div className="lista-compras-qtd">
          <button
            type="button"
            aria-label="Diminuir quantidade"
            onClick={() => i.quantidade > 1 && void alterar(i, { quantidade: i.quantidade - 1 })}
            disabled={i.quantidade <= 1}
          >
            <Minus size={14} />
          </button>
          <span>
            {formatQtd(i.quantidade)} <small>{i.unidade}</small>
          </span>
          <button type="button" aria-label="Aumentar quantidade" onClick={() => void alterar(i, { quantidade: i.quantidade + 1 })}>
            <Plus size={14} />
          </button>
        </div>
      ) : (
        <span className="lista-compras-qtd-fixa">
          {formatQtd(i.quantidade)} {i.unidade}
        </span>
      )}
      <button type="button" className="lista-compras-remover" aria-label={`Remover ${i.descricao}`} onClick={() => void remover([i.id])}>
        <Trash2 size={15} />
      </button>
    </li>
  )

  return (
    <Layout>
      <PageTitle title="Lista de compras" subtitle="Anote o que precisa comprar: escolha um produto cadastrado ou escreva livremente." />

      {erro && (
        <Alert variant="error" className="lista-compras-erro">
          {erro}
          {erro.includes('saia e entre') && (
            <>
              {' '}
              <button
                type="button"
                className="lista-compras-relogar"
                onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
              >
                Sair e entrar de novo
              </button>
            </>
          )}
        </Alert>
      )}

      <section className="lista-compras-form" aria-label="Adicionar item">
        <div className="lista-compras-modos" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'produto'}
            className={modo === 'produto' ? 'ativo' : ''}
            onClick={() => trocarModo('produto')}
          >
            <Package size={15} /> Produto cadastrado
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'texto'}
            className={modo === 'texto' ? 'ativo' : ''}
            onClick={() => trocarModo('texto')}
          >
            <PenLine size={15} /> Escrever
          </button>
        </div>

        <div className="lista-compras-campos">
          <div className="lista-compras-campo lista-compras-campo--item">
            <label htmlFor={modo === 'produto' ? 'lista-compras-busca' : 'lista-compras-descricao'}>
              {modo === 'produto' ? 'Produto' : 'O que comprar'}
            </label>
            {modo === 'produto' ? (
              produto ? (
                <div className="lista-compras-produto-escolhido">
                  <span>
                    <strong>{produto.nome}</strong>
                    {produto.estoque_atual != null && (
                      <small>
                        Estoque: {formatQtd(Number(produto.estoque_atual))}
                        {produto.estoque_minimo ? ` · mínimo ${formatQtd(Number(produto.estoque_minimo))}` : ''}
                      </small>
                    )}
                  </span>
                  <button type="button" aria-label="Trocar produto" onClick={() => trocarModo('produto')}>
                    <X size={15} />
                  </button>
                </div>
              ) : (
                <div className="lista-compras-busca">
                  <Search size={15} className="lista-compras-busca-icone" aria-hidden="true" />
                  <input
                    id="lista-compras-busca"
                    ref={buscaRef}
                    className="input-el"
                    placeholder="Nome, código de barras ou SKU"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && resultados[0]) {
                        e.preventDefault()
                        escolherProduto(resultados[0])
                      }
                    }}
                    autoComplete="off"
                    autoFocus
                  />
                  {busca.trim().length >= 2 && (
                    <ul className="lista-compras-resultados" role="listbox">
                      {buscando && resultados.length === 0 ? (
                        <li className="lista-compras-resultados-vazio">Buscando…</li>
                      ) : resultados.length === 0 ? (
                        <li className="lista-compras-resultados-vazio">
                          Nenhum produto encontrado.{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setDescricao(busca.trim())
                              trocarModo('texto')
                            }}
                          >
                            Escrever “{busca.trim()}”
                          </button>
                        </li>
                      ) : (
                        resultados.map((p) => (
                          <li key={p.id} role="option" aria-selected={false}>
                            <button type="button" onClick={() => escolherProduto(p)}>
                              <span>{p.nome}</span>
                              <small>
                                {p.codigo_barras ? `${p.codigo_barras} · ` : ''}estoque {formatQtd(Number(p.estoque_atual ?? 0))}
                              </small>
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </div>
              )
            ) : (
              <input
                id="lista-compras-descricao"
                ref={descricaoRef}
                className="input-el"
                placeholder="Ex.: Sacolas plásticas, papel da impressora…"
                value={descricao}
                maxLength={200}
                onChange={(e) => setDescricao(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void adicionar()}
              />
            )}
          </div>

          <div className="lista-compras-campo lista-compras-campo--qtd">
            <label htmlFor="lista-compras-qtd">Quantidade</label>
            <input
              id="lista-compras-qtd"
              className="input-el"
              inputMode="decimal"
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value.replace(/[^\d,.]/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && void adicionar()}
            />
          </div>

          <div className="lista-compras-campo lista-compras-campo--un">
            <label htmlFor="lista-compras-un">Unidade</label>
            <select id="lista-compras-un" className="input-el" value={unidade} onChange={(e) => setUnidade(e.target.value)}>
              {[...new Set([unidade, ...UNIDADES])].map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>

          <div className="lista-compras-campo lista-compras-campo--obs">
            <label htmlFor="lista-compras-obs">Observação (opcional)</label>
            <input
              id="lista-compras-obs"
              className="input-el"
              placeholder="Marca, fornecedor, cor…"
              value={observacao}
              maxLength={300}
              onChange={(e) => setObservacao(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void adicionar()}
            />
          </div>

          <Button type="button" leftIcon={<Plus size={16} />} onClick={() => void adicionar()} disabled={!podeAdicionar}>
            {salvando ? 'Adicionando…' : 'Adicionar'}
          </Button>
        </div>
      </section>

      <section className="lista-compras-lista" aria-label="Itens a comprar">
        <header className="lista-compras-lista-topo">
          <h2>
            A comprar <span>{pendentes.length}</span>
          </h2>
          {pendentes.length > 0 && (
            <Button type="button" variant="secondary" size="sm" leftIcon={<ClipboardCopy size={14} />} onClick={() => void copiarLista()}>
              Copiar lista
            </Button>
          )}
        </header>
        {carregando ? (
          <p className="lista-compras-vazio">Carregando…</p>
        ) : pendentes.length === 0 ? (
          <p className="lista-compras-vazio">Nada para comprar por enquanto.</p>
        ) : (
          <ul className="lista-compras-itens">{pendentes.map(renderItem)}</ul>
        )}
      </section>

      {comprados.length > 0 && (
        <section className="lista-compras-lista lista-compras-lista--comprados" aria-label="Itens comprados">
          <header className="lista-compras-lista-topo">
            <h2>
              Comprados <span>{comprados.length}</span>
            </h2>
            <Button type="button" variant="secondary" size="sm" leftIcon={<Trash2 size={14} />} onClick={() => setConfirmarLimpar(true)}>
              Limpar comprados
            </Button>
          </header>
          <ul className="lista-compras-itens">{comprados.map(renderItem)}</ul>
        </section>
      )}

      <ConfirmDialog
        open={confirmarLimpar}
        title="Limpar comprados"
        message={`Remover os ${comprados.length} itens marcados como comprados?`}
        confirmLabel="Limpar"
        onConfirm={() => {
          setConfirmarLimpar(false)
          void remover(comprados.map((i) => i.id))
        }}
        onClose={() => setConfirmarLimpar(false)}
      />
    </Layout>
  )
}
