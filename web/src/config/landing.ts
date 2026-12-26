/**
 * Dados editáveis da landing. É o único arquivo a mexer para trocar números, depoimentos, vídeo e textos do topo.
 * Também é lido no build (vite.config.ts) para montar a abertura instantânea da página: não importe imagens aqui.
 */

export const HERO = {
  titulo: 'Venda no balcão e online sem perder o controle do estoque e do caixa',
  subtitulo: 'PDV, estoque, financeiro, nota fiscal e loja online em um só sistema. Sem planilha.',
  cta: 'Teste grátis por 7 dias',
  ctaSecundario: 'Ver o sistema em ação',
  nota: 'Sem cartão de crédito • Cancele quando quiser',
}

/** Faixa logo abaixo do topo. Use só números reais; com valor vazio ('') o item não aparece. */
export const NUMEROS: { valor: string; rotulo: string }[] = [
  { valor: '+200', rotulo: 'lojas usam o Agiliza' },
  { valor: '', rotulo: 'em vendas processadas' }, // ex.: 'R$ 5 milhões'
  { valor: '', rotulo: 'notas fiscais emitidas' }, // ex.: '+40 mil'
]

/** Completam a faixa enquanto faltam números acima (sempre no máximo quatro itens). */
export const DESTAQUES: { valor: string; rotulo: string }[] = [
  { valor: '7 dias', rotulo: 'de teste grátis, sem cartão' },
  { valor: '100% online', rotulo: 'abre no navegador, sem instalar' },
  { valor: 'WhatsApp', rotulo: 'para falar com o suporte' },
]

export type Depoimento = {
  /** Só mude para true com a autorização do cliente e o texto confirmado por ele. */
  publicado: boolean
  texto: string
  nome: string
  loja: string
  /** Caminho em web/public (ex.: '/landing/clientes/marina.webp'). Vazio = mostra as iniciais. */
  foto: string
  /** Nota que o cliente deu, de 1 a 5. null = não mostra estrelas. */
  nota: number | null
}

/** A seção de depoimentos só aparece quando houver ao menos um com publicado: true. */
export const DEPOIMENTOS: Depoimento[] = [
  {
    publicado: false,
    texto:
      'Antes eu fechava o caixa no fim do dia e ainda conferia planilha. Com o Agiliza, vendas e estoque ficam alinhados na hora — ganhei tempo e tranquilidade.',
    nome: 'Marina',
    loja: 'Proprietária da Casa Natura Boutique',
    foto: '',
    nota: null,
  },
  {
    publicado: false,
    texto:
      'A equipe aprendeu rápido porque é tudo no navegador. Hoje abrimos o PDV de manhã e já sabemos o que vendeu, o que falta repor e como está o caixa.',
    nome: 'Rafael',
    loja: 'Gerente da Rede Mercado do Bairro',
    foto: '',
    nota: null,
  },
]

/** ID de um vídeo do YouTube (o que vem depois de "v="). Vazio = toca o vídeo curto de web/public/landing. */
export const VIDEO_YOUTUBE_ID = ''

/** Ex.: 'de segunda a sexta, das 9h às 18h'. Vazio = o FAQ não cita horário. */
export const HORARIO_SUPORTE = ''

/** Loja de demonstração publicada no próprio sistema. */
export const LOJA_DEMONSTRACAO = '/#/loja/donapetala'
