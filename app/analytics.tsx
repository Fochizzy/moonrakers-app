import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Link, useRouter, type Href } from "expo-router";

import { desktopLayout } from "@/components/web/desktopLayout";
import AnalyticsRecoveryCard from "@/components/analytics/AnalyticsRecoveryCard";
import ArtworkButtonIcon from "@/components/ui/ArtworkButtonIcon";
import PageShell from "@/components/ui/PageShell";
import Text from "@/components/ui/Text";
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";
import { getAnalyticsHome } from "@/lib/cloud/analytics/getAnalyticsHome";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { useStore } from "@/store/useStore";
import { getAnalyticsHubCards, PROFILE_MANAGEMENT_CARD, type HubCard } from "@/utils/appHubs";
import {
  APP_ROUTES,
  buildDefinitionsRoute,
  buildHomeRoute,
  resolveDefinitionSourceLabel,
} from "@/utils/appRoutes";
import { resolveAnalyticsRecoveryState } from "@/utils/analyticsRecoveryState";
import type { AppIconKey } from "@/utils/iconAccess";
import { PLAYER_COLOR_ACCENTS } from "@/utils/playerColor";
import { useAnalyticsPresentation } from "@/utils/useAnalyticsPresentation";

const ANALYTICS_CARD_ACCENTS: Record<string, string> = {
  compare: PLAYER_COLOR_ACCENTS.green,
  charts: PLAYER_COLOR_ACCENTS.purple,
  stats: PLAYER_COLOR_ACCENTS.yellow,
  elo: PLAYER_COLOR_ACCENTS.blue,
  "quarterly-trends": PLAYER_COLOR_ACCENTS.orange,
  "game-coach": MOONRAKERS_PALETTE.alloy,
  insights: MOONRAKERS_PALETTE.accent,
};

const ANALYTICS_GLOSSARY_TARGETS = {
  compare: { category: "correlations" as const, label: "What is Compare?" },
  charts: { category: "scoring" as const, label: "Chart glossary" },
  stats: { category: "scoring" as const, label: "Stats glossary" },
  elo: { category: "elo" as const, label: "What is ELO?" },
  insights: { category: "correlations" as const, label: "Insights glossary" },
} as const;

type AnalyticsGlossaryTarget = (typeof ANALYTICS_GLOSSARY_TARGETS)[keyof typeof ANALYTICS_GLOSSARY_TARGETS];

function AnalyticsLink({
  accent,
  children,
  href,
  iconKey,
  symbol,
  label,
  style,
}: {
  accent: string;
  children: React.ReactNode;
  href: Href;
  iconKey?: AppIconKey | null;
  symbol?: HubCard["symbol"];
  label: string;
  style: StyleProp<ViewStyle>;
}) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);

  return (
    <Link href={href} asChild push>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        style={StyleSheet.flatten([
          style,
          hovered && styles.linkHovered,
          pressed && styles.linkPressed,
          focused && { borderColor: accent },
        ])}
      >
        {iconKey || symbol ? (
          <ArtworkButtonIcon
            iconKey={iconKey}
            symbol={symbol}
            size={74}
            accent={accent}
            highlighted={hovered || focused}
            pressed={pressed}
          />
        ) : null}
        {children}
      </Pressable>
    </Link>
  );
}

function AnalyticsDefinitionsJumpLink({
  target,
  accent,
}: {
  target: AnalyticsGlossaryTarget;
  accent: string;
}) {
  return (
    <View style={[styles.cardGlossary, { borderTopColor: `${accent}38` }]}>
      <AnalyticsLink
        accent={accent}
        href={buildDefinitionsRoute({
          category: target.category,
          sourceLabel: resolveDefinitionSourceLabel(APP_ROUTES.analytics),
        })}
        label={target.label}
        style={styles.cardGlossaryLink}
      >
        <Text style={styles.cardGlossaryText}>{target.label}</Text>
      </AnalyticsLink>
    </View>
  );
}

function AnalyticsCard({
  card,
  fullWidth = false,
}: {
  card: ReturnType<typeof getAnalyticsHubCards>[number];
  fullWidth?: boolean;
}) {
  const accent = ANALYTICS_CARD_ACCENTS[card.key] ?? MOONRAKERS_PALETTE.accent;
  const glossaryTarget =
    ANALYTICS_GLOSSARY_TARGETS[
      card.key as keyof typeof ANALYTICS_GLOSSARY_TARGETS
    ] ?? null;

  return (
    <View style={[styles.card, { borderColor: `${accent}55`, borderTopColor: `${accent}83` }]}>
      <AnalyticsLink
        accent={accent}
        href={card.route}
        iconKey={card.iconKey}
        symbol={card.symbol}
        label={card.title}
        style={[
          styles.cardLink,
          fullWidth && styles.cardLinkWide,
          glossaryTarget && styles.cardLinkWithGlossary,
        ]}
      >
        <View style={[styles.cardTitleRow, fullWidth && styles.cardTitleRowWide]}>
          <Text style={styles.cardTitle}>{card.title}</Text>
          <Text accessible={false} style={[styles.cardChevron, { color: accent }]}>
            ›
          </Text>
        </View>
      </AnalyticsLink>
      {glossaryTarget ? (
        <AnalyticsDefinitionsJumpLink target={glossaryTarget} accent={accent} />
      ) : null}
    </View>
  );
}

export default function AnalyticsScreen() {
  const router = useRouter();
  const authSession = useStore((state) => state.authSession);
  const players = useStore((state) => (Array.isArray(state?.players) ? state.players : []));
  const games = useStore((state) => (Array.isArray(state?.games) ? state.games : []));
  const cards = useMemo(() => getAnalyticsHubCards(), []);
  const profileId = String(authSession?.user?.id ?? "").trim();
  const analyticsQuery = useLiveAnalyticsQuery({
    enabled: Boolean(profileId),
    queryKey: `analytics-home:${profileId || "anon"}`,
    load: () =>
      getAnalyticsHome({
        profileId,
      }),
  });
  const loading = analyticsQuery.loading;
  const { error, freshness } = useAnalyticsPresentation({
    fallbackMessage: "Failed to load analytics.",
    query: analyticsQuery,
    retryLabel: "Retry analytics",
    showSourceBadgeWhenReady: false,
    staleEntityLabel: "analytics directory payload",
  });
  const insightsCard = cards.find((card) => card.key === "insights") ?? null;
  // Keep the comparison tiles paired and give unpaired destinations a full row.
  const standardRows = useMemo(() => {
    const standardCards = cards.filter((card) => card.key !== "insights");
    const rows: typeof cards[] = [];
    for (let index = 0; index < standardCards.length; index += 2) {
      rows.push(standardCards.slice(index, index + 2));
    }
    return rows;
  }, [cards]);
  const recoveryState = useMemo(
    () =>
      resolveAnalyticsRecoveryState({
        loading,
        error,
        playersCount: players.length,
        gamesCount: games.length,
      }),
    [loading, error, players.length, games.length],
  );
  const analyticsSectionState = useMemo<"loading" | "error" | "empty" | "ready">(() => {
    if (loading) return "loading";
    if (error) return "error";
    if (recoveryState.kind === "no-players" || recoveryState.kind === "no-games") return "empty";
    return "ready";
  }, [loading, error, recoveryState.kind]);
  const analyticsPrimaryAction = useMemo(() => {
    if (recoveryState.kind === "no-players")
      return { label: PROFILE_MANAGEMENT_CARD.title, onPress: () => router.push(APP_ROUTES.roster) };
    if (recoveryState.kind === "no-games")
      return { label: "Start tracked game", onPress: () => router.push(buildHomeRoute("game")) };
    return null;
  }, [recoveryState.kind, router]);
  const analyticsSecondaryAction = useMemo(() => {
    if (recoveryState.kind === "no-players")
      return { label: "Player Directory", variant: "secondary" as const, onPress: () => router.push(APP_ROUTES.playerDirectory) };
    return null;
  }, [recoveryState.kind, router]);
  const analyticsSectionTitle =
    recoveryState.kind === "no-players"
      ? "No tracked players yet"
      : recoveryState.kind === "no-games"
        ? "No tracked games yet"
        : error
          ? "Analytics unavailable"
          : "Analytics Destinations";
  const analyticsSectionBody =
    recoveryState.kind === "no-players"
      ? "Add players to your roster to start tracking stats."
      : recoveryState.kind === "no-games"
        ? "Your roster is ready, but you need mission history before the analytics hub can populate."
        : error
          ? error
          : "Loading the latest league numbers…";

  return (
    <PageShell preset="analytics"
      density="compact"
      viewport="scroll"
      showsVerticalScrollIndicator
      contentContainerStyle={styles.pageContent}
    >
      <View style={styles.commandRow}>
        <Pressable
          style={({ pressed }) => [styles.commandButton, pressed && { opacity: 0.8 }]}
          onPress={() => router.push(buildHomeRoute("hubs"))}
          accessibilityRole="button"
        >
          <Text style={styles.commandButtonText}>Back to Hubs</Text>
        </Pressable>
      </View>

      {analyticsSectionState === "error" ? (
        <AnalyticsRecoveryCard
          eyebrow="Directory"
          title={analyticsSectionTitle}
          body={freshness.sourceCaption(analyticsSectionBody)}
          tone="danger"
          primaryAction={freshness.retryAction}
          secondaryAction={null}
        />
      ) : null}

      {analyticsSectionState !== "empty" ? (
        // The destinations are static links, so they stay usable while the
        // directory payload loads or fails; each screen reports its own data.
        <View {...desktopLayout("hub-rows")} style={styles.grid}>
          {standardRows.map((row, rowIndex) => (
            <View key={`analytics-row-${rowIndex}`} style={styles.gridRow}>
              {row.map((card) => (
                <AnalyticsCard key={card.key} card={card} fullWidth={row.length === 1} />
              ))}
            </View>
          ))}

          {insightsCard ? (
            <View style={styles.gridRow}>
              <AnalyticsCard
                card={insightsCard}
                fullWidth
              />
            </View>
          ) : null}
        </View>
      ) : (
        // Setup states (no players, no games) replace the destinations: there
        // is nothing behind them yet.
        <AnalyticsRecoveryCard
          eyebrow="Directory"
          title={analyticsSectionTitle}
          body={error ? freshness.sourceCaption(analyticsSectionBody) : analyticsSectionBody}
          tone={error ? "danger" : recoveryState.kind === "none" ? "info" : "warning"}
          primaryAction={freshness.retryAction ?? analyticsPrimaryAction}
          secondaryAction={freshness.retryAction ? null : analyticsSecondaryAction}
        />
      )}
    </PageShell>
  );
}

const styles = StyleSheet.create({
  pageContent: {
    gap: 10,
  },
  commandRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  commandButton: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center",
    borderBottomWidth: 2,
    borderBottomColor: MOONRAKERS_PALETTE.accent,
    paddingHorizontal: 8,
  },
  commandButtonText: {
    color: MOONRAKERS_PALETTE.accent,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.35,
  },
  grid: {
    gap: 8,
  },
  gridRow: {
    flexDirection: "row",
    gap: 8,
  },
  card: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderBottomWidth: 4,
    borderBottomColor: MOONRAKERS_PALETTE.deep,
    borderRadius: 22,
    backgroundColor: MOONRAKERS_PALETTE.surface,
  },
  cardLink: {
    flexGrow: 1,
    alignItems: "flex-start",
    justifyContent: "center",
    gap: 8,
    padding: 12,
    borderWidth: 2,
    borderRadius: 21,
    borderColor: "transparent",
  },
  cardLinkWide: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  cardLinkWithGlossary: {
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  linkHovered: {
    backgroundColor: "rgba(255,255,255,0.07)",
    borderColor: "rgba(255,255,255,0.22)",
  },
  linkPressed: {
    backgroundColor: "rgba(0,0,0,0.19)",
    transform: [{ translateY: 2 }, { scale: 0.99 }],
  },
  cardTitleRow: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  cardTitleRowWide: {
    flex: 1,
  },
  cardTitle: {
    flexShrink: 1,
    color: MOONRAKERS_PALETTE.text,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "900",
  },
  cardChevron: {
    fontSize: 24,
    lineHeight: 24,
  },
  cardGlossary: {
    borderTopWidth: 1,
  },
  cardGlossaryLink: {
    alignSelf: "stretch",
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 2,
    borderColor: "transparent",
    borderBottomLeftRadius: 21,
    borderBottomRightRadius: 21,
  },
  cardGlossaryText: {
    color: MOONRAKERS_PALETTE.accent,
    fontSize: 13,
    lineHeight: 18,
    textDecorationLine: "underline",
  },
});
