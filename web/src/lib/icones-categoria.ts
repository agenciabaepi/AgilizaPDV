/** Acervo de ícones 3D das categorias (web/public/icones-categorias). */

export const ICONE_CORES = {
  azul: { label: 'Azul', hex: '#1f5bff', matiz: 224 },
  preto: { label: 'Preto', hex: '#20242e', matiz: null },
  rosa: { label: 'Rosa', hex: '#ff4f93', matiz: 337 },
  verde: { label: 'Verde', hex: '#12b76a', matiz: 152 },
  laranja: { label: 'Laranja', hex: '#ff7a1a', matiz: 25 },
  roxo: { label: 'Roxo', hex: '#7c4dff', matiz: 256 },
} as const

export type IconeCor = keyof typeof ICONE_CORES
export const ICONE_CORES_IDS = Object.keys(ICONE_CORES) as IconeCor[]

/** A ordem importa: a primeira regra que bater com o nome é a sugestão. */
const ICONES: { id: string; label: string; regra: RegExp }[] = [
  { id: 'fone-gamer', label: 'Fone gamer', regra: /headset|\bgamer?s?\b/ },
  { id: 'fone-bluetooth', label: 'Fone sem fio', regra: /airpod|\btws\b|earbud|fones? (de ouvido )?(bluetooth|sem fio)/ },
  { id: 'fone', label: 'Fone', regra: /\bfones?\b|headphone/ },
  { id: 'capa-personalizada', label: 'Capa personalizada', regra: /personaliz/ },
  { id: 'capa', label: 'Capa de celular', regra: /\bcapas?\b|capinha|\bcases?\b/ },
  { id: 'pelicula', label: 'Película', regra: /pelicula/ },
  { id: 'cabo', label: 'Cabo', regra: /\bcabos?\b/ },
  { id: 'powerbank', label: 'Power bank', regra: /power ?bank|bateria externa|carregador(es)? portat/ },
  { id: 'carregador', label: 'Carregador', regra: /carregador|\bfontes?\b|tomada/ },
  { id: 'pilha', label: 'Pilha e bateria', regra: /\bpilhas?\b|bateria/ },
  { id: 'cartao-memoria', label: 'Cartão de memória', regra: /memoria|pen ?drive|micro ?sd/ },
  { id: 'controle', label: 'Controle remoto', regra: /controle/ },
  { id: 'mouse', label: 'Mouse', regra: /\bmouses?\b/ },
  { id: 'caixa-de-som', label: 'Caixa de som', regra: /caixas? de som|\bsom\b|speaker|audio/ },
  { id: 'relogio', label: 'Relógio', regra: /relogio|smart ?watch/ },
  { id: 'tv', label: 'TV e monitor', regra: /\btvs?\b|televis|monitor|conversor/ },
  { id: 'informatica', label: 'Informática', regra: /informatica|notebook|laptop|computador|teclado/ },
  { id: 'papelaria', label: 'Papelaria', regra: /papel|caderno|caneta|escolar|impress|envelope/ },
  { id: 'joia', label: 'Joias', regra: /\bjoias?\b|semijoia|\banel\b|\baneis\b|brinco|\bcolar(es)?\b|pulseira|bijuteria/ },
  { id: 'camiseta', label: 'Roupas', regra: /camis|roupa|blusa|vestuario|\bmoda\b/ },
  { id: 'presente', label: 'Presentes', regra: /presente|\bkits?\b/ },
  { id: 'etiqueta', label: 'Ofertas', regra: /oferta|promo|desconto|outlet/ },
  { id: 'celular', label: 'Celular', regra: /celular|smartphone|iphone|aparelho/ },
  { id: 'sacola', label: 'Sacola (geral)', regra: /$^/ },
]

export const ICONES_CATEGORIA = ICONES.map(({ id, label }) => ({ id, label }))

const PASTA = '/icones-categorias/'

export function iconeUrl(id: string, cor: IconeCor): string {
  return `${PASTA}${id}-${cor}.webp`
}

/** Lê de volta um ícone do acervo salvo no campo de imagem da categoria. */
export function lerIcone(imagem: string | null | undefined): { id: string; cor: IconeCor } | null {
  const m = imagem?.match(/^\/icones-categorias\/([a-z-]+)-([a-z]+)\.webp$/)
  return m && m[2] in ICONE_CORES ? { id: m[1], cor: m[2] as IconeCor } : null
}

export function sugerirIcone(nome: string): string {
  const n = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return ICONES.find((i) => i.regra.test(n))?.id ?? 'sacola'
}

/** Cor do acervo mais próxima da cor principal da loja. */
export function corDoAcervo(hex: string | null | undefined): IconeCor {
  const m = hex?.trim().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)
  if (!m) return 'azul'
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (max < 0.2 || d / (max || 1) < 0.2) return 'preto'
  const h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)
  const dist = (c: IconeCor) => {
    const x = Math.abs(h - (ICONE_CORES[c].matiz ?? 0))
    return ICONE_CORES[c].matiz === null ? 999 : Math.min(x, 360 - x)
  }
  return ICONE_CORES_IDS.reduce((a, c) => (dist(c) < dist(a) ? c : a), 'azul' as IconeCor)
}

export type CategoriaIconesConfig = {
  /** 'sem' = imagem solta, sem nada atrás. Foto sem transparência continua redonda. */
  fundo: 'sem' | 'circulo'
  corFundo: string
  tamanho: 'medio' | 'grande'
  /** Categoria sem imagem ganha um ícone do acervo, escolhido pelo nome. */
  automatico: boolean
  /** 'loja' acompanha a cor principal. */
  cor: IconeCor | 'loja'
}

export const CATEGORIA_ICONES_PADRAO: CategoriaIconesConfig = {
  fundo: 'sem',
  corFundo: '#eef1f6',
  tamanho: 'medio',
  automatico: true,
  cor: 'loja',
}

export function normalizeCategoriaIcones(raw: unknown): CategoriaIconesConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<CategoriaIconesConfig>
  const p = CATEGORIA_ICONES_PADRAO
  return {
    fundo: r.fundo === 'circulo' ? 'circulo' : p.fundo,
    corFundo: typeof r.corFundo === 'string' && /^#[0-9a-f]{6}$/i.test(r.corFundo) ? r.corFundo : p.corFundo,
    tamanho: r.tamanho === 'grande' ? 'grande' : p.tamanho,
    automatico: r.automatico !== false,
    cor: r.cor && r.cor in ICONE_CORES ? r.cor : p.cor,
  }
}

/** Imagem que a loja mostra: a da categoria ou, se faltar, o ícone automático. */
export function imagemDaCategoria(
  categoria: { nome: string; imagem?: string | null },
  config: CategoriaIconesConfig,
  corLoja: string | null | undefined
): string | null {
  if (categoria.imagem?.trim()) return categoria.imagem.trim()
  if (!config.automatico) return null
  return iconeUrl(sugerirIcone(categoria.nome), config.cor === 'loja' ? corDoAcervo(corLoja) : config.cor)
}
