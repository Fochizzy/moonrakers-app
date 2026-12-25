import React, { useMemo, useState } from "react";
import { useRouter } from "expo-router";

import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import { useGames } from "@/store/useStore";
import { buildSummaryRoute } from "@/utils/appRoutes";
import { findRecentGame } from "@/utils/gameCoachPresentation";

/** Finishing a game lands on Home, so the way to its coach waits here for a day. */
export default function LastGameCoachLink() {
  const router = useRouter();
  const games = useGames();
  const [openedAt] = useState(() => Date.now());
  const game = useMemo(
    () => findRecentGame(Array.isArray(games) ? games : [], openedAt),
    [games, openedAt],
  );

  if (!game) return null;
  return (
    <SectionCard eyebrow="Last Game" title="See what decided it" plainTitle>
      <ActionButton
        title="Open Game Coach"
        variant="secondary"
        onPress={() => router.push(buildSummaryRoute(game.id))}
      />
    </SectionCard>
  );
}
