import { after } from "next/server";

type SupabaseRpcLike = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ error: unknown }>;
};

/**
 * Starts the server's staleness checks for the analytics a page shows,
 * without making the page wait for them.
 *
 * reconcile_stale_rollup brings the signed-in player's own cache up to date,
 * as the mobile app does (lib/cloud/analytics/reconcileStaleRollup.ts): a
 * finish-game refresh that never ran, a correction, or a cache that still
 * names a deleted account. reconcile_viewed_rollup removes deleted accounts
 * from the cache of another player the page focuses on; it never rebuilds
 * their stats. Both are usually a few small queries, but a rebuild can take
 * seconds, so the page does not wait. The requests start here, while the
 * render can still read the session cookies (an `after` callback in a Server
 * Component cannot), and `after` keeps them running once the response is
 * sent (waitUntil on Cloudflare). A page can therefore show the old numbers
 * once; the next one shows the repaired cache.
 *
 * Never fatal: a failure is logged and the page renders what it has.
 */
export function reconcileViewerRollup(
  supabase: SupabaseRpcLike,
  viewerId: string,
  viewedProfileId?: string | null,
) {
  const pending = Promise.all([
    callQuietly(supabase, "reconcile_stale_rollup", {}),
    viewedProfileId && viewedProfileId !== viewerId
      ? callQuietly(supabase, "reconcile_viewed_rollup", {
          viewed_profile_id: viewedProfileId,
        })
      : null,
  ]);
  after(() => pending);
}

async function callQuietly(
  supabase: SupabaseRpcLike,
  name: string,
  args: Record<string, unknown>,
) {
  try {
    const { error } = await supabase.rpc(name, args);
    if (error) {
      console.warn(`[reconcile] ${name} failed; analytics may be stale`, error);
    }
  } catch (error) {
    console.warn(`[reconcile] ${name} threw; analytics may be stale`, error);
  }
}
