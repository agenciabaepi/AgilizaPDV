import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Alert, Button } from '../../components/ui'
import { ETAPAS, consultarOsPublica, responderOrcamentoPublico, type OsPublica } from '../../lib/ordens-servico-api'
import { brl, dataCurta, dataHora, linkWhatsApp } from '../../lib/ordens-servico-utils'
import { Campo, mensagemErro } from '../../components/ordens-servico/OsBase'

/** Página que o cliente abre pelo link do WhatsApp ou QR code: acompanha a OS e responde o orçamento. */
export function OrdemServicoPublica() {
  const { token = '' } = useParams()
  const [os, setOs] = useState<OsPublica | null | undefined>(undefined)
  const [erro, setErro] = useState('')
  const [resposta, setResposta] = useState<'aprovar' | 'reprovar' | null>(null)
  const [nome, setNome] = useState('')
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      setOs(await consultarOsPublica(token))
      setErro('')
    } catch (e) {
      setErro(mensagemErro(e))
    }
  }, [token])
  useEffect(() => void carregar(), [carregar])
  useEffect(() => {
    if (os) document.title = `OS nº ${os.numero} · ${os.loja.nome}`
  }, [os])

  if (os === undefined || os === null) {
    return <main className="osp"><div className="osp-c">{erro ? <Alert variant="error">{erro} <button type="button" className="os-link" onClick={() => void carregar()}>Tentar de novo</button></Alert> : os === null ? <div className="os-vazio"><strong>Ordem de serviço não encontrada</strong><p>Confira se o link está completo ou fale com a loja.</p></div> : <p className="os-carregando">Carregando...</p>}</div></main>
  }

  const responder = async (e: React.FormEvent) => {
    e.preventDefault()
    setEnviando(true)
    try {
      await responderOrcamentoPublico(token, resposta === 'aprovar', nome, os.total, motivo)
      setResposta(null)
      await carregar()
    } catch (err) {
      await carregar()
      setErro(mensagemErro(err))
    } finally {
      setEnviando(false)
    }
  }
  const passos = ETAPAS.filter((e) => e.id !== 'CANCELADA')
  const atual = passos.findIndex((e) => e.id === os.etapa)
  const saldo = os.total - os.total_pago
  const podeResponder = os.etapa === 'ORCAMENTO' && os.orcamento_status === 'PENDENTE'

  return (
    <main className="osp">
      <div className="osp-c">
        <div className="osp-loja">{os.loja.logo ? <img src={os.loja.logo} alt={os.loja.nome} /> : os.loja.nome}</div>
        <section className="os-card osp-situacao">
          <p>Olá, {os.cliente}. Sua OS nº {os.numero} está em:</p>
          <h1 style={{ color: os.status?.cor }}>{os.status?.nome ?? ETAPAS.find((e) => e.id === os.etapa)?.nome}</h1>
          <p>{os.equipamento}</p>
          {os.previsao_entrega && !['PRONTA', 'ENTREGUE', 'CANCELADA'].includes(os.etapa) && <p>Previsão: {dataHora(os.previsao_entrega)}</p>}
          {os.garantia_ate && <p>Garantia até {dataCurta(os.garantia_ate)}</p>}
          {atual >= 0 && <ol className="os-passos">{passos.map((p, n) => <li key={p.id} className={n === atual ? 'atual' : n < atual ? 'feito' : ''}>{p.nome}</li>)}</ol>}
        </section>

        {erro && <Alert variant="error" style={{ marginBottom: 14 }}>{erro}</Alert>}

        {(os.itens.length > 0 || podeResponder) && (
          <section className="os-card">
            <header><h2>{podeResponder ? 'Orçamento' : 'Serviços e peças'}</h2></header>
            <div className="os-card-c">
              {os.laudo_tecnico && <p style={{ margin: '0 0 12px', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{os.laudo_tecnico}</p>}
              <table className="os-tabela os-itens"><tbody>{os.itens.map((i, n) => <tr key={n}><td>{Number(i.quantidade) !== 1 && `${Number(i.quantidade).toLocaleString('pt-BR')} × `}{i.descricao}</td><td className="r">{brl(i.total)}</td></tr>)}</tbody></table>
              <div className="os-totais">
                {os.desconto > 0 && <div><span>Desconto</span><span>-{brl(os.desconto)}</span></div>}
                <div className="t"><span>Total</span><span>{brl(os.total)}</span></div>
                {os.total_pago > 0 && <><div><span>Pago</span><span>{brl(os.total_pago)}</span></div><div className="saldo"><span>Falta pagar</span><span>{brl(Math.max(saldo, 0))}</span></div></>}
              </div>
              {podeResponder && (os.orcamento_expirado ? <Alert variant="warning" style={{ marginTop: 14 }}>Este orçamento venceu em {dataCurta(os.orcamento_validade)}. Fale com a loja para atualizar.</Alert> : (
                <form className="osp-responde" onSubmit={responder}>
                  {!resposta ? <><Button type="button" size="lg" onClick={() => setResposta('aprovar')}>Aprovar orçamento</Button><Button type="button" size="lg" variant="ghost" onClick={() => setResposta('reprovar')}>Não aprovar</Button><p className="input-hint" style={{ textAlign: 'center', margin: 0 }}>Válido até {dataCurta(os.orcamento_validade)}</p></> : (
                    <>
                      <Campo rotulo="Seu nome completo"><input autoFocus autoComplete="name" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} /></Campo>
                      {resposta === 'reprovar' && <Campo rotulo="Motivo (opcional)"><textarea value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} /></Campo>}
                      <Button type="submit" size="lg" disabled={enviando || nome.trim().length < 3}>{enviando ? 'Enviando...' : resposta === 'aprovar' ? `Confirmar aprovação de ${brl(os.total)}` : 'Confirmar que não aprovo'}</Button>
                      <Button type="button" variant="ghost" onClick={() => setResposta(null)} disabled={enviando}>Voltar</Button>
                    </>
                  )}
                </form>
              ))}
              {os.etapa === 'ORCAMENTO' && os.orcamento_status === 'REPROVADO' && <Alert variant="info" style={{ marginTop: 14 }}>Você não aprovou este orçamento. A loja vai entrar em contato.</Alert>}
            </div>
          </section>
        )}

        <section className="os-card">
          <header><h2>Andamento</h2></header>
          <div className="os-card-c"><ul className="os-linha">{os.historico.map((h, n) => <li key={n} style={h.cor ? ({ '--c': h.cor } as React.CSSProperties) : undefined}><p>{h.descricao}</p><small>{dataHora(h.created_at)}</small></li>)}</ul></div>
        </section>
        <section className="os-card">
          <header><h2>O que você pediu</h2></header>
          <div className="os-card-c" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{os.defeito_relatado}</div>
        </section>
        {os.etapa === 'ENTREGUE' && os.termos_garantia && <section className="os-card"><header><h2>Termos da garantia</h2></header><div className="os-card-c" style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.5 }}>{os.termos_garantia}</div></section>}
        {os.loja.telefone && <Button fullWidth size="lg" variant="secondary" onClick={() => window.open(linkWhatsApp(os.loja.telefone!, `Olá! Quero falar sobre a OS nº ${os.numero}.`), '_blank', 'noopener')}>Falar com a loja</Button>}
        <p className="osp-pe">{os.loja.nome}{os.loja.endereco && <><br />{os.loja.endereco}</>}</p>
      </div>
    </main>
  )
}
