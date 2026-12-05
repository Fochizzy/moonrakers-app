import React from "react";
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import FocusPressable from "@/components/ui/FocusPressable";
import Text from "@/components/ui/Text";
import { CHART_COLORS, withChartAlpha } from "./chartVisualSystem";

export type ChartUnderlineTab = {
  key: string;
  label: string;
  badge?: string | null;
  kind?: "default" | "action";
};

type Props = {
  items: ChartUnderlineTab[];
  activeKey: string;
  onChange: (key: string) => void;
  style?: StyleProp<ViewStyle>;
};

export default function ChartUnderlineTabs({
  items,
  activeKey,
  onChange,
  style,
}: Props) {
  if (!items.length) return null;

  return (
    <View style={[styles.row, style]}>
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <FocusPressable
            key={item.key}
            style={[
              styles.tabButton,
              item.kind === "action" && styles.tabButtonAction,
            ]}
            onPress={() => onChange(item.key)}
            accessibilityRole="button"
            accessibilityLabel={[item.label, item.badge].filter(Boolean).join(", ")}
            aria-pressed={item.kind === "action" ? undefined : active}
          >
            <View style={styles.tabLabelRow}>
              <Text
                style={[
                  styles.tabText,
                  item.kind === "action" && styles.tabTextAction,
                  active && styles.tabTextActive,
                ]}
              >
                {item.label}
              </Text>
              {item.badge ? (
                <View style={[styles.tabBadge, active && styles.tabBadgeActive]}>
                  <Text
                    style={[
                      styles.tabBadgeText,
                      active && styles.tabBadgeTextActive,
                    ]}
                  >
                    {item.badge}
                  </Text>
                </View>
              ) : null}
            </View>
            <View
              style={[
                styles.tabLine,
                item.kind === "action" && styles.tabLineAction,
                active && styles.tabLineActive,
              ]}
            />
          </FocusPressable>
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
  tabButton: {
    gap: 4,
    minHeight: 48,
    maxWidth: "100%",
    justifyContent: "center",
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 8,
  },
  tabButtonAction: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: CHART_COLORS.accent,
    backgroundColor: withChartAlpha(CHART_COLORS.panel, 0.72),
  },
  tabLabelRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  tabText: {
    color: CHART_COLORS.sub,
    fontSize: 12,
    flexShrink: 1,
    fontWeight: "800",
  },
  tabTextAction: {
    color: CHART_COLORS.textStrong,
  },
  tabTextActive: {
    color: CHART_COLORS.textStrong,
  },
  tabBadge: {
    minHeight: 18,
    borderRadius: 999,
    paddingHorizontal: 7,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: withChartAlpha(CHART_COLORS.accent, 0.14),
    borderWidth: 1,
    borderColor: CHART_COLORS.accent,
  },
  tabBadgeActive: {
    backgroundColor: CHART_COLORS.accent,
  },
  tabBadgeText: {
    color: CHART_COLORS.textStrong,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.2,
    textTransform: "uppercase",
  },
  tabBadgeTextActive: {
    color: CHART_COLORS.bg,
  },
  tabLine: {
    height: 2,
    borderRadius: 999,
    backgroundColor: withChartAlpha(CHART_COLORS.accent, 0),
  },
  tabLineAction: {
    backgroundColor: withChartAlpha(CHART_COLORS.accent, 0.22),
  },
  tabLineActive: {
    backgroundColor: CHART_COLORS.accent,
  },
});
