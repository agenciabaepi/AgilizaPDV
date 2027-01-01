import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Alert, Button, Dialog } from '../ui'
import {
  adicionarItemOs, atualizarItemOs, buscarProdutosOs, listarServicosOs, removerItemOs,
  type OrdemServico, type OsItem, type OsServico, type ProdutoOs,
} from '../../lib/ordens-servico-api'
import { brl, lerNumero, paraCampo } from '../../lib/ordens-servico-utils'
import { BuscaSugestoes } from './BuscaSugestoes'
import { Campo, mensagemErro } from './OsBase'

type Edicao = { item: OsItem | null; tipo: OsItem['tipo'] }

export function OsItensCard({ os, itens, editavel, onMudou }: { os: OrdemServico; itens: OsItem[]; editavel: boolean; onMudou: () => Promise<void> }) {
  const [edicao, setEdicao] = useState<Edicao | null>(null)
  const [removendo, setRemovendo] = useState<string | null>(null)
  const [erro, setErro] = useState('')

  const remover = async (id: string) => {
    setRemovendo(id)
    try {
      await removerItemOs(id)
      setErro('')
      await onMudou()
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setRemovendo(null)
    }
  }

  return (
    <section className="os-card">
      <header>
        <h2>Serviços e peças</h2>
        {editavel && (
          <div className="os-acoes">
            <Button size="sm" variant="secondary" leftIcon={<Plus size={15} />} onClick={() => setEdicao({ item: null, tipo: 'SERVICO' })}>Serviço</Button>
            <Button size="sm" variant="secondary" leftIcon={<Plus size={15} />} onClick={() => setEdicao({ item: null, tipo: 'PECA' })}>Peça</Button>
          </div>
        )}
      </header>
      <div className="os-card-c">
        {erro && <Alert variant="error" style={{ marginBottom: 10 }}>{erro}</Alert>}
        {itens.length === 0 ? (
          <p className="input-hint">{editavel ? 'Adicione os serviços e as peças para montar o orçamento.' : 'Nenhum item lançado.'}</p>
        ) : (
          <table className="os-tabela os-itens">
            <thead><tr><th>Descrição</th><th className="r">Qtd.</th><th className="r m-oculta">Unitário</th><th className="r">Total</th>{editavel && <th aria-label="Ações" />}</tr></thead>
            <tbody>
              {itens.map((i) => (
                <tr key={i.id}>
                  <td>{i.descricao}<span className="os-sub">{i.tipo === 'PECA' ? (i.produto_id ? 'Peça do estoque' : 'Peça avulsa') : 'Serviço'}{i.desconto > 0 && ` · desconto ${brl(i.desconto)}`}</span></td>
                  <td className="r">{i.quantidade.toLocaleString('pt-BR')}</td>
                  <td className="r m-oculta">{brl(i.preco_unitario)}</td>
                  <td className="r">{brl(i.total)}</td>
                  {editavel && (
                    <td className="r">
                      <button type="button" className="os-icone" aria-label={`Editar ${i.descricao}`} onClick={() => setEdicao({ item: i, tipo: i.tipo })}><Pencil size={16} /></button>
                      <button type="button" className="os-icone" aria-label={`Remover ${i.descricao}`} disabled={removendo === i.id} onClick={() => void remover(i.id)}><Trash2 size={16} /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!editavel && os.etapa === 'PRONTA' && <p className="input-hint" style={{ marginTop: 10 }}>As peças já saíram do estoque. Para mudar os itens, volte a OS para execução.</p>}
      </div>
      {edicao && <ItemDialog os={os} edicao={edicao} onFechar={() => setEdicao(null)} onSalvo={async () => { setEdicao(null); setErro(''); await onMudou() }} />}
    </section>
  )
}

function ItemDialog({ os, edicao, onFechar, onSalvo }: { os: OrdemServico; edicao: Edicao; onFechar: () => void; onSalvo: () => Promise<void> }) {
  const { item, tipo } = edicao
  const [descricao, setDescricao] = useState(item?.descricao ?? '')
  const [produto, setProduto] = useState<ProdutoOs | null>(null)
  const [qtd, setQtd] = useState(paraCampo(item?.quantidade ?? 1))
  const [preco, setPreco] = useState(item ? paraCampo(item.preco_unitario) : '')
  const [desconto, setDesconto] = useState(item?.desconto ? paraCampo(item.desconto) : '')
  const [servicos, setServicos] = useState<Promise<OsServico[]> | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const q = lerNumero(qtd) ?? 0
  const p = lerNumero(preco || '0')
  const d = lerNumero(desconto || '0')
  const total = p !== null && d !== null ? q * p - d : null
  const nome = tipo === 'PECA' ? 'peça' : 'serviço'

  const buscarServicos = async (t: string) => {
    const lista = servicos ?? listarServicosOs(os.empresa_id)
    if (!servicos) setServicos(lista)
    return (await lista).filter((s) => s.ativo && s.nome.toLowerCase().includes(t.trim().toLowerCase())).slice(0, 12)
  }

  const salvar = async () => {
    if (!descricao.trim()) return setErro(`Informe ${tipo === 'PECA' ? 'a peça' : 'o serviço'}.`)
    if (q <= 0) return setErro('Informe a quantidade.')
    if (p === null || d === null) return setErro('Confira os valores.')
    if (total! < 0) return setErro('O desconto é maior que o valor do item.')
    setSalvando(true)
    try {
      const dados = { descricao: descricao.trim(), quantidade: q, preco_unitario: p, desconto: d }
      if (item) await atualizarItemOs(item.id, dados)
      else await adicionarItemOs(os, { ...dados, tipo, produto_id: produto?.id ?? null })
      await onSalvo()
    } catch (e) {
      setErro(mensagemErro(e))
      setSalvando(false)
    }
  }

  return (
    <Dialog
      open onClose={onFechar} title={`${item ? 'Editar' : 'Adicionar'} ${nome}`} size="wide" closeOnBackdropClick={false}
      footer={<><Button variant="secondary" onClick={onFechar} disabled={salvando}>Cancelar</Button><Button onClick={() => void salvar()} disabled={salvando}>{salvando ? 'Salvando...' : `${item ? 'Salvar' : 'Adicionar'}${total ? ` · ${brl(total)}` : ''}`}</Button></>}
    >
      <form className="os-bloco-dialogo" onSubmit={(e) => { e.preventDefault(); void salvar() }}>
        {erro && <Alert variant="error">{erro}</Alert>}
        <Campo rotulo={tipo === 'PECA' ? 'Peça' : 'Serviço'} dica={produto ? `Do estoque: ${produto.estoque_atual.toLocaleString('pt-BR')} disponível. Sai quando a OS ficar pronta.` : item ? undefined : tipo === 'PECA' ? 'Escolha um produto do estoque ou escreva uma peça avulsa.' : 'Escolha do seu catálogo ou escreva um serviço.'}>
          {item ? <input value={descricao} maxLength={300} onChange={(e) => setDescricao(e.target.value)} autoFocus /> : tipo === 'PECA' ? (
            <BuscaSugestoes autoFocus maxLength={300} valor={descricao} placeholder="Nome ou código de barras" buscar={(t) => buscarProdutosOs(os.empresa_id, t)}
              onTexto={(v) => { setDescricao(v); setProduto(null) }} chave={(x) => x.id} linha={(x) => [x.nome, `${brl(x.preco)}${x.controla_estoque ? ` · ${x.estoque_atual.toLocaleString('pt-BR')} un.` : ''}`]}
              onEscolher={(x) => { setProduto(x); setDescricao(x.nome); setPreco(paraCampo(x.preco)) }} />
          ) : (
            <BuscaSugestoes autoFocus maxLength={300} valor={descricao} placeholder="Ex.: Troca de tela" buscar={buscarServicos} onTexto={setDescricao}
              chave={(x) => x.id} linha={(x) => [x.nome, brl(x.preco)]} onEscolher={(x) => { setDescricao(x.nome); setPreco(paraCampo(x.preco)) }} />
          )}
        </Campo>
        {produto && produto.controla_estoque === 1 && q > produto.estoque_atual && <Alert variant="warning">Só há {produto.estoque_atual.toLocaleString('pt-BR')} em estoque. Você pode lançar assim mesmo e repor antes de concluir.</Alert>}
        <div className="os-grade">
          <Campo rotulo="Quantidade"><input inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} /></Campo>
          <Campo rotulo="Valor unitário (R$)"><input inputMode="decimal" value={preco} placeholder="0,00" onChange={(e) => setPreco(e.target.value)} /></Campo>
          <Campo rotulo="Desconto (R$)"><input inputMode="decimal" value={desconto} placeholder="0,00" onChange={(e) => setDesconto(e.target.value)} /></Campo>
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  )
}
