import { StyleSheet, View } from 'react-native';
import { formaLabel, moneyShort, parseDia } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';
import { Text } from './ui';

/** Barras dos últimos dias; o último (hoje) em destaque. */
export function BarrasDias({ serie }: { serie: { dia: string; total: number }[] }) {
  const { colors } = useTheme();
  const max = Math.max(1, ...serie.map((s) => s.total));
  return (
    <View style={styles.bars}>
      {serie.map((s, i) => {
        const hoje = i === serie.length - 1;
        const h = Math.max(4, (s.total / max) * 96);
        const label = parseDia(s.dia).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').slice(0, 3);
        return (
          <View key={s.dia} style={styles.barCol}>
            <Text variant="caption" tone={hoje ? 'primary' : 'tertiary'} style={{ fontSize: 9, letterSpacing: 0 }} numberOfLines={1}>
              {s.total > 0 ? moneyShort(s.total).replace('R$ ', '') : ''}
            </Text>
            <View style={{ height: h, width: '100%', borderRadius: 6, backgroundColor: hoje ? colors.accent : colors.bgTertiary }} />
            <Text variant="caption" tone={hoje ? 'primary' : 'tertiary'} style={{ letterSpacing: 0, textTransform: 'capitalize' }}>
              {hoje ? 'Hoje' : label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const TONS = ['#1D4ED8', '#16A34A', '#F59E0B', '#8B5CF6', '#EC4899', '#0EA5E9', '#64748B'];

/** Barra única empilhada + legenda com valores. */
export function FormasPagamento({ formas }: { formas: { forma: string; valor: number }[] }) {
  const { colors } = useTheme();
  const total = formas.reduce((s, f) => s + f.valor, 0) || 1;
  return (
    <View style={{ gap: space.md }}>
      <View style={[styles.stack, { backgroundColor: colors.bgTertiary }]}>
        {formas.map((f, i) => (
          <View key={f.forma} style={{ flex: f.valor / total, backgroundColor: TONS[i % TONS.length] }} />
        ))}
      </View>
      {formas.map((f, i) => (
        <View key={f.forma} style={styles.legend}>
          <View style={[styles.dot, { backgroundColor: TONS[i % TONS.length] }]} />
          <Text style={{ flex: 1 }}>{formaLabel(f.forma)}</Text>
          <Text tone="secondary" variant="footnote" style={{ fontVariant: ['tabular-nums'] }}>
            {Math.round((f.valor / total) * 100)}%
          </Text>
          <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'], minWidth: 96, textAlign: 'right' }}>
            {moneyShort(f.valor)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 140 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  stack: { flexDirection: 'row', height: 10, borderRadius: radius.pill, overflow: 'hidden', gap: 2 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
