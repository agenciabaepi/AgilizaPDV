import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useLojaOnlineStore } from '../../hooks/useLojaOnlineStore'
import { fetchLojaOnlineProdutos } from '../../lib/loja-online-api'
import {
  LOJA_ONLINE_MARCAS_TITULO_PADRAO,
  lojaOnlineMarcasVisiveis,
  marcasDosProdutos,
  parseLojaOnlineMarcasConfig,
  type LojaOnlineMarcaDaLoja,
} from '../../lib/loja-online-marcas'

function isStoreHome(pathname: string, search: string, categoriaId: string | null): boolean {
  if (search.trim() || categoriaId) return false
  if (pathname === '/') return true
  const segments = pathname.split('/').filter(Boolean)
  return segments.length === 2 && segments[0] === 'loja'
}

/** Carrossel "Marcas que trabalhamos": logos passando em loop contínuo na home. */
export function LojaOnlineMarcasSection({ search }: { search: string }) {
  const { store, link } = useLojaOnlineStore()
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()
  const config = useMemo(
    () => parseLojaOnlineMarcasConfig(store?.loja_online_marcas_json),
    [store?.loja_online_marcas_json]
  )
  const [daLoja, setDaLoja] = useState<LojaOnlineMarcaDaLoja[]>([])
  const marcas = useMemo(() => lojaOnlineMarcasVisiveis(config, daLoja), [config, daLoja])
  const naHome = isStoreHome(pathname, search, searchParams.get('categoria'))
  const empresaId = store?.empresa_id
  const ocultarSemEstoque = !!store?.loja_online_ocultar_sem_estoque

  // Mesma lista (em cache) que a home já carrega para a vitrine.
  useEffect(() => {
    if (!config.ativo || !naHome || !empresaId) return
    let cancelled = false
    fetchLojaOnlineProdutos(empresaId, ocultarSemEstoque)
      .then((produtos) => {
        if (!cancelled) setDaLoja(marcasDosProdutos(produtos))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [config.ativo, naHome, empresaId, ocultarSemEstoque])

  if (marcas.length === 0 || !naHome) return null

  const titulo = config.titulo.trim() || LOJA_ONLINE_MARCAS_TITULO_PADRAO
  // Repete a lista para preencher a faixa e o loop não ter buraco (mínimo ~12 logos por volta).
  const repeticoes = Math.max(1, Math.ceil(12 / marcas.length))
  const volta = Array.from({ length: repeticoes }, () => marcas).flat()
  // Velocidade constante: ~3 s por logo.
  const duracao = `${Math.max(20, volta.length * 3)}s`

  const renderVolta = (copia: number) =>
    volta.map((m, i) => (
      <li key={`${copia}-${m.marca_id}-${i}`} className="loja-marcas-item" aria-hidden={copia > 0 || i >= marcas.length}>
        <Link
          to={link(`busca?marca=${encodeURIComponent(m.marca_id)}`)}
          className="loja-marcas-link"
          tabIndex={copia > 0 || i >= marcas.length ? -1 : undefined}
          title={m.nome}
        >
          <img src={m.logo ?? ''} alt={m.nome} loading="lazy" decoding="async" />
        </Link>
      </li>
    ))

  return (
    <section className="loja-marcas" aria-label={titulo}>
      <h2 className="loja-marcas-title">{titulo}</h2>
      <div className="loja-marcas-viewport">
        <ul className="loja-marcas-track" style={{ animationDuration: duracao }}>
          {renderVolta(0)}
          {renderVolta(1)}
        </ul>
      </div>
    </section>
  )
}
