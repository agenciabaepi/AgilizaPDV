import type { OrdemServico, OsConfig, OsEtapa, OsResumo } from './ordens-servico-api'

export const brl = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const dataCurta = (iso: string | null | undefined) =>
  !iso ? '—' : iso.length === 10 ? iso.split('-').reverse().join('/') : new Date(iso).toLocaleDateString('pt-BR')
export const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—'

/** Aceita "1.234,56", "1234,56" e "1234.56". Devolve null se não for número. */
export function lerNumero(texto: string): number | null {
  const t = texto.replace(/[R$\s]/g, '')
  if (!t) return null
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
  return Number.isFinite(n) && n >= 0 ? n : null
}
export const paraCampo = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',')

/** ISO → valor do <input type="datetime-local"> no fuso do navegador. */
export function paraDatetimeLocal(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export const nomeEquipamento = (o: Pick<OsResumo, 'equipamento_tipo' | 'equipamento_marca' | 'equipamento_modelo'>) =>
  [o.equipamento_tipo, o.equipamento_marca, o.equipamento_modelo].filter(Boolean).join(' ')

export const estaAtrasada = (o: Pick<OsResumo, 'etapa' | 'previsao_entrega'>) =>
  ['ABERTA', 'ORCAMENTO', 'EXECUCAO'].includes(o.etapa) && !!o.previsao_entrega && new Date(o.previsao_entrega).getTime() < Date.now()

export const linkPublico = (os: Pick<OrdemServico, 'token_publico'>) => `${window.location.origin}/#/os/${os.token_publico}`

export const MENSAGENS_PADRAO: Record<OsEtapa, string> = {
  ABERTA: 'Olá, {cliente}! Recebemos seu {equipamento} na {loja}. Sua ordem de serviço é a nº {numero}.\n\nAcompanhe por aqui: {link}',
  ORCAMENTO: 'Olá, {cliente}! O orçamento do seu {equipamento} ficou em {total} (OS nº {numero}).\n\nVeja os detalhes e aprove por aqui: {link}',
  EXECUCAO: 'Olá, {cliente}! O serviço do seu {equipamento} está em andamento (OS nº {numero}).\n\nAcompanhe por aqui: {link}',
  PRONTA: 'Olá, {cliente}! Seu {equipamento} está pronto para retirada (OS nº {numero}). Valor a pagar: {saldo}.\n\n{loja}',
  ENTREGUE: 'Olá, {cliente}! Obrigado por escolher a {loja}. A garantia do serviço da OS nº {numero} vale até {garantia}.\n\nGuarde o link: {link}',
  CANCELADA: 'Olá, {cliente}! A ordem de serviço nº {numero} foi encerrada. Seu {equipamento} está disponível para retirada na {loja}.',
}
export const VARIAVEIS_MENSAGEM = ['{cliente}', '{equipamento}', '{numero}', '{total}', '{saldo}', '{garantia}', '{link}', '{loja}']

export function mensagemDaOs(os: OrdemServico, config: OsConfig | null, loja: string): string {
  const valores: Record<string, string> = {
    '{cliente}': os.cliente_nome.split(' ')[0],
    '{equipamento}': nomeEquipamento(os),
    '{numero}': String(os.numero),
    '{total}': brl(os.total),
    '{saldo}': brl(Math.max(os.total - os.total_pago, 0)),
    '{garantia}': dataCurta(os.garantia_ate),
    '{link}': linkPublico(os),
    '{loja}': loja,
  }
  const modelo = config?.mensagens?.[os.etapa]?.trim() || MENSAGENS_PADRAO[os.etapa]
  return modelo.replace(/\{[a-z]+\}/g, (v) => valores[v] ?? v)
}

export function linkWhatsApp(telefone: string, texto: string): string {
  const d = telefone.replace(/\D/g, '')
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(texto)}`
}

/** Modelos por ramo: preenchem a configuração inicial, e a loja ajusta o que quiser. */
export type SegmentoOs = Pick<OsConfig, 'rotulo_equipamento' | 'rotulo_serie' | 'tipos_equipamento' | 'checklist'> & { id: string; nome: string }
export const SEGMENTOS: SegmentoOs[] = [
  {
    id: 'celulares', nome: 'Celulares e eletrônicos', rotulo_equipamento: 'Aparelho', rotulo_serie: 'IMEI / Nº de série',
    tipos_equipamento: ['Celular', 'Tablet', 'Smartwatch', 'Fone de ouvido', 'Videogame'],
    checklist: ['Liga', 'Tela / display', 'Touch', 'Câmera traseira', 'Câmera frontal', 'Microfone', 'Alto-falante', 'Conector de carga', 'Botões', 'Wi-Fi / Bluetooth', 'Biometria / Face ID', 'Sinal de chip'],
  },
  {
    id: 'informatica', nome: 'Informática', rotulo_equipamento: 'Equipamento', rotulo_serie: 'Nº de série',
    tipos_equipamento: ['Notebook', 'Computador', 'Impressora', 'Monitor', 'Servidor'],
    checklist: ['Liga', 'Vídeo / tela', 'Teclado', 'Touchpad / mouse', 'Portas USB', 'Wi-Fi / rede', 'Áudio', 'Bateria', 'Fonte / carregador', 'Carcaça'],
  },
  {
    id: 'eletrodomesticos', nome: 'Eletrodomésticos', rotulo_equipamento: 'Aparelho', rotulo_serie: 'Nº de série',
    tipos_equipamento: ['Geladeira', 'Máquina de lavar', 'Micro-ondas', 'Ar-condicionado', 'TV', 'Fogão'],
    checklist: ['Liga', 'Cabo de energia', 'Painel', 'Motor / compressor', 'Borrachas e vedação', 'Vazamentos', 'Ruído anormal', 'Lataria / carcaça'],
  },
  {
    id: 'oficina', nome: 'Oficina mecânica', rotulo_equipamento: 'Veículo', rotulo_serie: 'Placa',
    tipos_equipamento: ['Carro', 'Moto', 'Caminhonete', 'Caminhão', 'Bicicleta'],
    checklist: ['Lataria', 'Vidros', 'Faróis e lanternas', 'Pneus', 'Estepe e ferramentas', 'Bateria', 'Painel sem alertas', 'Freios', 'Nível do óleo', 'Som / multimídia'],
  },
  {
    id: 'geral', nome: 'Outros serviços', rotulo_equipamento: 'Equipamento', rotulo_serie: 'Nº de série',
    tipos_equipamento: ['Equipamento'],
    checklist: ['Funciona', 'Estado externo', 'Acessórios conferidos'],
  },
]
