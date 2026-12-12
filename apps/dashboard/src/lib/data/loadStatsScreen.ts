import { getStatsScreen } from "@moonrakers/analytics-contract";

import { requireDashboardAccess } from "../auth/serverAccess";
import { normalizeOptionalSearchParam } from "../readSearchParam";
import { reconcileViewerRollup } from "./reconcileViewerRollup";
import { createAnalyticsRpcClient } from "./rpcClient";

type LoadStatsScreenInput = {
  focusPlayerId?: string | null;
};

export async function loadStatsScreen(input: LoadStatsScreenInput = {}) {
  const { supabase, userId } = await requireDashboardAccess();
  await reconcileViewerRollup(supabase);
  const client = createAnalyticsRpcClient(supabase);

  return getStatsScreen(client, {
    profileId: userId,
    focusPlayerId: normalizeOptionalSearchParam(input.focusPlayerId),
  });
}
