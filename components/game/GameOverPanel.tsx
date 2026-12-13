import React from 'react';
import { StyleSheet, View } from 'react-native';

import ActionButton from '@/components/ui/ActionButton';
import Text from '@/components/ui/Text';

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
/**
 * Shown when the game is decided but not yet saved: the save failed, or the
 * draft was reopened. Saving is the only way forward besides going back.
 */
export default function GameOverPanel({
  title,
  detail,
  backLabel,
  saveLabel = 'Save Result',
  busy,
  bottomInset,
  onSave,
  onBack,
}: {
  title: string;
  detail: string;
  backLabel: string;
  saveLabel?: string;
  busy: boolean;
  bottomInset: number;
  onSave: () => void;
  onBack: () => void;
}) {
  return (
    <View style={[styles.card, { marginBottom: Math.max(bottomInset, 16) + 16 }]}>
      <Text style={styles.eyebrow}>Game Over</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.detail}>{detail}</Text>
      <ActionButton
        title={busy ? 'Saving…' : saveLabel}
        disabled={busy}
        onPress={onSave}
      />
      <ActionButton title={backLabel} variant="secondary" disabled={busy} onPress={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.4)',
    backgroundColor: themePalette.void.elevated,
    padding: 18,
  },
  eyebrow: {
    color: themeColors.accent.signal,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  title: {
    color: themePalette.white,
    fontSize: 24,
    fontWeight: '800',
  },
  detail: {
    color: themePalette.slate[200],
    fontSize: 14,
    lineHeight: 20,
  },
});
