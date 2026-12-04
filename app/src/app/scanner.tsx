import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, IconButton, Text } from '@/components/ui';
import { buscarPorCodigo } from '@/lib/api';
import { radius, space } from '@/theme';

export default function Scanner() {
  const insets = useSafeAreaInsets();
  const [perm, pedir] = useCameraPermissions();
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const travado = useRef(false);

  async function onCodigo(codigo: string) {
    if (travado.current) return;
    travado.current = true;
    setBuscando(true);
    setAviso(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const p = await buscarPorCodigo(codigo);
      if (p) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace(`/produto/${p.id}`);
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setAviso(`Nenhum produto com o código ${codigo}.`);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Falha ao buscar o produto.');
    } finally {
      setBuscando(false);
      // Pausa antes de aceitar outra leitura, para não repetir o mesmo código.
      setTimeout(() => (travado.current = false), 1500);
    }
  }

  return (
    <View style={styles.root}>
      {perm?.granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'] }}
          onBarcodeScanned={({ data }) => void onCodigo(data)}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.center, { padding: space.xxl, gap: space.lg }]}>
          <Ionicons name="camera-outline" size={40} color="#fff" />
          <Text style={{ color: '#fff', textAlign: 'center' }}>Permita o uso da câmera para ler o código de barras dos produtos.</Text>
          {perm && <Button title="Permitir câmera" variant="accent" onPress={pedir} />}
        </View>
      )}

      {perm?.granted && (
        <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
          <View style={styles.frame} />
          <Text style={styles.hint}>Aponte para o código de barras</Text>
        </View>
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.sm }]}>
        <IconButton name="close" color="#fff" size={28} accessibilityLabel="Fechar" onPress={() => router.back()} />
      </View>

      {(buscando || aviso) && (
        <View style={[styles.toast, { bottom: insets.bottom + space.xxl }]}>
          {buscando ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', textAlign: 'center' }}>{aviso}</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center' },
  frame: { width: 280, height: 160, borderRadius: radius.lg, borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)' },
  hint: { color: '#fff', marginTop: space.lg, fontWeight: '500' },
  top: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row' },
  toast: {
    position: 'absolute',
    left: space.xl,
    right: space.xl,
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: 'rgba(30,30,32,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.md,
  },
});
