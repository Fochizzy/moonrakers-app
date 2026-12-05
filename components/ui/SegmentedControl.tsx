import React from "react";
import {
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import FocusPressable from "@/components/ui/FocusPressable";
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

  return (
    <View
      style={[
        styles.shell,
        {
          borderRadius: theme.shape.radius.segmentShell,
          backgroundColor: "rgba(8,12,24,0.72)",
          borderColor: theme.colors.border.subtle,
        },
        style,
      ]}
    >
      {items.map((item) => {
        const selected = item.key === value;

        return (
          <FocusPressable
            key={item.key}
            onPress={() => onChange(item.key)}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            aria-pressed={selected}
            style={[
              styles.segment,
              {
                borderRadius: theme.shape.radius.segment,
              },
              selected
                ? {
                    backgroundColor: theme.colors.interaction.selected,
                    borderColor: theme.colors.border.brand,
                  }
                : {
                    backgroundColor: "transparent",
                    borderColor: "transparent",
                  },
              segmentStyle,
            ]}
          >
            <Text
              variant="caption"
              style={{
                color: selected
                  ? theme.colors.text.primary
                  : theme.colors.text.secondary,
                textAlign: "center",
                maxWidth: "100%",
              }}
            >
              {item.label}
            </Text>
          </FocusPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flexDirection: "row",
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
});
