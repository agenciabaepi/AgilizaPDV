import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown, ArrowUp, ChevronDown, Copy, Image as ImageIcon, Monitor, PlayCircle, Plus, Smartphone, Sparkles, Trash2, Upload,
} from 'lucide-react'
import { Button, Card, CardBody, CardHeader, ConfirmDialog, Dialog, Input } from '../ui'
import type {
  LojaOnlineBanner, LojaOnlineBannerSlot, LojaOnlineBannerTamanho, LojaOnlineBannerVariant,
} from '../../lib/loja-online-types'
import { LOJA_ONLINE_BANNER_TAMANHOS, LOJA_ONLINE_BANNER_TAMANHOS_MOBILE } from '../../lib/loja-online-types'
import {
  BANNER_SEGUNDOS_ANIMADO, BANNER_SEGUNDOS_IMAGEM, BANNER_SEGUNDOS_MAX, BANNER_SEGUNDOS_MIN,
  arteRecomendada, bannersNoAr, celularSegueComputador, corteDaArte, encaixeDoBanner, focoCss, molduraDosBanners, statusDoBanner,
  tamanhosDoMeio,
  type BannerEncaixe, type BannerStatus, type Moldura,
} from '../../lib/loja-online-banner-exibicao'
import { estimateBannerJsonBytes, formatBannerJsonLimitLabel, LOJA_ONLINE_BANNERS_JSON_MAX_BYTES } from '../../lib/loja-online-banner-studio'
import { BANNER_ANIMADO_MAX_MB, isArquivoDeBannerAnimado, normalizarPaginaDeBanner, validarHtmlDeBanner } from '../../lib/loja-online-banner-animado'
import { readBannerImagemFile } from '../../lib/produto-imagem'
import { uploadBannerAnimado } from '../../lib/produto-midias-storage'
import { LojaOnlineBannerAnimado } from './LojaOnlineBannerAnimado'
import { LojaOnlineBannerCarousel } from './LojaOnlineBannerCarousel'
import { BannerLinkCampo, lerDestino, useBannerDestinos, type BannerDestinos } from './BannerLinkCampo'
import './LojaBannersEditor.css'

const IMAGENS = 'image/*,.heic,.heif'
const STATUS: Record<BannerStatus, string> = {
  'no-ar': 'Na loja', desligado: 'Desligado', agendado: 'Agendado', encerrado: 'Encerrado',
}

type Tamanhos = { tamanho: LojaOnlineBannerTamanho; tamanhoMobile: LojaOnlineBannerTamanho }
type Mensagem = { type: 'success' | 'error'; text: string }

const lugarDe = (b: LojaOnlineBanner): LojaOnlineBannerSlot => (b.slot === 'meio' ? 'meio' : 'topo')
const tipoDe = (b: LojaOnlineBanner) => (b.pagina ? 'Animado' : b.studio ? 'Banner Studio' : 'Imagem')
const numerar = (lista: LojaOnlineBanner[]) => lista.map((b, i) => (b.ordem === i ? b : { ...b, ordem: i }))

/** ISO ↔ campo de data e hora, no horário de quem está editando. */
function paraCampo(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const doCampo = (v: string) => (v ? new Date(v).toISOString() : null)

function useMedidas(src: string | null | undefined): Moldura | null {
  const [medidas, setMedidas] = useState<Moldura | null>(null)
  useEffect(() => {
    setMedidas(null)
    if (!src) return
    let cancelado = false
    const img = new Image()
    img.onload = () => !cancelado && setMedidas({ w: img.naturalWidth, h: img.naturalHeight })
    img.src = src
    return () => {
      cancelado = true
    }
  }, [src])
  return medidas
}

function Opcoes<T extends string>({ rotulo, valor, opcoes, onChange }: {
  rotulo: string
  valor: T
  opcoes: { id: T; label: React.ReactNode }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="bn-opcoes" role="radiogroup" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={valor === o.id} className={valor === o.id ? 'is-active' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Arte de um aparelho: como fica na área da loja, ponto de foco e trocas. */
function Arte({ banner, celular, segue, moldura, onMudar, onImagem, onStudio }: {
  banner: LojaOnlineBanner
  celular: boolean
  /** O celular está no formato do computador: mostra a arte como lá. */
  segue: boolean
  moldura: Moldura
  onMudar: (p: Partial<LojaOnlineBanner>) => void
  onImagem: (file: File) => void
  onStudio: () => void
}) {
  const propria = celular ? banner.imagemMobile : banner.imagem
  const src = propria || banner.imagem
  const medidas = useMedidas(src)
  const encaixe = encaixeDoBanner(banner, celular)
  const foco = (celular ? banner.focoMobile ?? (propria ? null : banner.foco) : banner.foco) ?? { x: 50, y: 50 }
  const corte = medidas ? corteDaArte(medidas, moldura) : null
  const mostra = segue ? encaixeDoBanner(banner, false) : encaixe
  const cortando = !segue && mostra === 'preencher' && !!corte && corte.pct >= 1
  const sugerida = arteRecomendada(moldura, celular)
  const comStudio = celular ? banner.studioMobile : banner.studio

  return (
    <div className="bn-arte">
      <h4>{celular ? <Smartphone size={15} /> : <Monitor size={15} />} {celular ? 'Celular' : 'Computador'}</h4>
      <button
        type="button"
        className={`bn-arte-quadro${celular ? ' bn-arte-quadro--celular' : ''}${cortando ? ' is-foco' : ''}`}
        style={{ aspectRatio: `${moldura.w} / ${moldura.h}` }}
        disabled={!cortando}
        aria-label={`Escolher o ponto principal da arte no ${celular ? 'celular' : 'computador'}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          const ponto = {
            x: Math.round(((e.clientX - r.left) / r.width) * 100),
            y: Math.round(((e.clientY - r.top) / r.height) * 100),
          }
          onMudar(celular ? { focoMobile: ponto } : { foco: ponto })
        }}
      >
        {mostra === 'inteira' ? <img src={src} alt="" className="bn-arte-fundo" /> : null}
        <img src={src} alt="" style={mostra === 'inteira' ? { objectFit: 'contain' } : { objectPosition: focoCss(foco) }} />
        {cortando ? <i style={{ left: `${foco.x}%`, top: `${foco.y}%` }} /> : null}
      </button>
      <Opcoes<BannerEncaixe>
        rotulo="Encaixe da arte"
        valor={encaixe}
        opcoes={[{ id: 'preencher', label: 'Preencher a área' }, { id: 'inteira', label: 'Mostrar inteira' }]}
        onChange={(v) => onMudar(celular ? { encaixeMobile: v } : { encaixe: v })}
      />
      <p className="bn-nota">
        {celular && !propria ? 'Usando a arte do computador. ' : ''}
        {cortando
          ? `Corta ${corte.pct}% ${corte.onde === 'lados' ? 'nas laterais' : 'em cima e embaixo'}. Clique na parte da arte que não pode sumir. `
          : ''}
        {medidas ? `Arte de ${medidas.w} × ${medidas.h} px. ` : ''}
        Ideal: {sugerida.w} × {sugerida.h} px.
      </p>
      <div className="bn-acoes">
        <label className="btn btn--secondary btn--sm">
          <Upload size={14} /> {propria ? 'Trocar imagem' : 'Enviar arte do celular'}
          <input
            type="file"
            accept={IMAGENS}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) onImagem(f)
              e.target.value = ''
            }}
          />
        </label>
        <Button type="button" size="sm" variant="ghost" leftIcon={<Sparkles size={14} />} onClick={onStudio}>
          {comStudio ? 'Editar no Banner Studio' : 'Banner Studio'}
        </Button>
        {celular && propria ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => onMudar({ imagemMobile: null, studioMobile: null, focoMobile: null, encaixeMobile: undefined })}>
            Voltar à do computador
          </Button>
        ) : null}
      </div>
    </div>
  )
}

function resumoDoLink(b: LojaOnlineBanner, d: BannerDestinos): string {
  const { tipo, id } = lerDestino(b.link)
  if (tipo === 'nenhum') return 'Sem link'
  if (tipo === 'url') return `Abre ${id.replace(/^https?:\/\/(www\.)?/, '')}`
  const lista = tipo === 'produto' ? d.produtos : tipo === 'categoria' ? d.categorias : tipo === 'colecao' ? d.colecoes : []
  const nome = lista.find((o) => o.id === id)?.nome
  const rotulo = { produto: 'um produto', categoria: 'uma categoria', colecao: 'uma coleção', pagina: 'uma página da loja' }[tipo]
  return `Abre ${nome ?? rotulo}`
}

export type LojaBannersEditorProps = Tamanhos & {
  empresaId: string | null
  banners: LojaOnlineBanner[]
  onBanners: (fn: (prev: LojaOnlineBanner[]) => LojaOnlineBanner[]) => void
  onTamanho: (t: LojaOnlineBannerTamanho) => void
  onTamanhoMobile: (t: LojaOnlineBannerTamanho) => void
  onStudio: (p: { id?: string; variant: LojaOnlineBannerVariant; slot: LojaOnlineBannerSlot }) => void
  onMensagem: (m: Mensagem) => void
}

export function LojaBannersEditor(props: LojaBannersEditorProps) {
  const { banners, onBanners, tamanho, tamanhoMobile, onTamanho, onTamanhoMobile } = props
  const destinos = useBannerDestinos(props.empresaId)
  const meio = tamanhosDoMeio(banners)
  const noMeio = (p: Partial<LojaOnlineBanner>) =>
    onBanners((prev) => prev.map((b) => (lugarDe(b) === 'meio' ? { ...b, ...p } : b)))

  return (
    <>
      <Lugar
        {...props}
        slot="topo"
        titulo="Topo da loja"
        descricao="A primeira coisa que o cliente vê. Com mais de um banner, eles se alternam."
        destinos={destinos}
        tamanho={tamanho}
        tamanhoMobile={tamanhoMobile}
        onTamanho={onTamanho}
        onTamanhoMobile={onTamanhoMobile}
      />
      <Lugar
        {...props}
        slot="meio"
        titulo="Meio da home"
        descricao="Uma faixa de ponta a ponta entre as prateleiras de produtos."
        destinos={destinos}
        tamanho={meio.tamanho}
        tamanhoMobile={meio.tamanhoMobile}
        onTamanho={(t) => noMeio({ tamanhoMeio: t })}
        onTamanhoMobile={(t) => noMeio({ tamanhoMeioMobile: t })}
      />
    </>
  )
}

function Lugar({
  slot, titulo, descricao, destinos, empresaId, banners, onBanners, tamanho, tamanhoMobile, onTamanho, onTamanhoMobile, onStudio, onMensagem,
}: LojaBannersEditorProps & { slot: LojaOnlineBannerSlot; titulo: string; descricao: string; destinos: BannerDestinos }) {
  const [aparelho, setAparelho] = useState<'computador' | 'celular'>('computador')
  const [vendo, setVendo] = useState<string | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [adicionando, setAdicionando] = useState(false)
  const [removendo, setRemovendo] = useState<LojaOnlineBanner | null>(null)
  const [endereco, setEndereco] = useState('')
  const [enviando, setEnviando] = useState(false)

  const celular = aparelho === 'celular'
  const lista = useMemo(() => banners.filter((b) => lugarDe(b) === slot), [banners, slot])
  const noAr = useMemo(() => bannersNoAr(banners, slot), [banners, slot])
  const vizinhos = (b: LojaOnlineBanner) => (noAr.some((x) => x.id === b.id) ? noAr : [...noAr, b])
  const area = (b: LojaOnlineBanner, mobile: boolean) => molduraDosBanners(vizinhos(b), mobile, tamanho, tamanhoMobile)
  const indice = Math.max(0, noAr.findIndex((b) => b.id === vendo))
  const foraDoAr = vendo && !noAr.some((b) => b.id === vendo) ? lista.find((b) => b.id === vendo) : undefined
  const specs = celular ? LOJA_ONLINE_BANNER_TAMANHOS_MOBILE : LOJA_ONLINE_BANNER_TAMANHOS

  const mudar = (id: string, p: Partial<LojaOnlineBanner>) =>
    onBanners((prev) => prev.map((b) => (b.id === id ? { ...b, ...p } : b)))

  const cabe = (extra: LojaOnlineBanner[]) => {
    if (estimateBannerJsonBytes([...banners, ...extra]) <= LOJA_ONLINE_BANNERS_JSON_MAX_BYTES) return true
    onMensagem({ type: 'error', text: `Os banners passam do limite de ${formatBannerJsonLimitLabel()}. Salve antes de enviar mais ou remova os antigos.` })
    return false
  }

  const adicionar = (parte: Partial<LojaOnlineBanner>) => {
    const novo: LojaOnlineBanner = {
      id: crypto.randomUUID(), imagem: '', slot, ativo: true,
      ...(slot === 'meio' ? { tamanhoMeio: tamanho, tamanhoMeioMobile: tamanhoMobile } : {}),
      ...parte,
    }
    if (!cabe([novo])) return
    onBanners((prev) => numerar([...prev, novo]))
    setAdicionando(false)
    setEndereco('')
    setVendo(novo.id)
    setAberto(novo.id)
  }

  const mover = (id: string, passo: -1 | 1) =>
    onBanners((prev) => {
      const posicoes = prev.flatMap((b, i) => (lugarDe(b) === slot ? [i] : []))
      const k = posicoes.findIndex((i) => prev[i].id === id)
      const de = posicoes[k]
      const para = posicoes[k + passo]
      if (de === undefined || para === undefined) return prev
      const copia = [...prev]
      ;[copia[de], copia[para]] = [copia[para], copia[de]]
      return numerar(copia)
    })

  const comErro = async (fn: () => Promise<void>) => {
    setEnviando(true)
    try {
      await fn()
    } catch (err) {
      onMensagem({ type: 'error', text: err instanceof Error ? err.message : 'Não foi possível enviar o arquivo.' })
    } finally {
      setEnviando(false)
    }
  }

  const enviarHtml = async (file: File): Promise<string> => {
    const erro = validarHtmlDeBanner(file.name, file.size, await file.text())
    if (erro) throw new Error(erro)
    if (!empresaId) throw new Error('Entre de novo no sistema para enviar o arquivo.')
    return uploadBannerAnimado({ empresaId, file })
  }

  const trocarLugar = (b: LojaOnlineBanner, novo: LojaOnlineBannerSlot) => {
    if (novo === slot) return
    const t = tamanhosDoMeio(banners)
    mudar(b.id, { slot: novo, ...(novo === 'meio' ? { tamanhoMeio: t.tamanho, tamanhoMeioMobile: t.tamanhoMobile } : {}) })
    onMensagem({ type: 'success', text: `Banner movido para ${novo === 'meio' ? 'o meio da home' : 'o topo da loja'}.` })
  }

  const previa = foraDoAr ? [foraDoAr] : noAr

  return (
    <Card className="page-card config-loja-card loja-online-grid-full">
      <CardHeader><span>{titulo}</span></CardHeader>
      <CardBody className="loja-online-card-body bn">
        <p className="loja-online-hint">{descricao}</p>

        {lista.length > 0 ? (
          <>
            <div className="bn-barra">
              <Opcoes
                rotulo="Aparelho da prévia"
                valor={aparelho}
                opcoes={[
                  { id: 'computador', label: <><Monitor size={15} /> Computador</> },
                  { id: 'celular', label: <><Smartphone size={15} /> Celular</> },
                ]}
                onChange={setAparelho}
              />
              <Opcoes
                rotulo={`Tamanho no ${aparelho}`}
                valor={celular ? tamanhoMobile : tamanho}
                opcoes={specs.map((s) => ({ id: s.id, label: <>{s.label} <small>{s.ratioLabel}</small></> }))}
                onChange={celular ? onTamanhoMobile : onTamanho}
              />
            </div>

            {previa.length > 0 ? (
              <div className={`bn-previa${celular ? ' bn-previa--celular' : ''}`}>
                <LojaOnlineBannerCarousel
                  banners={previa}
                  tamanho={tamanho}
                  tamanhoMobile={tamanhoMobile}
                  previa={{ isMobile: celular, indice: foraDoAr ? 0 : indice, onIndice: (i) => setVendo(previa[i]?.id ?? null) }}
                />
              </div>
            ) : (
              <p className="bn-vazio">Nenhum banner daqui está aparecendo na loja agora.</p>
            )}
            {foraDoAr ? <p className="bn-nota">Este banner não está na loja agora: {STATUS[statusDoBanner(foraDoAr)].toLowerCase()}.</p> : null}
            {celular && previa.length > 0 && celularSegueComputador(previa) ? (
              <p className="bn-nota">
                Nenhum banner tem arte de celular, então a loja usa o formato do computador. Para o tamanho acima valer, envie uma arte
                de celular ou escolha “Preencher a área” no banner.
              </p>
            ) : null}

            <ul className="bn-lista">
              {lista.map((b, i) => {
                const status = statusDoBanner(b)
                const editando = aberto === b.id
                const nome = b.nome?.trim() || `Banner ${i + 1}`
                const padrao = b.pagina ? BANNER_SEGUNDOS_ANIMADO : BANNER_SEGUNDOS_IMAGEM
                return (
                  <li key={b.id} className={`bn-item${editando ? ' is-aberto' : ''}${vendo === b.id ? ' is-vendo' : ''}`} data-banner={b.id}>
                    <div className="bn-linha">
                      <div className="bn-ordem">
                        <button type="button" className="bn-icone" disabled={i === 0} onClick={() => mover(b.id, -1)} aria-label={`Subir ${nome}`}><ArrowUp size={16} /></button>
                        <button type="button" className="bn-icone" disabled={i === lista.length - 1} onClick={() => mover(b.id, 1)} aria-label={`Descer ${nome}`}><ArrowDown size={16} /></button>
                      </div>
                      <button type="button" className="bn-mini" onClick={() => setVendo(b.id)} aria-label={`Ver ${nome} na prévia`}>
                        {b.pagina ? <PlayCircle size={22} /> : <img src={b.imagem} alt="" loading="lazy" />}
                      </button>
                      <button type="button" className="bn-nome" onClick={() => { setVendo(b.id); setAberto(editando ? null : b.id) }} aria-expanded={editando}>
                        <strong>{nome}</strong>
                        <span>{tipoDe(b)} · {resumoDoLink(b, destinos)}</span>
                      </button>
                      <span className={`bn-status bn-status--${status}`}>{STATUS[status]}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={b.ativo !== false}
                        aria-label={`Mostrar ${nome} na loja`}
                        className="bn-chave"
                        onClick={() => mudar(b.id, { ativo: b.ativo === false })}
                      />
                      <button type="button" className="bn-icone" onClick={() => { setVendo(b.id); setAberto(editando ? null : b.id) }} aria-label={editando ? `Fechar ${nome}` : `Editar ${nome}`}>
                        <ChevronDown size={18} className={editando ? 'is-virado' : ''} />
                      </button>
                    </div>

                    {editando ? (
                      <div className="bn-editor">
                        {b.pagina ? (
                          <div className="bn-animado">
                            <div className="bn-animado-quadro" style={{ aspectRatio: `${area(b, celular).w} / ${area(b, celular).h}` }}>
                              <LojaOnlineBannerAnimado pagina={b.pagina} />
                            </div>
                            <div>
                              <p className="bn-nota">O banner animado se ajusta sozinho ao computador e ao celular.</p>
                              {isArquivoDeBannerAnimado(b.pagina) ? (
                                <label className="btn btn--secondary btn--sm">
                                  <Upload size={14} /> {enviando ? 'Enviando…' : 'Trocar arquivo'}
                                  <input
                                    type="file" accept=".html,.htm" hidden disabled={enviando}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0]
                                      if (f) void comErro(async () => mudar(b.id, { pagina: await enviarHtml(f) }))
                                      e.target.value = ''
                                    }}
                                  />
                                </label>
                              ) : (
                                <p className="bn-nota bn-quebra">{b.pagina}</p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="bn-artes">
                            {[false, true].map((mob) => (
                              <Arte
                                key={String(mob)}
                                banner={b}
                                celular={mob}
                                segue={mob && celularSegueComputador(vizinhos(b))}
                                moldura={area(b, mob)}
                                onMudar={(p) => mudar(b.id, p)}
                                onStudio={() => onStudio({ id: b.id, variant: mob ? 'mobile' : 'desktop', slot })}
                                onImagem={(f) => void comErro(async () => {
                                  const img = await readBannerImagemFile(f)
                                  const p: Partial<LojaOnlineBanner> = mob
                                    ? { imagemMobile: img, studioMobile: null, focoMobile: null, encaixeMobile: undefined }
                                    : { imagem: img, studio: null, foco: null }
                                  if (cabe([{ ...b, ...p }])) mudar(b.id, p)
                                })}
                              />
                            ))}
                          </div>
                        )}

                        <BannerLinkCampo id={`bn-${b.id}`} link={b.link} destinos={destinos} onChange={(link) => mudar(b.id, { link })} />

                        <div className="bn-campos">
                          <Input label="Nome no painel" value={b.nome ?? ''} onChange={(e) => mudar(b.id, { nome: e.target.value })} placeholder={nome} />
                          <div className="bn-campo">
                            <label className="input-label" htmlFor={`bn-${b.id}-lugar`}>Onde aparece</label>
                            <select id={`bn-${b.id}-lugar`} className="input-el" value={slot} onChange={(e) => trocarLugar(b, e.target.value as LojaOnlineBannerSlot)}>
                              <option value="topo">Topo da loja</option>
                              <option value="meio">Meio da home</option>
                            </select>
                          </div>
                          <Input
                            label="Segundos na tela" type="number" min={BANNER_SEGUNDOS_MIN} max={BANNER_SEGUNDOS_MAX}
                            value={b.segundos ?? ''} placeholder={String(padrao)}
                            onChange={(e) => mudar(b.id, { segundos: e.target.value ? Number(e.target.value) : null })}
                            onBlur={() => {
                              if (b.segundos != null) mudar(b.id, { segundos: Math.min(BANNER_SEGUNDOS_MAX, Math.max(BANNER_SEGUNDOS_MIN, Math.round(b.segundos))) })
                            }}
                          />
                          <Input label="Mostrar a partir de" type="datetime-local" value={paraCampo(b.inicio)} onChange={(e) => mudar(b.id, { inicio: doCampo(e.target.value) })} />
                          <Input
                            label="Tirar da loja em" type="datetime-local" value={paraCampo(b.fim)} onChange={(e) => mudar(b.id, { fim: doCampo(e.target.value) })}
                            error={b.inicio && b.fim && Date.parse(b.fim) <= Date.parse(b.inicio) ? 'Precisa ser depois do início.' : undefined}
                          />
                        </div>

                        <div className="bn-acoes">
                          <Button type="button" size="sm" variant="ghost" leftIcon={<Copy size={14} />} onClick={() => {
                            const copia = { ...b, id: crypto.randomUUID(), nome: `${nome} (cópia)`, ativo: false }
                            if (!cabe([copia])) return
                            onBanners((prev) => numerar(prev.flatMap((x) => (x.id === b.id ? [x, copia] : [x]))))
                            setAberto(copia.id)
                            setVendo(copia.id)
                          }}>Duplicar</Button>
                          <Button type="button" size="sm" variant="ghost" leftIcon={<Trash2 size={14} />} onClick={() => setRemovendo(b)}>Excluir</Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </>
        ) : (
          <p className="bn-vazio">Nenhum banner aqui ainda.</p>
        )}

        <div>
          <Button type="button" variant={lista.length ? 'secondary' : 'primary'} leftIcon={<Plus size={16} />} onClick={() => setAdicionando(true)}>
            Adicionar banner
          </Button>
        </div>
      </CardBody>

      <Dialog open={adicionando} onClose={() => setAdicionando(false)} title={`Adicionar banner: ${titulo.toLowerCase()}`} size="wide">
        <div className="bn-novo">
          <label className="bn-novo-opcao">
            <ImageIcon size={22} />
            <span><strong>Enviar imagem</strong><small>JPG, PNG, WebP ou foto do iPhone. Ideal: {arteRecomendada(specsArea(tamanho), false).w} × {arteRecomendada(specsArea(tamanho), false).h} px.</small></span>
            <input
              type="file" accept={IMAGENS} hidden disabled={enviando}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void comErro(async () => adicionar({ imagem: await readBannerImagemFile(f) }))
                e.target.value = ''
              }}
            />
          </label>
          <button type="button" className="bn-novo-opcao" onClick={() => { setAdicionando(false); onStudio({ variant: 'desktop', slot }) }}>
            <Sparkles size={22} />
            <span><strong>Criar no Banner Studio</strong><small>Monte a arte aqui mesmo, com texto, fotos e animação.</small></span>
          </button>
          <label className="bn-novo-opcao">
            <PlayCircle size={22} />
            <span><strong>{enviando ? 'Enviando…' : 'Enviar banner animado'}</strong><small>Um arquivo HTML de até {BANNER_ANIMADO_MAX_MB} MB, com imagens e fontes dentro dele.</small></span>
            <input
              type="file" accept=".html,.htm" hidden disabled={enviando}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void comErro(async () => adicionar({ pagina: await enviarHtml(f) }))
                e.target.value = ''
              }}
            />
          </label>
          <div className="bn-novo-endereco">
            <Input label="Ou use o endereço de uma página" value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="https://…" hint="Use só páginas em que você confia. Alguns sites não permitem aparecer dentro de outro." />
            <Button type="button" variant="secondary" disabled={!endereco.trim()} onClick={() => {
              const pagina = normalizarPaginaDeBanner(endereco)
              if (pagina) adicionar({ pagina })
              else onMensagem({ type: 'error', text: 'Informe o endereço completo da página, começando com https://' })
            }}>Usar página</Button>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={!!removendo}
        onClose={() => setRemovendo(null)}
        onConfirm={() => onBanners((prev) => numerar(prev.filter((b) => b.id !== removendo?.id)))}
        title="Excluir banner"
        message="O banner sai da lista. Para só tirar da loja e guardar para depois, use a chave de ligar e desligar."
        confirmLabel="Excluir"
        variant="danger"
      />
    </Card>
  )
}

function specsArea(t: LojaOnlineBannerTamanho): Moldura {
  return molduraDosBanners([], false, t, t)
}
