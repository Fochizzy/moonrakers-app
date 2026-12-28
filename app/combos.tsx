import React from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import ActionButton from "@/components/ui/ActionButton";
import ComboGuide from "@/components/analytics/ComboGuide";
import { useAuthSession } from "@/store/useStore";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import { colors } from "@/theme/colors";
import { APP_ROUTES } from "@/utils/appRoutes";

export default function CombosScreen() {
  const router = useRouter();
  const profile = useAuthSession()?.user.id ?? null;
  return <SafeAreaView style={{flex:1,backgroundColor:colors.background.primary}} edges={["top","left","right","bottom"]}>
    <View style={{flexDirection:"row",justifyContent:"space-between",paddingHorizontal:12,gap:8}}>
      <ActionButton title="Back" variant="ghost" onPress={()=>goBackOrReplace(router,APP_ROUTES.home)}/>
      <ActionButton title="Card Rankings" variant="ghost" onPress={()=>router.push(APP_ROUTES.cardRankings)}/>
    </View>
    <ComboGuide key={profile ?? "guest"} profile={profile}/>
  </SafeAreaView>;
}
