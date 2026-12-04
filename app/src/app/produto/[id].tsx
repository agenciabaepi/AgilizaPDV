import * as Haptics from 'expo-haptics';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge, Button, Card, ErrorState, Field, Separator, Skeleton, Text } from '@/components/ui';
import { useProduto, useProdutoVendas, useSalvarProduto } from '@/hooks/data';
import { estoqueBaixo, type Produto } from '@/lib/api';
import { money, parseDecimal, qty, toInput } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';

const qtyInput = (n: number) => String(Number(n.toFixed(3))).replace('.', ',');

export default function ProdutoEditar() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { data: p, isLoading, error, refetch } = useProduto(id);

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (isLoading || !p) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: space.lg, gap: space.lg }}>
        <Stack.Screen options={{ title: 'Produto' }} />
        <Skeleton style={{ height: 80, borderRadius: radius.lg }} />
        <Skeleton style={{ height: 300, borderRadius: radius.lg }} />
      </View>
    );
  }
  // A chave recria o formulário quando o produto muda no servidor.
  return <Formulario key={`${p.id}-${p.preco}-${p.custo}-${p.estoque_atual}-${p.nome}-${p.ativo}`} p={p} />;
}

function Formulario({ p }: { p: Produto }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const vendas = useProdutoVendas(p.id);
  const salvar = useSalvarProduto(p.id);

  const [nome, setNome] = useState(p.nome);
  const [preco, setPreco] = useState(toInput(p.preco));
  const [custo, setCusto] = useState(toInput(p.custo));
  const [barras, setBarras] = useState(p.codigo_barras ?? '');
  const [estoque, setEstoque] = useState(qtyInput(p.estoque_atual));
  const [minimo, setMinimo] = useState(qtyInput(p.estoque_minimo));
  const [ativo, setAtivo] = useState(p.ativo);

  const precoN = parseDecimal(preco);
  const custoN = parseDecimal(custo) ?? 0;
  const estoqueN = parseDecimal(estoque);
  const minimoN = parseDecimal(minimo) ?? 0;
  const margem = precoN && precoN > 0 && custoN > 0 ? ((precoN - custoN) / precoN) * 100 : null;

  const alterado = useMemo(() => {
    return (
      nome.trim() !== p.nome ||
      precoN !== p.preco ||
      custoN !== p.custo ||
      (barras.trim() || null) !== (p.codigo_barras ?? null) ||
      (p.controla_estoque && estoqueN !== p.estoque_atual) ||
      minimoN !== p.estoque_minimo ||
      ativo !== p.ativo
    );
  }, [p, nome, precoN, custoN, barras, estoqueN, minimoN, ativo]);

  async function onSalvar() {
    if (!nome.trim()) return Alert.alert('Informe o nome do produto.');
    if (precoN == null || precoN < 0) return Alert.alert('Preço inválido.');
    if (p.controla_estoque && estoqueN == null) return Alert.alert('Estoque inválido.');
    const mudaEstoque = p.controla_estoque && estoqueN != null && estoqueN !== p.estoque_atual;
    const executar = () =>
      salvar.mutate(
        {
          patch: { nome, preco: precoN, custo: custoN, codigo_barras: barras, estoque_minimo: minimoN, ativo },
          estoque: mudaEstoque ? estoqueN : null,
        },
        {
          onSuccess: () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            router.back();
          },
          onError: (e) => Alert.alert('Não foi possível salvar', e instanceof Error ? e.message : String(e)),
        }
      );
    if (mudaEstoque) {
      const delta = (estoqueN ?? 0) - p.estoque_atual;
      Alert.alert(
        'Ajustar estoque?',
        `O saldo vai de ${qty(p.estoque_atual)} para ${qty(estoqueN)} (${delta > 0 ? '+' : ''}${qty(delta)}). Fica registrado como ajuste no histórico.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Ajustar e salvar', onPress: executar },
        ]
      );
    } else executar();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: p.codigo != null ? `Produto #${p.codigo}` : 'Produto' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">
        <>
            <View style={{ gap: space.sm, marginBottom: space.xl }}>
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {!p.ativo && <Badge label="Inativo" />}
                {estoqueBaixo(p) && <Badge label="Estoque baixo" tone="danger" />}
              </View>
              <Text variant="title">{p.nome}</Text>
              {vendas.data && (
                <Text variant="footnote" tone="secondary">
                  Últimos 30 dias: {qty(vendas.data.quantidade)} {p.unidade.toLowerCase()} vendidos · {money(vendas.data.total)}
                </Text>
              )}
            </View>

            <View style={{ gap: space.lg }}>
              <Field label="Nome" value={nome} onChangeText={setNome} />
              <View style={styles.cols}>
                <View style={{ flex: 1 }}>
                  <Field label="Preço de venda" prefix="R$" value={preco} onChangeText={setPreco} keyboardType="decimal-pad" selectTextOnFocus />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Custo" prefix="R$" value={custo} onChangeText={setCusto} keyboardType="decimal-pad" selectTextOnFocus />
                </View>
              </View>
              {margem != null && (
                <Text variant="footnote" tone={margem < 0 ? 'danger' : 'secondary'} style={{ marginTop: -space.sm }}>
                  Margem de {margem.toFixed(1).replace('.', ',')}% · lucro de {money((precoN ?? 0) - custoN)} por {p.unidade.toLowerCase()}
                </Text>
              )}
              <Field label="Código de barras" value={barras} onChangeText={setBarras} keyboardType="number-pad" placeholder="Sem código" />

              {p.controla_estoque ? (
                <View style={styles.cols}>
                  <View style={{ flex: 1 }}>
                    <Field label={`Estoque (${p.unidade.toLowerCase()})`} value={estoque} onChangeText={setEstoque} keyboardType="decimal-pad" selectTextOnFocus />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label="Estoque mínimo" value={minimo} onChangeText={setMinimo} keyboardType="decimal-pad" selectTextOnFocus />
                  </View>
                </View>
              ) : (
                <Text variant="footnote" tone="tertiary">
                  Este produto não controla estoque (altere no painel).
                </Text>
              )}

              <Card style={{ paddingVertical: space.sm }}>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text>Produto ativo</Text>
                    <Text variant="footnote" tone="secondary">
                      Inativos não aparecem no PDV.
                    </Text>
                  </View>
                  <Switch value={ativo} onValueChange={setAtivo} trackColor={{ true: colors.accent }} />
                </View>
                {(p.sku || p.codigo != null) && (
                  <>
                    <Separator />
                    <View style={styles.switchRow}>
                      <Text tone="secondary">{p.sku ? 'SKU' : 'Código interno'}</Text>
                      <Text>{p.sku ?? String(p.codigo)}</Text>
                    </View>
                  </>
                )}
              </Card>
            </View>
        </>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md, borderTopColor: colors.separator, backgroundColor: colors.bg }]}>
          <Button title="Salvar alterações" variant="accent" disabled={!alterado} loading={salvar.isPending} onPress={onSalvar} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  cols: { flexDirection: 'row', gap: space.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});
