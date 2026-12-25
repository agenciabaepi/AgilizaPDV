import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Check, Minus, X, ZoomIn } from 'lucide-react'
import { LandingSiteHeader } from '../components/landing/LandingSiteHeader'
import { LandingSiteFooter } from '../components/landing/LandingSiteFooter'
import { SuporteWhatsApp } from '../components/SuporteWhatsApp'
import { PrecoPlano, SeletorFormato, type FormatoPlano } from '../components/assinatura/FormatoPlano'
import { usePlanos } from '../hooks/usePlanos'
import type { PlanoId } from '../lib/planos'
import { COMPARATIVO, RECURSOS_POR_PLANO, type PrintSistema, type RecursoDetalhado } from '../lib/planos-detalhes'
import './PlanoDetalhePage.css'

/** Planos cujos recursos entram em cada plano, do mais específico ao mais básico. */
const HERANCA: Record<PlanoId, PlanoId[]> = {
  basic: ['basic'],
  pro: ['pro', 'basic'],
  ultra: ['ultra', 'pro', 'basic'],
}

function Print({ print, onAmpliar }: { print: PrintSistema; onAmpliar: (p: PrintSistema) => void }) {
  return (
    <figure className="plano-print">
      <button type="button" onClick={() => onAmpliar(print)} aria-label={`Ampliar imagem: ${print.legenda}`}>
        <img src={print.src} alt="" width={print.largura} height={print.altura} loading="lazy" decoding="async" />
        <span className="plano-print__lupa" aria-hidden="true">
          <ZoomIn size={16} />
        </span>
      </button>
      <figcaption>{print.legenda}</figcaption>
    </figure>
  )
}

function Recurso({ recurso, onAmpliar }: { recurso: RecursoDetalhado; onAmpliar: (p: PrintSistema) => void }) {
  return (
    <article className="plano-recurso">
      <div className="plano-recurso__texto">
        <h3>{recurso.titulo}</h3>
        <p>{recurso.texto}</p>
        <ul>
          {recurso.itens.map((item) => (
            <li key={item}>
              <Check size={16} strokeWidth={2.5} aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </div>
      <div className="plano-recurso__prints">
        {recurso.prints.map((p) => (
          <Print key={p.src} print={p} onAmpliar={onAmpliar} />
        ))}
      </div>
    </article>
  )
}

export function PlanoDetalhePage() {
  const { id } = useParams()
  const { planosList, getPlano } = usePlanos()
  const [formato, setFormato] = useState<FormatoPlano>('mensal')
  const [ampliada, setAmpliada] = useState<PrintSistema | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    window.scrollTo(0, 0)
    document.getElementById('root')?.scrollTo(0, 0)
  }, [id])

  useEffect(() => {
    if (ampliada) dialogRef.current?.showModal()
  }, [ampliada])

  const plano = planosList.find((p) => p.id === id)
  if (!plano) return <Navigate to="/" replace />

  return (
    <div className="landing-page plano-detalhe">
      <LandingSiteHeader />

      <section className="landing-section plano-detalhe__topo">
        <div className="landing-inner">
          <nav className="plano-detalhe__abas" aria-label="Planos">
            {planosList.map((p) => (
              <Link key={p.id} to={`/planos/${p.id}`} aria-current={p.id === plano.id ? 'page' : undefined}>
                {p.nome}
              </Link>
            ))}
          </nav>
          <div className="plano-detalhe__resumo">
            <div>
              <h1>Plano {plano.nome}</h1>
              <p className="plano-detalhe__desc">{plano.descricao}</p>
              <ul className="plano-detalhe__lista">
                {plano.recursos.map((r) => (
                  <li key={r}>
                    <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
            <aside className="plano-detalhe__preco" aria-label="Preço">
              <SeletorFormato formato={formato} onChange={setFormato} />
              <PrecoPlano valor={plano.valor} formato={formato} />
              <Link to="/cadastro" className="btn btn--primary btn--lg">
                Testar grátis por 7 dias
              </Link>
              <small>O teste libera o plano Ultra completo.</small>
            </aside>
          </div>
        </div>
      </section>

      {HERANCA[plano.id].map((origem) => (
        <section key={origem} className="landing-section plano-detalhe__grupo">
          <div className="landing-inner">
            <h2 className="landing-section-title">
              {origem === plano.id ? `O que vem no ${plano.nome}` : `Também inclui tudo do ${getPlano(origem).nome}`}
            </h2>
            {RECURSOS_POR_PLANO[origem].map((r) => (
              <Recurso key={r.titulo} recurso={r} onAmpliar={setAmpliada} />
            ))}
          </div>
        </section>
      ))}

      <section className="landing-section plano-detalhe__comparativo">
        <div className="landing-inner">
          <h2 className="landing-section-title">Compare os planos</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Recurso</th>
                {planosList.map((p) => (
                  <th key={p.id} scope="col" className={p.id === plano.id ? 'is-atual' : undefined}>
                    {p.nome}
                  </th>
                ))}
              </tr>
            </thead>
            {COMPARATIVO.map((g) => (
              <tbody key={g.grupo}>
                <tr className="plano-detalhe__linha-grupo">
                  <th scope="rowgroup" colSpan={planosList.length + 1}>
                    {g.grupo}
                  </th>
                </tr>
                {g.linhas.map((l) => (
                  <tr key={l.nome}>
                    <th scope="row">{l.nome}</th>
                    {planosList.map((p) => {
                      const tem = l.planos.includes(p.id)
                      return (
                        <td key={p.id} className={p.id === plano.id ? 'is-atual' : undefined}>
                          {tem ? (
                            <Check size={18} strokeWidth={2.5} role="img" aria-label="Incluído" />
                          ) : (
                            <Minus size={18} role="img" aria-label="Não incluído" className="is-ausente" />
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          <div className="plano-detalhe__acoes">
            <Link to="/cadastro" className="btn btn--primary btn--lg">
              Criar conta grátis
            </Link>
            <Link to="/contato" className="btn btn--outline btn--lg">
              Tirar dúvidas
            </Link>
          </div>
        </div>
      </section>

      <LandingSiteFooter />
      <SuporteWhatsApp />

      <dialog
        ref={dialogRef}
        className="plano-zoom"
        aria-label={ampliada?.legenda}
        onClose={() => setAmpliada(null)}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        {ampliada && (
          <>
            <button type="button" className="plano-zoom__fechar" onClick={() => dialogRef.current?.close()} aria-label="Fechar">
              <X size={20} />
            </button>
            <img src={ampliada.src} alt={ampliada.legenda} />
          </>
        )}
      </dialog>
    </div>
  )
}
