import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";

import PlayerSearchPicker, {
  type PlayerSearchPickerInputProps,
  type PlayerSearchPickerItem,
} from "@/components/players/PlayerSearchPicker";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { COLORS } from "@/utils/colors";
import { palette as themePalette } from '@/theme/colors';

export type AnalyticsControlRailTab = {
  key: string;
  label: string;
  shortLabel?: string;
};

type AnalyticsControlRailSearch = {
  activeLabel?: string;
  autoCapitalize?: "none" | "words" | "sentences" | "characters";
  clearLabel?: string;
  emptyText?: string;
  helperText?: string | null;
  hideResults?: boolean;
  inactiveLabel?: string;
  inputProps?: PlayerSearchPickerInputProps;
  items: PlayerSearchPickerItem[];
  onClearQuery?: () => void;
  onQueryChange: (value: string) => void;
  onSelect: (id: string) => void;
  placeholder: string;
  query: string;
  selectedIds: string[];
  selectionMode?: "single" | "multiple";
  showResultsOnlyWhenQuery?: boolean;
  variant?: "list" | "rail";
};

type AnalyticsControlRailProps = {
  actions?: React.ReactNode;
  activeTabKey?: string;
  onTabChange?: (key: string) => void;
  search?: AnalyticsControlRailSearch | null;
  style?: StyleProp<ViewStyle>;
  subtitle?: string;
  tabVariant?: "underline" | "stacked";
  tabs?: AnalyticsControlRailTab[];
  title?: string;
};

export default function AnalyticsControlRail({
  actions,
  activeTabKey,
  onTabChange,
  search = null,
  style,
  subtitle,
  tabVariant = "underline",
  tabs = [],
  title,
}: AnalyticsControlRailProps) {
  const [focusedTab, setFocusedTab] = useState<string | null>(null);
  const [hoveredTab, setHoveredTab] = useState<string | null>(null);

  return (
    <SectionCard title={title} subtitle={subtitle} actions={actions} style={style}>
      {tabs.length ? (
        <TabRailContainer stacked={tabVariant === "stacked"}>
          {tabs.map((tab) => {
            const active = tab.key === activeTabKey;
            return (
              <Pressable
                key={tab.key}
                onPress={onTabChange ? () => onTabChange(tab.key) : undefined}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected: active }}
                aria-selected={active}
                onFocus={() => setFocusedTab(tab.key)}
                onBlur={() => setFocusedTab(null)}
                onHoverIn={() => setHoveredTab(tab.key)}
                onHoverOut={() => setHoveredTab(null)}
                style={[
                  styles.tabButton,
                  tabVariant === "stacked" && styles.tabButtonStacked,
                  (tab.key === focusedTab || tab.key === hoveredTab) && styles.tabButtonFocused,
                ]}
              >
                <Text
                  numberOfLines={tabVariant === "stacked" ? 3 : 1}
                  style={[
                    styles.tabButtonText,
                    active && styles.tabButtonTextActive,
                    tabVariant === "stacked" && styles.tabButtonTextStacked,
                  ]}
                >
                  {tab.shortLabel ?? tab.label}
                </Text>
                <View
                  style={[
                    styles.tabButtonUnderline,
                    active && styles.tabButtonUnderlineActive,
                  ]}
                />
              </Pressable>
            );
          })}
        </TabRailContainer>
      ) : null}

      {search ? (
        <PlayerSearchPicker
          activeLabel={search.activeLabel}
          autoCapitalize={search.autoCapitalize ?? "words"}
          clearLabel={search.clearLabel}
          emptyText={search.emptyText}
          helperText={search.helperText}
          hideResults={search.hideResults}
          inactiveLabel={search.inactiveLabel}
          inputProps={search.inputProps}
          items={search.items}
          onClearQuery={search.onClearQuery}
          onQueryChange={search.onQueryChange}
          onSelect={search.onSelect}
          placeholder={search.placeholder}
          query={search.query}
          selectedIds={search.selectedIds}
          selectionMode={search.selectionMode}
          showResultsOnlyWhenQuery={search.showResultsOnlyWhenQuery}
          variant={search.variant}
        />
      ) : null}
    </SectionCard>
  );
}

/**
 * Underline tabs sit on one line and scroll sideways when they don't fit,
 * instead of wrapping into an uneven 3 + 2 grid. Stacked tabs stay a column.
 */
function TabRailContainer({
  children,
  stacked,
}: {
  children: React.ReactNode;
  stacked: boolean;
}) {
  if (stacked) {
    return <View style={[styles.tabRail, styles.tabRailStacked]}>{children}</View>;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.tabRail}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tabRail: {
    flexGrow: 1,
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "flex-end",
    gap: 4,
  },
  tabRailStacked: {
    flexDirection: "column",
    flexWrap: "nowrap",
    alignItems: "stretch",
    gap: 4,
  },
  tabButton: {
    minWidth: 0,
    flexGrow: 1,
    flexBasis: "auto",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingVertical: 4,
    paddingHorizontal: 10,
    gap: 6,
  },
  tabButtonStacked: {
    flexBasis: "auto",
    flexGrow: 0,
    alignSelf: "stretch",
    alignItems: "flex-start",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  tabButtonFocused: {
    backgroundColor: COLORS.accentSoft,
  },
  tabButtonText: {
    color: themePalette.slate[200],
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: 0.15,
  },
  tabButtonTextStacked: {
    width: "100%",
    fontSize: 14,
    textAlign: "left",
    lineHeight: 19,
    letterSpacing: 0.1,
  },
  tabButtonTextActive: {
    color: COLORS.textPrimary,
  },
  tabButtonUnderline: {
    width: "100%",
    minWidth: 40,
    height: 2,
    backgroundColor: "transparent",
  },
  tabButtonUnderlineActive: {
    backgroundColor: COLORS.accent,
  },
});
