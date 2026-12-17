import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { type ComponentProps, type ComponentRef, forwardRef, type ReactNode, useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text as RNText,
  TextInput,
  type TextInputProps,
  type TextProps,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { motion, radius, space, type TypeVariant, type, useTheme } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/* ---------- Text ---------- */

type TextTone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'danger' | 'success' | 'warning' | 'inverse';

export function Text({
  variant = 'body',
  tone = 'primary',
  style,
  ...rest
}: TextProps & { variant?: TypeVariant; tone?: TextTone }) {
  const { colors } = useTheme();
  const color: Record<TextTone, string> = {
    primary: colors.text,
    secondary: colors.textSecondary,
    tertiary: colors.textTertiary,
    accent: colors.accent,
    danger: colors.danger,
    success: colors.success,
    warning: colors.warning,
    inverse: colors.bg,
  };
  return <RNText {...rest} style={[type[variant], { color: color[tone] }, style]} />;
}

/** Valor em destaque (KPI): números tabulares para não "dançar" ao atualizar. */
export function Amount({ value, size = 28, tone = 'primary' }: { value: string; size?: number; tone?: TextTone }) {
  return (
    <Text
      tone={tone}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={{ fontSize: size, lineHeight: size * 1.15, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] }}
    >
      {value}
    </Text>
  );
}

/* ---------- PressableScale ---------- */

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  haptic = false,
  onPress,
  ...rest
}: PressableProps & { style?: StyleProp<ViewStyle>; scaleTo?: number; haptic?: boolean; children?: ReactNode }) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        scale.set(withTiming(scaleTo, { duration: motion.fast, easing: Easing.out(Easing.quad) }));
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withTiming(1, { duration: motion.base, easing: Easing.out(Easing.cubic) }));
        rest.onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) Haptics.selectionAsync();
        onPress?.(e);
      }}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}

/* ---------- Icon button ---------- */

export function IconButton({
  name,
  onPress,
  size = 24,
  color,
  accessibilityLabel,
  style,
}: {
  name: IconName;
  onPress?: () => void;
  size?: number;
  color?: string;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      hitSlop={10}
      scaleTo={0.9}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[styles.iconButton, style]}
    >
      <Ionicons name={name} size={size} color={color ?? colors.text} />
    </PressableScale>
  );
}

/* ---------- Button ---------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  style,
  size = 'md',
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  size?: 'sm' | 'md';
}) {
  const { colors } = useTheme();
  const bg: Record<ButtonVariant, string> = {
    primary: colors.text,
    secondary: colors.bgTertiary,
    ghost: 'transparent',
    danger: colors.danger,
    accent: colors.accent,
  };
  const fg: Record<ButtonVariant, string> = {
    primary: colors.bg,
    secondary: colors.text,
    ghost: colors.accent,
    danger: '#FFFFFF',
    accent: colors.onAccent,
  };
  const inactive = disabled || loading;
  return (
    <PressableScale
      onPress={inactive ? undefined : onPress}
      haptic
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={[
        styles.button,
        size === 'sm' && styles.buttonSm,
        { backgroundColor: bg[variant], opacity: disabled ? 0.4 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg[variant]} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={fg[variant]} />}
          <Text variant={size === 'sm' ? 'footnote' : 'bodyStrong'} style={{ color: fg[variant], fontWeight: '600' }}>
            {title}
          </Text>
        </>
      )}
    </PressableScale>
  );
}

/* ---------- Card ---------- */

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.bgSecondary }, style]}>{children}</View>;
}

/* ---------- Field (input com rótulo) ---------- */

export type TextInputRef = ComponentRef<typeof TextInput>;

export const Field = forwardRef<TextInputRef, TextInputProps & { label?: string; prefix?: string; hint?: string }>(
  function Field({ label, prefix, hint, style, ...rest }, ref) {
    const { colors } = useTheme();
    return (
      <View style={{ gap: 6 }}>
        {label && (
          <Text variant="footnote" tone="secondary" style={{ fontWeight: '500' }}>
            {label}
          </Text>
        )}
        <View style={[styles.field, { backgroundColor: colors.bgSecondary }]}>
          {prefix && <Text tone="secondary">{prefix}</Text>}
          <TextInput
            ref={ref}
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.accent}
            {...rest}
            style={[type.body, { flex: 1, color: colors.text, paddingVertical: 0 }, style]}
          />
        </View>
        {hint && (
          <Text variant="footnote" tone="tertiary">
            {hint}
          </Text>
        )}
      </View>
    );
  }
);

/* ---------- SearchBar ---------- */

export function SearchBar({
  value,
  onChangeText,
  placeholder = 'Buscar',
  right,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: colors.bgSecondary }]}>
      <Ionicons name="search" size={17} color={colors.textTertiary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.accent}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={[type.body, { flex: 1, color: colors.text, paddingVertical: 0 }]}
      />
      {right}
    </View>
  );
}

/* ---------- Skeleton ---------- */

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const o = useSharedValue(0.55);
  useEffect(() => {
    o.set(withRepeat(withTiming(1, { duration: 800 }), -1, true));
  }, [o]);
  const animated = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ backgroundColor: colors.skeleton, borderRadius: radius.sm }, style, animated]} />;
}

/* ---------- Chip ---------- */

export function Chip({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon?: IconName;
  selected?: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      haptic
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={[styles.chip, { backgroundColor: selected ? colors.text : colors.bgSecondary }]}
    >
      {icon && <Ionicons name={icon} size={15} color={selected ? colors.bg : colors.textSecondary} />}
      <Text variant="footnote" style={{ color: selected ? colors.bg : colors.text, fontWeight: '500' }}>
        {label}
      </Text>
    </PressableScale>
  );
}

/* ---------- Badge ---------- */

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent' }) {
  const { colors } = useTheme();
  const fg = {
    neutral: colors.textSecondary,
    success: colors.success,
    warning: colors.warning,
    danger: colors.danger,
    accent: colors.accent,
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: colors.bgTertiary }]}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: fg }} />
      <Text variant="caption" style={{ color: fg, letterSpacing: 0 }}>
        {label}
      </Text>
    </View>
  );
}

/* ---------- Misc ---------- */

export function Separator({ inset = 0 }: { inset?: number }) {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: inset }} />;
}

export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <Text variant="headline">{title}</Text>
      {right}
    </View>
  );
}

export function EmptyState({ icon, title, message, action }: { icon: IconName; title: string; message?: string; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.bgSecondary }]}>
        <Ionicons name={icon} size={28} color={colors.textSecondary} />
      </View>
      <Text variant="headline" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {message && (
        <Text tone="secondary" style={{ textAlign: 'center', maxWidth: 300 }}>
          {message}
        </Text>
      )}
      {action}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Não foi possível carregar.';
  return (
    <EmptyState
      icon="cloud-offline-outline"
      title="Algo deu errado"
      message={msg}
      action={onRetry ? <Button title="Tentar de novo" variant="secondary" size="sm" onPress={onRetry} /> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  iconButton: { padding: 4, alignItems: 'center', justifyContent: 'center' },
  button: {
    height: 50,
    borderRadius: radius.md,
    paddingHorizontal: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonSm: { height: 34, borderRadius: radius.sm, paddingHorizontal: space.md },
  card: { borderRadius: radius.lg, padding: space.lg },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 48,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 40,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 14, borderRadius: radius.pill },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  empty: { alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xxxl, paddingTop: 72 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
});
