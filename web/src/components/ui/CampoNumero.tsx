import { forwardRef, useState } from 'react'
import { lerNumero, limparNumero, selecionarAoFocar, textoNumero } from '../../lib/numero-br'
import { Input, type InputProps } from './Input'

export interface CampoNumeroProps extends Omit<InputProps, 'value' | 'onChange' | 'type' | 'min' | 'max' | 'step'> {
  valor: number | null | undefined
  /** null = a pessoa apagou o campo. */
  onValor: (valor: number | null) => void
  /** Casas decimais aceitas (0 = só inteiro). */
  casas?: number
  /** Mostra sempre as casas decimais ("10,00"). Use em dinheiro. */
  moeda?: boolean
  /** Sem isto, zero aparece como campo vazio. */
  mostrarZero?: boolean
  negativo?: boolean
  min?: number
  max?: number
}

/**
 * Campo de número que deixa apagar. Enquanto a pessoa digita, vale o texto dela; o número só é
 * formatado (e ajustado a min/max) quando ela sai do campo.
 */
export const CampoNumero = forwardRef<HTMLInputElement, CampoNumeroProps>(
  ({ valor, onValor, casas = 2, moeda, mostrarZero, negativo, min, max, onFocus, onBlur, ...props }, ref) => {
    const [digitando, setDigitando] = useState<string | null>(null)
    const formatado = valor === 0 && !mostrarZero ? '' : textoNumero(valor, casas, !!moeda)
    return (
      <Input
        ref={ref}
        {...props}
        type="text"
        // O teclado numérico do celular não tem o sinal de menos.
        inputMode={negativo ? 'text' : casas === 0 ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={digitando ?? formatado}
        onFocus={(e) => {
          setDigitando(formatado)
          selecionarAoFocar(e)
          onFocus?.(e)
        }}
        onChange={(e) => {
          const texto = limparNumero(e.currentTarget.value, casas, negativo)
          setDigitando(texto)
          onValor(lerNumero(texto, casas))
        }}
        onBlur={(e) => {
          const n = lerNumero(digitando, casas)
          setDigitando(null)
          if (n != null && max != null && n > max) onValor(max)
          else if (min != null && (n ?? 0) < min && (n != null || min > 0)) onValor(min)
          onBlur?.(e)
        }}
      />
    )
  }
)
CampoNumero.displayName = 'CampoNumero'
