import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTheme } from '@/theme';
import { Text } from './ui';

/** Underline-style tabs with a sliding indicator. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segment = width / options.length;

  // Short ease-out slide, no overshoot. The first position after layout is set without animating.
  const x = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (!width) return;
    const target = index * segment + segment * 0.29;
    if (!placed.current) {
      placed.current = true;
      x.set(target);
    } else {
      x.set(withTiming(target, { duration: 200, easing: Easing.out(Easing.cubic) }));
    }
  }, [index, segment, width, x]);

  const indicator = useAnimatedStyle(() => ({
    width: segment * 0.42,
    transform: [{ translateX: x.value }],
  }));

  return (
    <View style={styles.root} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            style={styles.item}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (active) return;
              Haptics.selectionAsync();
              onChange(o.value);
            }}
          >
            <Text variant="bodyStrong" tone={active ? 'primary' : 'tertiary'} style={{ fontSize: 14 }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
      {width > 0 && <Animated.View style={[styles.indicator, { backgroundColor: colors.text }, indicator]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', height: 40 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  indicator: { position: 'absolute', bottom: 0, left: 0, height: 2, borderRadius: 1 },
});
