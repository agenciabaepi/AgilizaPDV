import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Layout } from '../../components/Layout'
import { Alert, Button, useOperationToast } from '../../components/ui'
import { Campo, mensagemErro } from '../../components/ordens-servico/OsBase'
import { useAuth } from '../../hooks/useAuth'
import { definirOsConfig, useOsModulo } from '../../hooks/useOsModulo'
import { ETAPAS, excluirServicoOs, listarServicosOs, salvarOsConfig, salvarServicoOs, type OsConfig, type OsEtapa, type OsServico, type OsStatus } from '../../lib/ordens-servico-api'
import { MENSAGENS_PADRAO, SEGMENTOS, VARIAVEIS_MENSAGEM, brl, lerNumero, paraCampo, type SegmentoOs } from '../../lib/ordens-servico-utils'
import './ordens-servico.css'

type Rascunho = Omit<OsConfig, 'empresa_id' | 'ativo'> & { tiposTexto: string; checklistTexto: string }
const linhas = (t: string) => [...new Set(t.split('\n').map((l) => l.trim()).filter(Boolean))].slice(0, 60)
const paraRascunho = (c: OsConfig): Rascunho => {
  const { empresa_id: _e, ativo: _a, ...r } = c
  return { ...r, tiposTexto: c.tipos_equipamento.join('\n'), checklistTexto: c.checklist.join('\n') }
}

export function ConfiguracoesOrdensServico() {
  const { session } = useAuth()
  const empresaId = session && 'empresa_id' in session ? session.empresa_id : null
  const navigate = useNavigate()
  const op = useOperationToast()
  const { config, carregado, erro: erroModulo, recarregar } = useOsModulo(empresaId)
  const [r, setR] = useState<Rascunho | null>(null)
  const [salvosIds, setSalvosIds] = useState<string[]>([])
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!config) return
    setR(paraRascunho(config))
    setSalvosIds(config.status.map((s) => s.id))
  }, [config])

  const gravar = async (patch: Parameters<typeof salvarOsConfig>[1], ok: string) => {
    setSalvando(true)
    try {
      definirOsConfig(empresaId!, await salvarOsConfig(empresaId!, patch))
      setErro('')
      op.saved(ok)
    } catch (e) {
      setErro(mensagemErro(e))
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSalvando(false)
    }
  }

  const ativar = (s: SegmentoOs) => {
    const { id, nome: _n, ...modelo } = s
    void gravar({ ...modelo, segmento: id, ativo: true }, 'Módulo de ordens de serviço ativado.')
  }

  const salvar = (e: React.FormEvent) => {
    e.preventDefault()
    if (!r) return
    if (r.status.some((s) => !s.nome.trim())) return setErro('Todo status precisa de um nome.')
    const falta = ETAPAS.find((et) => !r.status.some((s) => s.etapa === et.id && s.ativo))
    if (falta) return setErro(`Deixe ao menos um status ativo na etapa "${falta.nome}".`)
    if (!r.rotulo_equipamento.trim() || !r.rotulo_serie.trim()) return setErro('Informe como chamar o equipamento e a identificação dele.')
    const { tiposTexto, checklistTexto, ...dados } = r
    void gravar({ ...dados, status: r.status.map((s) => ({ ...s, nome: s.nome.trim() })), tipos_equipamento: linhas(tiposTexto), checklist: linhas(checklistTexto) }, 'Configurações salvas.')
  }

  const muda = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((p) => (p ? { ...p, [k]: v } : p))
  const mudaStatus = (id: string, patch: Partial<OsStatus>) => muda('status', r!.status.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  const mover = (n: number, d: -1 | 1) => {
    const l = [...r!.status]
    ;[l[n], l[n + d]] = [l[n + d], l[n]]
    muda('status', l)
  }
  const inteiro = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.trunc(Number(v)) || min))

  return (
    <Layout>
      <div className="os-config">
        <div className="os-topo"><div><h1>Ordens de serviço</h1><p>Para lojas que fazem conserto, manutenção ou instalação.</p></div>{config?.ativo && <Button variant="secondary" onClick={() => navigate('/ordens-servico')}>Abrir ordens de serviço</Button>}</div>
        {(erro || erroModulo) && <Alert variant="error" style={{ marginBottom: 14 }}>{erro || erroModulo!.message} {!erro && <button type="button" className="os-link" onClick={() => void recarregar()}>Tentar de novo</button>}</Alert>}
        {!carregado && !erroModulo && <p className="os-carregando">Carregando...</p>}

        {carregado && !config && (
          <section className="os-card">
            <header><h2>Qual é o seu ramo?</h2></header>
            <div className="os-card-c">
              <p className="input-hint" style={{ margin: '0 0 14px' }}>Escolha para ativar o módulo já com checklist e tipos de equipamento prontos. Dá para mudar tudo depois.</p>
              <div className="os-segmentos">{SEGMENTOS.map((s) => <button key={s.id} type="button" disabled={salvando} onClick={() => ativar(s)}>{s.nome}</button>)}</div>
            </div>
          </section>
        )}

        {config && (
          <section className="os-card os-chave">
            <div><h2>Módulo {config.ativo ? 'ativado' : 'desligado'}</h2><p>{config.ativo ? 'Aparece no menu para o admin e para os usuários com a permissão "Ordens de serviço".' : 'Ninguém vê o módulo no menu. As ordens já criadas ficam guardadas.'}</p></div>
            <button type="button" className="os-switch" role="switch" aria-checked={config.ativo} aria-label="Ativar módulo de ordens de serviço" disabled={salvando} onClick={() => void gravar({ ativo: !config.ativo }, config.ativo ? 'Módulo desligado.' : 'Módulo ativado.')} />
          </section>
        )}

        {config?.ativo && r && (
          <>
            <form onSubmit={salvar}>
              <section className="os-card">
                <header><h2>Status</h2><Button size="sm" variant="secondary" leftIcon={<Plus size={15} />} onClick={() => muda('status', [...r.status, { id: crypto.randomUUID().slice(0, 8), nome: '', cor: '#0891b2', etapa: 'EXECUCAO', ativo: true }])}>Novo status</Button></header>
                <div className="os-card-c">
                  <p className="input-hint" style={{ margin: '0 0 8px' }}>O nome e a cor são seus. A etapa define o que acontece: em "Pronta" as peças saem do estoque e em "Entregue" a garantia começa.</p>
                  {r.status.map((s, n) => (
                    <div key={s.id} className={`os-status-linha${s.ativo ? '' : ' os-status-linha--off'}`}>
                      <input type="color" aria-label={`Cor de ${s.nome || 'novo status'}`} value={s.cor} onChange={(e) => mudaStatus(s.id, { cor: e.target.value })} />
                      <input className="os-in" aria-label="Nome do status" placeholder="Nome do status" maxLength={40} value={s.nome} onChange={(e) => mudaStatus(s.id, { nome: e.target.value })} />
                      <select className="os-in" aria-label={`Etapa de ${s.nome || 'novo status'}`} value={s.etapa} disabled={salvosIds.includes(s.id)} title={salvosIds.includes(s.id) ? 'A etapa não muda depois de salvar' : undefined} onChange={(e) => mudaStatus(s.id, { etapa: e.target.value as OsEtapa })}>{ETAPAS.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select>
                      <div className="os-acoes" style={{ gap: 0, flexWrap: 'nowrap' }}>
                        <button type="button" className="os-icone" aria-label={`Subir ${s.nome}`} disabled={n === 0} onClick={() => mover(n, -1)}><ArrowUp size={16} /></button>
                        <button type="button" className="os-icone" aria-label={`Descer ${s.nome}`} disabled={n === r.status.length - 1} onClick={() => mover(n, 1)}><ArrowDown size={16} /></button>
                        {salvosIds.includes(s.id) ? <label className="os-marca" style={{ fontSize: 13, marginLeft: 4 }}><input type="checkbox" checked={s.ativo} onChange={(e) => mudaStatus(s.id, { ativo: e.target.checked })} />Ativo</label>
                          : <button type="button" className="os-icone" aria-label="Remover status" onClick={() => muda('status', r.status.filter((x) => x.id !== s.id))}><Trash2 size={16} /></button>}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="os-card">
                <header><h2>Entrada do equipamento</h2></header>
                <div className="os-card-c os-grade">
                  <Campo rotulo="Como chamar" classe="c3"><input maxLength={40} value={r.rotulo_equipamento} onChange={(e) => muda('rotulo_equipamento', e.target.value)} /></Campo>
                  <Campo rotulo="Identificação" classe="c3" dica="Ex.: IMEI, placa ou nº de série"><input maxLength={40} value={r.rotulo_serie} onChange={(e) => muda('rotulo_serie', e.target.value)} /></Campo>
                  <Campo rotulo="Tipos" classe="c3 m6" dica="Um por linha"><textarea rows={7} value={r.tiposTexto} onChange={(e) => muda('tiposTexto', e.target.value)} /></Campo>
                  <Campo rotulo="Checklist de entrada" classe="c3 m6" dica="Um item por linha. Vazio não mostra o checklist."><textarea rows={7} value={r.checklistTexto} onChange={(e) => muda('checklistTexto', e.target.value)} /></Campo>
                </div>
              </section>

              <section className="os-card">
                <header><h2>Prazos, termos e impressão</h2></header>
                <div className="os-card-c os-grade">
                  <Campo rotulo="Garantia padrão (dias)"><input type="number" min={0} max={3650} value={r.garantia_dias} onChange={(e) => muda('garantia_dias', inteiro(e.target.value, 0, 3650))} /></Campo>
                  <Campo rotulo="Validade do orçamento (dias)"><input type="number" min={1} max={365} value={r.validade_orcamento_dias} onChange={(e) => muda('validade_orcamento_dias', inteiro(e.target.value, 1, 365))} /></Campo>
                  <Campo rotulo="Número da próxima OS"><input type="number" min={1} value={r.proximo_numero} onChange={(e) => muda('proximo_numero', inteiro(e.target.value, 1, 99999999))} /></Campo>
                  <Campo rotulo="Termos de entrada" classe="c6" dica="Saem no comprovante de entrada e aparecem quando o cliente assina."><textarea maxLength={6000} value={r.termos_entrada} onChange={(e) => muda('termos_entrada', e.target.value)} /></Campo>
                  <Campo rotulo="Termos de garantia" classe="c6" dica="Saem na OS completa e na página do cliente."><textarea maxLength={6000} value={r.termos_garantia} onChange={(e) => muda('termos_garantia', e.target.value)} /></Campo>
                  <label className="os-marca c3 m6"><input type="checkbox" checked={r.imprimir_duas_vias} onChange={(e) => muda('imprimir_duas_vias', e.target.checked)} /> Imprimir duas vias na folha A4</label>
                  <label className="os-marca c3 m6"><input type="checkbox" checked={r.imprimir_fotos} onChange={(e) => muda('imprimir_fotos', e.target.checked)} /> Incluir as fotos na impressão A4</label>
                </div>
              </section>

              <section className="os-card">
                <header><h2>Mensagens do WhatsApp</h2></header>
                <div className="os-card-c os-grade">
                  <p className="input-hint c6" style={{ margin: 0 }}>Usadas no botão "Avisar cliente", conforme a etapa. Deixe em branco para usar o texto padrão. Você pode usar: {VARIAVEIS_MENSAGEM.join(' ')}</p>
                  {ETAPAS.map((e) => <Campo key={e.id} rotulo={e.nome} classe="c3 m6"><textarea maxLength={1000} placeholder={MENSAGENS_PADRAO[e.id]} value={r.mensagens[e.id] ?? ''} onChange={(ev) => muda('mensagens', { ...r.mensagens, [e.id]: ev.target.value })} /></Campo>)}
                </div>
              </section>
              <div className="os-rodape"><Button type="submit" disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar configurações'}</Button></div>
            </form>
            <Catalogo empresaId={empresaId!} />
          </>
        )}
      </div>
    </Layout>
  )
}

function Catalogo({ empresaId }: { empresaId: string }) {
  const [lista, setLista] = useState<OsServico[] | null>(null)
  const [ed, setEd] = useState<{ id?: string; nome: string; preco: string }>({ nome: '', preco: '' })
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const agir = async (fn: () => Promise<void>) => {
    setOcupado(true)
    try {
      await fn()
      setLista(await listarServicosOs(empresaId))
      setErro('')
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setOcupado(false)
    }
  }
  useEffect(() => {
    void agir(async () => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId])
  const preco = lerNumero(ed.preco || '0')

  return (
    <section className="os-card" style={{ marginTop: 16 }}>
      <header><h2>Catálogo de serviços</h2></header>
      <div className="os-card-c">
        <p className="input-hint" style={{ margin: '0 0 12px' }}>Serviços com preço pronto para lançar na OS. Cada um é salvo na hora.</p>
        {erro && <Alert variant="error" style={{ marginBottom: 10 }}>{erro}</Alert>}
        <form className="os-filtros" onSubmit={(e) => { e.preventDefault(); if (ed.nome.trim() && preco !== null) void agir(async () => { await salvarServicoOs(empresaId, { id: ed.id, nome: ed.nome, preco }); setEd({ nome: '', preco: '' }) }) }}>
          <input className="os-in" style={{ flex: '3 1 200px', width: 'auto' }} aria-label="Nome do serviço" placeholder="Ex.: Troca de bateria" maxLength={200} value={ed.nome} onChange={(e) => setEd({ ...ed, nome: e.target.value })} />
          <input className="os-in" style={{ flex: '1 1 100px', width: 'auto' }} aria-label="Preço" inputMode="decimal" placeholder="Preço (R$)" value={ed.preco} onChange={(e) => setEd({ ...ed, preco: e.target.value })} />
          <Button type="submit" disabled={ocupado || !ed.nome.trim() || preco === null}>{ed.id ? 'Salvar' : 'Adicionar'}</Button>
          {ed.id && <Button variant="ghost" onClick={() => setEd({ nome: '', preco: '' })}>Cancelar</Button>}
        </form>
        {lista && lista.length > 0 && (
          <table className="os-tabela os-itens"><tbody>{lista.map((s) => (
            <tr key={s.id}><td>{s.nome}</td><td className="r">{brl(s.preco)}</td><td className="r"><button type="button" className="os-link" onClick={() => setEd({ id: s.id, nome: s.nome, preco: paraCampo(s.preco) })}>Editar</button> <button type="button" className="os-icone" aria-label={`Excluir ${s.nome}`} disabled={ocupado} onClick={() => void agir(() => excluirServicoOs(s.id))}><Trash2 size={16} /></button></td></tr>
          ))}</tbody></table>
        )}
      </div>
    </section>
  )
}
