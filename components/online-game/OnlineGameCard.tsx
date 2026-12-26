import React from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import AiCrewGamesLink from "@/components/online-game/AiCrewGamesLink";
import OnlineDataLink from "@/components/online-game/OnlineDataLink";
import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import { buildOnlineGameRoute } from "@/utils/appRoutes";

/** Where people look to log a finished online game: Home and History. */
export default function OnlineGameCard() {
  const router = useRouter();
  return (
    <SectionCard title="Played online?" plainTitle>
      <View style={styles.actions}>
        <ActionButton
          title="Paste game link"
          variant="secondary"
          onPress={() => router.push(buildOnlineGameRoute())}
        />
        <OnlineDataLink />
        <AiCrewGamesLink />
      </View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: 10,
  },
});
