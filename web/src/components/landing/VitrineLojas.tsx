import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { LOJA_DEMONSTRACAO } from '../../config/landing'
import neocaseDesktop from '../../imagens/lojas/neocase-desktop.webp'
import neocaseCelular from '../../imagens/lojas/neocase-celular.webp'
import donapetalaDesktop from '../../imagens/lojas/donapetala-desktop.webp'
import donapetalaCelular from '../../imagens/lojas/donapetala-celular.webp'
import papelecafeDesktop from '../../imagens/lojas/papelecafe-desktop.webp'
import papelecafeCelular from '../../imagens/lojas/papelecafe-celular.webp'
import linhoeluaDesktop from '../../imagens/lojas/linhoelua-desktop.webp'
import linhoeluaCelular from '../../imagens/lojas/linhoelua-celular.webp'
import voltacasaDesktop from '../../imagens/lojas/voltacasa-desktop.webp'
import voltacasaCelular from '../../imagens/lojas/voltacasa-celular.webp'
import passonoveDesktop from '../../imagens/lojas/passonove-desktop.webp'
import passonoveCelular from '../../imagens/lojas/passonove-celular.webp'
import tocadodinoDesktop from '../../imagens/lojas/tocadodino-desktop.webp'
import tocadodinoCelular from '../../imagens/lojas/tocadodino-celular.webp'
import pontoceluDesktop from '../../imagens/lojas/pontocelu-desktop.webp'
import pontoceluCelular from '../../imagens/lojas/pontocelu-celular.webp'

type LojaExemplo = {
  id: string
  nome: string
  ramo: string
  cor: string
  endereco: string
  /** Sem link: loja só de demonstração, não está publicada. */
  link?: string
  desktop: string
  celular: string
}

const LOJAS: LojaExemplo[] = [
  {
    id: 'donapetala',
    nome: 'Dona Pétala',
    ramo: 'Acessórios',
    cor: '#c93d6b',
    endereco: 'Loja de demonstração',
    link: LOJA_DEMONSTRACAO,
    desktop: donapetalaDesktop,
    celular: donapetalaCelular,
  },
  {
    id: 'neocase',
    nome: 'Neo Cases',
    ramo: 'Capinhas',
    cor: '#1d4ed8',
    endereco: 'www.neocases.com.br',
    link: 'https://www.neocases.com.br',
    desktop: neocaseDesktop,
    celular: neocaseCelular,
  },
  {
    id: 'papelecafe',
    nome: 'Papel & Café',
    ramo: 'Papelaria',
    cor: '#0f766e',
    endereco: 'Loja de demonstração',
    desktop: papelecafeDesktop,
    celular: papelecafeCelular,
  },
  {
    id: 'linhoelua',
    nome: 'Linho & Lua',
    ramo: 'Roupas',
    cor: '#8a4b32',
    endereco: 'Loja de demonstração',
    desktop: linhoeluaDesktop,
    celular: linhoeluaCelular,
  },
  {
    id: 'voltacasa',
    nome: 'Volta Casa',
    ramo: 'Eletrodomésticos',
    cor: '#b45309',
    endereco: 'Loja de demonstração',
    desktop: voltacasaDesktop,
    celular: voltacasaCelular,
  },
  {
    id: 'passonove',
    nome: 'Passo Nove',
    ramo: 'Tênis',
    cor: '#c2410c',
    endereco: 'Loja de demonstração',
    desktop: passonoveDesktop,
    celular: passonoveCelular,
  },
  {
    id: 'tocadodino',
    nome: 'Toca do Dino',
    ramo: 'Brinquedos',
    cor: '#15803d',
    endereco: 'Loja de demonstração',
    desktop: tocadodinoDesktop,
    celular: tocadodinoCelular,
  },
  {
    id: 'pontocelu',
    nome: 'Ponto Celu',
    ramo: 'Celulares',
    cor: '#4338ca',
    endereco: 'Loja de demonstração',
    desktop: pontoceluDesktop,
    celular: pontoceluCelular,
  },
]

export function VitrineLojas() {
  const [ativaId, setAtivaId] = useState(LOJAS[0].id)
  // As fotos das outras lojas só baixam quando a pessoa chega perto dos botões.
  const [carregarTodas, setCarregarTodas] = useState(false)
  const ativa = LOJAS.find((l) => l.id === ativaId) ?? LOJAS[0]
  const visiveis = carregarTodas ? LOJAS : [ativa]

  return (
    <section className="landing-section landing-section--promo" aria-labelledby="landing-promo-title">
      <div className="landing-promo-card">
        <div className="landing-promo-copy">
          <span className="landing-promo-eyebrow">Loja online integrada</span>
          <h2 className="landing-promo-highlight" id="landing-promo-title">
            Sua loja, online
          </h2>
          <p className="landing-promo-lead">
            Catálogo, pedidos e estoque no mesmo sistema do PDV. Cada loja com a própria marca, no computador e no
            celular.
          </p>
          <div
            className="landing-promo-lojas"
            role="group"
            aria-label="Exemplos de loja"
            onPointerEnter={() => setCarregarTodas(true)}
            onFocus={() => setCarregarTodas(true)}
          >
            {LOJAS.map((loja) => (
              <button
                key={loja.id}
                type="button"
                className="landing-promo-loja"
                aria-pressed={loja.id === ativa.id}
                onClick={() => setAtivaId(loja.id)}
              >
                <span className="landing-promo-loja-cor" style={{ background: loja.cor }} aria-hidden="true" />
                <span>
                  <strong>{loja.nome}</strong>
                  <small>{loja.ramo}</small>
                </span>
              </button>
            ))}
          </div>
          <a href={LOJA_DEMONSTRACAO} target="_blank" rel="noreferrer" className="lp-btn lp-btn--claro lp-demo">
            Abrir loja de demonstração
            <ExternalLink size={16} aria-hidden="true" />
            <span className="sr-only">(abre em nova aba)</span>
          </a>
        </div>

        <div className="landing-promo-visual">
          <figure className="landing-promo-desktop">
            <figcaption className="landing-promo-barra">
              <span className="landing-promo-bolinhas" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {ativa.link ? (
                <a href={ativa.link} target="_blank" rel="noreferrer" className="landing-promo-endereco">
                  {ativa.endereco}
                  <ExternalLink size={12} aria-hidden="true" />
                  <span className="sr-only">(abre em nova aba)</span>
                </a>
              ) : (
                <span className="landing-promo-endereco">{ativa.endereco}</span>
              )}
            </figcaption>
            <div className="landing-promo-tela landing-promo-tela--desktop">
              {visiveis.map((loja) => (
                <img
                  key={loja.id}
                  src={loja.desktop}
                  alt={loja.id === ativa.id ? `Loja ${loja.nome} no computador` : ''}
                  aria-hidden={loja.id !== ativa.id}
                  className={loja.id === ativa.id ? 'is-ativa' : undefined}
                  width={1440}
                  height={900}
                  loading="lazy"
                  decoding="async"
                />
              ))}
            </div>
          </figure>
          <figure className="landing-promo-celular">
            <div className="landing-promo-tela landing-promo-tela--celular">
              {visiveis.map((loja) => (
                <img
                  key={loja.id}
                  src={loja.celular}
                  alt={loja.id === ativa.id ? `Loja ${loja.nome} no celular` : ''}
                  aria-hidden={loja.id !== ativa.id}
                  className={loja.id === ativa.id ? 'is-ativa' : undefined}
                  width={520}
                  height={1125}
                  loading="lazy"
                  decoding="async"
                />
              ))}
            </div>
          </figure>
        </div>
      </div>
    </section>
  )
}
