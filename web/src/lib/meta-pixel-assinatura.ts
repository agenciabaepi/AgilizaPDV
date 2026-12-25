/**
 * Purchase / Subscribe da assinatura.
 *
 * O Asaas confirma o pagamento depois, no servidor. Por isso a cobrança gerada fica anotada neste navegador e o
 * evento só sai quando ELA aparece como paga. A anotação é apagada antes do envio: atualizar a página não repete.
 */
import { loadAssinaturaPagamentos } from './assinatura-status'
import { metaPixelAtivo, rastrearMeta } from './meta-pixel'
import { buscarResumoAnual } from './plano-anual'
import type { AssinaturaPublicStatus } from '../vite-env'

type Formato = 'mensal' | 'anual'

type Cobranca = {
  /** ID do pagamento no Asaas (mensal) ou do contrato (anual). */
  id: string
  formato: Formato
  plano: string
  valor: number
  criadaEm: number
}

type Anotacao = {
  /** Plano que o cliente já pagava antes; null = primeira assinatura paga. */
  anterior: { plano: string; formato: Formato } | null
  cobrancas: Cobranca[]
}

const VALIDADE_MS = 30 * 24 * 60 * 60 * 1000
const PAGOS = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'])

const chave = (empresaId: string) => `agiliza:meta-pixel:cobranca:${empresaId}`

export const pagamentoConfirmado = (status: string): boolean => PAGOS.has(status.toUpperCase())

function ler(empresaId: string): Anotacao | null {
  try {
    const a = JSON.parse(localStorage.getItem(chave(empresaId)) ?? 'null') as Anotacao | null
    if (!a) return null
    const cobrancas = a.cobrancas.filter((c) => Date.now() - c.criadaEm < VALIDADE_MS)
    return cobrancas.length ? { ...a, cobrancas } : null
  } catch {
    return null
  }
}

/** Anota a cobrança recém-gerada. `anterior` é o plano pago antes dela (null se nunca pagou). */
export function anotarCobranca(
  empresaId: string,
  cobranca: Omit<Cobranca, 'criadaEm'>,
  anterior: Anotacao['anterior']
): void {
  if (!metaPixelAtivo()) return
  try {
    const atual = ler(empresaId)
    const anotacao: Anotacao = {
      // Gerar outra cobrança já troca o plano no banco: vale o plano anotado na primeira.
      anterior: atual ? atual.anterior : anterior,
      cobrancas: [
        ...(atual?.cobrancas ?? []).filter((c) => c.id !== cobranca.id),
        { ...cobranca, criadaEm: Date.now() },
      ],
    }
    localStorage.setItem(chave(empresaId), JSON.stringify(anotacao))
  } catch {
    // Sem localStorage não há como garantir envio único: não rastreia.
  }
}

async function acharPaga(empresaId: string, cobrancas: Cobranca[]): Promise<Cobranca | null> {
  if (cobrancas.some((c) => c.formato === 'mensal')) {
    const pagos = new Set(
      (await loadAssinaturaPagamentos(empresaId))
        .filter((p) => pagamentoConfirmado(p.status))
        .map((p) => p.asaas_payment_id)
    )
    const mensal = cobrancas.find((c) => c.formato === 'mensal' && pagos.has(c.id))
    if (mensal) return mensal
  }
  if (cobrancas.some((c) => c.formato === 'anual')) {
    const { vigente, proximo } = await buscarResumoAnual(empresaId)
    return cobrancas.find((c) => c.formato === 'anual' && (c.id === vigente?.id || c.id === proximo?.id)) ?? null
  }
  return null
}

async function conferir(empresaId: string): Promise<void> {
  const anotacao = ler(empresaId)
  if (!anotacao) return
  const paga = await acharPaga(empresaId, anotacao.cobrancas)
  // Relê depois da consulta: outra aba pode ter enviado nesse meio-tempo.
  if (!paga || !ler(empresaId)?.cobrancas.some((c) => c.id === paga.id)) return
  localStorage.removeItem(chave(empresaId))

  const { anterior } = anotacao
  const trocou = anterior != null && (anterior.plano !== paga.plano || anterior.formato !== paga.formato)
  rastrearMeta(trocou ? 'Subscribe' : 'Purchase', { value: paga.valor, currency: 'BRL' })
}

let conferindo = false
let conferirDeNovo = false

/** Chamado a cada atualização do status da assinatura. Só consulta algo se houver cobrança anotada. */
export async function conferirPagamentoAssinatura(
  empresaId: string,
  status: AssinaturaPublicStatus
): Promise<void> {
  if (!metaPixelAtivo() || status.status !== 'active' || status.bloqueado || !ler(empresaId)) return
  if (conferindo) {
    conferirDeNovo = true
    return
  }
  conferindo = true
  try {
    do {
      conferirDeNovo = false
      await conferir(empresaId).catch(() => undefined)
    } while (conferirDeNovo)
  } finally {
    conferindo = false
  }
}
