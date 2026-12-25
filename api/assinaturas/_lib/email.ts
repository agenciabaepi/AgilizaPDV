import { getAppBaseUrl } from '../../_lib/plataforma-url'

/** E-mail transacional via Resend (mesma conta usada nos pedidos da loja online). */
export function emailConfigurado(): boolean {
  return !!process.env.RESEND_API_KEY?.trim() && !!remetente()
}

function remetente(): string {
  return process.env.ASSINATURA_EMAIL_FROM?.trim() || process.env.LOJA_ONLINE_EMAIL_FROM?.trim() || ''
}

const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export async function enviarEmail(to: string, assunto: string, paragrafos: string[]): Promise<void> {
  const html =
    `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2937;max-width:560px">` +
    paragrafos.map((p) => `<p>${escapar(p)}</p>`).join('') +
    `<p><a href="${getAppBaseUrl()}/#/assinatura">Abrir minha assinatura</a></p><p>Equipe Agiliza</p></div>`
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: remetente(), to: [to], subject: assunto, html }),
  })
  if (!r.ok) throw new Error(`Resend HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`)
}
