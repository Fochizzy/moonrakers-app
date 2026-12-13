import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Text from '@/components/ui/Text';

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
type FocusKey = 'outcomes' | 'prestige' | 'assists' | 'objectives' | 'efficiency' | 'positioning';

type Props = { activeKey: FocusKey; onSelect: (key: FocusKey) => void };

const ITEMS: { key: FocusKey; label: string; sub: string }[] = [
  { key: 'outcomes', label: 'Overview', sub: 'Best overall read' },
  { key: 'prestige', label: 'Prestige', sub: 'Economy and pace' },
  { key: 'assists', label: 'Assists', sub: 'Support and synergy' },
  { key: 'objectives', label: 'Objectives', sub: 'Mission pressure' },
  { key: 'efficiency', label: 'Efficiency', sub: 'Conversion quality' },
  { key: 'positioning', label: 'Positioning', sub: 'Seat order signal' },
];

export default function CompareFocusBar({ activeKey, onSelect }: Props) {
  const [focusedKey, setFocusedKey] = useState<FocusKey | null>(null);

  return (
    <View style={styles.grid}>
      {ITEMS.map((item) => {
        const active = item.key === activeKey;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            aria-selected={active}
            onPress={() => onSelect(item.key)}
            onFocus={() => setFocusedKey(item.key)}
            onBlur={() => setFocusedKey(null)}
            style={({ pressed }) => [
              styles.card,
              active && styles.cardActive,
              (focusedKey === item.key || pressed) && styles.cardFocused,
            ]}
          >
            <Text style={[styles.label, active && styles.labelActive]}>{item.label}</Text>
            <Text style={[styles.sub, active && styles.subActive]}>{item.sub}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  card: {
    width: '48.5%',
    minHeight: 48,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    justifyContent: 'center',
  },
  cardActive: {
    borderBottomColor: themeColors.accent.primary,
  },
  cardFocused: {
    backgroundColor: themeColors.accent.primarySoft,
  },
  label: {
    color: themeColors.text.body,
    fontSize: 12,
    fontWeight: '700',
  },
  labelActive: {
    color: themePalette.white,
  },
  sub: {
    color: themeColors.text.subtle,
    fontSize: 12,
    marginTop: 2,
  },
  subActive: {
    color: themePalette.slate[100],
  },
});


