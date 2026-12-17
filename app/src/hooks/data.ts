import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as api from '@/lib/api';
import { useSession } from '@/lib/session';

/** Chaves incluem a empresa: trocar de conta nunca mostra dados da anterior. */
function useEmp() {
  return useSession((s) => s.sessao?.usuario.empresa_id ?? '');
}

export function useEmpresa() {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'empresa'], queryFn: api.getEmpresa, staleTime: 60 * 60_000, enabled: !!emp });
}

export function useDashboard() {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'dashboard'], queryFn: api.getDashboard, enabled: !!emp, refetchInterval: 60_000 });
}

export function useVendas(p: api.Periodo) {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'vendas', p], queryFn: () => api.listVendas(p), enabled: !!emp });
}

export function useVenda(id: string) {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'venda', id], queryFn: () => api.getVenda(id), enabled: !!emp && !!id, staleTime: 5 * 60_000 });
}

export function useProdutos(busca: string, filtro: api.FiltroProduto) {
  const emp = useEmp();
  return useInfiniteQuery({
    queryKey: [emp, 'produtos', busca, filtro],
    queryFn: ({ pageParam }) => api.listProdutos(busca, filtro, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length < api.PRODUTOS_PAGE ? undefined : all.length * api.PRODUTOS_PAGE),
    enabled: !!emp,
    placeholderData: (prev) => prev,
  });
}

export function useProduto(id: string) {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'produto', id], queryFn: () => api.getProduto(id), enabled: !!emp && !!id });
}

export function useProdutoVendas(id: string) {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'produto-vendas', id], queryFn: () => api.produtoVendasRecentes(id), enabled: !!emp && !!id, staleTime: 5 * 60_000 });
}

export function useSalvarProduto(id: string) {
  const qc = useQueryClient();
  const emp = useEmp();
  return useMutation({
    mutationFn: (v: { patch: api.ProdutoPatch; estoque: number | null }) => api.salvarProduto(id, v.patch, v.estoque),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [emp, 'produto', id] });
      qc.invalidateQueries({ queryKey: [emp, 'produtos'] });
    },
  });
}

export function useContas(tipo: 'pagar' | 'receber', situacao: api.SituacaoConta) {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'contas', tipo, situacao], queryFn: () => api.listContas(tipo, situacao), enabled: !!emp });
}

export function useConta(tipo: 'pagar' | 'receber', id: string) {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'conta', tipo, id], queryFn: () => api.getConta(tipo, id), enabled: !!emp && !!id });
}

export function useCaixaAberto() {
  const emp = useEmp();
  return useQuery({ queryKey: [emp, 'caixa'], queryFn: api.getCaixaAberto, enabled: !!emp });
}

export function useBaixarConta(tipo: 'pagar' | 'receber', id: string) {
  const qc = useQueryClient();
  const emp = useEmp();
  return useMutation({
    mutationFn: (v: { forma: string; noCaixa: boolean }) =>
      tipo === 'pagar' ? api.pagarConta(id, v.forma, v.noCaixa) : api.receberConta(id, v.forma),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [emp, 'contas'] });
      qc.invalidateQueries({ queryKey: [emp, 'conta', tipo, id] });
      qc.invalidateQueries({ queryKey: [emp, 'dashboard'] });
    },
  });
}
