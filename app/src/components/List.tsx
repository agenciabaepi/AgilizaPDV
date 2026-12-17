import type { ReactElement } from 'react';
import { FlatList, type FlatListProps, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, useTheme } from '@/theme';
import { TAB_BAR_HEIGHT } from './TabBar';
import { Separator } from './ui';

/** FlatList das abas: margens, puxar para atualizar e espaço para a barra de abas. */
export function TabList<T>({
  refreshing,
  onRefresh,
  header,
  separatorInset = 0,
  ...rest
}: Omit<FlatListProps<T>, 'ListHeaderComponent'> & {
  refreshing?: boolean;
  onRefresh?: () => void;
  header: ReactElement;
  separatorInset?: number;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{
        paddingTop: insets.top + space.sm,
        paddingBottom: insets.bottom + TAB_BAR_HEIGHT + space.xxl,
        paddingHorizontal: space.lg,
      }}
      ListHeaderComponent={header}
      ItemSeparatorComponent={() => <Separator inset={separatorInset} />}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.textSecondary} /> : undefined}
      initialNumToRender={14}
      windowSize={9}
      {...rest}
    />
  );
}
