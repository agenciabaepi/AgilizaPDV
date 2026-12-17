import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Field, Text, type TextInputRef } from '@/components/ui';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/theme';

export default function Login() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const entrar = useSession((s) => s.entrar);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const senhaRef = useRef<TextInputRef>(null);

  async function onSubmit() {
    if (!email.trim() || !senha) {
      setErro('Informe e-mail e senha.');
      return;
    }
    setErro(null);
    setLoading(true);
    try {
      await entrar(email, senha);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setErro(e instanceof Error ? e.message : 'Não foi possível entrar.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + 72, paddingBottom: insets.bottom + space.xxl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.mark, { backgroundColor: colors.accent }]}>
          <Text style={{ color: colors.onAccent, fontSize: 30, fontWeight: '800', letterSpacing: -1 }}>a</Text>
        </View>
        <View style={{ gap: 6, marginBottom: space.xxl }}>
          <Text variant="largeTitle">Agiliza PDV</Text>
          <Text tone="secondary">Entre com o mesmo acesso do painel.</Text>
        </View>

        <View style={{ gap: space.lg }}>
          <Field
            label="E-mail ou login"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="username"
            autoComplete="username"
            returnKeyType="next"
            onSubmitEditing={() => senhaRef.current?.focus()}
            placeholder="voce@empresa.com"
          />
          <Field
            ref={senhaRef}
            label="Senha"
            value={senha}
            onChangeText={setSenha}
            secureTextEntry
            textContentType="password"
            autoComplete="password"
            returnKeyType="go"
            onSubmitEditing={onSubmit}
            placeholder="••••••••"
          />
          {erro && (
            <Text tone="danger" variant="footnote">
              {erro}
            </Text>
          )}
          <Button title="Entrar" variant="accent" onPress={onSubmit} loading={loading} style={{ marginTop: space.sm }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: space.xl, flexGrow: 1 },
  mark: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xl,
  },
});
