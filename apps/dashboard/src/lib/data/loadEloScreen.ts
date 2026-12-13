import { getEloScreen } from "@moonrakers/analytics-contract";

import { resolveCurrentPortraitAppearance } from "@/utils/playerPortraitCatalog";
import { requireDashboardAccess } from "../auth/serverAccess";
import { normalizeOptionalSearchParam } from "../readSearchParam";
import { loadProfilePortraits } from "./loadProfilePortraits";
import { reconcileViewerRollup } from "./reconcileViewerRollup";
import { createAnalyticsRpcClient } from "./rpcClient";

type LoadEloScreenInput = {
  focusPlayerId?: string | null;
  opponentId?: string | null;
  sortKey?: string | null;
};

export async function loadEloScreen(input: LoadEloScreenInput = {}) {
  const { supabase, userId } = await requireDashboardAccess();
  const client = createAnalyticsRpcClient(supabase);
  // The in-page form submits `opponentId=` for "Any rival", and an empty
  // string is not null: forwarding it made Postgres reject the whole call
  // while casting '' to uuid.
  const focusPlayerId = normalizeOptionalSearchParam(input.focusPlayerId, {
    emptyValues: ["none"],
  });
  reconcileViewerRollup(supabase, userId, focusPlayerId);

  const payload = await getEloScreen(client, {
    profileId: userId,
    focusPlayerId,
    opponentId: normalizeOptionalSearchParam(input.opponentId, {
      emptyValues: ["none"],
    }),
    sortKey: normalizeOptionalSearchParam(input.sortKey),
  });
  const quarters = payload.quarterlyLeaderboards;
  const rows = [...payload.leaderboardRows, ...(quarters ?? []).flatMap((quarter) => quarter.rows)];
  if (!rows.length) return payload;

  const portraits = await loadProfilePortraits(supabase, rows.map((row) => row.playerId));
  const useSavedPortrait = (row: (typeof rows)[number]) => ({
    ...row,
    ...resolveCurrentPortraitAppearance(row, portraits.get(row.playerId)),
  });
  return {
    ...payload,
    leaderboardRows: payload.leaderboardRows.map(useSavedPortrait),
    quarterlyLeaderboards: quarters?.map((quarter) => ({
      ...quarter,
      rows: quarter.rows.map(useSavedPortrait),
    })),
  };
}
