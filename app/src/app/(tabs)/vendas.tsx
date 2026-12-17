import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { TabList } from '@/components/List';
import { VendaRow } from '@/components/rows';
import { LargeHeader } from '@/components/Screen';
import { Amount, Card, Chip, EmptyState, ErrorState, SearchBar, Skeleton, Text } from '@/components/ui';
import { useVendas } from '@/hooks/data';
import type { Periodo } from '@/lib/api';
import { money } from '@/lib/format';
import { radius, space } from '@/theme';

const PERIODOS: { value: Periodo; label: string }[] = [
  { value: 'hoje', label: 'Hoje' },
  { value: 'ontem', label: 'Ontem' },
  { value: '7d', label: '7 dias' },
  { value: 'mes', label: 'Este mês' },
];

export default function Vendas() {
  const [periodo, setPeriodo] = useState<Periodo>('hoje');
  const [busca, setBusca] = useState('');
  const { data, isLoading, error, refetch, isRefetching } = useVendas(periodo);

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!data) return [];
    if (!t) return data.vendas;
    return data.vendas.filter((v) => String(v.numero).includes(t) || (v.cliente_nome ?? '').toLowerCase().includes(t));
  }, [data, busca]);

  const header = (
    <View>
      <LargeHeader title="Vendas" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} style={{ marginHorizontal: -space.lg }}>
        <View style={{ width: space.lg - space.sm }} />
        {PERIODOS.map((p) => (
          <Chip key={p.value} label={p.label} selected={periodo === p.value} onPress={() => setPeriodo(p.value)} />
        ))}
        <View style={{ width: space.lg - space.sm }} />
      </ScrollView>

      {data ? (
        <Card style={{ marginTop: space.lg, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View style={{ gap: 4, flex: 1 }}>
            <Text variant="footnote" tone="secondary">
              Total concluído
            </Text>
            <Amount value={money(data.total)} size={28} />
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text variant="headline">{data.quantidade}</Text>
            <Text variant="footnote" tone="secondary">
              {data.quantidade === 1 ? 'venda' : 'vendas'}
            </Text>
          </View>
        </Card>
      ) : (
        <Skeleton style={{ height: 92, borderRadius: radius.lg, marginTop: space.lg }} />
      )}

      <View style={{ marginTop: space.lg, marginBottom: space.xs }}>
        <SearchBar value={busca} onChangeText={setBusca} placeholder="Nº da venda ou cliente" />
      </View>
    </View>
  );

  return (
    <TabList
      header={header}
      data={lista}
      keyExtractor={(v) => v.id}
      renderItem={({ item }) => <VendaRow v={item} comData={periodo !== 'hoje' && periodo !== 'ontem'} />}
      separatorInset={50}
      refreshing={isRefetching}
      onRefresh={refetch}
      ListEmptyComponent={
        error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : isLoading ? undefined : (
          <EmptyState icon="receipt-outline" title="Nenhuma venda" message={busca ? 'Nada encontrado com essa busca.' : 'Não há vendas neste período.'} />
        )
      }
    />
  );
}
