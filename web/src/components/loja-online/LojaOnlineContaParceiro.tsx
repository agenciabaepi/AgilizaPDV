import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Megaphone } from 'lucide-react'
import { useLojaOnlineStore } from '../../hooks/useLojaOnlineStore'
import { useLojaOnlineClienteAuth } from '../../hooks/useLojaOnlineClienteAuth'
import { useLojaOnlineUgcAuth } from '../../hooks/useLojaOnlineUgcAuth'
import { fetchLojaOnlineUgcCriadorDoCliente } from '../../lib/loja-online-ugc-api'
import type { LojaOnlineUgcCriador } from '../../lib/loja-online-types'

/** Aba "Parceiros" em Minha conta: o cliente vira parceiro UGC com a mesma conta (mesmo e-mail e senha). */
export function LojaOnlineContaParceiro() {
  const { store, link } = useLojaOnlineStore()
  const { cliente } = useLojaOnlineClienteAuth()
  const { ativarComContaLoja } = useLojaOnlineUgcAuth()
  const navigate = useNavigate()

  const [parceiro, setParceiro] = useState<LojaOnlineUgcCriador | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [instagram, setInstagram] = useState('')
  const [tiktok, setTiktok] = useState('')
  const [youtube, setYoutube] = useState('')
  const [pix, setPix] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const empresaId = store?.empresa_id ?? ''

  useEffect(() => {
    if (!empresaId || !cliente) return
    let cancelled = false
    setCarregando(true)
    fetchLojaOnlineUgcCriadorDoCliente(empresaId, cliente.id, cliente.email)
      .then((p) => {
        if (!cancelled) setParceiro(p)
      })
      .catch(() => {
        if (!cancelled) setParceiro(null)
      })
      .finally(() => {
        if (!cancelled) setCarregando(false)
      })
    return () => {
      cancelled = true
    }
  }, [empresaId, cliente])

  if (!cliente) return null
  if (carregando) return <p className="loja-catalogo-empty">Carregando…</p>

  const abrirPainel = async () => {
    setEnviando(true)
    setError(null)
    try {
      await ativarComContaLoja(cliente.id)
      navigate(link('parceiros/painel'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível abrir o painel de parceiro.')
    } finally {
      setEnviando(false)
    }
  }

  const virarParceiro = async (e: React.FormEvent) => {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    try {
      const session = await ativarComContaLoja(cliente.id, {
        instagram: instagram || undefined,
        tiktok: tiktok || undefined,
        youtube: youtube || undefined,
        pix_chave: pix || undefined,
      })
      const atualizado = await fetchLojaOnlineUgcCriadorDoCliente(empresaId, cliente.id, cliente.email)
      setParceiro(atualizado)
      if (session.status === 'aprovado') navigate(link('parceiros/painel'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir o cadastro de parceiro.')
    } finally {
      setEnviando(false)
    }
  }

  if (parceiro) {
    return (
      <div className="loja-store-cashback-box loja-store-conta-parceiro">
        <Megaphone size={22} aria-hidden />
        {parceiro.status === 'aprovado' ? (
          <>
            <p>
              Você é parceiro desta loja. Seu código: <strong>{parceiro.codigo}</strong>
            </p>
            <button type="button" className="loja-store-btn-primary" onClick={abrirPainel} disabled={enviando}>
              {enviando ? 'Abrindo…' : 'Abrir painel de parceiro'}
            </button>
          </>
        ) : parceiro.status === 'pendente' ? (
          <>
            <p>
              Seu cadastro de parceiro foi enviado e aguarda aprovação da loja. Seu código provisório:{' '}
              <strong>{parceiro.codigo}</strong>
            </p>
            <p className="loja-store-cashback-hint">
              Quando for aprovado, você entra no painel de parceiro com este mesmo e-mail e senha.
            </p>
          </>
        ) : (
          <p>
            {parceiro.status === 'bloqueado'
              ? 'Sua conta de parceiro está bloqueada. Fale com a loja.'
              : 'Seu cadastro de parceiro não foi aprovado. Fale com a loja.'}
          </p>
        )}
        {error && <p className="loja-online-field-error">{error}</p>}
      </div>
    )
  }

  return (
    <div className="loja-store-conta-parceiro">
      <h2>Seja parceiro da loja</h2>
      <p className="loja-store-auth-sub">
        Divulgue os produtos com seu link e ganhe comissão pelas vendas. Você usa esta mesma conta (e-mail e senha), sem
        novo cadastro. A loja aprova o pedido antes da liberação.
      </p>
      <form onSubmit={virarParceiro} className="loja-store-auth-form">
        <label className="input-wrap">
          <span className="input-label">Instagram</span>
          <input className="input-el" value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@seuuser" />
        </label>
        <label className="input-wrap">
          <span className="input-label">TikTok</span>
          <input className="input-el" value={tiktok} onChange={(e) => setTiktok(e.target.value)} />
        </label>
        <label className="input-wrap">
          <span className="input-label">YouTube</span>
          <input className="input-el" value={youtube} onChange={(e) => setYoutube(e.target.value)} />
        </label>
        <label className="input-wrap">
          <span className="input-label">Chave PIX (para receber as comissões)</span>
          <input className="input-el" value={pix} onChange={(e) => setPix(e.target.value)} placeholder="CPF, e-mail ou telefone" />
        </label>
        {error && <p className="loja-online-field-error">{error}</p>}
        <button type="submit" className="loja-store-btn-primary loja-store-btn-block" disabled={enviando}>
          {enviando ? 'Enviando…' : 'Quero ser parceiro'}
        </button>
      </form>
    </div>
  )
}
