import React from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import AiCrewGamesLink from "@/components/online-game/AiCrewGamesLink";
import OnlineDataLink from "@/components/online-game/OnlineDataLink";
import PlayOnlineButton from "@/components/online-game/PlayOnlineButton";
import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { useOnlineImportStore } from "@/lib/online-game/importOnlineGames";
import { buildOnlineGameLink } from "@/lib/online-game/onlineGameLink";
import { useAuthSession } from "@/store/useStore";
import { colors as themeColors } from "@/theme/colors";
import { buildOnlineGameRoute } from "@/utils/appRoutes";

const countGames = (count: number) => `${count} online ${count === 1 ? "game" : "games"}`;

/** Where people play online, and where finished online games come in: Home and History. */
export default function OnlineGameCard({ launch = false }: { launch?: boolean }) {
  const router = useRouter();
  const profileId = useAuthSession()?.user?.id;
  const imported = useOnlineImportStore();
  const isMine = Boolean(profileId) && imported.profileId === profileId;
  const added = isMine ? imported.added : 0;
  const waiting = isMine ? imported.waiting : [];
  const [next] = waiting;

  return (
    <>
      {launch && (
        <SectionCard title="Online Game" plainTitle>
          <PlayOnlineButton launch />
        </SectionCard>
      )}
      <SectionCard title={launch ? "Import" : "Online table"} plainTitle>
        <View style={styles.actions}>
          {!launch && <PlayOnlineButton />}
          {added > 0 ? (
            <Text style={styles.note} accessibilityLiveRegion="polite">
              {`${countGames(added)} added to your profile.`}
            </Text>
          ) : null}
          {next ? (
            <>
              <Text style={styles.note}>
                {`${countGames(waiting.length)} ${waiting.length === 1 ? "has" : "have"} unlinked players. Only players you add manually need a passcode.`}
              </Text>
              <ActionButton
                title="Choose unlinked players"
                onPress={() => router.push(buildOnlineGameRoute(buildOnlineGameLink(next)))}
              />
            </>
          ) : null}
          <ActionButton
            title="Paste game link"
            variant="secondary"
            onPress={() => router.push(buildOnlineGameRoute())}
          />
          <OnlineDataLink />
          <AiCrewGamesLink />
        </View>
      </SectionCard>
    </>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: 10,
  },
  note: {
    color: themeColors.text.body,
    fontSize: 14,
  },
});
