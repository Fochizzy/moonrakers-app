import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import ActionButton from '@/components/ui/ActionButton';
import Text from '@/components/ui/Text';

import { palette as themePalette } from '@/theme/colors';
/** Lets the table choose between players tied for the lead when a game is called. */
export default function PickWinnerModal({
  visible,
  isCorrectingGame,
  candidates,
  prestige,
  targetPrestige,
  onPick,
  onCancel,
}: {
  visible: boolean;
  isCorrectingGame: boolean;
  candidates: Array<{ id: string; name: string }>;
  prestige: number;
  targetPrestige: number | null;
  onPick: (playerId: string) => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>{isCorrectingGame ? 'Save Corrections' : 'Call the Game'}</Text>
          <Text style={styles.title}>Tied for the lead</Text>
          <Text style={styles.helpText}>
            {candidates.map((candidate) => candidate.name).join(', ')} are level on {prestige}
            {targetPrestige !== null ? ` / ${targetPrestige}` : ''} prestige. The table decides who wins.
          </Text>
          {candidates.map((candidate) => (
            <ActionButton
              key={candidate.id}
              title={isCorrectingGame ? `Save with ${candidate.name} as Winner` : `${candidate.name} Wins`}
              onPress={() => onPick(candidate.id)}
            />
          ))}
          <ActionButton title={isCorrectingGame ? 'Keep Editing' : 'Keep Playing'} variant="ghost" onPress={onCancel} />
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
    borderColor: 'rgba(248, 113, 113, 0.32)',
    backgroundColor: themePalette.ink[900],
    padding: 20,
  },
  eyebrow: {
    color: themePalette.red[300],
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
