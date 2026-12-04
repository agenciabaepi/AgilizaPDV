import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import { Alert, StyleSheet, View } from 'react-native';
import { LargeHeader, TabScroll } from '@/components/Screen';
import { Card, PressableScale, Separator, Text } from '@/components/ui';
import { useEmpresa } from '@/hooks/data';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/theme';

const PAPEIS: Record<string, string> = { admin: 'Administrador', gerente: 'Gerente', caixa: 'Caixa', vendedor: 'Vendedor' };

export default function ContaTab() {
  const { colors } = useTheme();
  const usuario = useSession((s) => s.sessao?.usuario);
  const sair = useSession((s) => s.sair);
  const empresa = useEmpresa();

  const iniciais = (usuario?.nome ?? '?')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <TabScroll>
      <LargeHeader title="Conta" />
      <View style={styles.perfil}>
        <View style={[styles.avatar, { backgroundColor: colors.accentSoft }]}>
          <Text variant="title" tone="accent">
            {iniciais}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{usuario?.nome}</Text>
          <Text variant="footnote" tone="secondary">
            {usuario?.email ?? usuario?.login}
          </Text>
        </View>
      </View>

      <Card style={{ paddingVertical: space.xs, marginTop: space.xl }}>
        <Linha label="Empresa" valor={empresa.data?.nome ?? '—'} />
        <Separator />
        <Linha label="Perfil" valor={PAPEIS[usuario?.role ?? ''] ?? usuario?.role ?? '—'} />
      </Card>

      <Card style={{ paddingVertical: space.xs, marginTop: space.lg }}>
        <PressableScale
          scaleTo={0.985}
          style={styles.linha}
          onPress={() =>
            Alert.alert('Sair da conta?', 'Você vai precisar entrar de novo.', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Sair', style: 'destructive', onPress: () => void sair() },
            ])
          }
        >
          <Ionicons name="log-out-outline" size={20} color={colors.danger} />
          <Text tone="danger" style={{ flex: 1 }}>
            Sair
          </Text>
        </PressableScale>
      </Card>

      <Text variant="footnote" tone="tertiary" style={{ textAlign: 'center', marginTop: space.xxl }}>
        Agiliza PDV · versão {Constants.expoConfig?.version ?? '1.0.0'}
      </Text>
    </TabScroll>
  );
}

function Linha({ label, valor }: { label: string; valor: string }) {
  return (
    <View style={styles.linha}>
      <Text tone="secondary" style={{ flex: 1 }}>
        {label}
      </Text>
      <Text>{valor}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  perfil: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  avatar: { width: 60, height: 60, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
});
