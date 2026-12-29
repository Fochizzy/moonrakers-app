import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import { desktopLayout } from "@/components/web/desktopLayout";
import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import HubTileCard from "@/components/ui/HubTileCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { useStore } from "@/store/useStore";
import { getPlayersHubCards } from "@/utils/appHubs";
import { buildHomeRoute, buildPlayerProfileRoute } from "@/utils/appRoutes";
import { resolveCurrentPortraitAppearance } from "@/utils/playerPortraitCatalog";
import { resolvePlayerIconArtwork } from "@/utils/playerPortraits";

export default function PlayersScreen() {
  const router = useRouter();
  const cards = useMemo(() => getPlayersHubCards(), []);
  const players = useStore((state) => (Array.isArray(state?.players) ? state.players : []));
  const groups = useStore((state) => (Array.isArray(state?.groups) ? state.groups : []));
  const authProfile = useStore((state) => state.authProfile);
  const authUserId = useStore((state) => state.authSession?.user?.id);
  const signedInPlayerId = authProfile?.id ?? authUserId;
  const rosterPlayer = players.find((player) => player.id === signedInPlayerId);
  const savedAppearance = resolveCurrentPortraitAppearance(rosterPlayer, {
    color: authProfile?.favorite_color,
    assignedCardArtIndex: authProfile?.assigned_card_art_index,
  });
  const playerArtwork = signedInPlayerId
    ? resolvePlayerIconArtwork({ id: signedInPlayerId, ...savedAppearance }).source
    : undefined;

  return (
    <PageShell preset="quiet" density="compact">
      <HeroCard
        title="Players"
        size="compact"
        variant="stat"
        headerAction={
          <ActionButton
            title="Back to Hubs"
            variant="secondary"
            onPress={() => router.push(buildHomeRoute("hubs"))}
          />
        }
      >
        <View style={styles.heroMetaRow}>
          <MetricPill label="Players" value={players.length} />
          <MetricPill label="Groups" value={groups.length} />
        </View>
      </HeroCard>

      {signedInPlayerId ? (
        <ActionButton
          title="My Profile"
          variant="secondary"
          onPress={() => router.push(buildPlayerProfileRoute(signedInPlayerId))}
        />
      ) : null}

      <SectionCard>
        <View {...desktopLayout("tiles")} style={styles.grid}>
          {cards.map((card) => (
            <HubTileCard
              key={card.key}
              description={card.description}
              iconKey={card.iconKey ?? null}
              artwork={card.key === "cards" ? playerArtwork : undefined}
              layout={card.key === "cards" ? "graphic-horizontal" : card.iconKey ? "graphic" : "text"}
              title={card.title}
              badge={card.bestFor}
              style={[
                card.iconKey ? styles.surfaceTileGraphic : styles.surfaceTileText,
                card.key === "cards" ? styles.surfaceTileWide : null,
              ]}
              href={card.route}
            />
          ))}
        </View>
      </SectionCard>
    </PageShell>
  );
}

function MetricPill({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.metricPill}>
      <Text variant="metricLabel">{label}</Text>
      <Text variant="metricValue">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heroMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  metricPill: {
    minWidth: 94,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    gap: 4,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
  },
  surfaceTileGraphic: {
    minHeight: 172,
  },
  surfaceTileText: {
    minHeight: 144,
  },
  surfaceTileWide: {
    flexBasis: "100%",
    minHeight: 164,
  },
});
