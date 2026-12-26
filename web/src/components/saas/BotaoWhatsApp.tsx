import { MessageCircle } from 'lucide-react'
import { formatWhatsAppLink } from '../../lib/loja-online'

/** Abre a conversa com a empresa. Sem telefone válido, não aparece. */
export function BotaoWhatsApp({ telefone, nome, rotulo }: { telefone: string | null; nome: string; rotulo?: string }) {
  if ((telefone ?? '').replace(/\D/g, '').length < 10) return null
  return (
    <a
      className={rotulo ? 'btn btn--secondary btn--md saas-whats' : 'saas-whats saas-whats--icone'}
      href={formatWhatsAppLink(telefone!)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Abrir WhatsApp de ${nome}`}
      title="Abrir WhatsApp"
      onClick={(e) => e.stopPropagation()}
    >
      <MessageCircle size={16} strokeWidth={2} />
      {rotulo}
    </a>
  )
}
