import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Link2, Pencil, Printer, RotateCcw, ShieldCheck, X } from 'lucide-react'
import { IconeWhatsApp } from '../../components/SuporteWhatsApp'
import { Alert, Button, ConfirmDialog, Dialog, useOperationToast } from '../../components/ui'
import { Campo, OsPagina, StatusPill, mensagemErro, type OsSessao } from '../../components/ordens-servico/OsBase'
import { OsItensCard } from '../../components/ordens-servico/OsItensCard'
import { OsAnexosCard } from '../../components/ordens-servico/OsAnexosCard'
import { useEmpresaTheme } from '../../hooks/useEmpresaTheme'
import { labelFormaPagamento } from '../../lib/forma-pagamento-labels'
import {
  ETAPAS, FORMAS_PAGAMENTO_OS, PRIORIDADES, adicionarNotaOs, atualizarOs, carregarOs, estornarPagamentoOs, mudarStatusOs, outrasOs,
  registrarPagamentoOs, reprovarOrcamentoOs, statusDaOs, type OsCompleta, type OsPagamento, type OsResumo, type OsStatus,
} from '../../lib/ordens-servico-api'
import { IMPRESSOS, imprimirOs, type OsImpresso } from '../../lib/ordens-servico-print'
import { brl, dataCurta, dataHora, estaAtrasada, lerNumero, linkPublico, linkWhatsApp, mensagemDaOs, nomeEquipamento, paraCampo } from '../../lib/ordens-servico-utils'

export function OrdemServicoDetalhe() {
  const { id = '' } = useParams()
  return <OsPagina>{(s) => <Detalhe key={id} {...s} id={id} />}</OsPagina>
}

type Janela = 'status' | 'pagamento' | 'desconto' | 'nova' | 'reprovar' | null

function Detalhe({ id, config, usuarios, podeEstornar }: OsSessao & { id: string }) {
  const navigate = useNavigate()
  const op = useOperationToast()
  const { state } = useLocation() as { state: { nova?: boolean; falhas?: string[] } | null }
  const { config: empresa } = useEmpresaTheme()
  const [dados, setDados] = useState<OsCompleta | null>(null)
  const [outras, setOutras] = useState<OsResumo[]>([])
  const [erro, setErro] = useState(state?.falhas?.length ? `A OS foi aberta, mas houve falha nas fotos: ${state.falhas.join(' ')}` : '')
  const [janela, setJanela] = useState<Janela>(state?.nova ? 'nova' : null)
  const [menu, setMenu] = useState(false)
  const [laudo, setLaudo] = useState<string | null>(null)
  const [nota, setNota] = useState('')
  const [notaPublica, setNotaPublica] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [estornar, setEstornar] = useState<OsPagamento | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const carregar = useCallback(async () => {
    try {
      const d = await carregarOs(id)
      if (!d) throw new Error('Ordem de serviço não encontrada.')
      setDados(d)
      outrasOs(d.os).then(setOutras).catch(() => undefined)
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }, [id])
  useEffect(() => {
    void carregar()
    if (state) window.history.replaceState({ ...window.history.state, usr: null }, '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregar])

  useEffect(() => {
    if (!menu) return
    const fora = (e: PointerEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false)
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [menu])

  if (!dados) return erro ? <Alert variant="error">{erro} <Link to="/ordens-servico">Voltar para a lista</Link></Alert> : <p className="os-carregando">Carregando...</p>

  const { os, itens, pagamentos, anexos, historico } = dados
  const status = statusDaOs(config, os)
  const saldo = os.total - os.total_pago
  const encerrada = os.etapa === 'ENTREGUE' || os.etapa === 'CANCELADA'
  const editavel = ['ABERTA', 'ORCAMENTO', 'EXECUCAO'].includes(os.etapa)
  const nomeUsuario = (u: string | null) => usuarios.find((x) => x.id === u)?.nome ?? null
  const hoje = new Date().toLocaleDateString('sv-SE')
  const emGarantia = os.etapa === 'ENTREGUE' && !!os.garantia_ate && os.garantia_ate >= hoje
  const mudouAposAprovar = editavel && os.orcamento_status === 'APROVADO' && os.orcamento_valor_aprovado !== null && Number(os.orcamento_valor_aprovado) !== os.total
  const aprovado = config.status.find((s) => s.etapa === 'EXECUCAO' && s.ativo)

  /** Executa, recarrega e avisa. Devolve true se deu certo. */
  const agir = async (fn: () => Promise<unknown>, ok: string): Promise<boolean> => {
    setOcupado(true)
    try {
      await fn()
      setErro('')
      op.saved(ok)
      await carregar()
      return true
    } catch (e) {
      setErro(mensagemErro(e))
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return false
    } finally {
      setOcupado(false)
    }
  }
  const imprimir = async (tipo: OsImpresso) => {
    setMenu(false)
    try {
      await imprimirOs(tipo, { dados, config, empresa, tecnico: nomeUsuario(os.tecnico_id), atendente: nomeUsuario(os.atendente_id) })
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }
  const whatsapp = () => window.open(linkWhatsApp(os.cliente_telefone!, mensagemDaOs(os, config, empresa?.nome ?? 'nossa loja')), '_blank', 'noopener')
  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(linkPublico(os))
      op.saved('Link de acompanhamento copiado.')
    } catch {
      setErro('Não foi possível copiar o link.')
    }
  }

  const dado = (n: string, v: string | null | undefined, c = '') => (v ? <div className={c}><dt>{n}</dt><dd>{v}</dd></div> : null)

  return (
    <>
      <Link className="os-voltar" to="/ordens-servico"><ArrowLeft size={16} /> Voltar para ordens de serviço</Link>
      <div className="os-topo">
        <div>
          <div className="os-acoes"><h1>OS nº {os.numero}</h1><StatusPill status={status} />
            {estaAtrasada(os) && <span className="os-tag os-tag--alerta">Atrasada</span>}
            {os.prioridade !== 'NORMAL' && <span className="os-tag os-tag--aviso">Prioridade {PRIORIDADES[os.prioridade].toLowerCase()}</span>}
            {os.os_origem_id && <Link className="os-tag" to={`/ordens-servico/${os.os_origem_id}`}><ShieldCheck size={12} /> Retorno em garantia</Link>}
          </div>
          <p>{os.cliente_nome} · {nomeEquipamento(os)}</p>
        </div>
        <div className="os-acoes">
          {os.cliente_telefone && <Button variant="secondary" leftIcon={<IconeWhatsApp size={17} />} onClick={whatsapp}>Avisar cliente</Button>}
          <div className="os-menu" ref={menuRef}>
            <Button variant="secondary" leftIcon={<Printer size={17} />} aria-expanded={menu} onClick={() => setMenu(!menu)}>Imprimir</Button>
            {menu && <div>{IMPRESSOS.map((i) => <button key={i.id} type="button" onClick={() => void imprimir(i.id)}>{i.nome}<small>{i.ajuda}</small></button>)}</div>}
          </div>
          <Button onClick={() => setJanela('status')}>Mudar status</Button>
        </div>
      </div>

      {erro && <Alert variant="error" style={{ marginBottom: 14 }}>{erro}</Alert>}

      <ol className="os-passos" aria-label="Andamento">
        {ETAPAS.filter((e) => e.id !== 'CANCELADA').map((e, n, l) => {
          const atual = l.findIndex((x) => x.id === os.etapa)
          return <li key={e.id} className={n === atual ? 'atual' : n < atual ? 'feito' : ''} aria-current={n === atual ? 'step' : undefined}>{e.nome}</li>
        })}
        {os.etapa === 'CANCELADA' && <li className="fim" aria-current="step">{status.nome}</li>}
      </ol>

      {os.etapa === 'ORCAMENTO' && os.orcamento_status === 'PENDENTE' && (
        <Alert variant="info" title={`Orçamento de ${brl(os.total)} aguardando o cliente`} style={{ marginBottom: 16 }}>
          Vale até {dataCurta(os.orcamento_validade)}. O cliente pode responder pelo link, ou registre a resposta aqui.
          <div className="os-acoes" style={{ marginTop: 10 }}>
            <Button size="sm" leftIcon={<Check size={15} />} disabled={ocupado || !aprovado} onClick={() => void agir(() => mudarStatusOs(os.id, aprovado!.id), 'Orçamento aprovado.')}>Cliente aprovou</Button>
            <Button size="sm" variant="secondary" leftIcon={<X size={15} />} disabled={ocupado} onClick={() => setJanela('reprovar')}>Cliente reprovou</Button>
            <Button size="sm" variant="ghost" leftIcon={<Link2 size={15} />} onClick={() => void copiarLink()}>Copiar link</Button>
          </div>
        </Alert>
      )}
      {os.etapa === 'ORCAMENTO' && os.orcamento_status === 'REPROVADO' && <Alert variant="warning" title="Orçamento reprovado" style={{ marginBottom: 16 }}>Ajuste os valores e mude o status para enviar de novo, ou encerre a OS.</Alert>}
      {mudouAposAprovar && <Alert variant="warning" style={{ marginBottom: 16 }}>O cliente aprovou {brl(Number(os.orcamento_valor_aprovado))}, mas o total agora é {brl(os.total)}. Combine a mudança antes de continuar.</Alert>}
      {emGarantia && (
        <Alert variant="success" title={`Em garantia até ${dataCurta(os.garantia_ate)}`} style={{ marginBottom: 16 }}>
          <Button size="sm" variant="secondary" style={{ marginTop: 6 }} leftIcon={<ShieldCheck size={15} />} onClick={() => navigate(`/ordens-servico/nova?garantia=${os.id}`)}>Abrir retorno em garantia</Button>
        </Alert>
      )}

      <div className="os-detalhe">
        <div>
          <section className="os-card">
            <header><h2>{config.rotulo_equipamento}</h2>{!encerrada && <Button size="sm" variant="secondary" leftIcon={<Pencil size={15} />} onClick={() => navigate(`/ordens-servico/${os.id}/editar`)}>Editar</Button>}</header>
            <div className="os-card-c">
              <dl className="os-dados">
                {dado('Tipo', os.equipamento_tipo)}{dado('Marca', os.equipamento_marca)}{dado('Modelo', os.equipamento_modelo)}
                {dado(config.rotulo_serie, os.equipamento_serie)}{dado('Cor', os.equipamento_cor)}{dado('Senha', os.equipamento_senha)}
                {dado('Defeito relatado', os.defeito_relatado, 'c3')}{dado('Acessórios', os.acessorios, 'c3')}{dado('Estado de conservação', os.condicoes, 'c3')}
                {dado('Observações', os.observacoes, 'c3')}{dado('Observações internas', os.observacoes_internas, 'c3')}
              </dl>
              {os.checklist.some((c) => c.situacao !== 'NAO_TESTADO') && (
                <div className="os-acoes" style={{ gap: 6, marginTop: 14 }} aria-label="Checklist de entrada">
                  {os.checklist.map((c) => <span key={c.item} className={`os-tag${c.situacao === 'DEFEITO' ? ' os-tag--alerta' : c.situacao === 'OK' ? ' os-tag--ok' : ''}`}>{c.item}: {c.situacao === 'OK' ? 'OK' : c.situacao === 'DEFEITO' ? 'defeito' : 'não testado'}</span>)}
                </div>
              )}
            </div>
          </section>

          <section className="os-card">
            <header><h2>Laudo técnico</h2></header>
            <div className="os-card-c os-campo">
              <textarea aria-label="Laudo técnico" value={laudo ?? os.laudo_tecnico ?? ''} maxLength={8000} disabled={encerrada} placeholder={encerrada ? 'Sem laudo.' : 'O que foi encontrado e o que foi feito. O cliente vê este texto no orçamento e na OS impressa.'} onChange={(e) => setLaudo(e.target.value)} />
              {laudo !== null && laudo !== (os.laudo_tecnico ?? '') && (
                <div className="os-acoes"><Button size="sm" disabled={ocupado} onClick={async () => { if (await agir(() => atualizarOs(os.id, { laudo_tecnico: laudo }), 'Laudo salvo.')) setLaudo(null) }}>Salvar laudo</Button><Button size="sm" variant="ghost" onClick={() => setLaudo(null)}>Descartar</Button></div>
              )}
            </div>
          </section>

          <OsItensCard os={os} itens={itens} editavel={editavel} onMudou={carregar} />
          <OsAnexosCard os={os} anexos={anexos} config={config} onMudou={carregar} />
        </div>

        <div className="os-lado">
          <section className="os-card">
            <header><h2>Valores</h2></header>
            <div className="os-card-c os-totais">
              <div><span>Serviços</span><span>{brl(os.total_servicos)}</span></div>
              <div><span>Peças</span><span>{brl(os.total_pecas)}</span></div>
              <div><span>Desconto</span>{encerrada || itens.length === 0 ? <span>{brl(os.desconto)}</span> : <button type="button" className="os-link" onClick={() => setJanela('desconto')}>{os.desconto > 0 ? `-${brl(os.desconto)}` : 'Aplicar'}</button>}</div>
              <div className="t"><span>Total</span><span>{brl(os.total)}</span></div>
              {pagamentos.map((p) => (
                <div key={p.id}>
                  <span>{p.estornado_em ? <s>{labelFormaPagamento(p.forma)} {dataCurta(p.created_at)}</s> : `${labelFormaPagamento(p.forma)} ${dataCurta(p.created_at)}`}{p.observacao && <><br /><small>{p.observacao}</small></>}</span>
                  <span>{p.estornado_em ? <s>{brl(p.valor)}</s> : brl(p.valor)}{podeEstornar && !p.estornado_em && <button type="button" className="os-icone" style={{ padding: 3, marginLeft: 4 }} aria-label={`Estornar ${brl(p.valor)}`} title="Estornar" onClick={() => setEstornar(p)}><RotateCcw size={14} /></button>}</span>
                </div>
              ))}
              {(os.total_pago > 0 || saldo > 0) && <div className="saldo"><span>{saldo < 0 ? 'Pago a mais' : saldo === 0 ? 'Quitada' : 'Falta receber'}</span><span>{brl(Math.abs(saldo))}</span></div>}
              {os.etapa !== 'CANCELADA' && (saldo > 0 || os.total === 0) && <Button fullWidth variant="secondary" style={{ marginTop: 12 }} onClick={() => setJanela('pagamento')}>{os.total === 0 ? 'Receber sinal' : 'Receber pagamento'}</Button>}
            </div>
          </section>

          <section className="os-card">
            <header><h2>Cliente e prazos</h2></header>
            <div className="os-card-c">
              <dl className="os-dados">
                {dado('Nome', os.cliente_nome)}{dado('Telefone', os.cliente_telefone)}{dado('CPF / CNPJ', os.cliente_documento)}{dado('E-mail', os.cliente_email)}{dado('Endereço', os.cliente_endereco)}
                {dado('Técnico', nomeUsuario(os.tecnico_id) ?? 'Não definido')}{dado('Entrada', `${dataHora(os.created_at)}${nomeUsuario(os.atendente_id) ? ` com ${nomeUsuario(os.atendente_id)}` : ''}`)}
                {dado('Previsão', os.previsao_entrega ? dataHora(os.previsao_entrega) : null)}{dado('Entregue', os.entregue_em ? dataHora(os.entregue_em) : null)}
                {dado('Orçamento respondido por', os.orcamento_respondido_por)}
                {dado('Garantia', os.garantia_ate ? `Até ${dataCurta(os.garantia_ate)}` : os.garantia_dias > 0 ? `${os.garantia_dias} dias após a entrega` : 'Sem garantia')}
              </dl>
              <button type="button" className="os-link" style={{ marginTop: 14, fontSize: 13 }} onClick={() => void copiarLink()}>Copiar link de acompanhamento</button>
            </div>
          </section>

          {outras.length > 0 && (
            <section className="os-card">
              <header><h2>Outras OS deste cliente ou {config.rotulo_equipamento.toLowerCase()}</h2></header>
              <div className="os-card-c os-relacionadas">{outras.map((o) => <Link key={o.id} to={`/ordens-servico/${o.id}`}><span><b>Nº {o.numero}</b> · {nomeEquipamento(o)}<br /><small>{dataCurta(o.created_at)}</small></span><StatusPill status={statusDaOs(config, o)} /></Link>)}</div>
            </section>
          )}

          <section className="os-card">
            <header><h2>Histórico</h2></header>
            <div className="os-card-c">
              <form className="os-campo" style={{ marginBottom: 18 }} onSubmit={async (e) => { e.preventDefault(); if (await agir(() => adicionarNotaOs(os.id, nota, notaPublica), 'Anotação salva.')) { setNota(''); setNotaPublica(false) } }}>
                <textarea style={{ minHeight: 58 }} aria-label="Nova anotação" placeholder="Escreva uma anotação" maxLength={2000} value={nota} onChange={(e) => setNota(e.target.value)} />
                {nota.trim() && <><label className="os-marca"><input type="checkbox" checked={notaPublica} onChange={(e) => setNotaPublica(e.target.checked)} /> Mostrar ao cliente no link</label><Button type="submit" size="sm" disabled={ocupado}>Salvar anotação</Button></>}
              </form>
              <ul className="os-linha">
                {historico.map((h) => <li key={h.id} style={h.cor ? ({ '--c': h.cor } as React.CSSProperties) : undefined}><p>{h.descricao}</p><small>{dataHora(h.created_at)}{h.usuario_nome && ` · ${h.usuario_nome}`}{h.tipo === 'NOTA' && h.publico && ' · visível ao cliente'}</small></li>)}
              </ul>
            </div>
          </section>
        </div>
      </div>

      {janela === 'nova' && (
        <Dialog open onClose={() => setJanela(null)} title={`OS nº ${os.numero} aberta`} footer={<Button onClick={() => setJanela(null)}>Ver a OS</Button>}>
          <div className="os-opcoes">
            {(['entrada', 'cupom', 'etiqueta'] as const).map((t) => { const i = IMPRESSOS.find((x) => x.id === t)!; return <button key={t} type="button" onClick={() => void imprimir(t)}><span>{i.nome}<br /><small>{i.ajuda}</small></span><Printer size={18} /></button> })}
            {os.cliente_telefone && <button type="button" onClick={whatsapp}><span>Avisar pelo WhatsApp<br /><small>Com o link para acompanhar</small></span><IconeWhatsApp size={18} /></button>}
          </div>
        </Dialog>
      )}
      {janela === 'status' && <StatusDialog status={config.status} atualId={status.id} saldo={saldo} pago={os.total_pago} semItens={itens.length === 0} ocupado={ocupado} onFechar={() => setJanela(null)} onSalvar={async (s, obs) => { if (await agir(() => mudarStatusOs(os.id, s.id, obs), `Status: ${s.nome}.`)) setJanela(null); else setJanela(null) }} />}
      {janela === 'pagamento' && <PagamentoDialog saldo={os.total > 0 ? saldo : null} ocupado={ocupado} onFechar={() => setJanela(null)} onSalvar={async (f, v, o) => { await agir(() => registrarPagamentoOs(os.id, f, v, o), 'Pagamento registrado.'); setJanela(null) }} />}
      {janela === 'desconto' && <ValorDialog titulo="Desconto na OS" rotulo="Desconto (R$)" inicial={os.desconto} maximo={os.total_servicos + os.total_pecas} ocupado={ocupado} onFechar={() => setJanela(null)} onSalvar={async (v) => { await agir(() => atualizarOs(os.id, { desconto: v }), 'Desconto salvo.'); setJanela(null) }} />}
      {janela === 'reprovar' && <ReprovarDialog ocupado={ocupado} onFechar={() => setJanela(null)} onSalvar={async (m) => { await agir(() => reprovarOrcamentoOs(os.id, m), 'Reprovação registrada.'); setJanela(null) }} />}
      <ConfirmDialog open={!!estornar} onClose={() => setEstornar(null)} title="Estornar pagamento" variant="danger" confirmLabel="Estornar" loading={ocupado}
        message={estornar ? `${brl(estornar.valor)} (${labelFormaPagamento(estornar.forma)}) volta para o saldo da OS.${estornar.forma === 'DINHEIRO' ? ' O valor sai do caixa aberto como sangria.' : ' A devolução no banco ou na maquininha é feita por você.'}` : ''}
        onConfirm={async () => { await agir(() => estornarPagamentoOs(estornar!.id), 'Pagamento estornado.') }} />
    </>
  )
}

function StatusDialog({ status, atualId, saldo, pago, semItens, ocupado, onFechar, onSalvar }: {
  status: OsStatus[]; atualId: string; saldo: number; pago: number; semItens: boolean; ocupado: boolean; onFechar: () => void; onSalvar: (s: OsStatus, obs: string) => Promise<void>
}) {
  const [novo, setNovo] = useState<OsStatus | null>(null)
  const [obs, setObs] = useState('')
  return (
    <Dialog open size="wide" onClose={onFechar} title="Mudar status" footer={<><Button variant="secondary" onClick={onFechar} disabled={ocupado}>Cancelar</Button><Button disabled={!novo || ocupado} onClick={() => void onSalvar(novo!, obs)}>{ocupado ? 'Salvando...' : 'Confirmar'}</Button></>}>
      <div className="os-bloco-dialogo">
        <div className="os-opcoes">
          {status.filter((s) => s.ativo && s.id !== atualId).map((s) => <button key={s.id} type="button" aria-pressed={novo?.id === s.id} onClick={() => setNovo(s)}><StatusPill status={s} /><small>{ETAPAS.find((e) => e.id === s.etapa)?.ajuda}</small></button>)}
        </div>
        {novo?.etapa === 'ORCAMENTO' && semItens && <Alert variant="warning">Ainda não há serviços nem peças lançados. O cliente vai ver um orçamento de R$ 0,00.</Alert>}
        {novo?.etapa === 'ENTREGUE' && saldo > 0 && <Alert variant="warning">Ainda faltam {brl(saldo)} a receber desta OS.</Alert>}
        {novo?.etapa === 'CANCELADA' && pago > 0 && <Alert variant="warning">Esta OS tem {brl(pago)} recebidos. Se for devolver, faça o estorno em Valores.</Alert>}
        <Campo rotulo="Observação" dica="Só a equipe vê"><textarea value={obs} maxLength={2000} style={{ minHeight: 60 }} onChange={(e) => setObs(e.target.value)} /></Campo>
      </div>
    </Dialog>
  )
}

function PagamentoDialog({ saldo, ocupado, onFechar, onSalvar }: { saldo: number | null; ocupado: boolean; onFechar: () => void; onSalvar: (forma: string, valor: number, obs: string) => Promise<void> }) {
  const [forma, setForma] = useState<string>('PIX')
  const [valor, setValor] = useState(saldo ? paraCampo(saldo) : '')
  const [obs, setObs] = useState('')
  const v = lerNumero(valor)
  const alto = saldo !== null && v !== null && v > saldo + 0.001
  return (
    <Dialog open onClose={onFechar} title={saldo === null ? 'Receber sinal' : 'Receber pagamento'} footer={<><Button variant="secondary" onClick={onFechar} disabled={ocupado}>Cancelar</Button><Button disabled={!v || alto || ocupado} onClick={() => void onSalvar(forma, v!, obs)}>{ocupado ? 'Salvando...' : `Receber ${v ? brl(v) : ''}`}</Button></>}>
      <div className="os-bloco-dialogo">
        <div className="os-segmentos" role="group" aria-label="Forma de pagamento">{FORMAS_PAGAMENTO_OS.map((f) => <button key={f} type="button" aria-pressed={forma === f} onClick={() => setForma(f)}>{labelFormaPagamento(f)}</button>)}</div>
        <Campo rotulo="Valor (R$)" dica={alto ? `O saldo é ${brl(saldo!)}.` : forma === 'DINHEIRO' ? 'Entra como suprimento no caixa aberto.' : undefined}><input autoFocus inputMode="decimal" value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value)} /></Campo>
        <Campo rotulo="Observação"><input value={obs} maxLength={200} placeholder="Ex.: 3x no cartão" onChange={(e) => setObs(e.target.value)} /></Campo>
      </div>
    </Dialog>
  )
}

function ValorDialog({ titulo, rotulo, inicial, maximo, ocupado, onFechar, onSalvar }: { titulo: string; rotulo: string; inicial: number; maximo: number; ocupado: boolean; onFechar: () => void; onSalvar: (v: number) => Promise<void> }) {
  const [valor, setValor] = useState(inicial ? paraCampo(inicial) : '')
  const v = lerNumero(valor || '0')
  return (
    <Dialog open onClose={onFechar} title={titulo} footer={<><Button variant="secondary" onClick={onFechar} disabled={ocupado}>Cancelar</Button><Button disabled={v === null || v > maximo || ocupado} onClick={() => void onSalvar(v!)}>Salvar</Button></>}>
      <Campo rotulo={rotulo} dica={`Máximo: ${brl(maximo)}`}><input autoFocus inputMode="decimal" value={valor} placeholder="0,00" onChange={(e) => setValor(e.target.value)} /></Campo>
    </Dialog>
  )
}

function ReprovarDialog({ ocupado, onFechar, onSalvar }: { ocupado: boolean; onFechar: () => void; onSalvar: (m: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState('')
  return (
    <Dialog open onClose={onFechar} title="Cliente reprovou o orçamento" footer={<><Button variant="secondary" onClick={onFechar} disabled={ocupado}>Cancelar</Button><Button disabled={ocupado} onClick={() => void onSalvar(motivo)}>Registrar reprovação</Button></>}>
      <Campo rotulo="Motivo" dica="Opcional. Fica no histórico interno."><textarea autoFocus value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} /></Campo>
    </Dialog>
  )
}
