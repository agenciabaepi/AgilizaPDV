import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { vencimentoLabel } from '@/components/rows';
import { Amount, Badge, Button, Card, Chip, ErrorState, SectionTitle, Separator, Skeleton, Text } from '@/components/ui';
import { useBaixarConta, useCaixaAberto, useConta } from '@/hooks/data';
import { formaLabel, hora, money, parseDia } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';

const FORMAS = ['DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'OUTROS'];

export default function ContaDetalhe() {
  const { tipo, id } = useLocalSearchParams<{ tipo: 'pagar' | 'receber'; id: string }>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { data: c, isLoading, error, refetch } = useConta(tipo, id);
  const caixa = useCaixaAberto();
  const baixar = useBaixarConta(tipo, id);
  const [forma, setFormaState] = useState('PIX');
  const [noCaixaManual, setNoCaixa] = useState<boolean | null>(null);
  // Dinheiro sai da gaveta: sugere lançar no caixa quando ele está aberto (a pessoa pode mudar).
  const noCaixa = !!caixa.data && (noCaixaManual ?? forma === 'DINHEIRO');
  const setForma = (f: string) => {
    setFormaState(f);
    setNoCaixa(null);
  };

  if (error) return <ErrorState error={error} onRetry={refetch} />;

  const pagar = tipo === 'pagar';
  const aberta = c?.status === 'PENDENTE';
  const semCaixaParaReceber = !pagar && caixa.isFetched && !caixa.data;

  function confirmar() {
    if (!c) return;
    Alert.alert(
      pagar ? 'Confirmar pagamento' : 'Confirmar recebimento',
      `${c.descricao}\n${money(c.valor)} em ${formaLabel(forma)}${pagar && noCaixa ? ', saindo do caixa aberto' : ''}.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: pagar ? 'Pagar' : 'Receber',
          onPress: () =>
            baixar.mutate(
              { forma, noCaixa },
              {
                onSuccess: () => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  router.back();
                },
                onError: (e) => Alert.alert('Não foi possível concluir', e instanceof Error ? e.message : String(e)),
              }
            ),
        },
      ]
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: pagar ? 'Conta a pagar' : 'Conta a receber' }} />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}>
        {isLoading || !c ? (
          <View style={{ gap: space.lg }}>
            <Skeleton style={{ height: 110, borderRadius: radius.lg }} />
            <Skeleton style={{ height: 160, borderRadius: radius.lg }} />
          </View>
        ) : (
          <>
            <View style={{ gap: space.sm }}>
              {aberta ? (
                (() => {
                  const v = vencimentoLabel(c);
                  return <Badge label={v.texto} tone={v.tone === 'secondary' ? 'neutral' : v.tone} />;
                })()
              ) : (
                <Badge label={c.status === 'CANCELADA' ? 'Cancelada' : pagar ? 'Paga' : 'Recebida'} tone={c.status === 'CANCELADA' ? 'neutral' : 'success'} />
              )}
              <Text variant="title">{c.descricao}</Text>
              <Amount value={money(c.valor)} size={36} />
            </View>

            <Card style={{ marginTop: space.xl, paddingVertical: space.xs }}>
              <Linha label="Vencimento" valor={parseDia(c.vencimento).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })} />
              {c.detalhe && (
                <>
                  <Separator />
                  <Linha label={pagar ? 'Categoria' : 'Origem'} valor={c.detalhe} />
                </>
              )}
              {!aberta && c.pago_em && (
                <>
                  <Separator />
                  <Linha
                    label={pagar ? 'Pago em' : 'Recebido em'}
                    valor={`${new Date(c.pago_em).toLocaleDateString('pt-BR')} · ${hora(c.pago_em)}`}
                  />
                  <Separator />
                  <Linha label="Forma" valor={formaLabel(c.forma)} />
                </>
              )}
              {c.observacao && (
                <>
                  <Separator />
                  <View style={{ paddingVertical: space.md, gap: 4 }}>
                    <Text tone="secondary">Observação</Text>
                    <Text>{c.observacao}</Text>
                  </View>
                </>
              )}
            </Card>

            {aberta && (
              <>
                <SectionTitle title={pagar ? 'Como foi pago?' : 'Como foi recebido?'} />
                <View style={styles.formas}>
                  {FORMAS.map((f) => (
                    <Chip key={f} label={formaLabel(f)} selected={forma === f} onPress={() => setForma(f)} />
                  ))}
                </View>

                {pagar && (
                  <Card style={{ marginTop: space.lg, paddingVertical: space.sm }}>
                    <View style={styles.switchRow}>
                      <View style={{ flex: 1 }}>
                        <Text>Sair do caixa aberto</Text>
                        <Text variant="footnote" tone="secondary">
                          {caixa.data ? 'Lança uma sangria no caixa do PDV.' : 'Nenhum caixa aberto agora.'}
                        </Text>
                      </View>
                      <Switch value={noCaixa} onValueChange={setNoCaixa} disabled={!caixa.data} trackColor={{ true: colors.accent }} />
                    </View>
                  </Card>
                )}

                {semCaixaParaReceber && (
                  <View style={[styles.aviso, { backgroundColor: colors.bgSecondary }]}>
                    <Ionicons name="information-circle-outline" size={18} color={colors.warning} />
                    <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
                      O recebimento entra no caixa aberto. Abra o caixa no PDV para poder receber.
                    </Text>
                  </View>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>

      {c && aberta && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md, borderTopColor: colors.separator }]}>
          <Button
            title={pagar ? `Pagar ${money(c.valor)}` : `Receber ${money(c.valor)}`}
            variant="accent"
            icon="checkmark"
            disabled={semCaixaParaReceber}
            loading={baixar.isPending}
            onPress={confirmar}
          />
        </View>
      )}
    </View>
  );
}

function Linha({ label, valor }: { label: string; valor: string }) {
  return (
    <View style={styles.linha}>
      <Text tone="secondary">{label}</Text>
      <Text style={{ flexShrink: 1, textAlign: 'right' }}>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  linha: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.md, gap: space.lg },
  formas: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  aviso: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md, marginTop: space.lg },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});
