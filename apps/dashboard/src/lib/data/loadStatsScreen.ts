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
  const client = createAnalyticsRpcClient(supabase);
  const focusPlayerId = normalizeOptionalSearchParam(input.focusPlayerId);
  reconcileViewerRollup(supabase, userId, focusPlayerId);

  return getStatsScreen(client, {
    profileId: userId,
    focusPlayerId,
  });
}
