import React, { useState } from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import Text from "@/components/ui/Text";
import { useTheme } from "@/theme";

type SegmentedItem<T extends string> = {
  key: T;
  label: string;
};

type SegmentedControlProps<T extends string> = {
  items: readonly SegmentedItem<T>[];
  onChange: (next: T) => void;
  segmentStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  value: T;
};

export default function SegmentedControl<T extends string>({
  items,
  onChange,
  segmentStyle,
  style,
  value,
}: SegmentedControlProps<T>) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const compact = width <= 360;
  const [focused, setFocused] = useState<T | null>(null);

  return (
    <View
      style={[
        styles.shell,
        {
          borderBottomColor: theme.colors.border.strong,
        },
        style,
      ]}
      accessibilityRole="tablist"
    >
      {items.map((item) => {
        const selected = item.key === value;

        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onFocus={() => setFocused(item.key)}
            onBlur={() => setFocused(null)}
            style={({ pressed }) => [
              styles.segment,
              {
                borderBottomColor: selected ? theme.colors.accent.primary : "transparent",
                outlineWidth: focused === item.key ? 2 : 0,
                outlineColor: theme.colors.accent.primary,
                outlineStyle: "solid",
                outlineOffset: -2,
                opacity: pressed ? 0.78 : 1,
              },
              segmentStyle,
            ]}
          >
            <Text
              variant="utilityLabel"
              style={{
                width: "100%",
                fontSize: compact ? 11 : 12,
                lineHeight: compact ? 15 : 16,
                letterSpacing: 0,
                textTransform: "none",
                color: selected
                  ? theme.colors.text.primary
                  : theme.colors.text.secondary,
                textAlign: "center",
              }}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flexDirection: "row",
    borderBottomWidth: 1,
    gap: 4,
  },
  segment: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderBottomWidth: 2,
    marginBottom: -1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
});
