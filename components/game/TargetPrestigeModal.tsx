import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import ActionButton from '@/components/ui/ActionButton';
import Text from '@/components/ui/Text';

import TargetPrestigePicker from './TargetPrestigePicker';

import { palette as themePalette } from '@/theme/colors';
/**
 * Sets or changes what the game is played to. `required` hides the cancel
 * action: a game without a target has no way to end, so it must get one.
 */
export default function TargetPrestigeModal({
  visible,
  initialValue,
  required = false,
  title,
  message,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  initialValue: number | null;
  required?: boolean;
  title: string;
  message: string;
  onConfirm: (targetPrestige: number) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState<number | null>(initialValue);

  useEffect(() => {
    if (visible) setValue(initialValue);
  }, [visible, initialValue]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={required ? () => undefined : onCancel}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>Target Prestige</Text>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.helpText}>{message}</Text>

          <TargetPrestigePicker value={value} onChange={setValue} />

          <ActionButton
            title={value === null ? 'Choose a Target' : `Play to ${value}`}
            disabled={value === null}
            onPress={() => {
              if (value !== null) onConfirm(value);
            }}
          />
          {!required && onCancel ? (
            <ActionButton title="Cancel" variant="ghost" onPress={onCancel} />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(2, 6, 23, 0.82)',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    gap: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.32)',
    backgroundColor: themePalette.ink[900],
    padding: 20,
  },
  eyebrow: {
    color: themePalette.cyan[300],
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
  helpText: {
    color: themePalette.slate[200],
    fontSize: 14,
    lineHeight: 20,
  },
});
