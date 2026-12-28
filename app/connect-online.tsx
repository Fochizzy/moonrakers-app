import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import PlayOnlineButton from "@/components/online-game/PlayOnlineButton";
import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import { savePendingConnect } from "@/lib/online-game/onlineGameMemory";
import { readTableCode } from "@/lib/online-game/onlineProfile";
import { useAuthBootstrapStatus, useAuthSession } from "@/store/useStore";
import { colors as themeColors } from "@/theme/colors";
import { buildHomeRoute } from "@/utils/appRoutes";

/** Opens the online table so that every game finished there joins this account. */
export default function ConnectOnlineScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ back?: string | string[] }>();
  const back = (Array.isArray(params.back) ? params.back[0] : params.back) ?? "";
  const code = readTableCode(back);
  const profileId = useAuthSession()?.user?.id;
  const bootstrapStatus = useAuthBootstrapStatus();

  // The app shows the login screen next and would forget where this began.
  useEffect(() => {
    if (bootstrapStatus === "ready" && !profileId) void savePendingConnect(code ? `/t/${code}` : "");
  }, [bootstrapStatus, code, profileId]);

  return (
    <PageShell preset="quiet" density="compact">
      <HeroCard
        eyebrow="Online"
        title="Play online"
        size="compact"
        headerAction={
          <ActionButton
            title="Back"
            variant="ghost"
            onPress={() => goBackOrReplace(router, buildHomeRoute("launch"))}
          />
        }
      />
      <SectionCard title="Connect this device" plainTitle>
        <View style={styles.body}>
          <Text style={styles.text}>
            Every online game you finish on this device is added to your profile by itself. Games with
            AI crew go to their own page and never count in rankings.
          </Text>
          <PlayOnlineButton code={code} />
        </View>
      </SectionCard>
    </PageShell>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 14,
  },
  text: {
    color: themeColors.text.body,
    fontSize: 15,
    lineHeight: 22,
  },
});
