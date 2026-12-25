import type { PlanoId } from './planos'
import dashboard from '../imagens/sistema/dashboard.webp'
import pdv from '../imagens/sistema/pdv.webp'
import vendas from '../imagens/sistema/vendas.webp'
import produtos from '../imagens/sistema/produtos.webp'
import estoque from '../imagens/sistema/estoque.webp'
import picos from '../imagens/sistema/picos.webp'
import contasPagar from '../imagens/sistema/contas-pagar.webp'
import demonstrativos from '../imagens/sistema/demonstrativos.webp'
import cashback from '../imagens/sistema/cashback.webp'
import comissoes from '../imagens/sistema/comissoes.webp'
import nfce from '../imagens/sistema/nfce.webp'
import nfe from '../imagens/sistema/nfe.webp'
import pedidos from '../imagens/sistema/pedidos.webp'
import lojaDesktop from '../imagens/lojas/donapetala-desktop.webp'

export type PrintSistema = { src: string; legenda: string; largura: number; altura: number }

export type RecursoDetalhado = {
  titulo: string
  texto: string
  itens: string[]
  prints: PrintSistema[]
}

const print = (src: string, legenda: string): PrintSistema => ({ src, legenda, largura: 1600, altura: 1001 })

/** O que cada plano acrescenta; o Pro soma o Basic e o Ultra soma o Pro. */
export const RECURSOS_POR_PLANO: Record<PlanoId, RecursoDetalhado[]> = {
  basic: [
    {
      titulo: 'Venda rápida no caixa',
      texto: 'O PDV abre no navegador e já baixa o estoque a cada venda.',
      itens: [
        'Leitor de código de barras e busca por nome',
        'PIX, cartão, dinheiro e venda a prazo',
        'Desconto, acréscimo e devolução',
        'Abertura, sangria e fechamento de caixa',
      ],
      prints: [print(pdv, 'PDV com itens, total e formas de pagamento'), print(vendas, 'Vendas do dia, com filtros')],
    },
    {
      titulo: 'Produtos e estoque em dia',
      texto: 'Você vê o que entrou, o que saiu e o que está acabando.',
      itens: [
        'Cadastro com foto, categoria, marca e variações',
        'Entradas, saídas e ajustes registrados',
        'Aviso de estoque baixo e lista de compras',
        'Impressão de etiquetas',
      ],
      prints: [print(produtos, 'Lista de produtos'), print(estoque, 'Movimentações do estoque')],
    },
    {
      titulo: 'Números da loja sem planilha',
      texto: 'O painel mostra o dia, e os horários de pico mostram quando a loja mais vende.',
      itens: [
        'Receita, ticket médio e metas de venda',
        'Vendas por hora e por dia da semana',
        'Produtos mais vendidos',
      ],
      prints: [print(dashboard, 'Resumo do dia no dashboard'), print(picos, 'Horários de pico')],
    },
    {
      titulo: 'Financeiro no mesmo lugar',
      texto: 'As vendas alimentam o financeiro, e você completa com as despesas.',
      itens: ['Contas a pagar e a receber', 'Fluxo de caixa mensal', 'DRE, EBITDA e custo das vendas'],
      prints: [print(contasPagar, 'Contas a pagar do mês'), print(demonstrativos, 'Demonstrativo de resultado')],
    },
    {
      titulo: 'Clientes que voltam, equipe que acompanha',
      texto: 'Cashback para o cliente e comissão calculada para cada vendedor.',
      itens: [
        'Cadastro de clientes e fornecedores',
        'Cashback com saldo por cliente',
        'Comissão e meta por vendedor',
        'Usuários com permissão por módulo',
      ],
      prints: [print(cashback, 'Saldo de cashback por cliente'), print(comissoes, 'Comissões e metas da equipe')],
    },
  ],
  pro: [
    {
      titulo: 'Notas fiscais direto da venda',
      texto: 'A nota sai dos dados da própria venda, sem digitar tudo de novo.',
      itens: [
        'NFC-e para o consumidor e NF-e completa',
        'Situação de cada nota: autorizada, rejeitada ou cancelada',
        'Exportação dos XMLs das NFC-e',
        'Configuração fiscal da loja',
      ],
      prints: [print(nfce, 'NFC-e emitidas no período'), print(nfe, 'NF-e emitidas, com acesso ao DANFE')],
    },
  ],
  ultra: [
    {
      titulo: 'Loja online com a sua marca',
      texto: 'Os produtos do PDV viram vitrine, e os pedidos entram no mesmo sistema.',
      itens: [
        'Logo, cores e banners da sua loja',
        'Carrinho, frete e pagamento online',
        'Cupons e cashback na loja virtual',
        'Subdomínio personalizado ou domínio próprio',
        'Painel de pedidos, do pagamento à entrega',
      ],
      prints: [
        { src: lojaDesktop, legenda: 'Exemplo de loja online: Dona Pétala', largura: 1440, altura: 900 },
        print(pedidos, 'Pedidos da loja online'),
      ],
    },
  ],
}

const TODOS: PlanoId[] = ['basic', 'pro', 'ultra']
const FISCAL: PlanoId[] = ['pro', 'ultra']
const LOJA: PlanoId[] = ['ultra']

export const COMPARATIVO: { grupo: string; linhas: { nome: string; planos: PlanoId[] }[] }[] = [
  {
    grupo: 'Vendas',
    linhas: [
      { nome: 'PDV e controle de caixa', planos: TODOS },
      { nome: 'Venda a prazo e devolução', planos: TODOS },
      { nome: 'Comissões e metas', planos: TODOS },
      { nome: 'Cashback', planos: TODOS },
    ],
  },
  {
    grupo: 'Gestão',
    linhas: [
      { nome: 'Produtos, estoque e etiquetas', planos: TODOS },
      { nome: 'Clientes, fornecedores e usuários', planos: TODOS },
      { nome: 'Contas a pagar e a receber', planos: TODOS },
      { nome: 'Fluxo de caixa e demonstrativos', planos: TODOS },
      { nome: 'Dashboard e horários de pico', planos: TODOS },
    ],
  },
  {
    grupo: 'Fiscal',
    linhas: [
      { nome: 'Emissão de NFC-e', planos: FISCAL },
      { nome: 'Emissão de NF-e', planos: FISCAL },
    ],
  },
  {
    grupo: 'Loja online',
    linhas: [
      { nome: 'Vitrine, carrinho e pagamento', planos: LOJA },
      { nome: 'Pedidos e envios', planos: LOJA },
      { nome: 'Subdomínio ou domínio próprio', planos: LOJA },
    ],
  },
]
