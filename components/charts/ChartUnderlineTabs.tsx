import React, { useState } from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import Text from "@/components/ui/Text";
import { CHART_COLORS, withChartAlpha } from "./chartVisualSystem";

export type ChartUnderlineTab = {
  key: string;
  label: string;
  badge?: string | null;
  kind?: "default" | "action";
  accent?: string;
};

type Props = {
  items: readonly ChartUnderlineTab[];
  activeKey?: string;
  activeKeys?: readonly string[];
  fill?: boolean;
  onChange: (key: string) => void;
  style?: StyleProp<ViewStyle>;
};

export default function ChartUnderlineTabs({
  items,
  activeKey,
  activeKeys,
  fill = false,
  onChange,
  style,
}: Props) {
  if (!items.length) return null;

  return (
    <View style={[styles.row, fill && styles.rowFill, style]}>
      {items.map((item) => (
        <ChartUnderlineTabButton
          key={item.key}
          item={item}
          active={activeKeys?.includes(item.key) ?? item.key === activeKey}
          multiple={Boolean(activeKeys)}
          fill={fill}
          onPress={() => onChange(item.key)}
        />
      ))}
    </View>
  );
}

function ChartUnderlineTabButton({
  item,
  active,
  multiple,
  fill,
  onPress,
}: {
  item: ChartUnderlineTab;
  active: boolean;
  multiple: boolean;
  fill: boolean;
  onPress: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const isAction = item.kind === "action";
  const accent = item.accent ?? CHART_COLORS.accent;

  return (
    <Pressable
      accessibilityLabel={item.badge ? item.label + ", " + item.badge : item.label}
      accessibilityRole={isAction ? "button" : multiple ? "checkbox" : "tab"}
      accessibilityState={isAction ? undefined : multiple ? { checked: active } : { selected: active }}
      aria-checked={multiple && !isAction ? active : undefined}
      aria-selected={!multiple && !isAction ? active : undefined}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [
        styles.tabButton,
        fill && styles.tabButtonFill,
        (active || isAction) && { borderBottomColor: active ? accent : withChartAlpha(accent, 0.65) },
        (focused || hovered || pressed) && { backgroundColor: withChartAlpha(accent, focused ? 0.2 : 0.08) },
      ]}
    >
      <Text
        numberOfLines={fill ? 1 : undefined}
        adjustsFontSizeToFit={fill}
        minimumFontScale={0.75}
        style={[
          styles.tabText,
          (active || isAction) && styles.tabTextActive,
          active && item.accent && { color: item.accent },
        ]}
      >
        {item.label}
      </Text>
      {item.badge ? <Text style={styles.tabBadgeText}>{item.badge}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  rowFill: {
    flexWrap: "nowrap",
    width: "100%",
  },
  tabButton: {
    minHeight: 44,
    minWidth: 0,
    paddingHorizontal: 4,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  tabButtonFill: {
    flex: 1,
  },
  tabText: {
    color: CHART_COLORS.sub,
    fontSize: 12,
    fontWeight: "800",
    flexShrink: 1,
    textAlign: "center",
  },
  tabTextActive: {
    color: CHART_COLORS.textStrong,
  },
  tabBadgeText: {
    color: CHART_COLORS.sub,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.2,
    textTransform: "uppercase",
  },
});
