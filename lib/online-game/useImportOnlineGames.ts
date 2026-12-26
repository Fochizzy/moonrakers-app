import { useEffect, useMemo } from "react";

import { useAnalyticsRefreshTick } from "@/lib/cloud/analytics/useAnalyticsRefreshTick";
import { importOnlineGames } from "@/lib/online-game/importOnlineGames";
import { supabase } from "@/lib/supabase";
import {
  useAuthBootstrapStatus,
  useAuthProfile,
  useAuthSession,
  useGroups,
  usePlayers,
  type Player,
} from "@/store/useStore";
import { filterGroupsForSignedInPlayer } from "@/utils/homeCommandSelection";
import { buildCloudPlayableCommandDirectory } from "@/utils/registeredProfilePlayer";

const MIN_WAIT_MS = 30_000;
let lastLook = { profileId: "", at: 0 };

/**
 * Brings in games finished on the online table by this account, whenever Home
 * opens or the app comes back to the front.
 */
export function useImportOnlineGames() {
  const session = useAuthSession();
  const profile = useAuthProfile();
  const ready = useAuthBootstrapStatus() === "ready" && Boolean(profile?.player_name);
  const tick = useAnalyticsRefreshTick();
  const rawPlayers = usePlayers();
  const rawGroups = useGroups();
  const directory = useMemo(
    () => buildCloudPlayableCommandDirectory<Player, (typeof rawGroups)[number]>(rawPlayers, rawGroups),
    [rawPlayers, rawGroups],
  );

  useEffect(() => {
    if (!ready || !session || !profile) return;
    const profileId = session.user.id;
    if (lastLook.profileId === profileId && Date.now() - lastLook.at < MIN_WAIT_MS) return;
    lastLook = { profileId, at: Date.now() };
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session || data.session.user.id !== profileId) return;
      await importOnlineGames({
        session,
        accessToken: data.session.access_token,
        me: { id: profileId, name: profile.player_name, displayName: profile.display_name },
        players: directory.players,
        groups: filterGroupsForSignedInPlayer(directory.groups, profileId),
      });
    })().catch((error) => {
      // Nothing is lost: the table keeps the games for the next look.
      console.warn("Looking for online games failed:", error);
    });
  }, [directory, profile, ready, session, tick]);
}
