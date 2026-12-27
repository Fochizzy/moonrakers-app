import { useCallback, useMemo } from "react";
import { useFocusEffect } from "expo-router";
import { AppState } from "react-native";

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

/**
 * Brings in games finished on the online table by this account, whenever Home
 * opens or the app comes back to the front.
 */
export function useImportOnlineGames() {
  const session = useAuthSession();
  const profile = useAuthProfile();
  const ready = useAuthBootstrapStatus() === "ready" && Boolean(profile?.player_name);
  const rawPlayers = usePlayers();
  const rawGroups = useGroups();
  const directory = useMemo(
    () => buildCloudPlayableCommandDirectory<Player, (typeof rawGroups)[number]>(rawPlayers, rawGroups),
    [rawPlayers, rawGroups],
  );

  useFocusEffect(useCallback(() => {
    if (!ready || !session || !profile) return;
    const profileId = session.user.id;
    let active = true;
    const check = () => {
      if (AppState.currentState !== "active") return;
      void (async () => {
        const { data } = await supabase.auth.getSession();
        if (!active || !data.session || data.session.user.id !== profileId) return;
        await importOnlineGames({
          session,
          accessToken: data.session.access_token,
          me: { id: profileId, name: profile.player_name, displayName: profile.display_name },
          players: directory.players,
          groups: filterGroupsForSignedInPlayer(directory.groups, profileId),
        });
      })().catch((error) => {
        console.warn("Looking for online games failed:", error);
      });
    };
    check();
    const timer = setInterval(check, MIN_WAIT_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      active = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, [directory, profile, ready, session]));
}
