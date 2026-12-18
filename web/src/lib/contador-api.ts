import { tokenSessaoAtual } from './supabase'

/** Contadores cadastrados pela loja (gestão, token do painel). */
export type Contador = { id: string; nome: string; email: string; ativo: boolean; criado_em: string; ultimo_acesso_em: string | null }

async function chamar<T>(caminho: string, token: string | null, init?: RequestInit): Promise<T> {
  if (!token) throw new Error('Sessão expirada. Entre novamente.')
  const r = await fetch(caminho, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } })
  const j = (await r.json().catch(() => ({}))) as { error?: string }
  if (!r.ok) throw new Error(j.error || `Falha na requisição (HTTP ${r.status}).`)
  return j as T
}

const painel = <T,>(caminho: string, init?: RequestInit) => chamar<T>(caminho, tokenSessaoAtual(), init)

export const listarContadores = async () => (await painel<{ contadores: Contador[] }>('/api/contador/gerenciar')).contadores
export const criarContador = (d: { nome: string; email: string; senha: string }) =>
  painel('/api/contador/gerenciar', { method: 'POST', body: JSON.stringify(d) })
export const editarContador = (d: { id: string; nome?: string; ativo?: boolean; senha?: string }) =>
  painel('/api/contador/gerenciar', { method: 'POST', body: JSON.stringify(d) })
export const excluirContador = (id: string) => painel(`/api/contador/gerenciar?id=${encodeURIComponent(id)}`, { method: 'DELETE' })

// ---------- portal do contador ----------
const CHAVE = 'agiliza_contador_sessao'
export type SessaoContador = { token: string; expiresAt: number; nome: string; email: string; empresa: string }

export function lerSessaoContador(): SessaoContador | null {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE) || 'null') as SessaoContador | null
    return s && s.token && s.expiresAt > Date.now() ? s : null
  } catch {
    return null
  }
}
export const sairContador = () => localStorage.removeItem(CHAVE)

export async function entrarContador(email: string, senha: string): Promise<SessaoContador> {
  const r = await fetch('/api/contador/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, senha }),
  })
  const j = (await r.json().catch(() => ({}))) as { error?: string; token?: string; expiresAt?: number; contador?: { nome: string; email: string; empresa: string } }
  if (!r.ok || !j.token || !j.contador) throw new Error(j.error || 'Não foi possível entrar.')
  const s: SessaoContador = { token: j.token, expiresAt: j.expiresAt ?? 0, ...j.contador }
  localStorage.setItem(CHAVE, JSON.stringify(s))
  return s
}

export type ArquivoXml = { tipo: 'NFC-e' | 'NF-e'; chave: string; numero: number | null; data: string; valor: number | null; importado?: boolean; url: string }
export type ListaXml = { mes: string; mesesDisponiveis: string[]; arquivos: ArquivoXml[] }

export async function listarXmls(token: string, mes?: string): Promise<ListaXml> {
  return chamar<ListaXml>(`/api/contador/xmls${mes ? `?mes=${encodeURIComponent(mes)}` : ''}`, token)
}

/** Baixa os XMLs pelos links temporários e entrega um ZIP (separado por NFC-e / NF-e). */
export async function baixarZip(lista: ListaXml, aoProgredir?: (feito: number, total: number) => void): Promise<number> {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  let feito = 0
  let ok = 0
  const fila = [...lista.arquivos]
  async function worker() {
    for (let a = fila.shift(); a; a = fila.shift()) {
      try {
        const r = await fetch(a.url)
        if (r.ok) {
          const nome = a.chave && a.chave.length >= 44 ? a.chave : `${a.tipo}-${a.numero ?? feito}`
          zip.file(`${a.tipo}/${nome}.xml`, await r.text())
          ok++
        }
      } catch {
        // pula o arquivo; o total baixado aparece no resultado
      }
      aoProgredir?.(++feito, lista.arquivos.length)
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  if (!ok) throw new Error('Não foi possível baixar os XMLs. Tente novamente.')
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
  const url = URL.createObjectURL(blob)
  const el = document.createElement('a')
  el.href = url
  el.download = `xml-${lista.mes}.zip`
  el.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return ok
}

/** Baixa um único XML pelo link temporário. */
export async function baixarUm(a: ArquivoXml): Promise<void> {
  const r = await fetch(a.url)
  if (!r.ok) throw new Error('Não foi possível baixar este XML. Atualize a página e tente de novo.')
  const url = URL.createObjectURL(new Blob([await r.text()], { type: 'application/xml' }))
  const el = document.createElement('a')
  el.href = url
  el.download = `${a.chave && a.chave.length >= 44 ? a.chave : `${a.tipo}-${a.numero ?? ''}`}.xml`
  el.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// ---------- XMLs importados de outro sistema (painel) ----------
export type XmlImportado = { id: string; tipo: 'NFC-e' | 'NF-e'; numero: number | null; emitido_em: string; valor: number | null; chave: string }
export type ResultadoImportacao = { importados: number; duplicados: number; rejeitados: { nome: string; motivo: string }[] }

export const listarImportados = async () => (await painel<{ importados: XmlImportado[] }>('/api/contador/importar')).importados
export const excluirImportado = (id: string) => painel(`/api/contador/importar?id=${encodeURIComponent(id)}`, { method: 'DELETE' })

/** Lê .xml e .zip (com XMLs dentro) e envia em lotes pequenos. */
export async function importarArquivos(arquivos: File[], aoProgredir?: (feito: number, total: number) => void): Promise<ResultadoImportacao> {
  const itens: { nome: string; xml: string }[] = []
  for (const f of arquivos) {
    if (/\.zip$/i.test(f.name)) {
      const JSZip = (await import('jszip')).default
      const zip = await JSZip.loadAsync(f)
      for (const e of Object.values(zip.files)) {
        if (!e.dir && /\.xml$/i.test(e.name)) itens.push({ nome: e.name.split('/').pop() ?? e.name, xml: await e.async('string') })
      }
    } else if (/\.xml$/i.test(f.name)) {
      itens.push({ nome: f.name, xml: await f.text() })
    }
  }
  if (!itens.length) throw new Error('Nenhum arquivo .xml encontrado. Envie XMLs ou um ZIP com XMLs.')
  const total: ResultadoImportacao = { importados: 0, duplicados: 0, rejeitados: [] }
  let lote: typeof itens = []
  let bytes = 0
  let feito = 0
  const enviar = async () => {
    if (!lote.length) return
    const r = await painel<ResultadoImportacao>('/api/contador/importar', { method: 'POST', body: JSON.stringify({ arquivos: lote }) })
    total.importados += r.importados
    total.duplicados += r.duplicados
    total.rejeitados.push(...r.rejeitados)
    feito += lote.length
    aoProgredir?.(feito, itens.length)
    lote = []
    bytes = 0
  }
  for (const it of itens) {
    if (lote.length >= 100 || bytes + it.xml.length > 2_500_000) await enviar()
    lote.push(it)
    bytes += it.xml.length
  }
  await enviar()
  return total
}
