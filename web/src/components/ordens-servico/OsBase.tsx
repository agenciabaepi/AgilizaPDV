import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wrench } from 'lucide-react'
import { Layout } from '../Layout'
import { Alert, Button, Dialog } from '../ui'
import { useAuth } from '../../hooks/useAuth'
import { useOsModulo } from '../../hooks/useOsModulo'
import type { OsConfig, OsStatus } from '../../lib/ordens-servico-api'
import type { Usuario } from '../../vite-env'
import '../../pages/ordens-servico/ordens-servico.css'

export const mensagemErro = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado. Tente novamente.')

export type OsSessao = { empresaId: string; isAdmin: boolean; podeEstornar: boolean; config: OsConfig; usuarios: Usuario[] }

/** Moldura das telas da OS: só mostra o conteúdo com o módulo ligado. */
export function OsPagina({ children }: { children: (s: OsSessao) => React.ReactNode }) {
  const { session } = useAuth()
  const empresaId = session && 'empresa_id' in session ? session.empresa_id : null
  const role = session && 'role' in session ? String(session.role ?? '').toLowerCase() : ''
  const { config, carregado, erro, recarregar } = useOsModulo(empresaId)
  const [usuarios, setUsuarios] = useState<Usuario[]>([])

  useEffect(() => {
    if (!empresaId) return
    window.electronAPI.usuarios.list(empresaId).then(setUsuarios).catch(() => undefined)
  }, [empresaId])

  return (
    <Layout>
      {erro ? (
        <Alert variant="error" title="Não foi possível abrir as ordens de serviço">
          {erro.message} <button type="button" className="os-link" onClick={() => void recarregar()}>Tentar de novo</button>
        </Alert>
      ) : !carregado ? (
        <p className="os-carregando">Carregando...</p>
      ) : !config?.ativo ? (
        <div className="os-vazio">
          <Wrench size={32} strokeWidth={1.5} />
          <strong>O módulo de ordens de serviço está desligado</strong>
          <p>{role === 'admin' ? 'Ative nas configurações para começar a usar.' : 'Peça ao administrador da loja para ativar nas configurações.'}</p>
          {role === 'admin' && <Link className="btn btn--primary btn--md" to="/configuracoes-loja/ordens-servico">Abrir configurações</Link>}
        </div>
      ) : (
        children({ empresaId: empresaId!, isAdmin: role === 'admin', podeEstornar: role === 'admin' || role === 'gerente', config, usuarios })
      )}
    </Layout>
  )
}

export function StatusPill({ status }: { status: Pick<OsStatus, 'nome' | 'cor'> }) {
  return <span className="os-pill" style={{ '--c': status.cor } as React.CSSProperties}>{status.nome}</span>
}

export function Campo({ rotulo, children, classe = '', dica }: { rotulo: string; children: React.ReactNode; classe?: string; dica?: string }) {
  return (
    <label className={`os-campo ${classe}`}>
      <span>{rotulo}</span>
      {children}
      {dica && <small>{dica}</small>}
    </label>
  )
}

/** Assinatura com o dedo ou mouse. Devolve um PNG. */
export function AssinaturaDialog({ titulo, aviso, onFechar, onSalvar }: { titulo: string; aviso?: string; onFechar: () => void; onSalvar: (f: File) => Promise<void> }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const desenhando = useRef(false)
  const [vazio, setVazio] = useState(true)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    const c = ref.current!
    const escala = window.devicePixelRatio || 1
    c.width = c.clientWidth * escala
    c.height = c.clientHeight * escala
    const ctx = c.getContext('2d')!
    ctx.scale(escala, escala)
    ctx.lineWidth = 2.2
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.strokeStyle = '#111'
  }, [])

  const ponto = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top] as const
  }
  const limpar = () => {
    const c = ref.current!
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
    setVazio(true)
  }
  const salvar = () => {
    setSalvando(true)
    ref.current!.toBlob((b) => {
      if (!b) return setSalvando(false)
      void onSalvar(new File([b], 'Assinatura.png', { type: 'image/png' })).finally(() => setSalvando(false))
    }, 'image/png')
  }

  return (
    <Dialog
      open onClose={onFechar} title={titulo} size="wide" closeOnBackdropClick={false}
      footer={<>
        <Button variant="ghost" onClick={limpar} disabled={vazio || salvando}>Limpar</Button>
        <Button onClick={salvar} disabled={vazio || salvando}>{salvando ? 'Salvando...' : 'Salvar assinatura'}</Button>
      </>}
    >
      {aviso?.trim() && <div className="os-termo">{aviso}</div>}
      <canvas
        ref={ref} className="os-assinatura" aria-label="Área para assinar"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          desenhando.current = true
          const ctx = ref.current!.getContext('2d')!
          ctx.beginPath()
          ctx.moveTo(...ponto(e))
        }}
        onPointerMove={(e) => {
          if (!desenhando.current) return
          const ctx = ref.current!.getContext('2d')!
          ctx.lineTo(...ponto(e))
          ctx.stroke()
          if (vazio) setVazio(false)
        }}
        onPointerUp={() => (desenhando.current = false)}
        onPointerCancel={() => (desenhando.current = false)}
      />
      <p className="input-hint">Assine com o dedo ou o mouse dentro do quadro.</p>
    </Dialog>
  )
}
