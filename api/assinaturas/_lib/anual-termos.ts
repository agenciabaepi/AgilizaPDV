import { createHash } from 'node:crypto'
import { DIAS_RESCISAO, DIAS_SUSPENSAO, precoAnual } from './anual-regras'
import type { PlanoDef } from './planos'

/** Suba a versão sempre que mudar o texto: o contrato guarda a versão, o texto e o hash aceitos. */
export const TERMOS_VERSAO = '2026-12-25'

export type FormaPagamentoAnual = 'pix' | 'cartao'
export type Clausula = { titulo: string; texto: string }
export type TermosAnual = { versao: string; hash: string; titulo: string; partes: string; clausulas: Clausula[]; texto: string }

const brl = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ')

function formatarCnpj(cnpj: string | null): string {
  const d = (cnpj ?? '').replace(/\D/g, '')
  return d.length === 14 ? d.replace(/(..)(...)(...)(....)(..)/, '$1.$2.$3/$4-$5') : cnpj || '(não informado)'
}

export function dadosContratada(): { razaoSocial: string; cnpj: string } {
  return {
    razaoSocial: process.env.AGILIZA_RAZAO_SOCIAL?.trim() || 'Agiliza PDV',
    cnpj: process.env.AGILIZA_CNPJ?.trim() || '',
  }
}

export function gerarTermosAnual(input: {
  plano: PlanoDef
  forma: FormaPagamentoAnual
  empresa: { nome: string; cnpj: string | null }
}): TermosAnual {
  const { plano, forma, empresa } = input
  const preco = precoAnual(plano.valor)
  const contratada = dadosContratada()
  const formaTexto =
    forma === 'pix'
      ? `Pix à vista, em cobrança única de ${brl(preco.total)}`
      : `cartão de crédito em 12 parcelas de ${brl(preco.mensal)}, no total de ${brl(preco.total)}`

  // Exemplo com os valores do próprio plano: cancelamento no mês 5.
  const uso = Math.round(plano.valor * 100) * 5
  const multa = Math.round(Math.round(preco.mensal * 100) * 7 * 0.1)

  const partes =
    `CONTRATADA: ${contratada.razaoSocial}, CNPJ ${contratada.cnpj || '(não informado)'}. ` +
    `CONTRATANTE: ${empresa.nome}, CNPJ ${formatarCnpj(empresa.cnpj)}.`

  const clausulas: Clausula[] = [
    {
      titulo: '1. Objeto',
      texto: `Licença de uso do sistema Agiliza no plano ${plano.nome}, pelo prazo de 12 meses contados da confirmação do pagamento ou, se já houver período pago em vigor, do término desse período.`,
    },
    {
      titulo: '2. Fidelidade',
      texto: `O plano anual tem permanência mínima de 12 meses, em troca do desconto de 20% sobre o preço mensal do plano (de ${brl(plano.valor)} por ${brl(preco.mensal)} por mês).`,
    },
    {
      titulo: '3. Pagamento',
      texto: `Forma escolhida: ${formaTexto}. O plano anual pode ser pago por Pix à vista ou por cartão de crédito em até 12 vezes. O parcelamento no cartão é mera facilidade de pagamento e não altera o valor total nem a fidelidade.`,
    },
    {
      titulo: '4. Inadimplência',
      texto: `Se o cartão for recusado ou uma parcela não for paga, a CONTRATANTE será notificada. Após ${DIAS_SUSPENSAO} dias do vencimento sem regularização, o acesso fica suspenso, somente para leitura. Após ${DIAS_RESCISAO} dias, o contrato é rescindido por inadimplência e aplica-se a multa da cláusula 5 sobre o saldo restante.`,
    },
    {
      titulo: '5. Cancelamento antecipado',
      texto:
        `Ao cancelar antes dos 12 meses, a CONTRATANTE perde o desconto: os meses já utilizados, incluído o mês em curso, são recalculados pelo preço mensal cheio (${brl(plano.valor)}), e sobre os meses restantes incide multa de 10%, calculada sobre o valor mensal com desconto (${brl(preco.mensal)}). ` +
        `Se esse total for maior que o valor já pago, a diferença será cobrada. Se for menor, não há reembolso, porque o desconto anual é condicionado à permanência integral. No cartão, considera-se pago o valor total aprovado pela operadora, e as parcelas continuam sendo lançadas na fatura do cartão. ` +
        `O acesso continua até o fim do mês em curso. Exemplo: cancelamento no mês 5 = 5 × ${brl(plano.valor)} (${brl(uso / 100)}) + 10% de 7 × ${brl(preco.mensal)} (${brl(multa / 100)}) = ${brl((uso + multa) / 100)}.`,
    },
    {
      titulo: '6. Renovação',
      texto:
        'Ao fim dos 12 meses, o plano é renovado automaticamente no formato mensal, sem fidelidade e sem desconto, salvo se a CONTRATANTE contratar um novo ciclo anual.',
    },
    {
      titulo: '7. Reajuste',
      texto:
        'Os valores podem ser reajustados a cada 12 meses pelo IPCA ou pelo índice que o substitua, com aviso prévio de 30 dias.',
    },
    {
      titulo: '8. Suporte, disponibilidade e foro',
      texto:
        'O suporte e a disponibilidade seguem o plano contratado e os Termos de Serviço do Agiliza. Fica eleito o foro da comarca da sede da CONTRATADA, conforme seu cadastro no CNPJ, ressalvado o foro do domicílio da CONTRATANTE quando a lei assim determinar.',
    },
  ]

  const titulo = `Termos do Plano Anual — ${plano.nome}`
  const texto = [titulo, partes, ...clausulas.map((c) => `${c.titulo}\n${c.texto}`)].join('\n\n')
  const hash = createHash('sha256').update(`${TERMOS_VERSAO}\n${texto}`).digest('hex')
  return { versao: TERMOS_VERSAO, hash, titulo, partes, clausulas, texto }
}
