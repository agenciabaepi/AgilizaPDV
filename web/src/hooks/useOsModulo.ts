import { useCallback, useEffect, useState } from 'react'
import { buscarOsConfig, type OsConfig } from '../lib/ordens-servico-api'

/*
 * Configuração do módulo de OS da loja, compartilhada entre o menu e as telas.
 * Fica em memória porque o Layout remonta a cada página; o "ativo" também vai para o navegador,
 * para o item do menu não piscar ao recarregar.
 */
let atual: { empresaId: string; config: OsConfig | null } | null = null
let buscando: Promise<void> | null = null
let erroAtual: Error | null = null
const EVENTO = 'agiliza:osConfig'
const chave = (empresaId: string) => `agiliza:os-ativo:${empresaId}`

export function definirOsConfig(empresaId: string, config: OsConfig | null): void {
  atual = { empresaId, config }
  try {
    if (config?.ativo) localStorage.setItem(chave(empresaId), '1')
    else localStorage.removeItem(chave(empresaId))
  } catch {
    // sem armazenamento local
  }
  window.dispatchEvent(new Event(EVENTO))
}

function ativoSalvo(empresaId: string): boolean {
  try {
    return localStorage.getItem(chave(empresaId)) === '1'
  } catch {
    return false
  }
}

export function useOsModulo(empresaId: string | null) {
  const [, redesenhar] = useState(0)

  useEffect(() => {
    const f = () => redesenhar((n) => n + 1)
    window.addEventListener(EVENTO, f)
    return () => window.removeEventListener(EVENTO, f)
  }, [])

  const recarregar = useCallback(async () => {
    if (!empresaId) return
    try {
      const config = await buscarOsConfig(empresaId)
      erroAtual = null
      definirOsConfig(empresaId, config)
    } catch (e) {
      erroAtual = e instanceof Error ? e : new Error('Falha ao carregar o módulo.')
      window.dispatchEvent(new Event(EVENTO))
    }
  }, [empresaId])

  useEffect(() => {
    if (!empresaId || atual?.empresaId === empresaId) return
    // Menu e tela pedem ao mesmo tempo: uma busca só.
    const p = buscando ?? (buscando = recarregar().finally(() => (buscando = null)))
    void p
  }, [empresaId, recarregar])

  const carregado = !!empresaId && atual?.empresaId === empresaId
  const config = carregado ? atual!.config : null
  return {
    config,
    carregado,
    ativo: carregado ? !!config?.ativo : !!empresaId && ativoSalvo(empresaId),
    erro: erroAtual,
    recarregar,
  }
}
