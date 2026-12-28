import React from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import GameCoachView, { useWideCoach, type GameCoachParams } from "@/components/analytics/coach/GameCoachView";
import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import { APP_ROUTES } from "@/utils/appRoutes";

export default function GameCoachScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<GameCoachParams>();
  const wide = useWideCoach();

  return (
    <PageShell preset="analytics" density="compact" contentContainerStyle={wide && { width: "100%", maxWidth: 1480, alignSelf: "center", padding: 24, gap: 18 }}>
      <HeroCard
        eyebrow="Game Coach"
        title="Prestige Chief"
        subtitle="See how each past game was won, and which turns decided it."
        size="compact"
        headerAction={
          <ActionButton
            title="Back"
            variant="ghost"
            onPress={() => goBackOrReplace(router, APP_ROUTES.analytics)}
          />
        }
      />
      <GameCoachView key={[params.gameId,params.view,params.flightTurn,params.event,params.size].join("/")} params={params} />
    </PageShell>
  );
}
