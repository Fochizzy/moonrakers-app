import React from "react";
import { StyleSheet, View } from "react-native";

import AnalyticsSourceBadge, {
  type AnalyticsSourceKind,
} from "@/components/analytics/AnalyticsSourceBadge";
import DefinitionsJumpLink from "@/components/ui/DefinitionsJumpLink";
import ActionButton from "@/components/ui/ActionButton";
import Text from "@/components/ui/Text";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
export type RecoveryAction = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
};

export type AnalyticsRecoveryTone = "info" | "warning" | "danger" | "success";

function resolveTone(tone: AnalyticsRecoveryTone) {
  switch (tone) {
    case "warning":
      return {
        borderColor: "rgba(245, 158, 11, 0.34)",
        backgroundColor: "rgba(42, 28, 6, 0.92)",
        eyebrowColor: themePalette.amber[300],
      };
    case "danger":
      return {
        borderColor: "rgba(248, 113, 113, 0.30)",
        backgroundColor: "rgba(42, 13, 18, 0.92)",
        eyebrowColor: themePalette.red[300],
      };
    case "success":
      return {
        borderColor: "rgba(34, 197, 94, 0.28)",
        backgroundColor: "rgba(10, 32, 20, 0.92)",
        eyebrowColor: themePalette.green[300],
      };
    case "info":
    default:
      return {
        borderColor: "rgba(103, 232, 249, 0.22)",
        backgroundColor: "rgba(6, 14, 28, 0.88)",
        eyebrowColor: themePalette.cyan[300],
      };
  }
}

export default function AnalyticsRecoveryCard({
  eyebrow,
  title,
  body,
  tone = "info",
  sourceKind = null,
  sourceLabel = null,
  helpCategory = null,
  helpMetric = null,
  primaryAction,
  secondaryAction,
  compact = false,
}: {
  eyebrow?: string | null;
  title: string;
  body: string;
  tone?: AnalyticsRecoveryTone;
  sourceKind?: AnalyticsSourceKind | null;
  sourceLabel?: string | null;
  helpCategory?: string | null;
  helpMetric?: string | null;
  primaryAction?: RecoveryAction | null;
  secondaryAction?: RecoveryAction | null;
  compact?: boolean;
}) {
  const toneStyles = resolveTone(tone);

  return (
    <View
      style={[
        styles.card,
        compact ? styles.cardCompact : null,
        {
          borderColor: toneStyles.borderColor,
          backgroundColor: toneStyles.backgroundColor,
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.headerMeta}>
          {sourceKind ? (
            <AnalyticsSourceBadge kind={sourceKind} label={sourceLabel} />
          ) : null}
          {helpMetric || helpCategory ? (
            <DefinitionsJumpLink
              label="Glossary"
              metric={helpMetric}
              category={helpCategory}
            />
          ) : null}
        </View>
      </View>

      <View style={styles.copy}>
        {eyebrow ? (
          <Text style={[styles.eyebrow, { color: toneStyles.eyebrowColor }]}>
            {eyebrow}
          </Text>
        ) : null}
        <Text style={styles.body}>{body}</Text>
      </View>

      {primaryAction || secondaryAction ? (
        <View style={styles.actions}>
          {primaryAction ? (
            <ActionButton
              title={primaryAction.label}
              onPress={primaryAction.onPress}
              variant={primaryAction.variant ?? "primary"}
              style={styles.action}
            />
          ) : null}

          {secondaryAction ? (
            <ActionButton
              title={secondaryAction.label}
              onPress={secondaryAction.onPress}
              variant={secondaryAction.variant ?? "secondary"}
              style={styles.action}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  cardCompact: {
    padding: 12,
    gap: 10,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  headerMeta: {
    alignItems: "flex-end",
    gap: 6,
  },
  copy: {
    gap: 6,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  title: {
    color: themeColors.text.primary,
    fontSize: 16,
    fontWeight: "800",
    flex: 1,
  },
  body: {
    color: themePalette.slate[200],
    fontSize: 12,
    lineHeight: 18,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  action: {
    flexGrow: 1,
    flexBasis: "48%",
  },
});
