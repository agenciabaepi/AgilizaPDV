import { useState } from 'react'
import { Camera, FileText, Play, Signature, Trash2 } from 'lucide-react'
import { Alert, Button, ConfirmDialog, Dialog } from '../ui'
import {
  ANEXO_ACCEPT, MOMENTOS, enviarAnexoOs, removerAnexoOs, salvarLegendaAnexo,
  type OrdemServico, type OsAnexo, type OsConfig, type OsMomento,
} from '../../lib/ordens-servico-api'
import { dataHora } from '../../lib/ordens-servico-utils'
import { AssinaturaDialog, Campo, mensagemErro } from './OsBase'

export function OsAnexosCard({ os, anexos, config, onMudou }: { os: OrdemServico; anexos: OsAnexo[]; config: OsConfig; onMudou: () => Promise<void> }) {
  const [momento, setMomento] = useState<OsMomento>(os.etapa === 'ABERTA' ? 'ENTRADA' : os.etapa === 'PRONTA' || os.etapa === 'ENTREGUE' ? 'SAIDA' : 'EXECUCAO')
  const [enviando, setEnviando] = useState('')
  const [erro, setErro] = useState('')
  const [aberto, setAberto] = useState<OsAnexo | null>(null)
  const [excluir, setExcluir] = useState<OsAnexo | null>(null)
  const [assinar, setAssinar] = useState(false)
  const [legenda, setLegenda] = useState('')
  const doMomento = anexos.filter((a) => a.momento === momento)

  const enviar = async (lista: FileList | null) => {
    const files = Array.from(lista ?? [])
    if (files.length === 0) return
    const falhas: string[] = []
    for (const [n, f] of files.entries()) {
      setEnviando(`Enviando ${n + 1} de ${files.length}...`)
      await enviarAnexoOs(os, f, momento).catch((e) => falhas.push(mensagemErro(e)))
    }
    setEnviando('')
    setErro(falhas.join(' '))
    await onMudou()
  }

  return (
    <section className="os-card">
      <header>
        <h2>Fotos e anexos</h2>
        <div className="os-seg" role="group" aria-label="Momento">
          {(Object.keys(MOMENTOS) as OsMomento[]).map((m) => {
            const n = anexos.filter((a) => a.momento === m).length
            return <button key={m} type="button" aria-pressed={momento === m} onClick={() => setMomento(m)}>{MOMENTOS[m]}{n > 0 && ` ${n}`}</button>
          })}
        </div>
      </header>
      <div className="os-card-c">
        {erro && <Alert variant="error" style={{ marginBottom: 10 }}>{erro}</Alert>}
        <div className="os-fotos">
          {doMomento.map((a) => {
            const nome = a.legenda || (a.tipo === 'ASSINATURA' ? 'Assinatura' : a.nome) || 'Anexo'
            return (
              <figure key={a.id} className="os-foto">
                {a.tipo === 'DOCUMENTO' ? (
                  <a href={a.url ?? undefined} target="_blank" rel="noopener noreferrer"><span><FileText size={26} /><br />{a.nome}</span></a>
                ) : (
                  <button type="button" aria-label={`Abrir ${nome}`} onClick={() => { setAberto(a); setLegenda(a.legenda ?? '') }}>
                    {a.tipo === 'VIDEO' ? <Play size={28} /> : a.url ? <img className={a.tipo === 'ASSINATURA' ? 'a' : ''} src={a.url} alt={nome} loading="lazy" /> : 'Indisponível'}
                  </button>
                )}
                {(a.legenda || a.tipo === 'ASSINATURA') && <figcaption>{nome}</figcaption>}
                <button type="button" className="os-foto-x" aria-label={`Excluir ${nome}`} onClick={() => setExcluir(a)}><Trash2 size={15} /></button>
              </figure>
            )
          })}
          <label className="os-envia">
            <Camera size={22} />{enviando || 'Adicionar fotos, vídeo ou PDF'}
            <input type="file" multiple accept={ANEXO_ACCEPT} disabled={!!enviando} onChange={(e) => { void enviar(e.target.files); e.target.value = '' }} />
          </label>
        </div>
        {momento !== 'EXECUCAO' && (
          <Button size="sm" variant="secondary" style={{ marginTop: 14 }} leftIcon={<Signature size={16} />} onClick={() => setAssinar(true)}>
            Assinatura do cliente na {MOMENTOS[momento].toLowerCase()}
          </Button>
        )}
      </div>

      {assinar && (
        <AssinaturaDialog
          titulo={`Assinatura de ${os.cliente_nome}`} aviso={momento === 'ENTRADA' ? config.termos_entrada : config.termos_garantia} onFechar={() => setAssinar(false)}
          onSalvar={async (f) => {
            try {
              await enviarAnexoOs(os, f, momento, true)
              setErro('')
              await onMudou()
            } catch (e) {
              setErro(mensagemErro(e))
            }
            setAssinar(false)
          }}
        />
      )}
      {aberto && (
        <Dialog open size="large" onClose={() => setAberto(null)} title={`${MOMENTOS[aberto.momento]} · ${dataHora(aberto.created_at)}`}
          footer={<Button onClick={() => { const a = aberto; setAberto(null); if (legenda.trim() !== (a.legenda ?? '')) void salvarLegendaAnexo(a.id, legenda).then(onMudou).catch((e) => setErro(mensagemErro(e))) }}>Concluir</Button>}>
          <div className="os-visor">
            {aberto.tipo === 'VIDEO' ? <video src={aberto.url ?? undefined} controls /> : <img src={aberto.url ?? undefined} alt={aberto.legenda || aberto.nome} />}
            {aberto.tipo !== 'ASSINATURA' && <Campo rotulo="Legenda"><input value={legenda} maxLength={200} placeholder="Ex.: trinca no canto superior" onChange={(e) => setLegenda(e.target.value)} /></Campo>}
          </div>
        </Dialog>
      )}
      <ConfirmDialog
        open={!!excluir} onClose={() => setExcluir(null)} title="Excluir anexo" message="O arquivo será apagado definitivamente. O histórico da OS registra a exclusão." confirmLabel="Excluir" variant="danger"
        onConfirm={async () => {
          await removerAnexoOs(excluir!).catch((e) => setErro(mensagemErro(e)))
          await onMudou()
        }}
      />
    </section>
  )
}
