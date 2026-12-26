import React from "react";
import { Alert, Linking } from "react-native";

import ActionButton from "@/components/ui/ActionButton";
import type { OnlineGameLog } from "@/lib/online-game/onlineGameLog";
import { buildOnlineReplayLink } from "@/lib/online-game/onlineGameLink";

/** Opens the game move by move on the online table. Hidden for games without a replay. */
export default function WatchReplayButton({ log }: { log: OnlineGameLog | null | undefined }) {
  const replay = log?.replay;
  if (!replay) return null;
  return (
    <ActionButton
      title="Watch the replay"
      onPress={() => {
        Linking.openURL(buildOnlineReplayLink(replay)).catch(() => {
          Alert.alert("Couldn't open the replay", "Check your connection and try again.");
        });
      }}
    />
  );
}
