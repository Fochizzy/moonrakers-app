import React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import Text from "@/components/ui/Text";
import { colors as themeColors } from "@/theme/colors";
import { getPlayerColor } from "@/utils/chartTheme";

type Props = {
  label: string;
  players: readonly { id: string; name: string; color?: string }[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

/** One chip per player, wrapping onto more rows when needed. */
export default function CoachPlayerPicker({ label, players, selectedId, onSelect }: Props) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {players.map((player) => {
        const selected = player.id === selectedId;
        return (
          <Pressable
            key={player.id}
            onPress={() => onSelect(player.id)}
            accessibilityRole="radio"
            accessibilityLabel={player.name}
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            style={({ pressed }) => [
              styles.chip,
              selected && styles.chipSelected,
              pressed && styles.chipPressed,
            ]}
          >
            <View style={[styles.dot, { backgroundColor: getPlayerColor(player.color) }]} />
            <Text style={[styles.name, selected && styles.nameSelected]} numberOfLines={1}>
              {player.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    minHeight: 44,
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: themeColors.border.strong,
    backgroundColor: themeColors.surface.tile,
  },
  chipSelected: {
    borderColor: themeColors.accent.primary,
    backgroundColor: themeColors.interaction.selected,
  },
  chipPressed: {
    opacity: 0.8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  name: {
    flexShrink: 1,
    color: themeColors.text.body,
    fontSize: 14,
    fontWeight: "600",
  },
  nameSelected: {
    color: themeColors.text.primary,
    fontWeight: "800",
  },
});
