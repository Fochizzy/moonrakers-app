import React from "react";
import { useRouter } from "expo-router";

import ActionButton from "@/components/ui/ActionButton";
import { useAiCrewGames } from "@/lib/ai-crew-games/aiCrewGamesStore";
import { buildAiCrewGamesRoute } from "@/utils/appRoutes";

/**
 * The way to the AI crew games page. It renders nothing at all until this
 * player has a saved AI crew game: not while loading, and not on an error.
 */
export default function AiCrewGamesLink() {
  const router = useRouter();
  const { games } = useAiCrewGames();

  if (!games.length) return null;
  return (
    <ActionButton
      title="AI crew games"
      variant="ghost"
      onPress={() => router.push(buildAiCrewGamesRoute())}
    />
  );
}
