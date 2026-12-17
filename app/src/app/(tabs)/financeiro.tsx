import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { TabList } from '@/components/List';
import { ContaRow } from '@/components/rows';
import { LargeHeader } from '@/components/Screen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Amount, Card, Chip, EmptyState, ErrorState, Skeleton, Text } from '@/components/ui';
import { useContas } from '@/hooks/data';
import type { Conta, SituacaoConta } from '@/lib/api';
import { diasAte, money } from '@/lib/format';
import { podeVer } from '@/lib/session';
import { radius, space, useTheme } from '@/theme';

type Tipo = 'pagar' | 'receber';
type Item = { k: 'h'; id: string; titulo: string; total: number; tone: 'danger' | 'warning' | 'secondary' } | { k: 'c'; id: string; c: Conta };

function agrupar(contas: Conta[]): Item[] {
  const grupos: { titulo: string; tone: 'danger' | 'warning' | 'secondary'; teste: (d: number) => boolean }[] = [
    { titulo: 'Vencidas', tone: 'danger', teste: (d) => d < 0 },
    { titulo: 'Hoje', tone: 'warning', teste: (d) => d === 0 },
    { titulo: 'Próximos 7 dias', tone: 'secondary', teste: (d) => d > 0 && d <= 7 },
    { titulo: 'Mais adiante', tone: 'secondary', teste: (d) => d > 7 },
  ];
  const out: Item[] = [];
  for (const g of grupos) {
    const lista = contas.filter((c) => g.teste(diasAte(c.vencimento)));
    if (!lista.length) continue;
    out.push({ k: 'h', id: `h-${g.titulo}`, titulo: g.titulo, tone: g.tone, total: lista.reduce((s, c) => s + c.valor, 0) });
    for (const c of lista) out.push({ k: 'c', id: c.id, c });
  }
  return out;
}

export default function Financeiro() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ tipo?: Tipo }>();
  const opcoes = useMemo(
    () =>
      [
        podeVer('contas_pagar') ? { value: 'pagar' as Tipo, label: 'A pagar' } : null,
        podeVer('contas_receber') ? { value: 'receber' as Tipo, label: 'A receber' } : null,
      ].filter((o): o is { value: Tipo; label: string } => !!o),
    []
  );
  const [tipo, setTipo] = useState<Tipo>(params.tipo ?? opcoes[0]?.value ?? 'pagar');
  const [situacao, setSituacao] = useState<SituacaoConta>('aberto');

  // Atalhos do Início abrem direto na lista certa.
  const [paramVisto, setParamVisto] = useState(params.tipo);
  if (params.tipo !== paramVisto) {
    setParamVisto(params.tipo);
    if (params.tipo) {
      setTipo(params.tipo);
      setSituacao('aberto');
    }
  }

  const { data, isLoading, error, refetch, isRefetching } = useContas(tipo, situacao);

  const itens: Item[] = useMemo(() => {
    if (!data) return [];
    return situacao === 'aberto' ? agrupar(data) : data.map((c) => ({ k: 'c' as const, id: c.id, c }));
  }, [data, situacao]);

  const totalAberto = data?.reduce((s, c) => s + c.valor, 0) ?? 0;
  const vencido = data?.filter((c) => diasAte(c.vencimento) < 0).reduce((s, c) => s + c.valor, 0) ?? 0;

  const header = (
    <View>
      <LargeHeader title="Financeiro" />
      {opcoes.length > 1 && <SegmentedControl options={opcoes} value={tipo} onChange={setTipo} />}
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
        <Chip label="Em aberto" selected={situacao === 'aberto'} onPress={() => setSituacao('aberto')} />
        <Chip label={tipo === 'pagar' ? 'Pagas' : 'Recebidas'} selected={situacao === 'quitadas'} onPress={() => setSituacao('quitadas')} />
      </View>
      {situacao === 'aberto' &&
        (data ? (
          <Card style={{ marginTop: space.lg, flexDirection: 'row', alignItems: 'flex-end', gap: space.lg }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="footnote" tone="secondary">
                {tipo === 'pagar' ? 'Total a pagar' : 'Total a receber'}
              </Text>
              <Amount value={money(totalAberto)} size={26} />
            </View>
            {vencido > 0 && (
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text variant="footnote" style={{ color: colors.danger }}>
                  Vencido
                </Text>
                <Text variant="headline" style={{ color: colors.danger, fontVariant: ['tabular-nums'] }}>
                  {money(vencido)}
                </Text>
              </View>
            )}
          </Card>
        ) : (
          <Skeleton style={{ height: 88, borderRadius: radius.lg, marginTop: space.lg }} />
        ))}
      <View style={{ height: space.sm }} />
    </View>
  );

  return (
    <TabList
      header={header}
      data={itens}
      keyExtractor={(i) => i.id}
      ItemSeparatorComponent={undefined}
      renderItem={({ item }) =>
        item.k === 'h' ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.lg, marginBottom: space.xs }}>
            <Text variant="footnote" tone={item.tone === 'secondary' ? 'secondary' : item.tone} style={{ fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 }}>
              {item.titulo}
            </Text>
            <Text variant="footnote" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
              {money(item.total)}
            </Text>
          </View>
        ) : (
          <View style={{ borderTopWidth: 0.5, borderTopColor: colors.separator }}>
            <ContaRow c={item.c} />
          </View>
        )
      }
      refreshing={isRefetching}
      onRefresh={refetch}
      ListEmptyComponent={
        error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : isLoading ? undefined : (
          <EmptyState
            icon={situacao === 'aberto' ? 'checkmark-done-outline' : 'document-text-outline'}
            title={situacao === 'aberto' ? 'Tudo em dia' : 'Nada por aqui'}
            message={situacao === 'aberto' ? `Nenhuma conta ${tipo === 'pagar' ? 'a pagar' : 'a receber'} em aberto.` : undefined}
          />
        )
      }
    />
  );
}
