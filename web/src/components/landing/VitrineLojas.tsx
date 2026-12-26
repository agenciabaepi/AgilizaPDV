import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { LOJA_DEMONSTRACAO } from '../../config/landing'
import neocaseDesktop from '../../imagens/lojas/neocase-desktop.webp'
import neocaseCelular from '../../imagens/lojas/neocase-celular.webp'
import donapetalaDesktop from '../../imagens/lojas/donapetala-desktop.webp'
import donapetalaCelular from '../../imagens/lojas/donapetala-celular.webp'
import papelecafeDesktop from '../../imagens/lojas/papelecafe-desktop.webp'
import papelecafeCelular from '../../imagens/lojas/papelecafe-celular.webp'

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
    ramo: 'Capinhas e eletrônicos',
    cor: '#1d4ed8',
    endereco: 'www.neocases.com.br',
    link: 'https://www.neocases.com.br',
    desktop: neocaseDesktop,
    celular: neocaseCelular,
  },
  {
    id: 'papelecafe',
    nome: 'Papel & Café',
    ramo: 'Papelaria e presentes',
    cor: '#0f766e',
    endereco: 'Loja de demonstração',
    desktop: papelecafeDesktop,
    celular: papelecafeCelular,
  },
]

export function VitrineLojas() {
  const [ativaId, setAtivaId] = useState(LOJAS[0].id)
  const ativa = LOJAS.find((l) => l.id === ativaId) ?? LOJAS[0]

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
          <div className="landing-promo-lojas" role="group" aria-label="Exemplos de loja">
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
              {LOJAS.map((loja) => (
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
              {LOJAS.map((loja) => (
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
