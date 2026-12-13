import React from 'react';
import { View } from 'react-native';

import Text from '@/components/ui/Text';
import { MOONRAKERS_PALETTE } from '@/theme/moonrakersPalette';

import ScaleButton from './ScaleButton';
import { styles } from './gameScreenStyles';

export default function ActionsSection({
  bottomInset,
  currentAccent,
  editingRoundId,
  canSubmitTurn,
  canEditPreviousTurn,
  showPreviousRounds,
  stayAtBaseSelected,
  concessionsDisabled,
  onStayAtBase,
  onEditPreviousTurn,
  onSaveOrAdvance,
  onOpenConcessions,
}: {
  bottomInset: number;
  currentAccent: string;
  editingRoundId: string | null;
  canSubmitTurn: boolean;
  canEditPreviousTurn: boolean;
  showPreviousRounds: boolean;
  stayAtBaseSelected: boolean;
  concessionsDisabled: boolean;
  onStayAtBase: () => void;
  onEditPreviousTurn: () => void;
  onSaveOrAdvance: () => void;
  onOpenConcessions: () => void;
}) {
  return (
    <View
      style={[
        styles.actionsWrap,
        { paddingBottom: Math.max(bottomInset, 16) + 16 },
      ]}
    >
      <View style={styles.actionRow}>
        <ScaleButton
          disabled={!canEditPreviousTurn}
          onPress={onEditPreviousTurn}
          accessibilityLabel={editingRoundId ? 'Cancel edit' : showPreviousRounds ? 'Hide previous turn' : 'Edit previous turn'}
          style={[styles.actionButton, styles.actionButtonCompact, styles.secondaryAction]}
        >
          <Text style={styles.actionText}>
            {editingRoundId ? 'Cancel Edit' : showPreviousRounds ? 'Hide Previous Turn' : 'Edit Previous Turn'}
          </Text>
        </ScaleButton>

        <ScaleButton
          onPress={onStayAtBase}
          accessibilityLabel={stayAtBaseSelected ? 'Undo stay at base' : 'Stay at base'}
          accessibilityState={{ selected: stayAtBaseSelected }}
          style={[
            styles.actionButton,
            styles.actionButtonCompact,
            stayAtBaseSelected ? styles.baseActionActive : styles.baseAction,
          ]}
        >
          <Text style={[styles.actionText, stayAtBaseSelected && styles.baseActionText]}>
            {stayAtBaseSelected ? 'Undo Base' : 'Stay at Base'}
          </Text>
        </ScaleButton>
      </View>

      <View style={styles.actionRow}>
        <ScaleButton
          disabled={!canSubmitTurn}
          onPress={onSaveOrAdvance}
          accessibilityLabel={editingRoundId ? 'Save turn' : 'End turn'}
          style={[
            styles.actionButton,
            styles.actionButtonTall,
            { backgroundColor: currentAccent, borderColor: currentAccent },
          ]}
        >
          <Text style={[styles.actionText, { color: MOONRAKERS_PALETTE.onAccent }]}>
            {editingRoundId ? 'Save Turn' : 'End Turn'}
          </Text>
        </ScaleButton>

        {/* There is no manual finish: reaching the target ends the game from
            End Turn. Every other ending - a player conceding or the table
            calling it - goes through Concessions. */}
        <ScaleButton
          disabled={concessionsDisabled}
          onPress={onOpenConcessions}
          accessibilityLabel="Concessions"
          accessibilityHint="Concede a player, call the game, or change the target"
          style={[styles.actionButton, styles.actionButtonTall, styles.finishAction]}
        >
          <Text style={styles.actionText}>Concessions</Text>
        </ScaleButton>
      </View>
    </View>
  );
}
