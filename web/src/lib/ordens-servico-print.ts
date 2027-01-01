import QRCode from 'qrcode'
import type { EmpresaConfig } from '../vite-env'
import type { BlocoImpressao, DocumentoImpressao } from './cupom-escpos'
import { labelFormaPagamento } from './forma-pagamento-labels'
import { imprimirViaAgente } from './impressao-agente'
import type { OsCompleta, OsConfig } from './ordens-servico-api'
import { statusDaOs } from './ordens-servico-api'
import { brl, dataCurta, dataHora, linkPublico, nomeEquipamento } from './ordens-servico-utils'

/*
 * Impressos da OS: folha A4 (entrada, orçamento e saída), cupom térmico e etiqueta do equipamento.
 */
export type OsImpresso = 'entrada' | 'orcamento' | 'saida' | 'cupom' | 'etiqueta'
export const IMPRESSOS: { id: OsImpresso; nome: string; ajuda: string }[] = [
  { id: 'entrada', nome: 'Comprovante de entrada', ajuda: 'A4, com checklist, termos e assinatura' },
  { id: 'orcamento', nome: 'Orçamento', ajuda: 'A4, com peças, serviços e validade' },
  { id: 'saida', nome: 'OS completa e garantia', ajuda: 'A4, com laudo, valores e termo de garantia' },
  { id: 'cupom', nome: 'Cupom', ajuda: 'Impressora térmica 80 mm' },
  { id: 'etiqueta', nome: 'Etiqueta do equipamento', ajuda: '60 × 40 mm, com QR code' },
]

type Contexto = { dados: OsCompleta; config: OsConfig | null; empresa: EmpresaConfig | null; tecnico: string | null; atendente: string | null }

const esc = (v: unknown) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const paragrafo = (v: string | null | undefined) => esc(v).replace(/\n/g, '<br>')
const cor = (c: string | null | undefined) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#1d4ed8')

/** Espera logo, fotos e QR carregarem antes de abrir a impressão (senão saem em branco). */
async function imprimirHtml(html: string): Promise<void> {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: 'none', visibility: 'hidden' })
  document.body.appendChild(iframe)
  const win = iframe.contentWindow
  const doc = iframe.contentDocument
  if (!win || !doc) {
    iframe.remove()
    throw new Error('Não foi possível preparar a impressão.')
  }
  doc.open()
  doc.write(html)
  doc.close()
  const imagens = Array.from(doc.images).filter((i) => !i.complete)
  await Promise.race([
    Promise.all(imagens.map((i) => new Promise<void>((ok) => { i.onload = i.onerror = () => ok() }))),
    new Promise<void>((ok) => window.setTimeout(ok, 10_000)),
  ])
  win.onafterprint = () => window.setTimeout(() => iframe.remove(), 500)
  window.setTimeout(() => iframe.remove(), 5 * 60_000)
  win.focus()
  win.print()
}

const CSS_A4 = `
@page { size: A4; margin: 11mm 12mm; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 11px/1.42 Inter, "Segoe UI", Helvetica, Arial, sans-serif; color: #18181b; }
.via { page-break-after: always; } .via:last-child { page-break-after: auto; }
.topo { display: flex; gap: 14px; align-items: center; padding-bottom: 10px; border-bottom: 2.5px solid var(--cor); }
.topo img.logo { max-width: 150px; max-height: 58px; object-fit: contain; }
.loja { flex: 1; min-width: 0; } .loja b { font-size: 15px; display: block; } .loja span { color: #52525b; display: block; font-size: 10px; }
.num { text-align: right; } .num small { display: block; font-size: 9.5px; text-transform: uppercase; letter-spacing: .06em; color: #52525b; }
.num strong { font-size: 23px; line-height: 1.1; color: var(--cor); } .num span { display: block; font-size: 10px; color: #52525b; }
.faixa { display: flex; justify-content: space-between; margin: 8px 0; font-size: 10px; color: #3f3f46; gap: 12px; } .faixa b { color: #18181b; }
.bloco { border: 1px solid #d4d4d8; border-radius: 6px; margin-bottom: 7px; page-break-inside: avoid; }
.bloco.livre { page-break-inside: auto; }
.bloco h2 { margin: 0; padding: 4px 10px; font-size: 9.5px; text-transform: uppercase; letter-spacing: .06em; background: #f4f4f5; border-bottom: 1px solid #d4d4d8; border-radius: 6px 6px 0 0; }
.corpo { padding: 7px 10px; } .grade { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px 14px; }
.grade div { min-width: 0; overflow-wrap: anywhere; } .grade .l2 { grid-column: span 2; } .grade .l4 { grid-column: 1 / -1; }
.grade small { display: block; font-size: 8.5px; color: #71717a; }
.check { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px 14px; } .check span { display: flex; justify-content: space-between; gap: 6px; border-bottom: 1px dotted #d4d4d8; }
.check b.d { color: #b91c1c; } .check b.n { color: #71717a; font-weight: 500; }
table { width: 100%; border-collapse: collapse; } th { font-size: 9px; text-align: left; color: #52525b; font-weight: 600; } th, td { padding: 4px 10px; border-bottom: 1px solid #e4e4e7; }
td.r, th.r { text-align: right; white-space: nowrap; } tr { page-break-inside: avoid; }
.totais { margin: 6px 10px 8px auto; width: 230px; } .totais div { display: flex; justify-content: space-between; padding: 2px 0; }
.totais .g { border-top: 1.5px solid #18181b; margin-top: 3px; padding-top: 4px; font-size: 14px; font-weight: 700; }
.termos { font-size: 9px; color: #3f3f46; line-height: 1.4; }
.pe { display: flex; gap: 22px; align-items: flex-end; margin-top: 12px; page-break-inside: avoid; }
.ass { flex: 1; text-align: center; font-size: 9.5px; } .ass .area { height: 44px; display: flex; align-items: flex-end; justify-content: center; border-bottom: 1px solid #18181b; margin-bottom: 3px; } .ass img { max-height: 44px; max-width: 100%; }
.qr { text-align: center; font-size: 8px; color: #52525b; width: 86px; } .qr img { width: 72px; height: 72px; display: block; margin: 0 auto 2px; }
.fotos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; } .fotos figure { margin: 0; page-break-inside: avoid; } .fotos img { width: 100%; height: 150px; object-fit: contain; background: #f4f4f5; border-radius: 4px; } .fotos figcaption { font-size: 9px; color: #52525b; }
.viaNome { text-align: right; font-size: 8.5px; color: #71717a; margin-top: 5px; }
`

const campo = (rotulo: string, valor: string | null | undefined, classe = '') =>
  valor?.trim() ? `<div class="${classe}"><small>${esc(rotulo)}</small>${paragrafo(valor)}</div>` : ''
const bloco = (titulo: string, corpo: string, livre = false) =>
  corpo ? `<section class="bloco${livre ? ' livre' : ''}"><h2>${esc(titulo)}</h2>${corpo}</section>` : ''

function itensHtml({ itens, os }: OsCompleta): string {
  if (itens.length === 0) return ''
  const linhas = [...itens]
    .sort((a, b) => b.tipo.localeCompare(a.tipo))
    .map(
      (i) => `<tr><td>${esc(i.descricao)}</td><td>${i.tipo === 'PECA' ? 'Peça' : 'Serviço'}</td><td class="r">${i.quantidade.toLocaleString('pt-BR')}</td>
      <td class="r">${brl(i.preco_unitario)}</td><td class="r">${i.desconto > 0 ? `-${brl(i.desconto)}` : ''}</td><td class="r">${brl(i.total)}</td></tr>`
    )
    .join('')
  const linha = (n: string, v: string, c = '') => `<div class="${c}"><span>${n}</span><span>${v}</span></div>`
  return `<table><thead><tr><th>Descrição</th><th>Tipo</th><th class="r">Qtd.</th><th class="r">Unitário</th><th class="r">Desc.</th><th class="r">Total</th></tr></thead><tbody>${linhas}</tbody></table>
  <div class="totais">${os.total_servicos > 0 ? linha('Serviços', brl(os.total_servicos)) : ''}${os.total_pecas > 0 ? linha('Peças', brl(os.total_pecas)) : ''}
  ${os.desconto > 0 ? linha('Desconto', `-${brl(os.desconto)}`) : ''}${linha('Total', brl(os.total), 'g')}
  ${os.total_pago > 0 ? linha('Pago', brl(os.total_pago)) + linha('Saldo', brl(os.total - os.total_pago)) : ''}</div>`
}

function folhaA4(tipo: 'entrada' | 'orcamento' | 'saida', c: Contexto, qr: string, via: 'cliente' | 'loja' | null): string {
  const { os, anexos, pagamentos } = c.dados
  const loja = c.empresa
  const rotulo = c.config?.rotulo_equipamento ?? 'Equipamento'
  const titulo = { entrada: 'Comprovante de entrada', orcamento: 'Orçamento', saida: 'Ordem de serviço' }[tipo]
  const testados = os.checklist.filter((i) => i.situacao !== 'NAO_TESTADO')
  const situacao = { OK: '<b>OK</b>', DEFEITO: '<b class="d">Defeito</b>', NAO_TESTADO: '<b class="n">Não testado</b>' }
  const assinatura = anexos.filter((a) => a.tipo === 'ASSINATURA' && a.url && a.momento === (tipo === 'saida' ? 'SAIDA' : 'ENTRADA')).pop()
  const fotos = c.config?.imprimir_fotos !== false && tipo !== 'orcamento'
    ? anexos.filter((a) => a.tipo === 'FOTO' && a.url && (tipo === 'saida' || a.momento === 'ENTRADA')).slice(0, 9)
    : []
  const termos = tipo === 'entrada' ? c.config?.termos_entrada : tipo === 'saida' ? c.config?.termos_garantia : ''
  const pagos = pagamentos.filter((p) => !p.estornado_em)

  return `<div class="via">
  <header class="topo">${loja?.logo ? `<img class="logo" src="${esc(loja.logo)}" alt="">` : ''}
    <div class="loja"><b>${esc(loja?.nome || loja?.razao_social || '')}</b>
      ${loja?.cnpj ? `<span>CNPJ ${esc(loja.cnpj)}</span>` : ''}${loja?.endereco ? `<span>${esc(loja.endereco)}</span>` : ''}
      <span>${[loja?.telefone, loja?.email].filter(Boolean).map(esc).join(' · ')}</span></div>
    <div class="num"><small>${titulo}</small><strong>Nº ${os.numero}</strong><span>${dataHora(os.created_at)}</span></div>
  </header>
  <div class="faixa"><span>Situação: <b>${esc(statusDaOs(c.config, os).nome)}</b></span>
    ${os.previsao_entrega && tipo !== 'saida' ? `<span>Previsão: <b>${dataHora(os.previsao_entrega)}</b></span>` : ''}
    ${os.entregue_em && tipo === 'saida' ? `<span>Entregue em: <b>${dataHora(os.entregue_em)}</b></span>` : ''}
    ${tipo === 'orcamento' && os.orcamento_validade ? `<span>Válido até: <b>${dataCurta(os.orcamento_validade)}</b></span>` : ''}
    ${c.atendente ? `<span>Atendente: <b>${esc(c.atendente)}</b></span>` : ''}${c.tecnico ? `<span>Técnico: <b>${esc(c.tecnico)}</b></span>` : ''}</div>
  ${bloco('Cliente', `<div class="corpo grade">${campo('Nome', os.cliente_nome, 'l2')}${campo('Telefone', os.cliente_telefone)}${campo('CPF / CNPJ', os.cliente_documento)}${campo('Endereço', os.cliente_endereco, 'l2')}${campo('E-mail', os.cliente_email, 'l2')}</div>`)}
  ${bloco(rotulo, `<div class="corpo grade">${campo('Tipo', os.equipamento_tipo)}${campo('Marca', os.equipamento_marca)}${campo('Modelo', os.equipamento_modelo)}${campo('Cor', os.equipamento_cor)}${campo(c.config?.rotulo_serie ?? 'Nº de série', os.equipamento_serie, 'l2')}${campo('Acessórios deixados', os.acessorios, 'l2')}${campo('Estado de conservação', os.condicoes, 'l4')}${via === 'loja' ? campo('Senha (via da loja)', os.equipamento_senha, 'l2') : ''}</div>`)}
  ${bloco('Defeito relatado', `<div class="corpo">${paragrafo(os.defeito_relatado)}</div>`)}
  ${tipo !== 'orcamento' && testados.length > 0 ? bloco('Checklist de entrada', `<div class="corpo check">${os.checklist.map((i) => `<span>${esc(i.item)}${situacao[i.situacao]}</span>`).join('')}</div>`) : ''}
  ${tipo !== 'entrada' && os.laudo_tecnico ? bloco('Laudo técnico', `<div class="corpo">${paragrafo(os.laudo_tecnico)}</div>`, true) : ''}
  ${tipo !== 'entrada' ? bloco('Serviços e peças', itensHtml(c.dados), true) : ''}
  ${pagos.length > 0 && tipo !== 'orcamento' ? bloco('Pagamentos', `<div class="corpo">${pagos.map((p) => `${dataCurta(p.created_at)} — ${esc(labelFormaPagamento(p.forma))}: <b>${brl(p.valor)}</b>`).join('<br>')}</div>`) : ''}
  ${os.observacoes ? bloco('Observações', `<div class="corpo">${paragrafo(os.observacoes)}</div>`) : ''}
  ${tipo === 'saida' && os.garantia_dias > 0 ? bloco('Garantia', `<div class="corpo"><b>${os.garantia_dias} dias</b>${os.garantia_ate ? `, válida até <b>${dataCurta(os.garantia_ate)}</b>` : ' a partir da entrega'}</div>`) : ''}
  ${termos?.trim() ? bloco('Termos e condições', `<div class="corpo termos">${paragrafo(termos)}</div>`, true) : ''}
  <div class="pe"><div class="ass"><div class="area">${assinatura ? `<img src="${esc(assinatura.url)}" alt="">` : ''}</div>${esc(os.cliente_nome)}</div>
    <div class="ass"><div class="area"></div>${esc(loja?.nome || 'Loja')}</div>
    <div class="qr"><img src="${qr}" alt="">Acompanhe pelo celular</div></div>
  ${via ? `<div class="viaNome">Via ${via === 'loja' ? 'da loja' : 'do cliente'}</div>` : ''}
  ${fotos.length > 0 ? `<div style="height:9px"></div>${bloco('Fotos', `<div class="corpo fotos">${fotos.map((f) => `<figure><img src="${esc(f.url)}" alt=""><figcaption>${esc(f.legenda || '')}</figcaption></figure>`).join('')}</div>`, true)}` : ''}
  </div>`
}

function etiquetaHtml({ dados: { os } }: Contexto, qr: string): string {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Etiqueta OS ${os.numero}</title><style>
  @page { size: 60mm 40mm; margin: 0; } * { box-sizing: border-box; } body { margin: 0; font: 8.5px/1.25 Arial, sans-serif; color: #000; }
  .e { width: 60mm; height: 39.5mm; padding: 2.5mm; display: flex; gap: 2mm; overflow: hidden; } .t { flex: 1; min-width: 0; }
  strong { font-size: 19px; display: block; line-height: 1; margin-bottom: 1.2mm; } b { font-size: 10px; display: block; }
  p { margin: .8mm 0 0; max-height: 9mm; overflow: hidden; overflow-wrap: anywhere; } img { width: 20mm; height: 20mm; }
  </style></head><body><div class="e"><div class="t"><strong>OS ${os.numero}</strong><b>${esc(os.cliente_nome)}</b>
  <p>${esc(nomeEquipamento(os))}</p>${os.equipamento_serie ? `<p>${esc(os.equipamento_serie)}</p>` : ''}<p>${esc(os.defeito_relatado)}</p>
  <p>Entrada: ${dataCurta(os.created_at)}</p></div><img src="${qr}" alt=""></div></body></html>`
}

function cupomBlocos(c: Contexto): DocumentoImpressao {
  const { os, itens, pagamentos } = c.dados
  const texto = (v: string, negrito = false): BlocoImpressao => ({ t: 'texto', v, negrito })
  const centro = (v: string, negrito = false): BlocoImpressao => ({ t: 'texto', v, alinhar: 'centro', negrito })
  const linha = (esq: string, dir: string, negrito = false): BlocoImpressao => ({ t: 'linha', esq, dir, negrito })
  const b: BlocoImpressao[] = [centro(c.empresa?.nome || 'Loja', true)]
  if (c.empresa?.telefone) b.push(centro(c.empresa.telefone))
  b.push({ t: 'divisor' }, { t: 'texto', v: `OS Nº ${os.numero}`, alinhar: 'centro', negrito: true, largura: 2, altura: 2 })
  b.push(linha('Entrada', dataHora(os.created_at)), linha('Situação', statusDaOs(c.config, os).nome))
  if (os.previsao_entrega && os.etapa !== 'ENTREGUE') b.push(linha('Previsão', dataHora(os.previsao_entrega)))
  b.push({ t: 'divisor' }, texto(os.cliente_nome, true))
  if (os.cliente_telefone) b.push(texto(os.cliente_telefone))
  b.push(texto(nomeEquipamento(os)))
  if (os.equipamento_serie) b.push(texto(`${c.config?.rotulo_serie ?? 'Série'}: ${os.equipamento_serie}`))
  if (os.acessorios) b.push(texto(`Acessórios: ${os.acessorios}`))
  b.push(texto(`Defeito: ${os.defeito_relatado}`))
  if (itens.length > 0 && os.etapa !== 'ABERTA') {
    b.push({ t: 'divisor' })
    for (const i of itens) {
      b.push(texto(i.descricao), linha(`   ${i.quantidade.toLocaleString('pt-BR')} x ${brl(i.preco_unitario)}`, brl(i.total)))
    }
    if (os.desconto > 0) b.push(linha('Desconto', `-${brl(os.desconto)}`))
    b.push(linha('TOTAL', brl(os.total), true))
  }
  for (const p of pagamentos) if (!p.estornado_em) b.push(linha(`Pago (${labelFormaPagamento(p.forma)})`, brl(p.valor)))
  if (os.total_pago > 0 && os.total > 0) b.push(linha('Saldo', brl(os.total - os.total_pago), true))
  if (os.garantia_ate) b.push(texto(`Garantia até ${dataCurta(os.garantia_ate)}`, true))
  const termos = os.etapa === 'ENTREGUE' ? c.config?.termos_garantia : c.config?.termos_entrada
  if (termos?.trim()) b.push({ t: 'divisor' }, texto(termos.trim()))
  b.push({ t: 'pular', n: 3 }, { t: 'divisor', c: '_' }, centro('Assinatura do cliente'), { t: 'pular' }, { t: 'qrcode', v: linkPublico(os) }, centro('Acompanhe pelo celular'))
  return { blocos: b }
}

/** Mesmo conteúdo do cupom térmico, para quem imprime pelo navegador. */
function cupomHtml(doc: DocumentoImpressao, qr: string): string {
  const corpo = doc.blocos.map((b) => {
    if (b.t === 'linha') return `<div class="l"${b.negrito ? ' style="font-weight:700"' : ''}><span>${esc(b.esq)}</span><span>${esc(b.dir)}</span></div>`
    if (b.t === 'divisor') return `<hr${b.c === '_' ? ' class="s"' : ''}>`
    if (b.t === 'pular') return `<div style="height:${(b.n ?? 1) * 4}mm"></div>`
    if (b.t === 'qrcode') return `<img src="${qr}" alt="">`
    return `<div style="text-align:${b.alinhar === 'centro' ? 'center' : 'left'};${b.negrito ? 'font-weight:700;' : ''}${b.altura === 2 ? 'font-size:20px;' : ''}">${paragrafo(b.v)}</div>`
  }).join('')
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cupom OS</title><style>@page { size: 80mm auto; margin: 0; } * { box-sizing: border-box; }
  body { margin: 0; width: 80mm; padding: 3mm 4mm; font: 12px/1.35 Arial, sans-serif; color: #000; } .l { display: flex; justify-content: space-between; gap: 8px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; } hr.s { border-top-style: solid; } img { display: block; width: 30mm; margin: 2mm auto; }</style></head><body>${corpo}</body></html>`
}

/** HTML do impresso (separado da impressão para poder ser conferido e testado). */
export async function osImpressoHtml(tipo: OsImpresso, c: Contexto): Promise<string> {
  const qr = await QRCode.toDataURL(linkPublico(c.dados.os), { margin: 0, width: 240 })
  if (tipo === 'etiqueta') return etiquetaHtml(c, qr)
  if (tipo === 'cupom') return cupomHtml(cupomBlocos(c), qr)
  const vias: ('cliente' | 'loja' | null)[] = tipo === 'orcamento' ? [null] : c.config?.imprimir_duas_vias !== false ? ['cliente', 'loja'] : ['cliente']
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>OS ${c.dados.os.numero}</title><style>:root{--cor:${cor(c.empresa?.cor_primaria)}}${CSS_A4}</style></head><body>${vias.map((v) => folhaA4(tipo, c, qr, v)).join('')}</body></html>`
}

export async function imprimirOs(tipo: OsImpresso, c: Contexto): Promise<void> {
  if (tipo === 'cupom') {
    const r = await imprimirViaAgente(c.dados.os.empresa_id, `OS nº ${c.dados.os.numero}`, cupomBlocos(c))
    if (r.usado) return
  }
  await imprimirHtml(await osImpressoHtml(tipo, c))
}
