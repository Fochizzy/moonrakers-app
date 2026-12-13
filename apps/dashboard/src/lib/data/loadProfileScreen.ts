import { getPlayerProfileScreen } from "@moonrakers/analytics-contract";

import { resolveCurrentPortraitAppearance } from "@/utils/playerPortraitCatalog";
import { requireDashboardAccess } from "../auth/serverAccess";
import { normalizeOptionalSearchParam } from "../readSearchParam";
import { loadProfilePortraits } from "./loadProfilePortraits";
import { reconcileViewerRollup } from "./reconcileViewerRollup";
import { createAnalyticsRpcClient } from "./rpcClient";

type LoadProfileScreenInput = {
  focusPlayerId?: string | null;
  opponentId?: string | null;
};

export async function loadProfileScreen(input: LoadProfileScreenInput = {}) {
  const { supabase, userId } = await requireDashboardAccess();
  const client = createAnalyticsRpcClient(supabase);
  // `?opponentId=` arrives as an empty string, which is not null and is not a
  // uuid either — Postgres rejects the call before the function body runs.
  const focusPlayerId = normalizeOptionalSearchParam(input.focusPlayerId, {
    emptyValues: ["none"],
  });
  reconcileViewerRollup(supabase, userId, focusPlayerId);

  const payload = await getPlayerProfileScreen(client, {
    profileId: userId,
    focusPlayerId,
    opponentId: normalizeOptionalSearchParam(input.opponentId, {
      emptyValues: ["none"],
    }),
  });
  const { hero } = payload;
  if (!hero.id) return payload;

  const portraits = await loadProfilePortraits(supabase, [hero.id]);
  return {
    ...payload,
    hero: { ...hero, ...resolveCurrentPortraitAppearance(hero, portraits.get(hero.id)) },
  };
}
