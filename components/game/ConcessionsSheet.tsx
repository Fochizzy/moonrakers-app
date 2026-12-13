import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import ActionButton from '@/components/ui/ActionButton';
import Text from '@/components/ui/Text';

import { palette as themePalette } from '@/theme/colors';
export type ConcessionsSheetPlayer = {
  id: string;
  name: string;
  totalPrestige: number;
};

/**
 * The one place a game can end before someone reaches the target: a single
 * player concedes, or the whole table calls the game.
 */
export default function ConcessionsSheet({
  visible,
  isCorrectingGame,
  activePlayers,
  targetPrestige,
  canCallGame,
  callGameHint,
  latestConcessionName,
  busy = false,
  onConcedePlayer,
  onCallGame,
  onUndoConcession,
  onChangeTarget,
  onClose,
}: {
  visible: boolean;
  isCorrectingGame: boolean;
  activePlayers: ConcessionsSheetPlayer[];
  targetPrestige: number | null;
  canCallGame: boolean;
  callGameHint: string;
  latestConcessionName: string | null;
  busy?: boolean;
  onConcedePlayer: (playerId: string) => void;
  onCallGame: () => void;
  onUndoConcession: () => void;
  onChangeTarget: () => void;
  onClose: () => void;
}) {
  const targetLabel = targetPrestige === null ? 'no target' : `${targetPrestige}`;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close concessions" />
        <View style={styles.card}>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={styles.eyebrow}>Concessions</Text>
            <Text style={styles.title}>{isCorrectingGame ? 'Update concessions' : 'End early?'}</Text>
            <Text style={styles.helpText}>
              {isCorrectingGame
                ? 'Concession changes are applied when you save corrections.'
                : `This game is played to ${targetLabel} prestige. It ends by itself when someone gets there.`}
            </Text>

            <Text style={styles.sectionLabel}>A player concedes</Text>
            <View style={styles.playerList}>
              {activePlayers.map((player) => (
                <Pressable
                  key={player.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${player.name} concedes`}
                  disabled={busy || activePlayers.length < 2}
                  onPress={() => onConcedePlayer(player.id)}
                  style={({ pressed }) => [styles.playerRow, pressed && styles.pressed]}
                >
                  <Text style={styles.playerName} numberOfLines={1}>
                    {player.name}
                  </Text>
                  <Text style={styles.playerPrestige}>
                    {targetPrestige === null
                      ? `${player.totalPrestige}`
                      : `${player.totalPrestige} / ${targetPrestige}`}
                  </Text>
                </Pressable>
              ))}
            </View>

            {isCorrectingGame ? null : (
              <>
                <Text style={styles.sectionLabel}>The table calls the game</Text>
                <ActionButton
                  title="Call the Game"
                  subtitle={callGameHint}
                  variant="danger"
                  disabled={busy || !canCallGame}
                  onPress={onCallGame}
                />
              </>
            )}

            {latestConcessionName ? (
              <ActionButton
                title={`Undo ${latestConcessionName}'s Concession`}
                variant="secondary"
                disabled={busy}
                onPress={onUndoConcession}
              />
            ) : null}

            <ActionButton
              title="Change Target"
              subtitle={targetPrestige === null ? 'Set what this game is played to' : `Currently ${targetPrestige}`}
              variant="secondary"
              disabled={busy}
              onPress={onChangeTarget}
            />

            <ActionButton title={isCorrectingGame ? 'Keep Editing' : 'Keep Playing'} variant="ghost" onPress={onClose} />
          </ScrollView>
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
    maxHeight: '90%',
    alignSelf: 'center',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.32)',
    backgroundColor: themePalette.ink[900],
  },
  content: {
    gap: 12,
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
  sectionLabel: {
    color: themePalette.cyan[300],
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  playerList: {
    gap: 8,
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.24)',
    backgroundColor: themePalette.ink[850],
  },
  playerName: {
    flex: 1,
    color: themePalette.white,
    fontSize: 16,
    fontWeight: '800',
  },
  playerPrestige: {
    color: themePalette.slate[300],
    fontSize: 14,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.72,
  },
});
