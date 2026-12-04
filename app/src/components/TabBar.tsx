import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Platform, StyleSheet, View } from 'react-native';
import { podeVer, useSession } from '@/lib/session';
import { useTheme } from '@/theme';
import { type IconName, PressableScale, Text } from './ui';

const TABS: Record<string, { label: string; icon: [IconName, IconName]; modulo?: Parameters<typeof podeVer>[0] }> = {
  index: { label: 'Início', icon: ['grid-outline', 'grid'], modulo: 'dashboard' },
  vendas: { label: 'Vendas', icon: ['receipt-outline', 'receipt'], modulo: 'vendas' },
  produtos: { label: 'Produtos', icon: ['cube-outline', 'cube'], modulo: 'produtos' },
  financeiro: { label: 'Financeiro', icon: ['wallet-outline', 'wallet'] },
  conta: { label: 'Conta', icon: ['person-circle-outline', 'person-circle'] },
};

export const TAB_BAR_HEIGHT = 56;

export function podeVerAba(name: string) {
  if (name === 'financeiro') return podeVer('contas_pagar') || podeVer('contas_receber');
  const m = TABS[name]?.modulo;
  return m ? podeVer(m) : true;
}

export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors, dark } = useTheme();
  useSession((s) => s.sessao?.usuario.id); // redesenha ao trocar de usuário

  const content = (
    <View style={[styles.row, { paddingBottom: insets.bottom, height: TAB_BAR_HEIGHT + insets.bottom }]}>
      {state.routes.map((route, i) => {
        const tab = TABS[route.name];
        if (!tab || !podeVerAba(route.name)) return null;
        const focused = state.index === i;
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            Haptics.selectionAsync();
            navigateToTab(route.key);
          }
        };
        const color = focused ? colors.text : colors.textTertiary;
        return (
          <PressableScale
            key={route.key}
            onPress={onPress}
            scaleTo={0.9}
            style={styles.item}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: focused }}
          >
            <Ionicons name={focused ? tab.icon[1] : tab.icon[0]} size={24} color={color} />
            <Text variant="caption" style={{ color, fontSize: 10, letterSpacing: 0, fontWeight: focused ? '600' : '500' }}>
              {tab.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );

  return (
    <View style={[styles.container, { borderTopColor: colors.separator }]}>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={80} tint={dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}>
          {content}
        </BlurView>
      ) : (
        <View style={{ backgroundColor: colors.bg }}>{content}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingTop: 8 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, height: 40 },
});
