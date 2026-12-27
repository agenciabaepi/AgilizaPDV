import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileUp, Plus, Search, Trash2, Undo2 } from 'lucide-react'
import { Layout } from '../components/Layout'
import { Alert, Button, CampoNumero, ConfirmDialog, Input, PageTitle, Select } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { useEmpresaTheme } from '../hooks/useEmpresaTheme'
import { parseModulos } from '../lib/modulos'
import { formatarDoc, lerNfe, limparDoc, type NfeLida, type NfeParcela } from '../lib/nfe-xml'
import {
  calcularLinhas, codigoBarrasDoNovo, montarEnvio, montarLinhas, OPCOES_PADRAO, variacoesDe,
  type LinhaImportacao, type OpcoesImportacao, type ProdutoCatalogo, type RegraPreco, type ResultadoLinha,
} from '../lib/importar-nfe'
import {
  carregarCatalogo, carregarVinculos, estornarNota, importarNota, lerArquivos, listarNotasImportadas, notaJaImportada,
  type NfeEntrada,
} from '../lib/importar-nfe-api'
import type { Categoria } from '../vite-env'
import './ImportarNota.css'

const dinheiro = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const custoTexto = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 4 })
const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const data = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—')
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const mensagem = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const OPCOES_KEY = 'agiliza:importar-nota:opcoes'
function opcoesSalvas(): OpcoesImportacao {
  try {
    return { ...OPCOES_PADRAO, ...JSON.parse(localStorage.getItem(OPCOES_KEY) ?? '{}'), despesaExtra: 0, lancarEstoque: true }
  } catch {
    return OPCOES_PADRAO
  }
}

const REGRAS: { value: RegraPreco; label: string }[] = [
  { value: 'manter', label: 'Manter o preço atual' },
  { value: 'subir', label: 'Recalcular pelo markup, só se subir' },
  { value: 'markup', label: 'Recalcular pelo markup, sempre' },
]

function nomeProduto(p: ProdutoCatalogo, catalogo: ProdutoCatalogo[]): string {
  if (!p.pai_id) return p.nome
  const pai = catalogo.find((x) => x.id === p.pai_id)
  return pai && p.variacao ? `${pai.nome} — ${p.variacao}` : p.nome
}

function BuscaProduto({ catalogo, onEscolher }: { catalogo: ProdutoCatalogo[]; onEscolher: (id: string) => void }) {
  const [texto, setTexto] = useState('')
  const achados = useMemo(() => {
    const termos = semAcento(texto).split(/\s+/).filter(Boolean)
    if (!termos.length) return []
    return catalogo
      .filter((p) => {
        if (!p.ativo) return false
        const alvo = semAcento(`${nomeProduto(p, catalogo)} ${p.sku ?? ''} ${p.codigo ?? ''} ${p.codigo_barras ?? ''}`)
        return termos.every((t) => alvo.includes(t))
      })
      .slice(0, 8)
  }, [texto, catalogo])
  return (
    <div className="inf-busca">
      <div className="inf-busca__campo">
        <Search size={15} aria-hidden="true" />
        <input
          className="input-el"
          aria-label="Buscar produto do cadastro"
          placeholder="Buscar no cadastro por nome, código ou SKU"
          value={texto}
          onChange={(e) => setTexto(e.currentTarget.value)}
        />
      </div>
      {texto.trim() && (
        <ul className="inf-busca__lista">
          {achados.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onEscolher(p.id)}>
                <span>{nomeProduto(p, catalogo)}</span>
                <small>{dinheiro(p.preco)}</small>
              </button>
            </li>
          ))}
          {!achados.length && <li className="inf-busca__vazio">Nenhum produto encontrado.</li>}
        </ul>
      )}
    </div>
  )
}

function ItemNota({
  linha: l, r, catalogo, categorias, mostrarErro, atualizaCusto, onMudar,
}: {
  linha: LinhaImportacao
  r: ResultadoLinha
  catalogo: ProdutoCatalogo[]
  categorias: Categoria[]
  mostrarErro: boolean
  atualizaCusto: boolean
  onMudar: (m: Partial<LinhaImportacao>) => void
}) {
  const [buscando, setBuscando] = useState(false)
  const produto = l.acao === 'vincular' ? catalogo.find((p) => p.id === l.produtoId) : undefined
  const variacoes = variacoesDe(catalogo, produto?.id ?? null)
  const escolher = (id: string) => {
    setBuscando(false)
    onMudar({ acao: 'vincular', origem: 'manual', produtoId: id, grade: {}, precoManual: null })
  }
  const custoMudou = r.custoAtual != null && atualizaCusto && Math.abs(r.custoAtual - r.custoUnitario) > 0.004
  const situacao = {
    vincular: l.origem === 'memoria' ? 'Reconhecido de nota anterior' : l.origem === 'codigo_barras' ? 'Reconhecido pelo código de barras' : 'Produto do cadastro',
    novo: 'Produto novo',
    ignorar: 'Não vai entrar',
    conferir: 'Confira',
  }[l.acao]

  return (
    <li className={`inf-item inf-item--${l.acao}`}>
      <div className="inf-item__nota">
        <strong>{l.item.descricao}</strong>
        <span>
          {qtd(l.item.quantidade)} {l.item.unidade} · {dinheiro(l.item.valorProdutos)} · cód. {l.item.codigo || '—'}
        </span>
      </div>
      <div className="inf-item__destino">
        <span className={`inf-selo inf-selo--${l.acao}`}>{situacao}</span>

        {l.acao === 'conferir' && !buscando && (
          <div className="inf-sugestoes">
            <p>Já existe algo parecido no cadastro. É um destes?</p>
            {l.sugestoes.map((id) => {
              const p = catalogo.find((x) => x.id === id)
              return p ? (
                <button key={id} type="button" className="inf-sugestao" onClick={() => escolher(id)}>
                  {nomeProduto(p, catalogo)} <small>{dinheiro(p.preco)}</small>
                </button>
              ) : null
            })}
          </div>
        )}
        {produto && !buscando && <p className="inf-item__produto">{nomeProduto(produto, catalogo)}</p>}
        {produto && !produto.ativo && !buscando && <small className="inf-alerta">Este produto está inativo no cadastro.</small>}
        {produto && !produto.controla_estoque && !buscando && <small className="inf-alerta">Este produto não controla estoque: só o custo muda.</small>}
        {buscando && <BuscaProduto catalogo={catalogo} onEscolher={escolher} />}

        {l.acao === 'novo' && !buscando && (
          <div className="inf-novo">
            <Input label="Nome no cadastro" value={l.nome} onChange={(e) => onMudar({ nome: e.currentTarget.value })} />
            <Select
              label="Categoria"
              value={l.categoriaId}
              placeholder="Sem categoria"
              options={categorias.map((c) => ({ value: c.id, label: c.nome }))}
              onChange={(e) => onMudar({ categoriaId: e.currentTarget.value })}
            />
            <Input label="Código de barras" value={codigoBarrasDoNovo(l)} onChange={(e) => onMudar({ codigoBarras: e.currentTarget.value })} />
          </div>
        )}

        <div className="inf-acoes">
          {buscando ? (
            <button type="button" onClick={() => setBuscando(false)}>Cancelar busca</button>
          ) : (
            <button type="button" onClick={() => setBuscando(true)}>{produto ? 'Trocar produto' : 'Buscar no cadastro'}</button>
          )}
          {l.acao !== 'novo' && (
            <button type="button" onClick={() => { setBuscando(false); onMudar({ acao: 'novo', origem: null, produtoId: null, grade: {}, precoManual: null }) }}>
              Cadastrar como novo
            </button>
          )}
          {l.acao !== 'ignorar' && (
            <button type="button" onClick={() => { setBuscando(false); onMudar({ acao: 'ignorar', origem: null, produtoId: null, grade: {}, precoManual: null }) }}>
              Não importar
            </button>
          )}
        </div>
      </div>

      {l.acao !== 'ignorar' && (
        <div className="inf-item__numeros">
          <CampoNumero
            label={`Unidades por ${l.item.unidade || 'embalagem'}`}
            casas={3}
            valor={l.fator}
            onValor={(v) => onMudar({ fator: v ?? 0, fatorDeduzido: false, grade: {} })}
          />
          <div className="inf-valor">
            <span>Entra no estoque</span>
            <strong>{qtd(r.quantidade)}</strong>
            {l.fatorDeduzido && <small className="inf-alerta">Confira a embalagem</small>}
          </div>
          <div className="inf-valor">
            <span>Custo unitário</span>
            <strong>{custoTexto(r.custoUnitario)}</strong>
            {custoMudou && (
              <small className={r.custoUnitario > r.custoAtual! ? 'inf-subiu' : 'inf-desceu'}>
                {r.custoUnitario > r.custoAtual! ? 'Subiu' : 'Caiu'}, era {custoTexto(r.custoAtual!)}
              </small>
            )}
          </div>
          <div className="inf-preco">
            <CampoNumero label="Preço de venda" moeda valor={r.preco} onValor={(v) => onMudar({ precoManual: v ?? 0 })} />
            <small>
              {r.markup != null ? `Markup ${r.markup.toLocaleString('pt-BR')}%` : 'Sem custo'}
              {r.precoAtual != null && r.precoNovo != null && ` · era ${dinheiro(r.precoAtual)}`}
            </small>
            {variacoes.length > 0 && l.precoManual != null && <small className="inf-alerta">Vale para todas as variações</small>}
            {r.preco > 0 && r.markup != null && r.markup < 0 && <small className="inf-subiu">Abaixo do custo</small>}
          </div>
        </div>
      )}

      {variacoes.length > 0 && (
        <fieldset className="inf-grade">
          <legend>Quantas unidades de cada variação?</legend>
          {variacoes.map((v) => (
            <CampoNumero
              key={v.id}
              label={v.variacao ?? v.nome}
              casas={3}
              valor={l.grade[v.id] ?? 0}
              onValor={(n) => onMudar({ grade: { ...l.grade, [v.id]: n ?? 0 } })}
            />
          ))}
        </fieldset>
      )}
      {r.erro && (mostrarErro || variacoes.length > 0) && <p className="inf-erro" role="alert">{r.erro}</p>}
    </li>
  )
}

type Conferencia = { nota: NfeLida; linhas: LinhaImportacao[]; parcelas: NfeParcela[] }

export function ImportarNota() {
  const { session } = useAuth()
  const { config } = useEmpresaTheme()
  const empresaId = session && 'empresa_id' in session ? session.empresa_id : null
  const modulosJson = (session && 'modulos_json' in session ? session.modulos_json : null) || config?.modulos_json
  const veContas = parseModulos(modulosJson).contas_pagar

  const [catalogo, setCatalogo] = useState<ProdutoCatalogo[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [historico, setHistorico] = useState<NfeEntrada[] | null>(null)
  const [fila, setFila] = useState<NfeLida[]>([])
  const [atual, setAtual] = useState<Conferencia | null>(null)
  const [op, setOp] = useState<OpcoesImportacao>(opcoesSalvas)
  const [gerarContas, setGerarContas] = useState(true)
  const [ciente, setCiente] = useState(false)
  const [tentou, setTentou] = useState(false)
  const [ocupado, setOcupado] = useState<'lendo' | 'gravando' | null>(null)
  const [erros, setErros] = useState<string[]>([])
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [estornar, setEstornar] = useState<NfeEntrada | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const recarregarHistorico = useCallback(async () => {
    if (!empresaId) return
    try {
      setHistorico(await listarNotasImportadas(empresaId))
    } catch (e) {
      setHistorico([])
      setErros([mensagem(e)])
    }
  }, [empresaId])
  useEffect(() => { void recarregarHistorico() }, [recarregarHistorico])

  const mudarOp = (m: Partial<OpcoesImportacao>) => {
    const novo = { ...op, ...m }
    setOp(novo)
    try {
      localStorage.setItem(OPCOES_KEY, JSON.stringify(novo))
    } catch {
      /* sem espaço no navegador: só não lembra da escolha */
    }
  }

  /** Recarrega o cadastro a cada nota: a anterior pode ter criado produtos. */
  const abrir = async (notas: NfeLida[]) => {
    const [nota, ...resto] = notas
    setFila(resto)
    setCiente(false)
    setTentou(false)
    if (!nota || !empresaId) return setAtual(null)
    const [cat, vinculos] = await Promise.all([carregarCatalogo(empresaId), carregarVinculos(empresaId, nota.emitente.doc)])
    setCatalogo(cat)
    setOp((o) => ({ ...o, despesaExtra: 0, lancarEstoque: true }))
    setGerarContas(true)
    setAtual({ nota, linhas: montarLinhas(nota, cat, vinculos), parcelas: nota.parcelas })
    window.scrollTo({ top: 0 })
  }

  const receber = async (arquivos: File[]) => {
    if (!empresaId || !arquivos.length || ocupado) return
    setOcupado('lendo')
    setErros([])
    setSucesso(null)
    const problemas: string[] = []
    const notas: NfeLida[] = []
    try {
      const xmls = await lerArquivos(arquivos)
      if (!xmls.length) problemas.push('Nenhum XML encontrado no arquivo enviado.')
      for (const x of xmls) {
        try {
          const nota = lerNfe(x.xml)
          if (config?.cnpj && limparDoc(config.cnpj) === nota.emitente.doc) throw new Error('Esta nota foi emitida pela sua própria loja, não é uma compra.')
          if (notas.some((n) => n.chave === nota.chave)) continue
          if (await notaJaImportada(empresaId, nota.chave)) throw new Error(`A nota ${nota.numero} já foi importada.`)
          notas.push(nota)
        } catch (e) {
          problemas.push(`${x.nome}: ${mensagem(e)}`)
        }
      }
      if (notas.length) {
        window.electronAPI.categorias.listFolha(empresaId).then(setCategorias).catch(() => setCategorias([]))
        await abrir(notas)
      }
    } catch (e) {
      problemas.push(mensagem(e))
      setAtual(null)
    }
    setErros(problemas)
    setOcupado(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const resultados = useMemo(() => (atual ? calcularLinhas(atual.linhas, catalogo, op) : []), [atual, catalogo, op])
  const avisos = useMemo(() => {
    if (!atual) return []
    const a = [...atual.nota.avisos]
    if (config?.cnpj && atual.nota.destinatarioDoc && limparDoc(config.cnpj) !== atual.nota.destinatarioDoc) {
      a.unshift(`Esta nota foi emitida para outro CNPJ/CPF (${formatarDoc(atual.nota.destinatarioDoc)}), diferente do cadastrado na sua loja.`)
    }
    return a
  }, [atual, config?.cnpj])

  const usaContas = veContas && gerarContas && !!atual?.parcelas.length
  const somaParcelas = atual?.parcelas.reduce((s, p) => s + p.valor, 0) ?? 0
  const ativos = atual?.linhas.filter((l) => l.acao !== 'ignorar') ?? []
  const pendentes = resultados.filter((r) => r.erro).length
  const parcelaErrada = usaContas && atual!.parcelas.some((p) => !p.vencimento || !(p.valor > 0))
  const pendencia = !atual
    ? null
    : !ativos.length
      ? 'Escolha ao menos um item para importar.'
      : pendentes
        ? `Falta conferir ${plural(pendentes, 'item', 'itens')}.`
        : parcelaErrada
          ? 'Confira o valor e o vencimento das parcelas.'
          : avisos.length && !ciente
            ? 'Confirme que você leu os avisos no topo da página.'
            : null

  const mudarLinha = (i: number, m: Partial<LinhaImportacao>) =>
    setAtual((a) => (a ? { ...a, linhas: a.linhas.map((l, k) => (k === i ? { ...l, ...m } : l)) } : a))
  const mudarParcelas = (parcelas: NfeParcela[]) => setAtual((a) => (a ? { ...a, parcelas } : a))

  const confirmar = async () => {
    if (!atual || !empresaId || ocupado) return
    setTentou(true)
    if (pendencia) return
    setOcupado('gravando')
    setErros([])
    let gravou = false
    try {
      const res = await importarNota(empresaId, montarEnvio(atual.nota, atual.linhas, catalogo, op, usaContas ? atual.parcelas : []))
      gravou = true
      setSucesso(
        [
          `Nota ${atual.nota.numero} importada: ${plural(ativos.length, 'item', 'itens')}`,
          res.criados ? plural(res.criados, 'produto novo', 'produtos novos') : '',
          res.contas ? `${plural(res.contas, 'conta', 'contas')} a pagar` : '',
        ].filter(Boolean).join(', ') + '.'
      )
      void recarregarHistorico()
      await abrir(fila)
    } catch (e) {
      setErros([gravou ? `A nota foi importada, mas a próxima não abriu: ${mensagem(e)}` : mensagem(e)])
      if (gravou) setAtual(null)
    }
    setOcupado(null)
  }

  const desfazer = async () => {
    if (!estornar || !empresaId) return
    setErros([])
    setSucesso(null)
    try {
      const r = await estornarNota(empresaId, estornar.id)
      setSucesso(
        `Importação da nota ${estornar.numero ?? ''} desfeita.` +
          (r.contas_pagas ? ` ${plural(r.contas_pagas, 'parcela já paga foi mantida', 'parcelas já pagas foram mantidas')} em Contas a pagar.` : '')
      )
    } catch (e) {
      setErros([mensagem(e)])
    }
    void recarregarHistorico()
  }

  return (
    <Layout>
      <div className="inf-pagina">
        <PageTitle title="Importar nota de compra" subtitle="Envie o XML do fornecedor e confira antes de gravar" />
        {sucesso && <Alert variant="success">{sucesso}{' '}{!atual && <Link to="/produtos">Ver produtos</Link>}</Alert>}
        {erros.length > 0 && <Alert variant="error">{erros.map((e) => <div key={e}>{e}</div>)}</Alert>}

        {!atual && (
          <>
            <div
              className={`inf-envio${arrastando ? ' inf-envio--ativo' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setArrastando(true) }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => { e.preventDefault(); setArrastando(false); void receber([...e.dataTransfer.files]) }}
            >
              <FileUp size={32} aria-hidden="true" />
              <p><strong>Arraste o XML da nota para cá</strong></p>
              <p>Pode enviar várias notas de uma vez, soltas ou em um arquivo .zip.</p>
              <Button onClick={() => inputRef.current?.click()} disabled={!!ocupado}>
                {ocupado === 'lendo' ? 'Lendo…' : 'Escolher arquivo'}
              </Button>
              {/* Sem "accept" restrito a XML: alguns celulares escondem esses arquivos na escolha. */}
              <input ref={inputRef} type="file" multiple hidden onChange={(e) => void receber([...(e.currentTarget.files ?? [])])} />
            </div>

            <section className="inf-bloco">
              <h2>Notas importadas</h2>
              {historico == null ? (
                <p className="inf-vazio">Carregando…</p>
              ) : !historico.length ? (
                <p className="inf-vazio">Nenhuma nota importada ainda.</p>
              ) : (
                <ul className="inf-historico">
                  {historico.map((n) => (
                    <li key={n.id}>
                      <div>
                        <strong>{n.fornecedor_nome || 'Fornecedor'}</strong>
                        <span>
                          Nota {n.numero} de {data(n.emissao)} · {plural(n.itens.length, 'entrada', 'entradas')}
                          {n.contas_ids.length > 0 && ` · ${plural(n.contas_ids.length, 'conta', 'contas')} a pagar`}
                        </span>
                      </div>
                      <b>{dinheiro(n.valor_total)}</b>
                      {n.status === 'ESTORNADA' ? (
                        <span className="inf-selo inf-selo--ignorar">Desfeita</span>
                      ) : (
                        <Button variant="secondary" size="sm" leftIcon={<Undo2 size={14} />} onClick={() => setEstornar(n)}>Desfazer</Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        {atual && (
          <>
            <section className="inf-bloco inf-cabecalho">
              <div>
                <h2>{atual.nota.emitente.nome_fantasia || atual.nota.emitente.razao_social}</h2>
                <p>
                  Nota {atual.nota.numero} de {data(atual.nota.emissao)} · {formatarDoc(atual.nota.emitente.doc)}
                  {fila.length > 0 && ` · mais ${plural(fila.length, 'nota', 'notas')} na fila`}
                </p>
              </div>
              <strong>{dinheiro(atual.nota.valorTotal)}</strong>
            </section>

            {avisos.length > 0 && (
              <Alert variant="warning">
                {avisos.map((a) => <div key={a}>{a}</div>)}
                <label className="inf-check">
                  <input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.currentTarget.checked)} />
                  Li os avisos e quero importar assim mesmo
                </label>
              </Alert>
            )}

            <section className="inf-bloco">
              <h2>Custo e preço</h2>
              <div className="inf-opcoes">
                <Select
                  label="Preço dos produtos já cadastrados"
                  value={op.regraPreco}
                  options={REGRAS}
                  onChange={(e) => mudarOp({ regraPreco: e.currentTarget.value as RegraPreco })}
                />
                <CampoNumero label="Markup dos produtos novos (%)" valor={op.markupNovos} mostrarZero onValor={(v) => mudarOp({ markupNovos: v ?? 0 })} />
                <CampoNumero label="Frete pago fora da nota (R$)" moeda valor={op.despesaExtra} onValor={(v) => mudarOp({ despesaExtra: v ?? 0 })} />
              </div>
              <div className="inf-checks">
                {([
                  ['somarImpostos', 'Somar IPI e ICMS-ST no custo'],
                  ['somarDespesas', 'Somar frete e despesas da nota no custo'],
                  ['atualizarCusto', 'Atualizar o custo dos produtos já cadastrados'],
                  ['lancarEstoque', 'Dar entrada no estoque'],
                ] as const).map(([k, rotulo]) => (
                  <label key={k} className="inf-check">
                    <input type="checkbox" checked={op[k]} onChange={(e) => mudarOp({ [k]: e.currentTarget.checked })} />
                    {rotulo}
                  </label>
                ))}
              </div>
            </section>

            <section className="inf-bloco">
              <h2>{plural(atual.linhas.length, 'item', 'itens')} na nota</h2>
              <ul className="inf-itens">
                {atual.linhas.map((l, i) => (
                  <ItemNota
                    key={`${atual.nota.chave}-${i}`}
                    linha={l}
                    r={resultados[i]}
                    catalogo={catalogo}
                    categorias={categorias}
                    mostrarErro={tentou}
                    atualizaCusto={op.atualizarCusto}
                    onMudar={(m) => mudarLinha(i, m)}
                  />
                ))}
              </ul>
            </section>

            {veContas && (
              <section className="inf-bloco">
                <h2>Contas a pagar</h2>
                {atual.parcelas.length > 0 ? (
                  <label className="inf-check">
                    <input type="checkbox" checked={gerarContas} onChange={(e) => setGerarContas(e.currentTarget.checked)} />
                    Lançar as parcelas em Contas a pagar
                  </label>
                ) : (
                  <p className="inf-vazio">A nota não traz parcelas. Adicione se for pagar depois.</p>
                )}
                {(usaContas || !atual.parcelas.length) && (
                  <>
                    {atual.parcelas.map((p, i) => (
                      <div key={i} className="inf-parcela">
                        <Input
                          type="date"
                          label={`Vencimento ${i + 1}`}
                          value={p.vencimento}
                          onChange={(e) => mudarParcelas(atual.parcelas.map((x, k) => (k === i ? { ...x, vencimento: e.currentTarget.value } : x)))}
                        />
                        <CampoNumero
                          label="Valor (R$)"
                          moeda
                          valor={p.valor}
                          onValor={(v) => mudarParcelas(atual.parcelas.map((x, k) => (k === i ? { ...x, valor: v ?? 0 } : x)))}
                        />
                        <Button
                          variant="ghost"
                          aria-label={`Remover parcela ${i + 1}`}
                          onClick={() => mudarParcelas(atual.parcelas.filter((_, k) => k !== i))}
                        >
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Plus size={14} />}
                      onClick={() => {
                        const falta = Math.max(0, Math.round((atual.nota.valorTotal - somaParcelas) * 100) / 100)
                        setGerarContas(true)
                        mudarParcelas([...atual.parcelas, { numero: String(atual.parcelas.length + 1), vencimento: '', valor: falta }])
                      }}
                    >
                      Adicionar parcela
                    </Button>
                    {usaContas && Math.abs(somaParcelas - atual.nota.valorTotal) > 0.01 && (
                      <p className="inf-alerta">As parcelas somam {dinheiro(somaParcelas)} e a nota, {dinheiro(atual.nota.valorTotal)}.</p>
                    )}
                  </>
                )}
              </section>
            )}

            <div className="inf-rodape">
              <p role="status" className={tentou && pendencia ? 'inf-erro' : undefined}>
                {pendencia ?? `${plural(ativos.length, 'item pronto', 'itens prontos')}, ${plural(ativos.filter((l) => l.acao === 'novo').length, 'produto novo', 'produtos novos')}.`}
              </p>
              <Button variant="secondary" disabled={!!ocupado} onClick={() => void abrir(fila).catch((e) => { setErros([mensagem(e)]); setAtual(null) })}>
                {fila.length ? 'Pular esta nota' : 'Cancelar'}
              </Button>
              <Button disabled={!!ocupado} onClick={() => void confirmar()}>
                {ocupado === 'gravando' ? 'Importando…' : 'Importar nota'}
              </Button>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={!!estornar}
        onClose={() => setEstornar(null)}
        onConfirm={desfazer}
        title="Desfazer a importação?"
        message="O que entrou sai do estoque, custo e preço voltam ao que eram (se ninguém mudou depois) e as parcelas em aberto são canceladas. Produtos e fornecedor criados continuam no cadastro."
        confirmLabel="Desfazer importação"
        variant="danger"
      />
    </Layout>
  )
}
