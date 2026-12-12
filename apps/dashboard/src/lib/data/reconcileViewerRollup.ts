type SupabaseRpcLike = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ error: unknown }>;
};

/**
 * Brings the signed-in player's cached analytics up to date before a page
 * reads them, as the mobile app does before its first analytics load
 * (lib/cloud/analytics/reconcileStaleRollup.ts).
 *
 * The rollups are caches and can fall behind: a finish-game refresh that never
 * ran, a correction, or another player's account deletion whose best-effort
 * clean-up was skipped. That last case would otherwise leave the deleted
 * player's real name in this player's head-to-head, rivalries and game
 * history for as long as they only use the web dashboard. The server rebuilds
 * only what is actually stale, so the usual cost is a few small queries.
 *
 * Never fatal: if it fails, the page still renders the older numbers.
 */
export async function reconcileViewerRollup(supabase: SupabaseRpcLike) {
  try {
    const { error } = await supabase.rpc("reconcile_stale_rollup", {});
    if (error) {
      console.warn("[reconcile] reconcile_stale_rollup failed; analytics may be stale", error);
    }
  } catch (error) {
    console.warn("[reconcile] reconcile_stale_rollup threw; analytics may be stale", error);
  }
}
