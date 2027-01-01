/** Exemplos da documentação (/docs/api). Dados fictícios, no mesmo formato das respostas reais. */
const lista = (item: object, extra: object = {}) => ({
  dados: [item],
  paginacao: { pagina: 1, limite: 50, total_registros: 1, total_paginas: 1 },
  ...extra,
})

const produto = {
  id: '3f6c2a10-1111-4b8e-9d0a-000000000001',
  codigo: 42,
  nome: 'SUCO DE UVA 1L',
  sku: 'SUCO-UVA',
  codigo_barras: '7890000000017',
  descricao: null,
  imagem_url: null,
  preco: 12.9,
  custo: 7.5,
  markup: 72,
  unidade: 'UN',
  ativo: true,
  controla_estoque: true,
  estoque_atual: 24,
  estoque_minimo: 6,
  estoque_baixo: false,
  categoria_nome: 'Bebidas',
  marca_nome: 'Aurora',
  na_loja_online: false,
}

const venda = {
  id: '9a1d0c55-2222-4c1a-8f3b-000000000002',
  numero: 1284,
  status: 'CONCLUIDA',
  data: '2026-12-10T17:32:00+00:00',
  subtotal: 25.8,
  desconto: 0,
  total: 25.8,
  valor_devolvido: 0,
  cliente_nome: 'Maria Exemplo',
  vendedor_nome: 'João Exemplo',
}

const contaPagar = {
  id: 'c0a80101-3333-4d2b-a111-000000000003',
  descricao: 'Aluguel',
  categoria: 'Aluguel',
  valor: 1800,
  vencimento: '2026-12-10',
  competencia: '2026-12',
  status: 'PENDENTE',
  vencida: true,
  pago_em: null,
}

const contaReceber = {
  id: 'd1b90202-4444-4e3c-b222-000000000004',
  cliente_nome: 'Maria Exemplo',
  venda_numero: 1270,
  valor: 150,
  vencimento: '2026-12-20',
  status: 'PENDENTE',
  vencida: false,
}

type Exemplo = {
  /** Trecho depois de /api/v1 no pedido de exemplo. */
  caminho: string
  corpo?: object
  /** Substitui o comando curl gerado (ex.: envio de arquivo). */
  pedido?: (base: string) => string
  resposta: object
}

export const EXEMPLOS: Record<string, Exemplo> = {
  empresa: {
    caminho: '/empresa',
    resposta: { dados: { id: 'loja-1', nome: 'Loja Exemplo', cnpj: '00.000.000/0001-00' }, hoje: '2026-12-13' },
  },
  resumo_do_negocio: {
    caminho: '/resumo?de=2026-12-01&ate=2026-12-13',
    resposta: {
      periodo: { de: '2026-12-01', ate: '2026-12-13' },
      vendas: {
        quantidade: 87,
        faturamento: 4312.5,
        ticket_medio: 49.57,
        por_dia: { '2026-12-12': 512.4, '2026-12-13': 298 },
        por_forma_pagamento: { PIX: 1980, DINHEIRO: 912.5, CREDITO: 1420 },
      },
      produtos_mais_vendidos: [{ produto_id: produto.id, nome: produto.nome, quantidade: 31, total: 399.9 }],
      contas_a_pagar_em_aberto: { quantidade: 4, valor: 3250, valor_vencido: 1800 },
      contas_a_receber_em_aberto: { quantidade: 2, valor: 300, valor_vencido: 0 },
      produtos_com_estoque_baixo: 7,
    },
  },
  listar_vendas: {
    caminho: '/vendas?de=2026-12-01&status=CONCLUIDA',
    resposta: lista(venda, { totais: { vendas_concluidas: 1, faturamento: 25.8 } }),
  },
  detalhar_venda: {
    caminho: `/vendas/${venda.id}`,
    resposta: {
      dados: {
        ...venda,
        itens: [{ produto_id: produto.id, descricao: produto.nome, preco_unitario: 12.9, quantidade: 2, desconto: 0, total: 25.8 }],
        pagamentos: [{ forma: 'PIX', valor: 25.8 }],
      },
    },
  },
  produtos_mais_vendidos: {
    caminho: '/mais-vendidos?ordenar_por=total&limite=10',
    resposta: {
      periodo: { de: '2026-11-14', ate: '2026-12-13' },
      dados: [{ produto_id: produto.id, nome: produto.nome, quantidade: 31, total: 399.9 }],
    },
  },
  listar_produtos: { caminho: '/produtos?busca=suco', resposta: lista(produto) },
  detalhar_produto: { caminho: `/produtos/${produto.id}`, resposta: { dados: { ...produto, variacoes: [] } } },
  cadastrar_produto: {
    caminho: '/produtos',
    corpo: {
      nome: 'Suco de uva 1L',
      preco: 12.9,
      custo: 7.5,
      codigo_barras: '7890000000017',
      categoria: 'Bebidas',
      marca: 'Aurora',
      estoque_inicial: 24,
      estoque_minimo: 6,
      chave_idempotencia: 'cadastro-suco-uva-1',
    },
    resposta: { ok: true, dados: produto, avisos: ['Criada a marca "Aurora".'] },
  },
  atualizar_produto: {
    caminho: `/produtos/${produto.id}`,
    corpo: { preco: 13.9 },
    resposta: { ok: true, dados: { ...produto, preco: 13.9, markup: 85.33 } },
  },
  enviar_imagem: {
    caminho: '/imagens',
    pedido: (base) =>
      [
        '# Enviando o arquivo',
        `curl -X POST "${base}/imagens" \\`,
        '  -H "Authorization: Bearer SUA_CHAVE" \\',
        '  -F "arquivo=@foto.jpg" \\',
        `  -F "produto_id=${produto.id}"`,
        '',
        '# Copiando de um link',
        `curl -X POST "${base}/imagens" \\`,
        '  -H "Authorization: Bearer SUA_CHAVE" \\',
        '  -H "Content-Type: application/json" \\',
        `  -d '{ "url": "https://exemplo.com/foto.jpg", "produto_id": "${produto.id}" }'`,
      ].join('\n'),
    resposta: {
      ok: true,
      url: 'https://SEU-PROJETO.supabase.co/storage/v1/object/public/produto-midias/produtos/loja-1/foto.jpg',
      tipo: 'image/jpeg',
      bytes: 183204,
      produto_id: produto.id,
      ligada_como: 'principal',
    },
  },
  cadastrar_categoria: {
    caminho: '/categorias',
    corpo: { grupo: 'Alimentos', categoria: 'Bebidas', subcategoria: 'Cafés' },
    resposta: {
      ok: true,
      dados: {
        id: 'cat-3',
        caminho: 'Alimentos > Bebidas > Cafés',
        niveis: [
          { id: 'cat-1', nome: 'Alimentos', nivel: 1, tipo: 'grupo', criada: false },
          { id: 'cat-2', nome: 'Bebidas', nivel: 2, tipo: 'categoria', criada: true },
          { id: 'cat-3', nome: 'Cafés', nivel: 3, tipo: 'subcategoria', criada: true },
        ],
      },
    },
  },
  cadastrar_fornecedor: {
    caminho: '/fornecedores',
    corpo: {
      razao_social: 'Torrefação Exemplo Ltda',
      cnpj: '11.222.333/0001-81',
      email_principal: 'vendas@exemplo.com.br',
      telefone_principal: '(12) 3333-4444',
      endereco_cidade: 'Ilhabela',
      endereco_estado: 'SP',
    },
    resposta: {
      ok: true,
      dados: { id: 'forn-1', razao_social: 'Torrefação Exemplo Ltda', cnpj: '11.222.333/0001-81', ativo: 1 },
    },
  },
  listar_avaliacoes: {
    caminho: '/avaliacoes?nota=5',
    resposta: {
      dados: [
        {
          id: 'av-1',
          produto_id: 'prod-1',
          produto_nome: 'CABO TIPO C',
          cliente_nome: 'Maria S.',
          nota: 5,
          comentario: 'Chegou rápido e funciona muito bem.',
          midias: [],
          pedido_id: 'ped-1',
          criado_em: '2027-01-01T14:20:00Z',
        },
      ],
      paginacao: { pagina: 1, limite: 50, total_registros: 1, total_paginas: 1 },
      totais: { avaliacoes: 1, media: 5, por_nota: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 1 }, truncado: false },
    },
  },
  adicionar_avaliacao: {
    caminho: '/avaliacoes',
    corpo: { produto_id: 'prod-1', cliente_nome: 'Maria S.', nota: 5, comentario: 'Funciona muito bem.', origem: 'mercado_livre', data: '2026-12-20' },
    resposta: {
      ok: true,
      dados: { id: 'av-2', produto_id: 'prod-1', cliente_nome: 'Maria S.', nota: 5, origem: 'mercado_livre', midias: [] },
    },
  },
  cadastrar_cliente: {
    caminho: '/clientes',
    corpo: { nome: 'Maria Souza', cpf_cnpj: '111.444.777-35', telefone: '(12) 98888-7777', email: 'maria@exemplo.com.br' },
    resposta: {
      ok: true,
      dados: { id: 'cli-1', nome: 'Maria Souza', tipo_pessoa: 'F', cpf_cnpj: '111.444.777-35', telefone: '(12) 98888-7777' },
    },
  },
  cadastrar_conta_a_receber: {
    caminho: '/contas-receber',
    corpo: { cliente_id: 'cli-1', valor: 300, vencimento: '2027-01-10', descricao: 'Serviço de instalação', parcelas: 3 },
    resposta: {
      ok: true,
      dados: {
        total: 300,
        parcelas: [
          { id: 'cr-1', cliente_id: 'cli-1', descricao: 'Serviço de instalação (1/3)', valor: 100, vencimento: '2027-01-10', status: 'PENDENTE' },
          { id: 'cr-2', cliente_id: 'cli-1', descricao: 'Serviço de instalação (2/3)', valor: 100, vencimento: '2027-02-10', status: 'PENDENTE' },
          { id: 'cr-3', cliente_id: 'cli-1', descricao: 'Serviço de instalação (3/3)', valor: 100, vencimento: '2027-03-10', status: 'PENDENTE' },
        ],
      },
    },
  },
  movimentos_de_estoque: {
    caminho: `/movimentos-estoque?produto_id=${produto.id}`,
    resposta: lista({
      id: 'e2ca0303-5555-4f4d-c333-000000000005',
      produto_id: produto.id,
      produto_nome: produto.nome,
      tipo: 'ENTRADA',
      quantidade: 12,
      custo_unitario: 7.5,
      created_at: '2026-12-11T13:00:00+00:00',
    }),
  },
  movimentar_estoque: {
    caminho: '/movimentos-estoque',
    corpo: { produto_id: produto.id, operacao: 'entrada', quantidade: 12, custo_unitario: 7.5, chave_idempotencia: 'nf-4471-suco' },
    resposta: { ok: true, dados: { ...produto, estoque_atual: 36 }, saldo_anterior: 24 },
  },
  listar_contas_a_pagar: {
    caminho: '/contas-pagar?vencidas=true',
    resposta: lista(contaPagar, { totais: { valor_por_status: { PENDENTE: 1800 } } }),
  },
  detalhar_conta_a_pagar: { caminho: `/contas-pagar/${contaPagar.id}`, resposta: { dados: contaPagar } },
  listar_contas_fixas: {
    caminho: '/contas-fixas',
    resposta: lista({ id: 'f3db0404-6666-4a5e-d444-000000000006', descricao: 'Aluguel', valor_padrao: 1800, dia_vencimento: 10, ativa: true }),
  },
  listar_contas_a_receber: {
    caminho: '/contas-receber?status=PENDENTE',
    resposta: lista(contaReceber, { totais: { valor_por_status: { PENDENTE: 150 } } }),
  },
  detalhar_conta_a_receber: { caminho: `/contas-receber/${contaReceber.id}`, resposta: { dados: contaReceber } },
  listar_clientes: {
    caminho: '/clientes?busca=maria',
    resposta: lista({ id: 'a4ec0505-7777-4b6f-e555-000000000007', nome: 'Maria Exemplo', telefone: '(00) 90000-0000', email: 'maria@exemplo.com' }),
  },
  listar_fornecedores: {
    caminho: '/fornecedores',
    resposta: lista({ id: 'b5fd0606-8888-4c70-f666-000000000008', razao_social: 'Distribuidora Exemplo Ltda', cnpj: '00.000.000/0001-00', ativo: 1 }),
  },
  listar_categorias: {
    caminho: '/categorias',
    resposta: lista({ id: 'c60e0707-9999-4d81-a777-000000000009', nome: 'Bebidas', parent_id: null, nivel: 1, ativo: 1 }),
  },
  listar_marcas: {
    caminho: '/marcas',
    resposta: lista({ id: 'd71f0808-0000-4e92-b888-000000000010', nome: 'Aurora', ativo: 1 }),
  },
}
