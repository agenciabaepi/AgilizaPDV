import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { BarrasDias, FormasPagamento } from '@/components/charts';
import { VendaRow } from '@/components/rows';
import { LargeHeader, TabScroll } from '@/components/Screen';
import { Amount, Card, ErrorState, PressableScale, SectionTitle, Separator, Skeleton, Text } from '@/components/ui';
import { useDashboard, useEmpresa } from '@/hooks/data';
import { hora, money, qty, saudacao } from '@/lib/format';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/theme';

function Variacao({ atual, anterior }: { atual: number; anterior: number }) {
  const { colors } = useTheme();
  if (anterior <= 0) return null;
  const pct = ((atual - anterior) / anterior) * 100;
  const up = pct >= 0;
  return (
    <View style={[styles.delta, { backgroundColor: up ? 'rgba(30,142,90,0.12)' : 'rgba(217,48,37,0.10)' }]}>
      <Ionicons name={up ? 'arrow-up' : 'arrow-down'} size={12} color={up ? colors.success : colors.danger} />
      <Text variant="caption" style={{ color: up ? colors.success : colors.danger, letterSpacing: 0 }}>
        {Math.abs(pct).toFixed(0)}% vs ontem
      </Text>
    </View>
  );
}

export default function Dashboard() {
  const { colors } = useTheme();
  const nome = useSession((s) => s.sessao?.usuario.nome.split(' ')[0] ?? '');
  const empresa = useEmpresa();
  const { data, isLoading, error, refetch, isRefetching } = useDashboard();

  const caixa = data?.caixa;
  const caixaPill = data ? (
    <View style={[styles.pill, { backgroundColor: colors.bgSecondary }]}>
      <View style={[styles.dot, { backgroundColor: caixa ? colors.success : colors.textTertiary }]} />
      <Text variant="footnote" style={{ fontWeight: '500' }}>
        {caixa ? `Caixa aberto · ${hora(caixa.aberto_em)}` : 'Caixa fechado'}
      </Text>
    </View>
  ) : null;

  return (
    <TabScroll refreshing={isRefetching} onRefresh={refetch}>
      <LargeHeader title={empresa.data?.nome ?? 'Início'} subtitle={`${saudacao()}${nome ? `, ${nome}` : ''}`} />
      {caixaPill}

      {error && !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading || !data ? (
        <View style={{ gap: space.lg, marginTop: space.lg }}>
          <Skeleton style={{ height: 140, borderRadius: radius.lg }} />
          <Skeleton style={{ height: 180, borderRadius: radius.lg }} />
          <Skeleton style={{ height: 90, borderRadius: radius.lg }} />
        </View>
      ) : (
        <>
          {/* Hoje */}
          <Card style={{ marginTop: space.lg, gap: space.sm }}>
            <Text variant="footnote" tone="secondary" style={{ fontWeight: '500' }}>
              Vendas de hoje
            </Text>
            <Amount value={money(data.hoje.receita)} size={36} />
            <View style={styles.rowWrap}>
              <Text variant="footnote" tone="secondary">
                {data.hoje.vendas} {data.hoje.vendas === 1 ? 'venda' : 'vendas'} · ticket {money(data.hoje.ticket)}
              </Text>
              <Variacao atual={data.hoje.receita} anterior={data.ontem.receita} />
            </View>
          </Card>

          <View style={styles.grid}>
            <Card style={styles.kpi}>
              <Text variant="footnote" tone="secondary">
                No mês
              </Text>
              <Amount value={money(data.mes.receita)} size={20} />
              <Text variant="footnote" tone="tertiary">
                {data.mes.vendas} vendas
              </Text>
            </Card>
            <Card style={styles.kpi}>
              <Text variant="footnote" tone="secondary">
                Ontem
              </Text>
              <Amount value={money(data.ontem.receita)} size={20} />
              <Text variant="footnote" tone="tertiary">
                {data.ontem.vendas} vendas
              </Text>
            </Card>
          </View>

          {/* 7 dias */}
          <SectionTitle title="Últimos 7 dias" />
          <Card>
            <BarrasDias serie={data.serie} />
          </Card>

          {/* Financeiro */}
          {(data.contas.qtdPagar > 0 || data.contas.qtdReceber > 0) && (
            <>
              <SectionTitle title="Atenção" />
              <Card style={{ paddingVertical: space.xs }}>
                {data.contas.pagarVencidas > 0 && (
                  <AlertaRow
                    icon="alert-circle"
                    color={colors.danger}
                    titulo="Contas a pagar vencidas"
                    valor={data.contas.pagarVencidas}
                    onPress={() => router.navigate({ pathname: '/financeiro', params: { tipo: 'pagar' } })}
                  />
                )}
                {data.contas.pagarHoje > 0 && (
                  <AlertaRow
                    icon="time"
                    color={colors.warning}
                    titulo="A pagar hoje"
                    valor={data.contas.pagarHoje}
                    onPress={() => router.navigate({ pathname: '/financeiro', params: { tipo: 'pagar' } })}
                  />
                )}
                {data.contas.receberVencidas > 0 && (
                  <AlertaRow
                    icon="arrow-down-circle"
                    color={colors.accent}
                    titulo="A receber em atraso"
                    valor={data.contas.receberVencidas}
                    onPress={() => router.navigate({ pathname: '/financeiro', params: { tipo: 'receber' } })}
                  />
                )}
              </Card>
            </>
          )}

          {/* Formas */}
          {data.formas.length > 0 && (
            <>
              <SectionTitle title="Pagamentos de hoje" />
              <Card>
                <FormasPagamento formas={data.formas} />
              </Card>
            </>
          )}

          {/* Top produtos */}
          {data.top.length > 0 && (
            <>
              <SectionTitle title="Mais vendidos hoje" />
              <Card style={{ paddingVertical: space.xs }}>
                {data.top.map((p, i) => (
                  <View key={`${p.nome}-${i}`}>
                    {i > 0 && <Separator />}
                    <View style={styles.topRow}>
                      <Text variant="footnote" tone="tertiary" style={{ width: 18 }}>
                        {i + 1}
                      </Text>
                      <Text style={{ flex: 1 }} numberOfLines={1}>
                        {p.nome}
                      </Text>
                      <Text variant="footnote" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                        {qty(p.quantidade)} un
                      </Text>
                      <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'], minWidth: 84, textAlign: 'right' }}>
                        {money(p.total)}
                      </Text>
                    </View>
                  </View>
                ))}
              </Card>
            </>
          )}

          {/* Últimas vendas */}
          <SectionTitle
            title="Últimas vendas"
            right={
              <PressableScale onPress={() => router.navigate('/vendas')} hitSlop={8}>
                <Text variant="footnote" tone="accent" style={{ fontWeight: '600' }}>
                  Ver todas
                </Text>
              </PressableScale>
            }
          />
          {data.ultimas.length === 0 ? (
            <Text tone="secondary">Nenhuma venda hoje ainda.</Text>
          ) : (
            data.ultimas.map((v, i) => (
              <View key={v.id}>
                {i > 0 && <Separator inset={50} />}
                <VendaRow v={v} />
              </View>
            ))
          )}
        </>
      )}
    </TabScroll>
  );
}

function AlertaRow({
  icon,
  color,
  titulo,
  valor,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  titulo: string;
  valor: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale onPress={onPress} scaleTo={0.985} style={styles.alerta}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={{ flex: 1 }}>{titulo}</Text>
      <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
        {money(valor)}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    height: 28,
    borderRadius: radius.pill,
    marginTop: -space.sm,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  rowWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm },
  delta: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  grid: { flexDirection: 'row', gap: space.md, marginTop: space.md },
  kpi: { flex: 1, gap: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md },
  alerta: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
});
