import { useEffect, useState, type ReactNode } from 'react'
import { LandingStaticPage } from '../components/landing/LandingStaticPage'
import { EXEMPLOS } from './docs-api-exemplos'

/**
 * Documentação pública da API (/docs/api). A lista de operações e campos vem de /api/v1/openapi.json,
 * então acompanha o servidor; exemplos e textos ficam aqui.
 */
type Schema = { type: string; enum?: string[]; description?: string }
type Operacao = {
  operationId: string
  description: string
  parameters: { name: string; in: string; required: boolean; description: string; schema: Schema }[]
  requestBody?: { content: { 'application/json': { schema: { properties: Record<string, Schema>; required: string[] } } } }
}
type Item = { metodo: string; caminho: string; op: Operacao }

const TIPOS: Record<string, string> = { string: 'texto', integer: 'inteiro', number: 'número', boolean: 'true/false' }

const SECOES = [
  ['comeco', 'Começo rápido'],
  ['conectar', 'Como conectar'],
  ['regras', 'Regras gerais'],
  ['ia', 'Cadastro de produtos com IA'],
  ['escrita', 'Operações de escrita'],
  ['consultas', 'Consultas'],
  ['erros', 'Erros'],
] as const

const ERROS = [
  ['400', 'Campo faltando, inválido ou com nome errado.', 'Leia a mensagem: ela diz qual campo corrigir.'],
  ['401', 'Chave ausente, errada ou revogada.', 'Confira o cabeçalho Authorization ou gere outra chave.'],
  ['402', 'Assinatura da loja bloqueada.', 'Regularize em Configurações → Assinatura.'],
  ['403', 'Chave só de leitura tentando alterar.', 'Gere uma chave com permissão de escrita.'],
  ['404', 'Registro ou rota não encontrada.', 'Confira o id e o endereço.'],
  ['405', 'Método errado para a rota.', 'Use GET para consultar, POST para criar e PATCH para alterar.'],
  ['409', 'Produto repetido, estoque insuficiente ou produto sem controle de estoque.', 'A mensagem informa o motivo e, se for repetido, o id existente.'],
  ['413', 'Imagem maior que o limite.', 'Reduza o tamanho e envie de novo.'],
  ['429', 'Mais de 120 pedidos em um minuto.', 'Espere um minuto e continue.'],
  ['503', 'API não ativada no banco de dados.', 'Fale com o suporte.'],
]

const PROMPT_IA = `Você cadastra produtos e atualiza o estoque da minha loja pelas ferramentas do AgilizaPDV.

Regras:
1. Antes de cadastrar, procure o produto por código de barras ou nome (listar_produtos). Se já existir, atualize em vez de criar outro.
2. Use as categorias e marcas que já existem (listar_categorias e listar_marcas). Só crie uma nova se nenhuma servir, e me avise.
3. Nunca invente preço, custo, quantidade, código de barras ou NCM. Se faltar, pergunte.
4. Para estoque: mercadoria que chegou é "entrada", perda ou uso é "saida", contagem de prateleira é "saldo".
5. Envie chave_idempotencia em todo lançamento de estoque, para não lançar duas vezes.
6. Antes de cadastrar vários de uma vez, mostre a lista e espere eu confirmar.
7. Imagens: use enviar_imagem. Envie só fotos do próprio produto que eu tenha mandado ou que a loja possa usar.
8. No fim, diga o que foi criado, o que foi alterado e o que falhou.`

function Codigo({ children }: { children: string }) {
  const [copiado, setCopiado] = useState(false)
  async function copiar() {
    try {
      await navigator.clipboard.writeText(children)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1500)
    } catch {
      // sem permissão de área de transferência: o texto continua selecionável
    }
  }
  return (
    <div style={{ position: 'relative', margin: '10px 0' }}>
      <pre
        style={{
          margin: 0, padding: '14px 16px', borderRadius: 10, background: '#0b1f44', color: '#e2e8f0',
          fontSize: 12.5, lineHeight: 1.6, overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        }}
      >
        {children}
      </pre>
      <button
        type="button"
        onClick={copiar}
        style={{
          position: 'absolute', top: 8, right: 8, border: 0, borderRadius: 6, padding: '4px 10px',
          fontSize: 12, cursor: 'pointer', background: 'rgba(255,255,255,.14)', color: '#fff',
        }}
      >
        {copiado ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  )
}

function Secao({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} className="landing-static-block" style={{ scrollMarginTop: 96 }}>
      <h2>{titulo}</h2>
      {children}
    </section>
  )
}

function Campos({ item }: { item: Item }) {
  const corpo = item.op.requestBody?.content['application/json'].schema
  const campos = [
    ...item.op.parameters.map((p) => ({ nome: p.name, obrigatorio: p.required, descricao: p.description, schema: p.schema })),
    ...Object.entries(corpo?.properties ?? {}).map(([nome, s]) => ({
      nome, obrigatorio: corpo!.required.includes(nome), descricao: s.description ?? '', schema: s,
    })),
  ]
  if (!campos.length) return <p>Sem campos.</p>
  return (
    <ul className="landing-static-list">
      {campos.map((c) => (
        <li key={c.nome}>
          <strong>{c.nome}</strong> ({TIPOS[c.schema.type] ?? c.schema.type}
          {c.obrigatorio ? ', obrigatório' : ''}): {c.descricao}
          {c.schema.enum ? ` Valores: ${c.schema.enum.join(', ')}.` : ''}
        </li>
      ))}
    </ul>
  )
}

function Operacao({ item, base }: { item: Item; base: string }) {
  const exemplo = EXEMPLOS[item.op.operationId]
  const auth = '-H "Authorization: Bearer SUA_CHAVE"'
  const pedido = !exemplo
    ? null
    : exemplo.pedido
      ? exemplo.pedido(base)
    : exemplo.corpo
      ? `curl -X ${item.metodo} "${base}${exemplo.caminho}" \\\n  ${auth} \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(exemplo.corpo, null, 2)}'`
      : `curl ${auth} \\\n  "${base}${exemplo.caminho}"`
  return (
    <details style={{ borderBottom: '1px solid rgba(15,23,42,.08)', padding: '12px 0' }}>
      <summary style={{ cursor: 'pointer', color: '#0b1f44' }}>
        <code style={{ fontWeight: 700 }}>{item.metodo} {item.caminho}</code>
        <span style={{ display: 'block', fontSize: 14, color: '#64748b', marginTop: 4 }}>{item.op.description}</span>
      </summary>
      <div style={{ paddingTop: 12 }}>
        <p>Ferramenta MCP: <code>{item.op.operationId}</code></p>
        <Campos item={item} />
        {exemplo && pedido && (
          <>
            <p style={{ marginTop: 12 }}><strong>Pedido</strong></p>
            <Codigo>{pedido}</Codigo>
            <p><strong>Resposta</strong> (resumida)</p>
            <Codigo>{JSON.stringify(exemplo.resposta, null, 2)}</Codigo>
          </>
        )}
      </div>
    </details>
  )
}

export function DocsApiPage() {
  const [itens, setItens] = useState<Item[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const base = `${window.location.origin}/api/v1`

  useEffect(() => {
    const anterior = document.title
    document.title = 'Documentação da API | Agiliza PDV'
    return () => {
      document.title = anterior
    }
  }, [])

  useEffect(() => {
    fetch('/api/v1/openapi.json')
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status))
        const spec = (await r.json()) as { paths: Record<string, Record<string, Operacao>> }
        setItens(
          Object.entries(spec.paths).flatMap(([caminho, metodos]) =>
            Object.entries(metodos).map(([metodo, op]) => ({ metodo: metodo.toUpperCase(), caminho, op }))
          )
        )
      })
      .catch(() => setFalhou(true))
  }, [])

  const operacoes = (escrita: boolean) => {
    if (falhou) return <p>Não foi possível carregar a lista agora. Recarregue a página.</p>
    if (!itens) return <p>Carregando...</p>
    return itens
      .filter((i) => (i.metodo !== 'GET') === escrita)
      .map((i) => <Operacao key={i.op.operationId} item={i} base={base} />)
  }

  return (
    <LandingStaticPage
      eyebrow="Integrações"
      title="Documentação da API"
      lead="Conecte uma IA ou outro sistema à sua loja: consultar vendas, produtos, estoque e financeiro, cadastrar produtos, categorias e fornecedores e atualizar o estoque."
    >
      <nav aria-label="Nesta página" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {SECOES.map(([id, titulo]) => (
          <button
            key={id}
            type="button"
            className="btn btn--outline btn--sm"
            onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })}
          >
            {titulo}
          </button>
        ))}
      </nav>

      <Secao id="comeco" titulo="Começo rápido">
        <ol className="landing-static-list">
          <li>No painel, como administrador, abra <strong>Configurações → API</strong>.</li>
          <li>Dê um nome à chave. Para cadastrar ou mexer no estoque, marque a permissão de escrita.</li>
          <li>Clique em <strong>Gerar chave</strong> e copie na hora: ela só aparece uma vez.</li>
          <li>Conecte a IA ou o sistema, como abaixo.</li>
        </ol>
        <p style={{ marginTop: 12 }}>Cada chave vale para uma loja. Trate como uma senha: quem a tiver acessa os dados. Pode revogar a qualquer momento.</p>
      </Secao>

      <Secao id="conectar" titulo="Como conectar">
        <p><strong>IA com suporte a MCP.</strong> No Claude Code, rode no terminal:</p>
        <Codigo>{`claude mcp add --transport http agiliza-pdv ${base}/mcp --header "Authorization: Bearer SUA_CHAVE"`}</Codigo>
        <p>Em outros programas com MCP (Streamable HTTP), informe o endereço e o cabeçalho:</p>
        <Codigo>{`URL: ${base}/mcp\nAuthorization: Bearer SUA_CHAVE`}</Codigo>
        <p>Conectores que exigem login OAuth (como os do site e do aplicativo claude.ai) ainda não são atendidos.</p>
        <p style={{ marginTop: 16 }}><strong>Outro sistema (REST).</strong> Endereço base e um primeiro teste:</p>
        <Codigo>{`curl -H "Authorization: Bearer SUA_CHAVE" ${base}/empresa`}</Codigo>
        <p>
          Ferramentas que importam OpenAPI usam <a href="/api/v1/openapi.json">{base}/openapi.json</a>. Use a chave no servidor,
          nunca no código de um site ou aplicativo público.
        </p>
      </Secao>

      <Secao id="regras" titulo="Regras gerais">
        <ul className="landing-static-list">
          <li>Envie a chave em <code>Authorization: Bearer agz_…</code> (ou <code>X-Api-Key</code>).</li>
          <li>Até 120 pedidos por minuto por chave.</li>
          <li>Datas no formato AAAA-MM-DD, no horário de Brasília. Valores em reais.</li>
          <li>Listas aceitam <code>pagina</code> e <code>limite</code> (máximo 200). Confira <code>paginacao.total_paginas</code>.</li>
          <li>Em vendas e contas, <code>totais</code> soma todo o filtro, não só a página. Devoluções são descontadas.</li>
          <li><code>chave_idempotencia</code>: repetir um pedido de escrita com o mesmo valor não executa de novo.</li>
          <li>Não há exclusão. Para tirar um produto de venda, envie <code>ativo: false</code>.</li>
        </ul>
      </Secao>

      <Secao id="ia" titulo="Cadastro de produtos com IA">
        <p>Depois de conectar com uma chave de escrita, cole este texto nas instruções da sua IA:</p>
        <Codigo>{PROMPT_IA}</Codigo>
        <p>Exemplos do que pedir:</p>
        <ul className="landing-static-list">
          <li>“Cadastre estes produtos da nota: …”</li>
          <li>“Coloque esta foto no produto café torrado.”</li>
          <li>“Chegaram 24 unidades do suco de uva, dê entrada.”</li>
          <li>“Contei 7 unidades do café na prateleira, ajuste o estoque.”</li>
          <li>“Aumente em 10% o preço dos produtos da categoria Bebidas, mostrando a lista antes.”</li>
        </ul>
        <p style={{ marginTop: 12 }}>Comece com um produto e confira no painel antes de mandar muitos.</p>
      </Secao>

      <Secao id="escrita" titulo="Operações de escrita">
        <p>Exigem chave com permissão de escrita. Clique em uma operação para ver os campos e exemplos.</p>
        {operacoes(true)}
        <p style={{ marginTop: 12 }}>
          Produto novo entra fora da loja online, a não ser que envie <code>loja_online: true</code>. Em{' '}
          <code>imagem_url</code> o link é guardado como está; para copiar o arquivo para o sistema, use <code>POST /imagens</code>
          (JPG, PNG, WEBP ou GIF, até 4 MB; em base64 o limite prático é de 3 MB). A API não cria variações; em produto com variações, lance o estoque em cada uma, e a mudança
          de preço do principal não vai para elas.
        </p>
      </Secao>

      <Secao id="consultas" titulo="Consultas">
        <p>Funcionam com qualquer chave. Os dados dos exemplos são fictícios.</p>
        {operacoes(false)}
        <p style={{ marginTop: 12 }}>
          Contas fixas de meses futuros só aparecem em contas a pagar depois que o mês é gerado no painel.
        </p>
      </Secao>

      <Secao id="erros" titulo="Erros">
        <p>Todo erro vem neste formato:</p>
        <Codigo>{JSON.stringify({ ok: false, codigo: 'produto_repetido', error: 'Já existe um produto com este código de barras: "SUCO DE UVA 1L" (id …).' }, null, 2)}</Codigo>
        <ul className="landing-static-list">
          {ERROS.map(([status, oQue, fazer]) => (
            <li key={status}>
              <strong>{status}</strong> — {oQue} {fazer}
            </li>
          ))}
        </ul>
      </Secao>
    </LandingStaticPage>
  )
}
