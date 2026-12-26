import { useEffect } from "react";
import { useRouter } from "expo-router";

import { takePendingConnect, takePendingGameLink } from "@/lib/online-game/onlineGameMemory";
import { useAuthBootstrapStatus, useAuthProfile } from "@/store/useStore";
import { buildConnectOnlineRoute, buildOnlineGameRoute } from "@/utils/appRoutes";

/** Signing in lands on Home. This goes on to the game link that asked for it. */
export function useResumeGameLink() {
  const router = useRouter();
  const signedIn = useAuthBootstrapStatus() === "ready";
  const profile = useAuthProfile();
  const ready = signedIn && Boolean(profile?.player_name);

  useEffect(() => {
    if (!ready) return;
    void takePendingGameLink().then((link) => {
      if (link) router.push(buildOnlineGameRoute(link));
    });
    void takePendingConnect().then((back) => {
      if (back !== null) router.push(buildConnectOnlineRoute(back));
    });
  }, [ready, router]);
}
