import { getFinalBuilds } from "@moonrakers/analytics-contract";
import { GameSummaryView } from "@/components/games/GameSummaryView";
import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";
import { requireDashboardAccess } from "@/lib/auth/serverAccess";
import { createAnalyticsRpcClient } from "@/lib/data/rpcClient";
import { loadGameDetail } from "@/lib/data/loadGameDetail";
import { buildGameSummary } from "@/lib/games/gameSummary";

export default async function GameSummaryPage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;
  const detail = await loadGameDetail(decodeURIComponent(gameId));

  if (!detail) {
    return (
      <section className="view-stack">
        <EmptyStatePanel
          copy="That saved game is not available to this account. Open a game from History to read its summary."
          eyebrow="Game Summary"
          title="Game not found"
        />
      </section>
    );
  }

  const { supabase } = await requireDashboardAccess();
  const builds = await getFinalBuilds(createAnalyticsRpcClient(supabase), detail.game.id)
    .catch(() => "failed" as const);

  return (
    <GameSummaryView
      builds={builds}
      gameId={detail.game.id}
      summary={buildGameSummary(detail.game)}
    />
  );
}
