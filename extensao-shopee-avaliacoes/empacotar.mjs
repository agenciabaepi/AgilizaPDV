// Empacota a extensão para o aviso de versão nova.
// Uso (na raiz do repositório):
//   node extensao-shopee-avaliacoes/empacotar.mjs "O que mudou nesta versão"
// Antes, suba "version" no manifest.json. Depois, faça o deploy do painel (web):
// o .zip e o versao.json ficam em https://agilizapdv.app/extensao-shopee/.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const pastaExt = dirname(fileURLToPath(import.meta.url))
const destino = join(pastaExt, '..', 'web', 'public', 'extensao-shopee')
const nomeZip = 'agiliza-avaliacoes-shopee.zip'
const arquivos = ['manifest.json', 'captura.js', 'popup.html', 'popup.js', 'lib', 'README.md']

const { version } = JSON.parse(readFileSync(join(pastaExt, 'manifest.json'), 'utf8'))
const novidades = process.argv.slice(2).join(' ').trim()

const temp = mkdtempSync(join(tmpdir(), 'ext-shopee-'))
const raiz = join(temp, 'agiliza-avaliacoes-shopee')
mkdirSync(raiz)
for (const a of arquivos) cpSync(join(pastaExt, a), join(raiz, a), { recursive: true })

mkdirSync(destino, { recursive: true })
rmSync(join(destino, nomeZip), { force: true })
execFileSync('zip', ['-rq', join(destino, nomeZip), 'agiliza-avaliacoes-shopee'], { cwd: temp })
rmSync(temp, { recursive: true, force: true })

writeFileSync(
  join(destino, 'versao.json'),
  JSON.stringify({ versao: version, url: nomeZip, novidades, publicado_em: new Date().toISOString() }, null, 2) + '\n'
)
console.log(`Versão ${version} empacotada em web/public/extensao-shopee/. Faça o deploy do painel para publicar.`)
