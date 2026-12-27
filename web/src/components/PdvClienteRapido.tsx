import { useEffect, useState } from 'react'
import { Alert, Button, Dialog, Input } from './ui'
import { acharClientePorDocumento, normalizarDocumento } from '../lib/busca-cliente'
import type { Cliente } from '../vite-env'

type Props = {
  open: boolean
  onClose: () => void
  empresaId: string
  clientes: Cliente[]
  /** O que a pessoa já tinha digitado na busca. */
  nomeInicial: string
  documentoInicial: string
  onCriado: (cliente: Cliente) => void
  /** Já existe alguém com esse CPF/CNPJ: usa o cadastro dele. */
  onUsarExistente: (cliente: Cliente) => void
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()

/** Cadastro curto dentro do PDV. O resto da ficha pode ser completado depois em Clientes. */
export function PdvClienteRapido({
  open, onClose, empresaId, clientes, nomeInicial, documentoInicial, onCriado, onUsarExistente,
}: Props) {
  const [nome, setNome] = useState('')
  const [documento, setDocumento] = useState('')
  const [telefone, setTelefone] = useState('')
  const [endereco, setEndereco] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!open) return
    // Busca só com números é documento, não nome.
    const buscaEhDocumento = /\d/.test(nomeInicial) && !/[a-z]/i.test(nomeInicial)
    setNome(buscaEhDocumento ? '' : nomeInicial.trim())
    setDocumento(documentoInicial.trim() || (buscaEhDocumento ? nomeInicial.trim() : ''))
    setTelefone('')
    setEndereco('')
    setErro('')
    // Só ao abrir: depois disso vale o que está sendo digitado aqui.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const doc = normalizarDocumento(documento)
  const existente = doc ? acharClientePorDocumento(clientes, documento) : undefined
  const mesmoNome = !existente && nome.trim() ? clientes.find((c) => semAcento(c.nome) === semAcento(nome)) : undefined

  const salvar = async () => {
    if (salvando || existente) return
    if (!nome.trim()) return setErro('Informe o nome do cliente.')
    if (doc && doc.length !== 11 && doc.length !== 14) {
      return setErro('CPF tem 11 números e CNPJ tem 14. Confira ou deixe em branco.')
    }
    setErro('')
    setSalvando(true)
    try {
      const cliente = await window.electronAPI.clientes.create({
        empresa_id: empresaId,
        nome: nome.trim(),
        tipo_pessoa: doc.length === 14 ? 'J' : 'F',
        cpf_cnpj: documento.trim() || undefined,
        telefone: telefone.trim() || undefined,
        endereco: endereco.trim() || undefined,
      })
      onCriado(cliente)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cadastrar o cliente.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => !salvando && onClose()}
      title="Novo cliente"
      className="pdv-dialog"
      showCloseButton={!salvando}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={salvando}>
            Cancelar
          </Button>
          <Button type="submit" form="pdv-cliente-rapido" disabled={salvando || !!existente}>
            {salvando ? 'Cadastrando…' : 'Cadastrar e usar na venda'}
          </Button>
        </>
      }
    >
      <form
        id="pdv-cliente-rapido"
        className="pdv-form-rapido"
        onSubmit={(e) => {
          e.preventDefault()
          void salvar()
        }}
      >
        <Input label="Nome" value={nome} autoFocus required autoComplete="off" onChange={(e) => setNome(e.currentTarget.value)} />
        <Input
          label="Telefone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="(00) 00000-0000"
          value={telefone}
          onChange={(e) => setTelefone(e.currentTarget.value)}
        />
        <Input
          label="CPF/CNPJ (opcional)"
          autoComplete="off"
          placeholder="000.000.000-00"
          value={documento}
          onChange={(e) => setDocumento(e.currentTarget.value)}
        />
        <Input
          label="Endereço (opcional)"
          autoComplete="off"
          value={endereco}
          onChange={(e) => setEndereco(e.currentTarget.value)}
        />
        {existente && (
          <Alert variant="warning">
            Este CPF/CNPJ já é de <strong>{existente.nome}</strong>.{' '}
            <button type="button" className="pdv-link" onClick={() => onUsarExistente(existente)}>
              Usar este cliente
            </button>
          </Alert>
        )}
        {mesmoNome && (
          <Alert variant="warning">
            Já existe um cliente chamado <strong>{mesmoNome.nome}</strong>.{' '}
            <button type="button" className="pdv-link" onClick={() => onUsarExistente(mesmoNome)}>
              Usar este cliente
            </button>{' '}
            ou cadastre mesmo assim.
          </Alert>
        )}
        {erro && <Alert variant="error">{erro}</Alert>}
      </form>
    </Dialog>
  )
}
