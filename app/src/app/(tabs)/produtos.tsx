import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { TabList } from '@/components/List';
import { ProdutoRow } from '@/components/rows';
import { LargeHeader } from '@/components/Screen';
import { Chip, EmptyState, ErrorState, IconButton, SearchBar, Skeleton } from '@/components/ui';
import { useProdutos } from '@/hooks/data';
import { useDebounced } from '@/hooks/useDebounced';
import type { FiltroProduto } from '@/lib/api';
import { space, useTheme } from '@/theme';

const FILTROS: { value: FiltroProduto; label: string }[] = [
  { value: 'todos', label: 'Ativos' },
  { value: 'baixo', label: 'Estoque baixo' },
  { value: 'inativos', label: 'Inativos' },
];

export default function Produtos() {
  const { colors } = useTheme();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroProduto>('todos');
  const termo = useDebounced(busca, 300);
  const q = useProdutos(termo, filtro);
  const lista = useMemo(() => q.data?.pages.flat() ?? [], [q.data]);

  const header = (
    <View>
      <LargeHeader
        title="Produtos"
        right={<IconButton name="barcode-outline" size={26} accessibilityLabel="Ler código de barras" onPress={() => router.push('/scanner')} />}
      />
      <SearchBar
        value={busca}
        onChangeText={setBusca}
        placeholder="Nome, código ou código de barras"
        right={q.isFetching && !q.isFetchingNextPage ? <ActivityIndicator size="small" color={colors.textTertiary} /> : undefined}
      />
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md, marginBottom: space.xs }}>
        {FILTROS.map((f) => (
          <Chip key={f.value} label={f.label} selected={filtro === f.value} onPress={() => setFiltro(f.value)} />
        ))}
      </View>
    </View>
  );

  return (
    <TabList
      header={header}
      data={lista}
      keyExtractor={(p) => p.id}
      renderItem={({ item }) => <ProdutoRow p={item} />}
      refreshing={q.isRefetching && !q.isFetchingNextPage}
      onRefresh={q.refetch}
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
      }}
      ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ marginTop: space.lg }} color={colors.textTertiary} /> : undefined}
      ListEmptyComponent={
        q.error ? (
          <ErrorState error={q.error} onRetry={q.refetch} />
        ) : q.isLoading ? (
          <View style={{ gap: space.md, marginTop: space.md }}>
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} style={{ height: 48 }} />
            ))}
          </View>
        ) : (
          <EmptyState
            icon="cube-outline"
            title={filtro === 'baixo' && !termo ? 'Estoque em dia' : 'Nenhum produto'}
            message={termo ? 'Nada encontrado com essa busca.' : filtro === 'baixo' ? 'Nenhum produto abaixo do mínimo.' : undefined}
          />
        )
      }
    />
  );
}
