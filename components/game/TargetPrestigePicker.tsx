import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import Text from '@/components/ui/Text';
import {
  MAX_TARGET_PRESTIGE,
  MIN_TARGET_PRESTIGE,
  TARGET_PRESTIGE_PRESETS,
  clampTargetPrestige,
} from '@/engine/concessions';

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
const ACCENT = themePalette.sky[300];

/**
 * "Play to" control: common presets plus a stepper for anything else.
 * `value` is null until the table picks a target.
 */
export default function TargetPrestigePicker({
  value,
  onChange,
  disabled = false,
  label = 'Play To',
  hint = 'The game ends when a player reaches this much prestige.',
}: {
  value: number | null;
  onChange: (next: number) => void;
  disabled?: boolean;
  label?: string;
  hint?: string;
}) {
  const [focusedPreset, setFocusedPreset] = useState<number | null>(null);
  const step = (delta: number) => {
    onChange(clampTargetPrestige((value ?? TARGET_PRESTIGE_PRESETS[1]) + delta));
  };

  return (
    <View style={styles.shell} accessibilityRole="adjustable" accessibilityLabel={`${label} prestige`}>
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text variant="utilityLabel" style={styles.label}>
            {label}
          </Text>
          <Text style={styles.hint}>{hint}</Text>
        </View>

        <View style={styles.stepper}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lower target"
            disabled={disabled || (value ?? 0) <= MIN_TARGET_PRESTIGE}
            onPress={() => step(-1)}
            style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
          >
            <Text style={styles.stepText}>−</Text>
          </Pressable>
          <Text style={[styles.value, value === null && styles.valueUnset]} accessibilityLabel={value === null ? 'No target set' : `Target ${value}`}>
            {value ?? '—'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Raise target"
            disabled={disabled || (value ?? 0) >= MAX_TARGET_PRESTIGE}
            onPress={() => step(1)}
            style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
          >
            <Text style={styles.stepText}>+</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.presetRow}>
        {TARGET_PRESTIGE_PRESETS.map((preset) => {
          const selected = value === preset;
          return (
            <Pressable
              key={preset}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`Play to ${preset}`}
              disabled={disabled}
              onPress={() => onChange(preset)}
              onFocus={() => setFocusedPreset(preset)}
              onBlur={() => setFocusedPreset(null)}
              style={({ pressed }) => [
                styles.preset,
                selected && styles.presetSelected,
                focusedPreset === preset && styles.presetFocused,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.presetText, selected && styles.presetTextSelected]}>{preset}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(8, 13, 34, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(125, 211, 252, 0.18)',
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    color: ACCENT,
  },
  hint: {
    color: themePalette.slate[300],
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(125, 211, 252, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(125, 211, 252, 0.24)',
  },
  stepText: {
    color: themeColors.text.primary,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 32,
  },
  value: {
    minWidth: 44,
    textAlign: 'center',
    color: themeColors.text.primary,
    fontSize: 24,
    fontWeight: '800',
  },
  valueUnset: {
    color: themeColors.text.muted,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  preset: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  presetSelected: {
    borderBottomColor: ACCENT,
  },
  presetFocused: {
    outlineColor: themeColors.text.secondary,
    outlineStyle: 'solid',
    outlineOffset: 1,
    outlineWidth: 1,
  },
  presetText: {
    color: themePalette.slate[300],
    fontSize: 16,
    fontWeight: '800',
  },
  presetTextSelected: {
    color: ACCENT,
  },
  pressed: {
    opacity: 0.72,
  },
});
