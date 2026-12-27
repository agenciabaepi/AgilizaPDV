/** Números digitados no padrão brasileiro: vírgula decimal, ponto de milhar opcional. */

const MILHAR = /^[1-9]\d*(\.\d{3})+$/

/**
 * Limpa o que foi digitado, sem brigar com a pessoa: aceita campo vazio, corta casas a mais e tira zero
 * à esquerda ("05" vira "5", "0,5" continua).
 *
 * O ponto é ambíguo enquanto se digita: "1.5" é um e meio, "1.500" é mil e quinhentos. Em campos de até
 * duas casas ele fica na tela até dar para saber: com três dígitos depois, é milhar.
 */
export function limparNumero(texto: string, casas = 2, negativo = false): string {
  const sinal = negativo && texto.trim().startsWith('-') ? '-' : ''
  let t = texto.replace(/[^\d.,]/g, '')
  if (casas <= 2 && MILHAR.test(t)) t = t.replace(/\./g, '')
  if (casas === 0) return sinal + t.replace(/[.,].*$/, '').replace(/^0+(?=\d)/, '')

  let separador = ','
  if (t.includes(',') || t.split('.').length > 2) {
    t = t.replace(/\./g, '')
  } else if (t.includes('.')) {
    if (casas <= 2) separador = '.'
    t = t.replace('.', ',')
  }

  const [inteiro, ...resto] = t.split(',')
  const base = inteiro.replace(/^0+(?=\d)/, '')
  if (!resto.length) return sinal + base
  return `${sinal}${base || '0'}${separador}${resto.join('').slice(0, casas)}`
}

/** Lê "1.234,56", "1234,56" ou "1234.56". Vazio ou inválido devolve null. */
export function lerNumero(texto: string | number | null | undefined, casas = 2): number | null {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null
  const limpo = limparNumero(String(texto ?? ''), casas, true).replace(',', '.')
  if (!/\d/.test(limpo)) return null
  return Number(limpo)
}

/** Número para dentro do campo: "149,90" (moeda, sempre com as casas) ou "1,5" (sem zeros sobrando). */
export function textoNumero(valor: number | null | undefined, casas = 2, fixo = true): string {
  if (valor == null || !Number.isFinite(valor)) return ''
  if (fixo) return valor.toFixed(casas).replace('.', ',')
  return String(Number(valor.toFixed(casas))).replace('.', ',')
}

/** Ao tocar no campo, seleciona tudo: o primeiro número digitado substitui o que estava lá. */
export function selecionarAoFocar(e: { currentTarget: HTMLInputElement }): void {
  const campo = e.currentTarget
  requestAnimationFrame(() => {
    if (document.activeElement === campo) campo.select()
  })
}
