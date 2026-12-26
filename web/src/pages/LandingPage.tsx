import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, ChevronRight, Play, Star } from 'lucide-react'
import { LandingSectionLink, LandingSiteHeader } from '../components/landing/LandingSiteHeader'
import { LandingSiteFooter } from '../components/landing/LandingSiteFooter'
import { TabelaComparativa } from '../components/landing/TabelaComparativa'
import { VitrineLojas } from '../components/landing/VitrineLojas'
import { SeletorFormato, type FormatoPlano } from '../components/assinatura/FormatoPlano'
import { SuporteWhatsApp } from '../components/SuporteWhatsApp'
import {
  DEPOIMENTOS,
  DESTAQUES,
  HERO,
  HORARIO_SUPORTE,
  NUMEROS,
  VIDEO_YOUTUBE_ID,
  type Depoimento,
} from '../config/landing'
import { usePlanos } from '../hooks/usePlanos'
import { consumeLandingScroll, scrollToLandingSection } from '../lib/landing-scroll'
import { rastrearLead } from '../lib/meta-pixel'
import { precoAnual } from '../lib/plano-anual'
import type { PlanoDef } from '../lib/planos'
import { SUPORTE_WHATSAPP_URL } from '../lib/suporte'
import pdv from '../imagens/sistema/pdv.webp'
import estoque from '../imagens/sistema/estoque.webp'
import demonstrativos from '../imagens/sistema/demonstrativos.webp'
import nfce from '../imagens/sistema/nfce.webp'
import '../styles/landing-topo.css'
import '../styles/landing.css'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const FUNCIONALIDADES: { id: string; area: string; titulo: string; texto: string; itens: string[]; tela: string; alt: string }[] = [
  {
    id: 'pdv',
    area: 'PDV',
    titulo: 'Atenda rápido, mesmo com fila no caixa',
    texto: 'Passe o produto, receba e pronto. Cada venda já baixa o estoque e entra no caixa.',
    itens: ['Leitor de código de barras e busca por nome', 'Pix, cartão, dinheiro e venda a prazo', 'Abertura, sangria e fechamento de caixa'],
    tela: pdv,
    alt: 'Tela do PDV com itens da venda, total e botão de finalizar compra',
  },
  {
    id: 'estoque',
    area: 'Estoque',
    titulo: 'Saiba o que está acabando antes do cliente pedir',
    texto: 'Entradas e saídas ficam registradas, e o sistema avisa quando um produto chega ao mínimo.',
    itens: ['Aviso de estoque baixo e lista de compras', 'Produtos com foto, categoria e variações', 'Impressão de etiquetas'],
    tela: estoque,
    alt: 'Tela de estoque com entradas, saídas e movimentações do mês',
  },
  {
    id: 'financeiro',
    area: 'Financeiro',
    titulo: 'Descubra se a loja deu lucro, sem abrir planilha',
    texto: 'As vendas alimentam o financeiro. Você lança as despesas e vê o resultado do mês.',
    itens: ['Contas a pagar e a receber', 'Fluxo de caixa mensal', 'DRE e custo das vendas'],
    tela: demonstrativos,
    alt: 'Tela de demonstrativos com receita, despesas e resultado do mês',
  },
  {
    id: 'fiscal',
    area: 'Nota fiscal',
    titulo: 'Emita a nota direto da venda',
    texto: 'A NFC-e e a NF-e usam os dados que já estão no sistema. Disponível nos planos Pro e Ultra.',
    itens: ['NFC-e para o consumidor e NF-e completa', 'Situação de cada nota em uma lista', 'Exportação dos XMLs das NFC-e'],
    tela: nfce,
    alt: 'Tela de notas fiscais com as NFC-e autorizadas no período',
  },
]

/** Botão de teste grátis: vai ao cadastro sem indicar plano. */
function BotaoTeste({ claro, children }: { claro?: boolean; children?: ReactNode }) {
  return (
    <Link to="/cadastro" onClick={rastrearLead} className={`lp-btn${claro ? ' lp-btn--claro' : ''}`}>
      {children ?? HERO.cta}
    </Link>
  )
}

function Topo() {
  return (
    <section className="lp-topo">
      <div className="lp-topo__grade">
        <div>
          <h1>{HERO.titulo}</h1>
          <p className="lp-topo__sub">{HERO.subtitulo}</p>
          <div className="lp-acoes">
            <BotaoTeste />
            <LandingSectionLink sectionId="demonstracao" className="lp-btn lp-btn--claro">
              {HERO.ctaSecundario}
            </LandingSectionLink>
          </div>
          <p className="lp-nota">{HERO.nota}</p>
        </div>
        <div className="lp-topo__visual">
          <div className="lp-janela">
            <img
              src="/landing/painel-1200.webp"
              srcSet="/landing/painel-720.webp 720w, /landing/painel-1200.webp 1200w"
              sizes="(max-width: 960px) 100vw, 620px"
              width={1200}
              height={751}
              alt="Painel do Agiliza com receita, vendas e estoque baixo do dia"
            />
          </div>
          <img className="lp-topo__pdv" src="/landing/pdv-total.webp" width={440} height={420} alt="Total da compra no PDV do Agiliza" />
        </div>
      </div>
    </section>
  )
}

function Numeros() {
  const itens = [...NUMEROS.filter((n) => n.valor), ...DESTAQUES].slice(0, 4)
  return (
    <section className="lp-numeros" aria-label="O Agiliza em números">
      <ul>
        {itens.map((n) => (
          <li key={n.rotulo}>
            <strong>{n.valor}</strong>
            <span>{n.rotulo}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function CartaoDepoimento({ d }: { d: Depoimento }) {
  return (
    <figure className="lp-depoimento">
      {d.nota != null && (
        <div className="lp-estrelas" role="img" aria-label={`Nota ${d.nota} de 5`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} size={18} fill={n <= d.nota! ? 'currentColor' : 'none'} aria-hidden="true" />
          ))}
        </div>
      )}
      <blockquote>{d.texto}</blockquote>
      <figcaption>
        {d.foto ? (
          <img src={d.foto} alt="" width={48} height={48} loading="lazy" />
        ) : (
          <span className="lp-depoimento__inicial" aria-hidden="true">
            {d.nome.charAt(0)}
          </span>
        )}
        <span>
          <strong>{d.nome}</strong>
          <small>{d.loja}</small>
        </span>
      </figcaption>
    </figure>
  )
}

function Depoimentos() {
  const publicados = DEPOIMENTOS.filter((d) => d.publicado)
  if (!publicados.length) return null
  return (
    <section className="lp-secao">
      <div className="lp-largura">
        <h2 className="lp-titulo">Quem usa conta como ficou</h2>
        <div className="lp-depoimentos">
          {publicados.map((d) => (
            <CartaoDepoimento key={d.nome + d.loja} d={d} />
          ))}
        </div>
      </div>
    </section>
  )
}

function Funcionalidades() {
  return (
    <section id="funcionalidades" className="lp-secao">
      <div className="lp-largura">
        <h2 className="lp-titulo">Tudo o que a loja faz no dia, no mesmo sistema</h2>
        <p className="lp-lead">Você vende uma vez, e o estoque, o caixa e o financeiro se atualizam juntos.</p>
        {FUNCIONALIDADES.map((f) => (
          <article key={f.id} className="lp-recurso">
            <div>
              <p className="lp-recurso__area">{f.area}</p>
              <h3>{f.titulo}</h3>
              <p>{f.texto}</p>
              <ul className="lp-lista">
                {f.itens.map((i) => (
                  <li key={i}>
                    <Check size={18} strokeWidth={2.5} aria-hidden="true" />
                    {i}
                  </li>
                ))}
              </ul>
            </div>
            <div className="lp-janela">
              <img src={f.tela} alt={f.alt} width={1600} height={1001} loading="lazy" decoding="async" />
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function Demonstracao() {
  const [tocando, setTocando] = useState(false)
  return (
    <section id="demonstracao" className="lp-secao">
      <div className="lp-largura">
        <h2 className="lp-titulo">Conheça o Agiliza em menos de 30 segundos</h2>
        <p className="lp-lead">Do balcão ao pedido online, veja as telas que você vai usar.</p>
        <div className="lp-video">
          {!tocando ? (
            // O vídeo (e o YouTube, se configurado) só carrega depois do clique.
            <button type="button" onClick={() => setTocando(true)} aria-label="Assistir à demonstração do sistema">
              <img src="/landing/demonstracao.webp" alt="" width={1280} height={720} loading="lazy" />
              <span className="lp-video__play" aria-hidden="true">
                <Play size={32} fill="currentColor" />
              </span>
            </button>
          ) : VIDEO_YOUTUBE_ID ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${VIDEO_YOUTUBE_ID}?autoplay=1&rel=0`}
              title="Demonstração do Agiliza"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : (
            <video src="/landing/demonstracao.mp4" poster="/landing/demonstracao.webp" controls autoPlay muted playsInline />
          )}
        </div>
      </div>
    </section>
  )
}

function CartaoPlano({ plano, formato }: { plano: PlanoDef; formato: FormatoPlano }) {
  const anual = precoAnual(plano.valor)
  const economia = plano.valor * 12 - anual.total
  return (
    <article className={`lp-plano${plano.destaque ? ' lp-plano--destaque' : ''}`}>
      {plano.destaque && <span className="lp-plano__selo">Mais popular</span>}
      <h3>{plano.nome}</h3>
      <p className="lp-plano__desc">{plano.descricao}</p>
      {formato === 'anual' ? (
        <div className="lp-preco">
          <p className="lp-preco__de">
            <span className="sr-only">De </span>
            <s>{brl(plano.valor)}</s>
            <span className="sr-only"> por</span>
          </p>
          <p className="lp-preco__por">
            <span>12x</span> <strong>{brl(anual.mensal)}</strong>
          </p>
          <p className="lp-preco__economia">Economize {brl(economia)} por ano</p>
          <p className="lp-preco__obs">{brl(anual.total)} por 12 meses</p>
        </div>
      ) : (
        <div className="lp-preco">
          <p className="lp-preco__por">
            <strong>{brl(plano.valor)}</strong> <span>/mês</span>
          </p>
          <p className="lp-preco__obs">Sem fidelidade</p>
        </div>
      )}
      <Link
        to={`/cadastro?plano=${plano.id}`}
        onClick={rastrearLead}
        className={`lp-btn${plano.destaque ? '' : ' lp-btn--claro'}`}
      >
        Começar com {plano.nome}
      </Link>
      <ul className="lp-lista">
        {plano.recursos.map((r) => (
          <li key={r}>
            <Check size={18} strokeWidth={2.5} aria-hidden="true" />
            {r}
          </li>
        ))}
      </ul>
      <Link to={`/planos/${plano.id}`} className="lp-link">
        Ver todos os detalhes<span className="sr-only"> do plano {plano.nome}</span>
        <ChevronRight size={16} aria-hidden="true" />
      </Link>
    </article>
  )
}

function Planos() {
  const { planosList } = usePlanos()
  const [formato, setFormato] = useState<FormatoPlano>('mensal')
  return (
    <section id="planos" className="lp-secao lp-secao--clara">
      <div className="lp-largura">
        <h2 className="lp-titulo">Escolha o plano do tamanho da sua loja</h2>
        <p className="lp-lead">
          Teste todos os recursos por 7 dias, sem cartão. Você só decide o plano depois.
        </p>
        <SeletorFormato formato={formato} onChange={setFormato} />
        <div className="lp-planos">
          {planosList.map((p) => (
            <CartaoPlano key={p.id} plano={p} formato={formato} />
          ))}
        </div>
        {formato === 'anual' && (
          <p className="lp-planos__obs">
            O plano anual tem fidelidade de 12 meses e multa por cancelamento antecipado. O mensal pode ser cancelado
            quando quiser.
          </p>
        )}
        <div className="lp-comparar">
          <h3>Compare os planos</h3>
          <TabelaComparativa
            planos={planosList}
            realce={planosList.find((p) => p.destaque)?.id}
            legenda={(p) => (formato === 'anual' ? `12x ${brl(precoAnual(p.valor).mensal)}` : `${brl(p.valor)}/mês`)}
          />
        </div>
      </div>
    </section>
  )
}

const FAQ: { p: string; r: ReactNode }[] = [
  {
    p: 'Preciso instalar algum programa?',
    r: 'Não. O Agiliza é 100% web: basta acessar pelo navegador com login e senha. Funciona em Windows, Mac e tablets compatíveis.',
  },
  {
    p: 'Preciso instalar algo para usar a impressora?',
    r: 'Para imprimir pelo navegador, não. Se quiser que o cupom saia direto na impressora, há um programa opcional para Windows.',
  },
  {
    p: 'Posso testar antes de assinar?',
    r: 'Sim. Ao criar a conta, você tem 7 dias de teste gratuito com todos os recursos do plano Ultra, incluindo notas fiscais e loja online.',
  },
  {
    p: 'Vocês ajudam a começar ou a migrar de outro sistema?',
    r: (
      <>
        Sim. O sistema guia a configuração inicial, e o suporte tira dúvidas pelo WhatsApp. Se seus produtos já estão em
        uma planilha ou em outro sistema,{' '}
        <a href={SUPORTE_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
          fale com a gente
        </a>{' '}
        antes de começar para combinar o melhor caminho.
      </>
    ),
  },
  {
    p: 'Como funciona o suporte?',
    r: `Pelo WhatsApp, no botão que aparece no site e dentro do sistema${HORARIO_SUPORTE ? `, ${HORARIO_SUPORTE}` : ''}.`,
  },
  {
    p: 'Qual plano inclui notas fiscais?',
    r: 'A emissão de NFC-e e NF-e está nos planos Pro e Ultra. O plano Basic cobre PDV, estoque, clientes e financeiro.',
  },
  {
    p: 'E se eu precisar de loja online?',
    r: 'O plano Ultra inclui catálogo virtual e subdomínio personalizado, além de tudo do Pro.',
  },
  {
    p: 'Vários usuários podem usar ao mesmo tempo?',
    r: 'Sim. Cadastre usuários da equipe e trabalhem em paralelo no caixa, no estoque e na gestão.',
  },
]

function PerguntasFrequentes() {
  return (
    <section id="faq" className="lp-secao">
      <div className="lp-largura lp-largura--texto">
        <h2 className="lp-titulo">Perguntas frequentes</h2>
        <div className="lp-faq">
          {FAQ.map((f, i) => (
            <details key={f.p} open={i === 0}>
              <summary>
                {f.p}
                <ChevronDown size={20} aria-hidden="true" />
              </summary>
              <p>{f.r}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

export function LandingPage() {
  useEffect(() => {
    const target = consumeLandingScroll()
    if (!target) return
    const timer = window.setTimeout(() => {
      scrollToLandingSection(target)
    }, 80)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="landing-page lp">
      <LandingSiteHeader />
      <Topo />
      <Numeros />
      <Depoimentos />
      <Funcionalidades />
      <VitrineLojas />
      <Demonstracao />
      <Planos />
      <PerguntasFrequentes />
      <section className="lp-final">
        <div className="lp-largura">
          <h2 className="lp-titulo">Comece hoje e faça a próxima venda pelo Agiliza</h2>
          <BotaoTeste claro />
          <p className="lp-nota">{HERO.nota}</p>
        </div>
      </section>
      <LandingSiteFooter />
      <SuporteWhatsApp />
    </div>
  )
}
