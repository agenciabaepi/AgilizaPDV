#!/usr/bin/env node
/**
 * Move imagens gravadas em base64 no banco para o Supabase Storage (bucket `produto-midias`)
 * e grava só o link. Tabelas: categorias.imagem, categorias.loja_online_capa, empresas_config.logo.
 *
 * Uso (na raiz do projeto):
 *   node scripts/migrar-imagens-base64-storage.mjs            # simulação: só mostra o que faria
 *   node scripts/migrar-imagens-base64-storage.mjs --aplicar  # executa (grava backup antes)
 *
 * Variáveis: VITE_SUPABASE_URL (ou SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY (lidas de web/.env.local se não estiverem no ambiente).
 */
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const BUCKET = 'produto-midias'
const APLICAR = process.argv.includes('--aplicar')
const ALVOS = [
  { tabela: 'categorias', chave: 'id', colunas: ['imagem', 'loja_online_capa'] },
  { tabela: 'empresas_config', chave: 'empresa_id', colunas: ['logo'] },
]

function lerEnvLocal() {
  const p = new URL('../web/.env.local', import.meta.url)
  if (!existsSync(p)) return {}
  return Object.fromEntries(
    readFileSync(p, 'utf8')
      .split('\n')
      .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')])
  )
}

const env = { ...lerEnvLocal(), ...process.env }
const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL
const key = env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Defina VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (web/.env.local).')
  process.exit(1)
}
const supabase = createClient(url, key, { auth: { persistSession: false } })

const DATA_URL = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/

async function subir(empresaId, dataUrl) {
  const m = dataUrl.trim().match(DATA_URL)
  if (!m) return null
  const tipo = m[1]
  const ext = tipo.includes('png') ? 'png' : tipo.includes('webp') ? 'webp' : tipo.includes('svg') ? 'svg' : 'jpg'
  const caminho = `loja-online/${empresaId}/${randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, Buffer.from(m[2], 'base64'), {
    contentType: tipo,
    upsert: false,
  })
  if (error) throw new Error(`Upload falhou (${caminho}): ${error.message}`)
  return supabase.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl
}

const backup = []
let total = 0
let bytes = 0
for (const { tabela, chave, colunas } of ALVOS) {
  const { data, error } = await supabase.from(tabela).select([chave, 'empresa_id', ...colunas].filter((c, i, a) => a.indexOf(c) === i).join(','))
  if (error) throw error
  for (const row of data ?? []) {
    const patch = {}
    for (const col of colunas) {
      const v = row[col]
      if (typeof v !== 'string' || !v.trim().startsWith('data:image/')) continue
      total++
      bytes += v.length
      backup.push({ tabela, chave, id: row[chave], coluna: col, valor: v })
      console.log(`${APLICAR ? 'Migrando' : '[simulação]'} ${tabela}.${col} (${chave}=${row[chave]}): ${Math.round(v.length / 1024)} KB`)
      if (APLICAR) patch[col] = await subir(row.empresa_id, v)
    }
    if (APLICAR && Object.keys(patch).length) {
      // Backup em disco antes de alterar a linha: se algo falhar, o valor antigo está salvo.
      writeFileSync(arquivoBackup(), JSON.stringify(backup, null, 2))
      const { error: upErr } = await supabase.from(tabela).update(patch).eq(chave, row[chave])
      if (upErr) throw new Error(`Falha ao gravar ${tabela} ${row[chave]}: ${upErr.message}`)
    }
  }
}

function arquivoBackup() {
  return new URL(`../tmp-backup-imagens-base64-${process.env.BACKUP_TS ?? (process.env.BACKUP_TS = String(Date.now()))}.json`, import.meta.url)
}

console.log(
  `\n${total} imagem(ns) em base64, ${Math.round(bytes / 1024)} KB no banco.` +
    (APLICAR ? `\nMigradas para o Storage. Backup dos valores antigos: ${arquivoBackup().pathname}` : '\nNada foi alterado. Rode com --aplicar para migrar.')
)
