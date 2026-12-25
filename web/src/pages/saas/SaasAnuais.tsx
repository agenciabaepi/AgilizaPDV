import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { LayoutSaas } from '../../components/LayoutSaas'
import { SimulacaoCancelamentoAnual } from '../../components/assinatura/SimulacaoCancelamentoAnual'
import { Alert, Button, Card, CardBody, Dialog, PageTitle, Select, useToast } from '../../components/ui'
import { FORMA_ANUAL_LABEL, type CalculoCancelamento } from '../../lib/plano-anual'
import { fetchSaasAnuais, saasAnualAcao, type SaasAceiteAnual, type SaasContratoAnual } from '../../lib/saas-api'

const STATUS: Record<SaasContratoAnual['status'], string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  ativo: 'Ativo',
  suspenso: 'Suspenso',
  cancelado: 'Cancelado',
  rescindido: 'Rescindido',
  concluido: 'Concluído',
  expirado: 'Expirado',
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—')
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })
const diasAte = (iso: string) => Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000)
const vivo = (c: SaasContratoAnual) => c.status === 'ativo' || c.status === 'suspenso'

function linkWhatsApp(c: SaasContratoAnual): string | null {
  const d = (c.telefone ?? '').replace(/\D/g, '')
  if (d.length < 10) return null
  const texto = `Olá! Seu plano ${c.plano_nome} anual do Agiliza termina em ${data(c.fim)}. Depois dessa data ele continua no formato mensal, sem desconto. Para manter os 20% de desconto, contrate um novo ciclo anual em Assinatura.`
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(texto)}`
}

export function SaasAnuais() {
  const toast = useToast()
  const [contratos, setContratos] = useState<SaasContratoAnual[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('')
  const [cancelar, setCancelar] = useState<{ c: SaasContratoAnual; calculo?: CalculoCancelamento; acessoAte?: string | null } | null>(null)
  const [aceite, setAceite] = useState<{ c: SaasContratoAnual; dados?: SaasAceiteAnual } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erroDialogo, setErroDialogo] = useState('')

  const carregar = useCallback(async () => {
    setCarregando(true)
    const r = await fetchSaasAnuais().catch((e: Error) => ({ ok: false, error: e.message, contratos: undefined }))
    setErro(r.ok ? '' : r.error ?? 'Falha ao carregar.')
    setContratos(r.contratos ?? [])
    setCarregando(false)
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const lista = useMemo(
    () => contratos.filter((c) => !filtro || (filtro === 'revisao' ? c.em_revisao : c.status === filtro)),
    [contratos, filtro]
  )

  const simular = async (c: SaasContratoAnual) => {
    setErroDialogo('')
    setCancelar({ c })
    const r = await saasAnualAcao(c.id, 'simular')
    if (r.ok) setCancelar((a) => (a?.c.id === c.id ? { c, calculo: r.calculo, acessoAte: r.acessoAte } : a))
    else setErroDialogo(r.error ?? 'Falha ao calcular.')
  }

  const confirmar = async () => {
    if (!cancelar?.calculo) return
    setOcupado(true)
    setErroDialogo('')
    const { totalDevido, valorACobrar } = cancelar.calculo
    const r = await saasAnualAcao(cancelar.c.id, 'cancelar', { totalDevido, valorACobrar })
    setOcupado(false)
    if (!r.ok) {
      setErroDialogo(r.error ?? 'Falha ao cancelar.')
      return
    }
    setCancelar(null)
    if (r.pendencia) toast.addToast('error', `Contrato cancelado, mas a cobrança falhou: ${r.pendencia}`)
    else toast.addToast('success', valorACobrar > 0 ? `Contrato cancelado. Cobrança de ${brl(valorACobrar)} gerada.` : 'Contrato cancelado, sem valor a cobrar.')
    void carregar()
  }

  const concluirRevisao = async (c: SaasContratoAnual) => {
    const r = await saasAnualAcao(c.id, 'concluir-revisao')
    if (r.ok) toast.addToast('success', 'Revisão concluída.')
    else toast.addToast('error', r.error ?? 'Falha ao concluir a revisão.')
    void carregar()
  }

  const verAceite = async (c: SaasContratoAnual) => {
    setErroDialogo('')
    setAceite({ c })
    const r = await saasAnualAcao(c.id, 'termos')
    if (r.ok && r.aceite) setAceite({ c, dados: r.aceite })
    else setErroDialogo(r.error ?? 'Falha ao carregar o aceite.')
  }

  return (
    <LayoutSaas>
      <PageTitle title="Assinaturas anuais" subtitle="Contratos de 12 meses, vencimentos e cancelamento antecipado." />
      <Card className="page-card">
        <CardBody>
          <div className="saas-anuais-filtros">
            <Select
              label="Status"
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              options={[
                { value: '', label: 'Todos' },
                { value: 'revisao', label: 'Em revisão' },
                ...Object.entries(STATUS)
                  .filter(([v]) => v !== 'expirado')
                  .map(([value, label]) => ({ value, label })),
              ]}
            />
            <Button variant="secondary" leftIcon={<RefreshCw size={16} />} onClick={() => void carregar()} disabled={carregando}>
              Atualizar
            </Button>
          </div>
          {erro && <Alert variant="error">{erro}</Alert>}
          {!erro && !carregando && lista.length === 0 && (
            <Alert variant="info">{filtro ? 'Nenhum contrato com esse status.' : 'Nenhuma assinatura anual contratada ainda.'}</Alert>
          )}
          {carregando && !contratos.length && <p>Carregando contratos…</p>}
          {lista.length > 0 && (
            <div className="table-responsive">
              <table className="table table--compact saas-anuais-tabela">
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th>Plano</th>
                    <th>Pagamento</th>
                    <th>Término</th>
                    <th>Status</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((c) => {
                    const falta = vivo(c) && c.fim ? diasAte(c.fim) : null
                    const whats = falta != null && falta > 0 && falta <= 30 ? linkWhatsApp(c) : null
                    const avisoFalho = c.assinatura_avisos.find((a) => a.erro)
                    return (
                      <tr key={c.id}>
                        <td>
                          <Link to={`/saas/empresa/${c.empresa_id}`}>{c.empresas?.nome ?? c.empresa_id}</Link>
                          {c.empresas?.cnpj && <small>{c.empresas.cnpj}</small>}
                        </td>
                        <td>
                          {c.plano_nome}
                          <small>{brl(c.valor_total)}</small>
                        </td>
                        <td>{FORMA_ANUAL_LABEL[c.forma_pagamento]}</td>
                        <td>
                          {data(c.fim)}
                          {falta != null && falta > 0 && <small>{falta === 1 ? 'falta 1 dia' : `faltam ${falta} dias`}</small>}
                        </td>
                        <td>
                          <span className={`anual-status anual-status--${c.status}`}>{STATUS[c.status]}</span>
                          {c.em_revisao && <span className="anual-status anual-status--revisao">Em revisão</span>}
                          {c.inadimplente_desde && vivo(c) && <small>Em atraso desde {data(`${c.inadimplente_desde}T12:00:00`)}</small>}
                          {c.motivo_revisao && c.em_revisao && <small>{c.motivo_revisao}</small>}
                          {avisoFalho && <small title={avisoFalho.erro ?? undefined}>Aviso por e-mail não enviado</small>}
                          {!!c.multa_valor && (
                            <small>
                              Diferença de {brl(c.multa_valor)}: {c.multa_paga_em ? 'paga' : 'em aberto'}
                            </small>
                          )}
                        </td>
                        <td>
                          <div className="saas-anuais-acoes">
                            <Button size="sm" variant="ghost" onClick={() => void verAceite(c)}>
                              Ver aceite
                            </Button>
                            {whats && (
                              <a className="btn btn--ghost btn--sm" href={whats} target="_blank" rel="noopener noreferrer">
                                Avisar no WhatsApp
                              </a>
                            )}
                            {c.em_revisao && (
                              <Button size="sm" variant="outline" onClick={() => void concluirRevisao(c)}>
                                {vivo(c) ? 'Concluir revisão e liberar' : 'Concluir revisão'}
                              </Button>
                            )}
                            {vivo(c) && (
                              <Button size="sm" variant="outline" onClick={() => void simular(c)}>
                                Cancelar antecipado
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {cancelar && (
        <Dialog
          open
          onClose={() => !ocupado && setCancelar(null)}
          title={`Cancelar anual de ${cancelar.c.empresas?.nome ?? 'empresa'}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setCancelar(null)} disabled={ocupado}>
                Voltar
              </Button>
              <Button variant="danger" onClick={() => void confirmar()} disabled={!cancelar.calculo || ocupado}>
                {ocupado ? 'Cancelando…' : 'Confirmar cancelamento'}
              </Button>
            </>
          }
        >
          {!cancelar.calculo && !erroDialogo && <p>Calculando…</p>}
          {cancelar.calculo && (
            <>
              <SimulacaoCancelamentoAnual calculo={cancelar.calculo} />
              <ul className="anual-notas">
                <li>
                  {cancelar.calculo.valorACobrar > 0
                    ? 'A diferença será cobrada por Pix no Asaas, com vencimento em 5 dias.'
                    : 'Não há cobrança nem reembolso.'}
                </li>
                <li>{cancelar.acessoAte ? `O acesso continua até ${data(cancelar.acessoAte)}.` : 'O acesso será encerrado agora.'}</li>
              </ul>
            </>
          )}
          {erroDialogo && <Alert variant="error">{erroDialogo}</Alert>}
        </Dialog>
      )}

      {aceite && (
        <Dialog open onClose={() => setAceite(null)} title="Aceite dos Termos do Plano Anual" size="wide">
          {!aceite.dados && !erroDialogo && <p>Carregando…</p>}
          {aceite.dados && (
            <>
              <p>
                Aceito por {aceite.dados.aceite_usuario_nome || aceite.dados.aceite_usuario_id} em{' '}
                {dataHora(aceite.dados.aceite_em)}, IP {aceite.dados.aceite_ip ?? 'não identificado'}.
              </p>
              <div className="anual-termos" style={{ whiteSpace: 'pre-line' }} tabIndex={0}>
                {aceite.dados.termos_texto}
              </div>
              <p>
                <small style={{ overflowWrap: 'anywhere' }}>
                  Versão {aceite.dados.termos_versao} · SHA-256 {aceite.dados.termos_hash}
                </small>
              </p>
            </>
          )}
          {erroDialogo && <Alert variant="error">{erroDialogo}</Alert>}
        </Dialog>
      )}
    </LayoutSaas>
  )
}
