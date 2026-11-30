import { formatWhatsAppLink } from './loja-online'

type CreditoParaMensagem = { valor_restante: number; expira_em: string | null; status: string }

function fmtReais(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function fmtData(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR')
}

/** Texto de lembrete de cashback para o cliente (WhatsApp). */
export function mensagemLembreteCashback(input: {
  nome: string
  saldo: number
  creditos: CreditoParaMensagem[]
  lojaNome?: string | null
  /** Página "Minha conta" da loja online, quando a loja está ativa. */
  contaUrl?: string | null
}): string {
  const primeiroNome = input.nome.trim().split(/\s+/)[0] ?? ''
  const agora = Date.now()
  const datas = [
    ...new Set(
      input.creditos
        .filter((c) => c.status === 'ATIVO' && c.valor_restante > 0 && c.expira_em && new Date(c.expira_em).getTime() > agora)
        .map((c) => fmtData(String(c.expira_em)))
    ),
  ].sort((a, b) => {
    const [da, ma, ya] = a.split('/').map(Number)
    const [db, mb, yb] = b.split('/').map(Number)
    return new Date(ya, ma - 1, da).getTime() - new Date(yb, mb - 1, db).getTime()
  })

  const naLoja = input.lojaNome?.trim() ? ` na ${input.lojaNome.trim()}` : ''
  let linhaSaldo = `Você tem *${fmtReais(input.saldo)}* de cashback${naLoja}`
  if (datas.length === 1) linhaSaldo += `, válido até ${datas[0]}.`
  else if (datas.length > 1) linhaSaldo += `. Parte dele vence em ${datas[0]}, então não deixe para depois!`
  else linhaSaldo += '.'

  return [
    `Olá${primeiroNome ? `, ${primeiroNome}` : ''}! 💙`,
    linhaSaldo,
    'Aproveite e lembre-se de usar na sua próxima compra!',
    input.contaUrl
      ? `Para conferir, acesse o menu Cashback no seu perfil em nosso site: ${input.contaUrl}`
      : 'É só informar seu CPF no caixa para usar.',
  ].join('\n')
}

export function linkWhatsAppLembreteCashback(
  telefone: string | null | undefined,
  input: Parameters<typeof mensagemLembreteCashback>[0]
): string {
  if (!telefone?.trim()) return ''
  return formatWhatsAppLink(telefone, mensagemLembreteCashback(input))
}
