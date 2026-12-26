import { useEffect } from "react";
import { create } from "zustand";

import { hasOnlineGameLogs } from "@/lib/online-data/onlineGameLogs";
import { useAuthSession } from "@/store/useStore";

/** Whose online data is known to exist. Never carried over to another account. */
const useKnown = create<{ profileId: string | null; has: boolean }>(() => ({
  profileId: null,
  has: false,
}));

/** A log was just saved, so the page has something to show. */
export function noteOnlineDataSaved(profileId: string) {
  useKnown.setState({ profileId, has: true });
}

/** True once this player has a logged online game with its card log. */
export function useHasOnlineData() {
  const profileId = useAuthSession()?.user?.id ?? null;
  const known = useKnown();

  useEffect(() => {
    if (!profileId || useKnown.getState().profileId === profileId) return;
    useKnown.setState({ profileId, has: false });
    hasOnlineGameLogs()
      .then((has) => {
        if (has && useKnown.getState().profileId === profileId) noteOnlineDataSaved(profileId);
      })
      .catch(() => {
        // Ask again the next time the link is shown.
        const current = useKnown.getState();
        if (current.profileId === profileId && !current.has) useKnown.setState({ profileId: null });
      });
  }, [profileId]);

  return Boolean(profileId) && known.profileId === profileId && known.has;
}
