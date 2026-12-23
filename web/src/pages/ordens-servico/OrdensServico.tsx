import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Columns3, List, Plus, Search, Settings, ShieldCheck, Wrench } from 'lucide-react'
import { Alert, Button, useOperationToast } from '../../components/ui'
import { OsPagina, StatusPill, mensagemErro, type OsSessao } from '../../components/ordens-servico/OsBase'
import { buscarOs, entreguesNoMes, listarOsEmAndamento, mudarStatusOs, statusDaOs, PRIORIDADES, type OsEtapa, type OsResumo } from '../../lib/ordens-servico-api'
import { brl, dataCurta, estaAtrasada, nomeEquipamento } from '../../lib/ordens-servico-utils'

type Aba = 'andamento' | 'ENTREGUE' | 'CANCELADA' | 'todas'
type Rapido = '' | 'atrasadas' | OsEtapa
const VISAO_KEY = 'agiliza:os:visao'
const PESO = { URGENTE: 0, ALTA: 1, NORMAL: 2, BAIXA: 3 }

export function OrdensServico() {
  return <OsPagina>{(s) => <Conteudo {...s} />}</OsPagina>
}

function lerVisao(): 'lista' | 'quadro' {
  try {
    return localStorage.getItem(VISAO_KEY) === 'quadro' ? 'quadro' : 'lista'
  } catch {
    return 'lista'
  }
}

function Conteudo({ empresaId, isAdmin, config, usuarios }: OsSessao) {
  const navigate = useNavigate()
  const op = useOperationToast()
  const [aba, setAba] = useState<Aba>('andamento')
  const [visao, setVisao] = useState(lerVisao)
  const [abertas, setAbertas] = useState<OsResumo[] | null>(null)
  const [mes, setMes] = useState<{ quantidade: number; total: number } | null>(null)
  const [erro, setErro] = useState('')
  const [termo, setTermo] = useState('')
  const [tecnico, setTecnico] = useState('')
  const [rapido, setRapido] = useState<Rapido>('')
  const [encerradas, setEncerradas] = useState<{ itens: OsResumo[]; temMais: boolean; pagina: number } | null>(null)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    try {
      const [lista, m] = await Promise.all([listarOsEmAndamento(empresaId), entreguesNoMes(empresaId)])
      setAbertas(lista)
      setMes(m)
      setErro('')
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }, [empresaId])

  useEffect(() => {
    void carregar()
    // Outro computador pode ter mexido: atualiza ao voltar para a aba do navegador.
    const aoVoltar = () => document.visibilityState === 'visible' && void carregar()
    document.addEventListener('visibilitychange', aoVoltar)
    return () => document.removeEventListener('visibilitychange', aoVoltar)
  }, [carregar])

  // Encerradas e "todas" podem ser muitas: a busca é feita no banco, por página.
  useEffect(() => {
    if (aba === 'andamento') return
    let valido = true
    setEncerradas(null)
    const t = window.setTimeout(() => {
      buscarOs(empresaId, { etapa: aba === 'todas' ? undefined : aba, termo })
        .then((r) => valido && setEncerradas({ ...r, pagina: 0 }))
        .catch((e) => valido && setErro(mensagemErro(e)))
    }, termo ? 300 : 0)
    return () => {
      valido = false
      window.clearTimeout(t)
    }
  }, [aba, termo, empresaId])

  const carregarMais = async () => {
    if (!encerradas || aba === 'andamento') return
    try {
      const r = await buscarOs(empresaId, { etapa: aba === 'todas' ? undefined : aba, termo, pagina: encerradas.pagina + 1 })
      setEncerradas({ itens: [...encerradas.itens, ...r.itens], temMais: r.temMais, pagina: encerradas.pagina + 1 })
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }

  const filtradas = useMemo(() => {
    const t = termo.trim().toLowerCase()
    return (abertas ?? [])
      .filter((o) => !tecnico || o.tecnico_id === tecnico)
      .filter((o) => !rapido || (rapido === 'atrasadas' ? estaAtrasada(o) : o.etapa === rapido))
      .filter((o) => !t || String(o.numero) === t || [o.cliente_nome, o.cliente_telefone, nomeEquipamento(o), o.equipamento_serie].some((v) => v?.toLowerCase().includes(t)))
      .sort((a, b) => PESO[a.prioridade] - PESO[b.prioridade] || b.numero - a.numero)
  }, [abertas, termo, tecnico, rapido])

  const lista = aba === 'andamento' ? (abertas ? filtradas : null) : encerradas?.itens ?? null
  const conta = (f: (o: OsResumo) => boolean) => (abertas ?? []).filter(f).length
  const nomeTecnico = (id: string | null) => usuarios.find((u) => u.id === id)?.nome ?? null
  const colunas = config.status.filter((s) => s.etapa !== 'ENTREGUE' && s.etapa !== 'CANCELADA' && (s.ativo || (abertas ?? []).some((o) => o.status_id === s.id)))

  const soltar = async (statusId: string) => {
    const os = abertas?.find((o) => o.id === arrastando)
    setArrastando(null)
    setAlvo(null)
    if (!os || os.status_id === statusId) return
    const destino = config.status.find((s) => s.id === statusId)!
    const anterior = abertas
    setAbertas((l) => l!.map((o) => (o.id === os.id ? { ...o, status_id: statusId, etapa: destino.etapa } : o)))
    try {
      await mudarStatusOs(os.id, statusId)
      op.saved(`OS ${os.numero}: ${destino.nome}.`)
      void carregar()
    } catch (e) {
      setAbertas(anterior)
      setErro(mensagemErro(e))
    }
  }

  const trocarVisao = (v: 'lista' | 'quadro') => {
    setVisao(v)
    try {
      localStorage.setItem(VISAO_KEY, v)
    } catch {
      // sem armazenamento local
    }
  }
  const filtrar = (r: Rapido) => {
    setAba('andamento')
    setRapido(rapido === r ? '' : r)
  }

  return (
    <>
      <div className="os-topo">
        <h1>Ordens de serviço</h1>
        <div className="os-acoes">
          {isAdmin && <Button variant="secondary" leftIcon={<Settings size={17} />} onClick={() => navigate('/configuracoes-loja/ordens-servico')}>Configurar</Button>}
          <Button leftIcon={<Plus size={18} />} onClick={() => navigate('/ordens-servico/nova')}>Nova OS</Button>
        </div>
      </div>

      {erro && <Alert variant="error" style={{ marginBottom: 14 }}>{erro}</Alert>}

      <div className="os-kpis">
        <button type="button" aria-pressed={rapido === '' && aba === 'andamento'} onClick={() => filtrar('')}><span>Em andamento</span><strong>{abertas?.length ?? '—'}</strong></button>
        <button type="button" aria-pressed={rapido === 'atrasadas'} onClick={() => filtrar('atrasadas')}><span>Atrasadas</span><strong className={conta(estaAtrasada) > 0 ? 'alerta' : ''}>{abertas ? conta(estaAtrasada) : '—'}</strong></button>
        <button type="button" aria-pressed={rapido === 'ORCAMENTO'} onClick={() => filtrar('ORCAMENTO')}><span>Aguardando cliente</span><strong>{abertas ? conta((o) => o.etapa === 'ORCAMENTO') : '—'}</strong></button>
        <button type="button" aria-pressed={rapido === 'PRONTA'} onClick={() => filtrar('PRONTA')}><span>Prontas</span><strong>{abertas ? conta((o) => o.etapa === 'PRONTA') : '—'}</strong></button>
        <div><span>Entregues no mês{mes ? ` (${mes.quantidade})` : ''}</span><strong>{mes ? brl(mes.total) : '—'}</strong></div>
      </div>

      <div className="os-filtros">
        <div className="os-busca">
          <Search size={17} aria-hidden="true" />
          <input className="os-in" type="search" aria-label="Buscar ordem de serviço" placeholder={`Nº, cliente, telefone ou ${config.rotulo_serie}`} value={termo} onChange={(e) => setTermo(e.target.value)} />
        </div>
        <select className="os-in os-in--auto" aria-label="Situação" value={aba} onChange={(e) => { setAba(e.target.value as Aba); setRapido('') }}>
          <option value="andamento">Em andamento</option><option value="ENTREGUE">Entregues</option><option value="CANCELADA">Canceladas</option><option value="todas">Todas</option>
        </select>
        {aba === 'andamento' && (
          <>
            <select className="os-in os-in--auto" aria-label="Técnico" value={tecnico} onChange={(e) => setTecnico(e.target.value)}>
              <option value="">Todos os técnicos</option>
              {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
            <div className="os-seg" role="group" aria-label="Modo de exibição">
              <button type="button" aria-pressed={visao === 'lista'} onClick={() => trocarVisao('lista')}><List size={16} /> Lista</button>
              <button type="button" aria-pressed={visao === 'quadro'} onClick={() => trocarVisao('quadro')}><Columns3 size={16} /> Quadro</button>
            </div>
          </>
        )}
      </div>

      {aba === 'andamento' && visao === 'quadro' && abertas && abertas.length > 0 ? (
        <div className="os-quadro">
          {colunas.map((s) => {
            const itens = filtradas.filter((o) => statusDaOs(config, o).id === s.id)
            return (
              <section
                key={s.id} className={`os-coluna${alvo === s.id ? ' os-coluna--alvo' : ''}`} aria-label={s.nome}
                onDragOver={(e) => { e.preventDefault(); if (alvo !== s.id) setAlvo(s.id) }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAlvo(null) }}
                onDrop={(e) => { e.preventDefault(); void soltar(s.id) }}
              >
                <header><StatusPill status={s} /> {itens.length}</header>
                <div className="os-coluna-lista">
                  {itens.map((o) => (
                    <Link key={o.id} to={`/ordens-servico/${o.id}`} className="os-cartao" draggable onDragStart={() => setArrastando(o.id)} onDragEnd={() => { setArrastando(null); setAlvo(null) }}>
                      <b><span>Nº {o.numero}</span>{o.total > 0 && <span>{brl(o.total)}</span>}</b>
                      <p>{o.cliente_nome}</p>
                      <p className="s">{nomeEquipamento(o)}</p>
                      <Etiquetas os={o} tecnico={nomeTecnico(o.tecnico_id)} />
                    </Link>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        <div className="os-card os-lista">
          {lista === null ? (
            !erro && <p className="os-carregando">Carregando...</p>
          ) : lista.length === 0 ? (
            <div className="os-vazio">
              <Wrench size={30} strokeWidth={1.5} />
              <strong>{termo || rapido || tecnico ? 'Nenhuma OS com esse filtro' : 'Nenhuma ordem de serviço aqui'}</strong>
              {!termo && !rapido && !tecnico && aba === 'andamento' && <Button onClick={() => navigate('/ordens-servico/nova')}>Abrir uma OS</Button>}
            </div>
          ) : (
            <table className="os-tabela">
              <thead><tr><th>Nº</th><th>Cliente</th><th>{config.rotulo_equipamento}</th><th>Status</th><th>Previsão</th><th className="r">Total</th></tr></thead>
              <tbody>
                {lista.map((o) => (
                  <tr key={o.id} onClick={() => navigate(`/ordens-servico/${o.id}`)}>
                    <td><Link to={`/ordens-servico/${o.id}`} onClick={(e) => e.stopPropagation()}>{o.numero}</Link></td>
                    <td>{o.cliente_nome}<span className="os-sub m-oculta">{o.cliente_telefone}</span></td>
                    <td>{nomeEquipamento(o)}<span className="os-sub">{o.defeito_relatado}</span></td>
                    <td><StatusPill status={statusDaOs(config, o)} /></td>
                    <td><Etiquetas os={o} tecnico={null} comData /></td>
                    <td className="r">{o.total > 0 ? brl(o.total) : '—'}{o.total_pago > 0 && o.total_pago < o.total && <span className="os-sub">falta {brl(o.total - o.total_pago)}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {aba !== 'andamento' && encerradas?.temMais && <div style={{ padding: 14, textAlign: 'center' }}><Button variant="secondary" onClick={() => void carregarMais()}>Carregar mais</Button></div>}
        </div>
      )}
    </>
  )
}

function Etiquetas({ os, tecnico, comData }: { os: OsResumo; tecnico: string | null; comData?: boolean }) {
  return (
    <div className="os-acoes" style={{ gap: 5 }}>
      {estaAtrasada(os) ? <span className="os-tag os-tag--alerta">Atrasada: {dataCurta(os.previsao_entrega)}</span> : os.previsao_entrega && os.etapa !== 'ENTREGUE' && os.etapa !== 'CANCELADA' ? <span className="os-tag">{dataCurta(os.previsao_entrega)}</span> : comData && os.entregue_em ? <span className="os-tag">Entregue {dataCurta(os.entregue_em)}</span> : null}
      {(os.prioridade === 'URGENTE' || os.prioridade === 'ALTA') && <span className="os-tag os-tag--aviso">{PRIORIDADES[os.prioridade]}</span>}
      {os.orcamento_status === 'REPROVADO' && os.etapa === 'ORCAMENTO' && <span className="os-tag os-tag--alerta">Reprovado</span>}
      {os.os_origem_id && <span className="os-tag" title="Retorno em garantia"><ShieldCheck size={12} /> Garantia</span>}
      {tecnico && <span className="os-tag">{tecnico}</span>}
    </div>
  )
}
