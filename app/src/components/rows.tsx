import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import type { Conta, Produto, VendaResumo } from '@/lib/api';
import { estoqueBaixo } from '@/lib/api';
import { diaCurto, diasAte, hora, money, qty } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';
import { Badge, PressableScale, Text } from './ui';

export function VendaRow({ v, comData }: { v: VendaResumo; comData?: boolean }) {
  const { colors } = useTheme();
  const cancelada = v.status === 'CANCELADA';
  const quando = comData
    ? `${new Date(v.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')} · ${hora(v.created_at)}`
    : hora(v.created_at);
  return (
    <PressableScale scaleTo={0.985} onPress={() => router.push(`/venda/${v.id}`)} style={styles.row}>
      <View style={[styles.icon, { backgroundColor: colors.bgSecondary }]}>
        <Ionicons name={v.venda_online ? 'globe-outline' : 'storefront-outline'} size={18} color={colors.textSecondary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {v.cliente_nome ?? `Venda #${v.numero}`}
        </Text>
        <Text variant="footnote" tone="secondary" numberOfLines={1}>
          {v.cliente_nome ? `#${v.numero} · ` : ''}
          {quando}
          {v.venda_online ? ' · Loja online' : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text
          variant="bodyStrong"
          tone={cancelada ? 'tertiary' : 'primary'}
          style={{ fontVariant: ['tabular-nums'], textDecorationLine: cancelada ? 'line-through' : 'none' }}
        >
          {money(v.total)}
        </Text>
        {cancelada && <Badge label="Cancelada" tone="danger" />}
      </View>
    </PressableScale>
  );
}

export function ProdutoRow({ p }: { p: Produto }) {
  const { colors } = useTheme();
  const baixo = estoqueBaixo(p);
  return (
    <PressableScale scaleTo={0.985} onPress={() => router.push(`/produto/${p.id}`)} style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2} tone={p.ativo ? 'primary' : 'tertiary'}>
          {p.nome}
        </Text>
        <Text variant="footnote" tone="secondary" numberOfLines={1}>
          {[p.codigo != null ? `#${p.codigo}` : null, p.codigo_barras || p.sku].filter(Boolean).join(' · ') || 'Sem código'}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
          {money(p.preco)}
        </Text>
        {p.controla_estoque ? (
          <Text variant="footnote" style={{ color: baixo ? colors.danger : colors.textSecondary, fontVariant: ['tabular-nums'] }}>
            {qty(p.estoque_atual)} {p.unidade.toLowerCase()}
          </Text>
        ) : (
          <Text variant="footnote" tone="tertiary">
            sem estoque
          </Text>
        )}
      </View>
    </PressableScale>
  );
}

export function vencimentoLabel(c: Conta): { texto: string; tone: 'danger' | 'warning' | 'secondary' } {
  const d = diasAte(c.vencimento);
  if (d < 0) return { texto: `Venceu há ${-d} ${d === -1 ? 'dia' : 'dias'}`, tone: 'danger' };
  if (d === 0) return { texto: 'Vence hoje', tone: 'warning' };
  if (d === 1) return { texto: 'Vence amanhã', tone: 'secondary' };
  return { texto: `Vence ${diaCurto(c.vencimento)}`, tone: 'secondary' };
}

export function ContaRow({ c }: { c: Conta }) {
  const { colors } = useTheme();
  const aberta = c.status === 'PENDENTE';
  const venc = vencimentoLabel(c);
  const sub = aberta
    ? venc.texto
    : `${c.tipo === 'pagar' ? 'Paga' : 'Recebida'} ${c.pago_em ? new Date(c.pago_em).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '') : ''}`;
  const subColor = aberta ? (venc.tone === 'danger' ? colors.danger : venc.tone === 'warning' ? colors.warning : colors.textSecondary) : colors.success;
  return (
    <PressableScale scaleTo={0.985} onPress={() => router.push(`/conta/${c.tipo}/${c.id}`)} style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {c.descricao}
        </Text>
        <Text variant="footnote" numberOfLines={1} style={{ color: subColor }}>
          {sub}
          {c.detalhe ? <Text variant="footnote" tone="tertiary">{`  ·  ${c.detalhe}`}</Text> : null}
        </Text>
      </View>
      <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
        {money(c.valor)}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: 60 },
  icon: { width: 38, height: 38, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
