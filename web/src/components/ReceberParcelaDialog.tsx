import { useEffect, useMemo, useState } from 'react'
import { Alert, Button, CampoNumero, Dialog, Select } from './ui'
import {
  atrasadasAntesDe, diasDeAtraso, hojeLocal, jurosDoAtraso, simularAbatimento, type ContaParcela, type VendaPrazoConfig,
} from '../lib/parcelas'

type Conta = ContaParcela & {
  cliente_nome: string
  venda_numero: number
  descricao?: string | null
  parcelas_total?: number | null
}

export type RecebimentoParcela = {
  forma: string
  valor_recebido: number
  cobrar_juros: boolean
  somar_atrasadas: boolean
}

type Props = {
  conta: Conta | null
  /** Contas em aberto do mesmo cliente. null = ainda carregando. */
  abertas: Conta[] | null
  config: VendaPrazoConfig
  formas: { value: string; label: string }[]
  salvando: boolean
  onClose: () => void
  onConfirmar: (r: RecebimentoParcela) => void
}

const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataBr = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR')
const cent = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export function nomeDaConta(c: Conta): string {
  const origem = c.venda_id ? `Venda #${c.venda_numero}` : c.descricao || 'Conta avulsa'
  return (c.parcelas_total ?? 0) > 1 ? `${origem} · parcela ${c.parcela_numero}/${c.parcelas_total}` : origem
}

export function ReceberParcelaDialog({ conta, abertas, config, formas, salvando, onClose, onConfirmar }: Props) {
  const [forma, setForma] = useState('DINHEIRO')
  const [cobrarJuros, setCobrarJuros] = useState(true)
  const [somar, setSomar] = useState(true)
  const [abater, setAbater] = useState(true)
  /** null = ainda não mexeu: vale o total devido. */
  const [digitado, setDigitado] = useState<number | null>(null)
  const [mexeu, setMexeu] = useState(false)

  useEffect(() => {
    setForma('DINHEIRO')
    setCobrarJuros(true)
    setSomar(true)
    setAbater(true)
    setDigitado(null)
    setMexeu(false)
  }, [conta?.id])

  const hoje = hojeLocal()
  const atrasadas = useMemo(
    () => (conta && abertas && config.somar_atrasada ? atrasadasAntesDe(abertas, conta, hoje) : []),
    [conta, abertas, config.somar_atrasada, hoje]
  )
  if (!conta) return null

  const titulos = [...(somar ? atrasadas : []), conta].map((c) => ({
    conta: c,
    dias: diasDeAtraso(c.vencimento, hoje),
    juros: jurosDoAtraso(c, config, hoje),
  }))
  const temJuros = titulos.some((t) => t.juros > 0)
  const devido = cent(titulos.reduce((acc, t) => acc + t.conta.valor + (cobrarJuros ? t.juros : 0), 0))
  const recebido = mexeu ? (digitado ?? 0) : devido
  const aMais = cent(recebido - devido)
  const dinheiro = forma === 'DINHEIRO'
  const vaiAbater = aMais > 0 && config.abater_excedente && (abater || !dinheiro)
  const abatimento = vaiAbater
    ? simularAbatimento(abertas ?? [], conta, titulos.map((t) => t.conta.id), aMais)
    : { itens: [], sobra: 0 }

  let erro = ''
  if (aMais < 0) erro = `Faltam ${moeda(-aMais)} para quitar.`
  else if (vaiAbater && abatimento.sobra > 0)
    erro = abatimento.itens.length
      ? `Sobram ${moeda(abatimento.sobra)}: o cliente não tem mais parcelas em aberto.`
      : 'O cliente não tem outra parcela em aberto para abater.'
  else if (aMais > 0 && !vaiAbater && !dinheiro)
    erro = 'Valor maior que o devido. Para abater da próxima parcela, ligue a opção nas regras desta tela.'

  const atualizacao = config.parcelas_disponiveis

  return (
    <Dialog
      open
      onClose={() => !salvando && onClose()}
      title="Registrar recebimento"
      showCloseButton={!salvando}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={salvando}>
            Cancelar
          </Button>
          <Button
            disabled={salvando || !!erro || !abertas}
            onClick={() =>
              onConfirmar({
                forma,
                // Sem abatimento, o que passou do devido é troco e não entra no caixa.
                valor_recebido: vaiAbater ? recebido : devido,
                cobrar_juros: cobrarJuros,
                somar_atrasadas: somar && atrasadas.length > 0,
              })
            }
          >
            {salvando ? 'Registrando…' : `Receber ${moeda(vaiAbater ? recebido : devido)}`}
          </Button>
        </>
      }
    >
      <div className="financeiro-dialog-body">
        <div className="receber-titulos">
          <strong>{conta.cliente_nome}</strong>
          {titulos.map((t) => (
            <div key={t.conta.id} className="receber-titulo">
              <span>
                {nomeDaConta(t.conta)}
                <small className={t.dias > 0 ? 'financeiro-vencido' : ''}>
                  Venc. {dataBr(t.conta.vencimento)}
                  {t.dias > 0 ? ` · ${t.dias} ${t.dias === 1 ? 'dia' : 'dias'} de atraso` : ''}
                </small>
              </span>
              <span className="receber-titulo-valor">
                {moeda(t.conta.valor)}
                {cobrarJuros && t.juros > 0 && <small>+ {moeda(t.juros)} de juros</small>}
              </span>
            </div>
          ))}
          <div className="receber-titulo receber-titulo--total">
            <span>Total a receber</span>
            <strong>{moeda(devido)}</strong>
          </div>
        </div>

        {atrasadas.length > 0 && (
          <label className="financeiro-check">
            <input type="checkbox" checked={somar} onChange={(e) => setSomar(e.target.checked)} />
            Somar {atrasadas.length === 1 ? 'a parcela atrasada' : `as ${atrasadas.length} parcelas atrasadas`} desta compra
          </label>
        )}
        {temJuros && (
          <label className="financeiro-check">
            <input type="checkbox" checked={cobrarJuros} onChange={(e) => setCobrarJuros(e.target.checked)} />
            Cobrar juros do atraso
          </label>
        )}

        <Select label="Forma de recebimento" value={forma} onChange={(e) => setForma(e.target.value)} options={formas} />

        {atualizacao && (
          <CampoNumero
            label="Valor recebido (R$)"
            moeda
            valor={recebido || null}
            onValor={(n) => {
              setMexeu(true)
              setDigitado(n)
            }}
          />
        )}

        {aMais > 0 && dinheiro && config.abater_excedente && (
          <div className="pdv-opcoes pdv-opcoes--duas" role="group" aria-label="O que fazer com o valor a mais">
            <button type="button" aria-pressed={abater} className={`pdv-opcao${abater ? ' pdv-opcao--ativa' : ''}`} onClick={() => setAbater(true)}>
              Abater da próxima
            </button>
            <button type="button" aria-pressed={!abater} className={`pdv-opcao${!abater ? ' pdv-opcao--ativa' : ''}`} onClick={() => setAbater(false)}>
              Dar troco
            </button>
          </div>
        )}

        {erro ? (
          <Alert variant="warning">{erro}</Alert>
        ) : vaiAbater ? (
          <Alert variant="info">
            {abatimento.itens.map((i) => (
              <div key={i.conta.id}>
                {moeda(i.abatido)} abatidos de {nomeDaConta(i.conta)} ({dataBr(i.conta.vencimento)}).{' '}
                {i.restante > 0 ? `Restam ${moeda(i.restante)}.` : 'Fica quitada.'}
              </div>
            ))}
          </Alert>
        ) : (
          aMais > 0 && <Alert variant="info">Troco: {moeda(aMais)}</Alert>
        )}
      </div>
    </Dialog>
  )
}
