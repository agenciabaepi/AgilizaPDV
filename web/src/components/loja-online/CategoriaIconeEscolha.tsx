import { useState } from 'react'
import { Upload } from 'lucide-react'
import {
  corDoAcervo,
  ICONE_CORES,
  ICONE_CORES_IDS,
  ICONES_CATEGORIA,
  iconeUrl,
  lerIcone,
  sugerirIcone,
  type IconeCor,
} from '../../lib/icones-categoria'
import './LojaCategorias.css'

const MAX_MB = 1

export function CoresDosIcones({ value, onChange }: { value: IconeCor; onChange: (c: IconeCor) => void }) {
  return (
    <div className="cic-cores" role="group" aria-label="Cor dos ícones">
      {ICONE_CORES_IDS.map((c) => (
        <button
          key={c}
          type="button"
          className={`cic-cor${value === c ? ' is-ativa' : ''}`}
          style={{ background: ICONE_CORES[c].hex }}
          title={ICONE_CORES[c].label}
          aria-label={ICONE_CORES[c].label}
          aria-pressed={value === c}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  )
}

/** Escolha da imagem de uma categoria: ícone 3D do acervo ou arquivo próprio. */
export function CategoriaIconeEscolha({
  nome,
  imagem,
  corLoja,
  corInicial,
  onChange,
}: {
  nome: string
  imagem: string
  corLoja?: string | null
  corInicial?: IconeCor
  onChange: (imagem: string) => void
}) {
  const atual = lerIcone(imagem)
  const [cor, setCor] = useState<IconeCor>(atual?.cor ?? corInicial ?? corDoAcervo(corLoja))
  const [erro, setErro] = useState('')
  const sugerido = sugerirIcone(nome)
  const lista = [...ICONES_CATEGORIA].sort((a, b) => Number(b.id === sugerido) - Number(a.id === sugerido))

  const mudarCor = (c: IconeCor) => {
    setCor(c)
    if (atual) onChange(iconeUrl(atual.id, c))
  }

  const enviar = (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return setErro('Escolha um arquivo de imagem.')
    if (file.size > MAX_MB * 1024 * 1024) return setErro(`Imagem muito grande. Use até ${MAX_MB} MB.`)
    const leitor = new FileReader()
    leitor.onload = () => {
      setErro('')
      onChange(leitor.result as string)
    }
    leitor.onerror = () => setErro('Não foi possível ler a imagem.')
    leitor.readAsDataURL(file)
  }

  return (
    <div className="cic">
      <div className="cic-topo">
        <div>
          <strong>Sua imagem</strong>
          <p>PNG ou WebP com fundo transparente aparece solto, sem círculo. Foto com fundo fica redonda.</p>
        </div>
        <label className="btn btn--secondary btn--md cic-enviar">
          <input
            type="file"
            accept="image/png,image/webp,image/jpeg,image/gif"
            onChange={(e) => {
              enviar(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <Upload size={18} /> Enviar PNG
        </label>
      </div>
      {erro ? <p className="cic-erro" role="alert">{erro}</p> : null}
      <div className="cic-topo">
        <strong>Ícones 3D</strong>
        <CoresDosIcones value={cor} onChange={mudarCor} />
      </div>
      <div className="cic-grade">
        {lista.map((i) => (
          <button
            key={i.id}
            type="button"
            className={`cic-item${atual?.id === i.id ? ' is-ativo' : ''}`}
            aria-pressed={atual?.id === i.id}
            onClick={() => onChange(iconeUrl(i.id, cor))}
          >
            <img src={iconeUrl(i.id, cor)} alt="" loading="lazy" width={72} height={72} />
            <span>{i.label}</span>
            {i.id === sugerido ? <em>Sugerido</em> : null}
          </button>
        ))}
      </div>
    </div>
  )
}
