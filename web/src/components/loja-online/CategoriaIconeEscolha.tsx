import { useEffect, useRef, useState } from 'react'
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
import { fotosDosProdutos, type FotoProduto } from '../../lib/fotos-categoria'
import { recortarFoto } from '../../lib/recortar-fundo'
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

/** Fotos reais dos produtos da loja, com o fundo tirado na hora. */
function FotosDosProdutos({
  empresaId,
  categoriaId,
  onChange,
}: {
  empresaId: string
  categoriaId: string | null
  onChange: (imagem: string) => void
}) {
  const [lista, setLista] = useState<{ fotos: FotoProduto[]; daCategoria: boolean } | null>(null)
  const [escolhida, setEscolhida] = useState<FotoProduto | null>(null)
  const [recortar, setRecortar] = useState(true)
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const vez = useRef(0)

  useEffect(() => {
    let vivo = true
    fotosDosProdutos(empresaId, categoriaId)
      .then((l) => vivo && setLista(l))
      .catch(() => {
        if (!vivo) return
        setLista({ fotos: [], daCategoria: false })
        setAviso('Não foi possível carregar as fotos. Feche e abra de novo.')
      })
    return () => {
      vivo = false
      vez.current += 1
    }
  }, [empresaId, categoriaId])

  const usar = async (foto: FotoProduto, tirarFundo: boolean) => {
    const minha = (vez.current += 1)
    setEscolhida(foto)
    setAviso('')
    if (!tirarFundo) {
      setOcupado(false)
      return onChange(foto.url)
    }
    setOcupado(true)
    let saida: string | null = null
    try {
      saida = await recortarFoto(foto.url)
    } catch {
      saida = null
    }
    if (minha !== vez.current) return
    setOcupado(false)
    if (!saida) setAviso('Não deu para tirar o fundo desta foto, então ela fica redonda. Fotos com fundo branco liso funcionam melhor.')
    onChange(saida ?? foto.url)
  }

  if (!lista) return <p className="cic-aviso">Carregando fotos...</p>
  return (
    <>
      <div className="cic-topo">
        <p>
          {lista.fotos.length === 0
            ? 'Nenhum produto com foto.'
            : lista.daCategoria
              ? 'Produtos desta categoria. Escolha uma foto só com o produto, sem caixa nem texto.'
              : 'Esta categoria não tem produto com foto. Aqui estão as da loja toda.'}
        </p>
        <label className="cic-auto cic-auto--solto">
          <input
            type="checkbox"
            checked={recortar}
            onChange={(e) => {
              setRecortar(e.target.checked)
              if (escolhida) void usar(escolhida, e.target.checked)
            }}
          />
          Tirar o fundo
        </label>
      </div>
      {ocupado || aviso ? <p className="cic-aviso" role="status">{ocupado ? 'Tirando o fundo...' : aviso}</p> : null}
      <div className="cic-grade">
        {lista.fotos.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`cic-item${escolhida?.id === f.id ? ' is-ativo' : ''}`}
            aria-pressed={escolhida?.id === f.id}
            title={f.nome}
            onClick={() => void usar(f, recortar)}
          >
            <img src={f.url} alt="" loading="lazy" width={72} height={72} />
            <span className="cic-item-nome">{f.nome}</span>
          </button>
        ))}
      </div>
    </>
  )
}

/** Escolha da imagem de uma categoria: ícone 3D do acervo, foto de produto ou arquivo próprio. */
export function CategoriaIconeEscolha({
  nome,
  imagem,
  empresaId,
  categoriaId = null,
  corLoja,
  corInicial,
  onChange,
}: {
  nome: string
  imagem: string
  empresaId: string
  /** Categoria das fotos; nula enquanto ela ainda não existe. */
  categoriaId?: string | null
  corLoja?: string | null
  corInicial?: IconeCor
  onChange: (imagem: string) => void
}) {
  const atual = lerIcone(imagem)
  const [cor, setCor] = useState<IconeCor>(atual?.cor ?? corInicial ?? corDoAcervo(corLoja))
  const [erro, setErro] = useState('')
  const [aba, setAba] = useState<'icones' | 'fotos'>('icones')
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
        <div className="cic-botoes" role="group" aria-label="Tipo de imagem">
          <button type="button" className={aba === 'icones' ? 'is-ativo' : ''} aria-pressed={aba === 'icones'} onClick={() => setAba('icones')}>
            Ícones 3D
          </button>
          <button type="button" className={aba === 'fotos' ? 'is-ativo' : ''} aria-pressed={aba === 'fotos'} onClick={() => setAba('fotos')}>
            Fotos dos produtos
          </button>
        </div>
        {aba === 'icones' ? <CoresDosIcones value={cor} onChange={mudarCor} /> : null}
      </div>
      {aba === 'fotos' ? (
        <FotosDosProdutos empresaId={empresaId} categoriaId={categoriaId} onChange={onChange} />
      ) : (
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
      )}
    </div>
  )
}
