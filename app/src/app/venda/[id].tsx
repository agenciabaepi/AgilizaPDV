import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Amount, Badge, Card, ErrorState, SectionTitle, Separator, Skeleton, Text } from '@/components/ui';
import { useVenda } from '@/hooks/data';
import { formaLabel, money, qty } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';

export default function VendaDetalhe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { data, isLoading, error, refetch } = useVenda(id);

  if (error) return <ErrorState error={error} onRetry={refetch} />;

  const v = data?.venda;
  const quando = v
    ? new Date(v.created_at).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl }}
    >
      <Stack.Screen options={{ title: v ? `Venda #${v.numero}` : 'Venda' }} />
      {isLoading || !data || !v ? (
        <View style={{ gap: space.lg }}>
          <Skeleton style={{ height: 120, borderRadius: radius.lg }} />
          <Skeleton style={{ height: 200, borderRadius: radius.lg }} />
        </View>
      ) : (
        <>
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Badge
                label={v.status === 'CONCLUIDA' ? 'Concluída' : v.status === 'CANCELADA' ? 'Cancelada' : v.status}
                tone={v.status === 'CONCLUIDA' ? 'success' : v.status === 'CANCELADA' ? 'danger' : 'neutral'}
              />
              {v.venda_online && <Badge label="Loja online" tone="accent" />}
            </View>
            <Amount value={money(v.total)} size={40} />
            <Text tone="secondary" style={{ textTransform: 'capitalize' }}>
              {quando}
            </Text>
          </View>

          <Card style={{ marginTop: space.xl, paddingVertical: space.xs }}>
            <Info label="Cliente" value={v.cliente_nome ?? 'Consumidor'} />
            <Separator />
            <Info label="Vendedor" value={data.vendedor ?? '—'} />
          </Card>

          <SectionTitle title={`Itens (${data.itens.length})`} />
          <Card style={{ paddingVertical: space.xs }}>
            {data.itens.map((i, idx) => (
              <View key={idx}>
                {idx > 0 && <Separator />}
                <View style={styles.item}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text numberOfLines={2}>{i.descricao}</Text>
                    <Text variant="footnote" tone="secondary">
                      {qty(i.quantidade)} × {money(i.preco_unitario)}
                      {i.desconto > 0 ? `  ·  −${money(i.desconto)}` : ''}
                    </Text>
                  </View>
                  <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                    {money(i.total)}
                  </Text>
                </View>
              </View>
            ))}
          </Card>

          <SectionTitle title="Pagamento" />
          <Card style={{ paddingVertical: space.xs }}>
            {data.pagamentos.map((p, idx) => (
              <View key={idx}>
                {idx > 0 && <Separator />}
                <Info label={formaLabel(p.forma)} value={money(p.valor)} />
              </View>
            ))}
            <Separator />
            <Info label="Subtotal" value={money(v.subtotal)} muted />
            {v.desconto_total > 0 && <Info label="Desconto" value={`−${money(v.desconto_total)}`} muted />}
            {v.cashback_usado > 0 && <Info label="Cashback usado" value={`−${money(v.cashback_usado)}`} muted />}
            {v.troco > 0 && <Info label="Troco" value={money(v.troco)} muted />}
          </Card>
        </>
      )}
    </ScrollView>
  );
}

function Info({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <View style={styles.info}>
      <Text tone={muted ? 'secondary' : 'primary'}>{label}</Text>
      <Text variant={muted ? 'body' : 'bodyStrong'} tone={muted ? 'secondary' : 'primary'} style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  info: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.md, gap: space.md },
});
