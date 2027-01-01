import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Camera, FileText, Trash2 } from 'lucide-react'
import { Alert, Button } from '../../components/ui'
import { Campo, OsPagina, mensagemErro, type OsSessao } from '../../components/ordens-servico/OsBase'
import { BuscaSugestoes } from '../../components/ordens-servico/BuscaSugestoes'
import {
  ANEXO_ACCEPT, PRIORIDADES, atualizarOs, buscarClientesOs, carregarOs, criarOs, enviarAnexoOs,
  type OrdemServico, type OsChecklistItem, type OsFormulario, type OsPrioridade,
} from '../../lib/ordens-servico-api'
import { paraDatetimeLocal } from '../../lib/ordens-servico-utils'

export function OrdemServicoForm() {
  const { id } = useParams()
  const [busca] = useSearchParams()
  const garantiaDe = busca.get('garantia')
  return <OsPagina>{(s) => <Formulario key={id ?? garantiaDe ?? 'nova'} {...s} id={id} garantiaDe={garantiaDe} />}</OsPagina>
}

const SITUACOES: [OsChecklistItem['situacao'], string, string][] = [['OK', 'OK', 'o'], ['DEFEITO', 'Defeito', 'd'], ['NAO_TESTADO', 'Não testado', '']]

function deOs(os: OrdemServico): OsFormulario {
  return {
    prioridade: os.prioridade, cliente_id: os.cliente_id, cliente_nome: os.cliente_nome, cliente_telefone: os.cliente_telefone ?? '',
    cliente_documento: os.cliente_documento ?? '', cliente_email: os.cliente_email ?? '', cliente_endereco: os.cliente_endereco ?? '',
    equipamento_tipo: os.equipamento_tipo, equipamento_marca: os.equipamento_marca ?? '', equipamento_modelo: os.equipamento_modelo ?? '',
    equipamento_serie: os.equipamento_serie ?? '', equipamento_cor: os.equipamento_cor ?? '', equipamento_senha: os.equipamento_senha ?? '',
    acessorios: os.acessorios ?? '', condicoes: os.condicoes ?? '', checklist: os.checklist ?? [], defeito_relatado: os.defeito_relatado,
    observacoes: os.observacoes ?? '', observacoes_internas: os.observacoes_internas ?? '', tecnico_id: os.tecnico_id,
    previsao_entrega: os.previsao_entrega, garantia_dias: os.garantia_dias,
  }
}

function Formulario({ empresaId, config, usuarios, id, garantiaDe }: OsSessao & { id?: string; garantiaDe: string | null }) {
  const navigate = useNavigate()
  const novoChecklist = (): OsChecklistItem[] => config.checklist.map((item) => ({ item, situacao: 'NAO_TESTADO' }))
  const [f, setF] = useState<OsFormulario>(() => ({
    prioridade: 'NORMAL', cliente_id: null, cliente_nome: '', cliente_telefone: '', cliente_documento: '', cliente_email: '', cliente_endereco: '',
    equipamento_tipo: config.tipos_equipamento[0] ?? '', equipamento_marca: '', equipamento_modelo: '', equipamento_serie: '', equipamento_cor: '',
    equipamento_senha: '', acessorios: '', condicoes: '', checklist: novoChecklist(), defeito_relatado: '', observacoes: '', observacoes_internas: '',
    tecnico_id: null, previsao_entrega: null, garantia_dias: config.garantia_dias,
  }))
  const [origem, setOrigem] = useState<OrdemServico | null>(null)
  const [carregando, setCarregando] = useState(!!(id || garantiaDe))
  const [arquivos, setArquivos] = useState<{ file: File; url: string | null }[]>([])
  const [salvando, setSalvando] = useState('')
  const [erro, setErro] = useState('')
  const topo = useRef<HTMLDivElement>(null)
  const campo = <K extends keyof OsFormulario>(k: K, v: OsFormulario[K]) => setF((p) => ({ ...p, [k]: v }))
  const texto = (k: keyof OsFormulario, max = 200) => ({
    value: (f[k] as string) ?? '', maxLength: max,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => campo(k, e.target.value as never),
  })

  useEffect(() => {
    const alvo = id ?? garantiaDe
    if (!alvo) return
    carregarOs(alvo)
      .then((d) => {
        if (!d) throw new Error('Ordem de serviço não encontrada.')
        setOrigem(d.os)
        setF(id ? deOs(d.os) : { ...deOs(d.os), defeito_relatado: '', checklist: novoChecklist(), previsao_entrega: null, condicoes: '', acessorios: '', observacoes: `Retorno em garantia da OS nº ${d.os.numero}.` })
      })
      .catch((e) => setErro(mensagemErro(e)))
      .finally(() => setCarregando(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, garantiaDe])

  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])
  const adicionarArquivos = (lista: FileList | null) => {
    const novos = Array.from(lista ?? []).map((file) => {
      const url = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
      if (url) urls.current.push(url)
      return { file, url }
    })
    setArquivos((a) => [...a, ...novos])
  }

  const falhar = (m: string) => {
    setErro(m)
    setSalvando('')
    topo.current?.scrollIntoView({ block: 'center' })
  }

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (salvando) return
    if (!f.cliente_nome.trim()) return falhar('Informe o nome do cliente.')
    if (!f.equipamento_tipo.trim()) return falhar(`Informe o tipo de ${config.rotulo_equipamento.toLowerCase()}.`)
    if (!f.defeito_relatado.trim()) return falhar('Descreva o defeito ou o serviço pedido.')
    setErro('')
    setSalvando(id ? 'Salvando...' : 'Abrindo OS...')
    try {
      if (id) {
        await atualizarOs(id, f)
        navigate(`/ordens-servico/${id}`, { replace: true })
        return
      }
      let clienteId = f.cliente_id
      if (!clienteId) {
        const doc = f.cliente_documento.trim()
        const novo = await window.electronAPI.clientes.create({
          empresa_id: empresaId, nome: f.cliente_nome.trim(), telefone: f.cliente_telefone.trim() || null, cpf_cnpj: doc || null,
          email: f.cliente_email.trim() || null, endereco: f.cliente_endereco.trim() || null,
          tipo_pessoa: doc.replace(/\D/g, '').length === 14 ? 'J' : 'F',
        })
        clienteId = novo.id
        campo('cliente_id', clienteId) // se a abertura falhar, tentar de novo não duplica o cliente
      }
      const osId = await criarOs({ ...f, cliente_id: clienteId, os_origem_id: garantiaDe })
      // A OS já existe: se uma foto falhar, segue para ela com o aviso (dá para reenviar lá).
      const falhas: string[] = []
      for (const [n, a] of arquivos.entries()) {
        setSalvando(`Enviando foto ${n + 1} de ${arquivos.length}...`)
        await enviarAnexoOs({ id: osId, empresa_id: empresaId }, a.file, 'ENTRADA').catch((err) => falhas.push(mensagemErro(err)))
      }
      navigate(`/ordens-servico/${osId}`, { replace: true, state: { nova: true, falhas } })
    } catch (err) {
      falhar(mensagemErro(err))
    }
  }

  if (carregando) return <p className="os-carregando">Carregando...</p>

  return (
    <form className="os-form" onSubmit={salvar} noValidate>
      <div className="os-topo" ref={topo}>
        <div>
          <h1>{id ? `Editar OS nº ${origem?.numero ?? ''}` : garantiaDe ? 'Retorno em garantia' : 'Nova ordem de serviço'}</h1>
          {garantiaDe && origem && <p>Ligada à OS nº {origem.numero}</p>}
        </div>
      </div>
      {erro && <Alert variant="error" style={{ marginBottom: 14 }}>{erro}</Alert>}

      <section className="os-card">
        <header><h2>Cliente</h2></header>
        <div className="os-card-c">
          {f.cliente_id && (
            <div className="os-cliente">
              <span><strong>{f.cliente_nome}</strong> está no seu cadastro</span>
              <button type="button" className="os-link" onClick={() => setF((p) => ({ ...p, cliente_id: null, cliente_nome: '', cliente_telefone: '', cliente_documento: '', cliente_email: '', cliente_endereco: '' }))}>Trocar</button>
            </div>
          )}
          <div className="os-grade">
            <Campo rotulo="Nome *" classe="c4 m6" dica={f.cliente_id || id ? undefined : 'Digite para buscar. Se não existir, o cliente é cadastrado junto com a OS.'}>
              {f.cliente_id ? <input {...texto('cliente_nome')} /> : (
                <BuscaSugestoes
                  valor={f.cliente_nome} onTexto={(v) => campo('cliente_nome', v)} maxLength={200} placeholder="Nome, telefone ou CPF"
                  buscar={(t) => buscarClientesOs(empresaId, t)} chave={(c) => c.id} linha={(c) => [c.nome, c.telefone ?? c.cpf_cnpj ?? '']}
                  onEscolher={(c) => setF((p) => ({ ...p, cliente_id: c.id, cliente_nome: c.nome, cliente_telefone: c.telefone ?? '', cliente_documento: c.cpf_cnpj ?? '', cliente_email: c.email ?? '', cliente_endereco: c.endereco }))}
                />
              )}
            </Campo>
            <Campo rotulo="WhatsApp"><input type="tel" placeholder="(00) 00000-0000" {...texto('cliente_telefone', 30)} /></Campo>
            <Campo rotulo="CPF / CNPJ"><input inputMode="numeric" {...texto('cliente_documento', 20)} /></Campo>
            <Campo rotulo="E-mail" classe="m6"><input type="email" {...texto('cliente_email', 120)} /></Campo>
            <Campo rotulo="Endereço" classe="m6"><input {...texto('cliente_endereco', 300)} /></Campo>
          </div>
        </div>
      </section>

      <section className="os-card">
        <header><h2>{config.rotulo_equipamento}</h2></header>
        <div className="os-card-c os-grade">
          <Campo rotulo="Tipo *"><input list="os-tipos" {...texto('equipamento_tipo', 80)} /></Campo>
          <datalist id="os-tipos">{config.tipos_equipamento.map((t) => <option key={t} value={t} />)}</datalist>
          <Campo rotulo="Marca"><input {...texto('equipamento_marca', 80)} /></Campo>
          <Campo rotulo="Modelo"><input {...texto('equipamento_modelo', 120)} /></Campo>
          <Campo rotulo={config.rotulo_serie}><input {...texto('equipamento_serie', 80)} /></Campo>
          <Campo rotulo="Cor"><input {...texto('equipamento_cor', 40)} /></Campo>
          <Campo rotulo="Senha de acesso" dica="Só a equipe vê"><input autoComplete="off" {...texto('equipamento_senha', 60)} /></Campo>
          <Campo rotulo="Acessórios deixados" classe="c3 m6"><input placeholder="Carregador, capa, chip..." {...texto('acessorios', 300)} /></Campo>
          <Campo rotulo="Estado de conservação" classe="c3 m6"><input placeholder="Riscos, trincas, amassados..." {...texto('condicoes', 500)} /></Campo>
          <Campo rotulo="Defeito relatado ou serviço pedido *" classe="c6"><textarea {...texto('defeito_relatado', 4000)} /></Campo>
        </div>
      </section>

      {f.checklist.length > 0 && (
        <section className="os-card">
          <header><h2>Checklist de entrada</h2><button type="button" className="os-link" onClick={() => campo('checklist', f.checklist.map((i) => ({ ...i, situacao: 'OK' })))}>Marcar tudo OK</button></header>
          <div className="os-card-c os-check">
            {f.checklist.map((c, n) => (
              <div key={c.item}>
                {c.item}
                <div className="os-seg" role="group" aria-label={c.item}>
                  {SITUACOES.map(([v, nome, cls]) => (
                    <button key={v} type="button" className={cls} aria-pressed={c.situacao === v} onClick={() => campo('checklist', f.checklist.map((x, i) => (i === n ? { ...x, situacao: v } : x)))}>{nome}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!id && (
        <section className="os-card">
          <header><h2>Fotos de entrada</h2></header>
          <div className="os-card-c os-fotos">
            {arquivos.map((a, n) => (
              <figure key={n} className="os-foto">
                <span style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 11, padding: a.url ? 0 : 8, textAlign: 'center', overflowWrap: 'anywhere' }}>{a.url ? <img src={a.url} alt="" /> : <><FileText size={22} />{a.file.name}</>}</span>
                <button type="button" className="os-foto-x" aria-label={`Remover ${a.file.name}`} onClick={() => setArquivos((l) => l.filter((_, i) => i !== n))}><Trash2 size={15} /></button>
              </figure>
            ))}
            <label className="os-envia"><Camera size={22} />Adicionar fotos<input type="file" multiple accept={ANEXO_ACCEPT} onChange={(e) => { adicionarArquivos(e.target.files); e.target.value = '' }} /></label>
          </div>
        </section>
      )}

      <section className="os-card">
        <header><h2>Atendimento</h2></header>
        <div className="os-card-c os-grade">
          <Campo rotulo="Técnico responsável"><select value={f.tecnico_id ?? ''} onChange={(e) => campo('tecnico_id', e.target.value || null)}><option value="">Definir depois</option>{usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></Campo>
          <Campo rotulo="Previsão de entrega"><input type="datetime-local" value={paraDatetimeLocal(f.previsao_entrega)} onChange={(e) => campo('previsao_entrega', e.target.value ? new Date(e.target.value).toISOString() : null)} /></Campo>
          <Campo rotulo="Prioridade"><select value={f.prioridade} onChange={(e) => campo('prioridade', e.target.value as OsPrioridade)}>{Object.entries(PRIORIDADES).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Campo>
          <Campo rotulo="Garantia (dias)"><input type="number" min={0} max={3650} value={f.garantia_dias} onChange={(e) => campo('garantia_dias', Math.min(3650, Math.max(0, Math.trunc(Number(e.target.value)) || 0)))} /></Campo>
          <Campo rotulo="Observações" classe="c6" dica="Saem na impressão"><textarea {...texto('observacoes', 2000)} /></Campo>
          <Campo rotulo="Observações internas" classe="c6" dica="Só a equipe vê"><textarea {...texto('observacoes_internas', 2000)} /></Campo>
        </div>
      </section>

      <div className="os-rodape">
        <Button variant="secondary" onClick={() => navigate(-1)} disabled={!!salvando}>Cancelar</Button>
        <Button type="submit" disabled={!!salvando}>{salvando || (id ? 'Salvar alterações' : 'Abrir OS')}</Button>
      </div>
    </form>
  )
}
