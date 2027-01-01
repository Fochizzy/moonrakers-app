import React, { useState } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { comboBasis, comboCount, comboStage, strategyTableSize } from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import PageShell from "@/components/ui/PageShell";
import SegmentedControl from "@/components/ui/SegmentedControl";
import ComboGuide from "@/components/analytics/ComboGuide";
import ComboSteps from "@/components/analytics/insights/ComboSteps";
import { useAuthSession } from "@/store/useStore";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import { colors } from "@/theme/colors";
import { APP_ROUTES } from "@/utils/appRoutes";

const views = [{key:"guide",label:"Combo guide"},{key:"steps",label:"What the next card adds"}] as const;
type Params = {view?:string;size?:string;scope?:string;stage?:string;basis?:string;count?:string};

export default function CombosScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<Params>();
  const profile = useAuthSession()?.user.id ?? null;
  const [view,setView] = useState<typeof views[number]["key"]>(params.view === "steps" ? "steps" : "guide");
  return <SafeAreaView style={{flex:1,backgroundColor:colors.background.primary}} edges={["top","left","right","bottom"]}>
    <View style={{flexDirection:"row",justifyContent:"space-between",paddingHorizontal:12,gap:8}}>
      <ActionButton title="Back" variant="ghost" onPress={()=>goBackOrReplace(router,APP_ROUTES.home)}/>
      <ActionButton title="Build your own" variant="ghost" onPress={()=>router.push(APP_ROUTES.buildLab)}/>
      <ActionButton title="Card Rankings" variant="ghost" onPress={()=>router.push(APP_ROUTES.cardRankings)}/>
    </View>
    <SegmentedControl items={views} value={view} onChange={setView}/>
    {view === "guide" ? <ComboGuide key={profile ?? "guest"} profile={profile}/> :
      <PageShell preset="analytics" density="compact" contentContainerStyle={{width:"100%",maxWidth:1100,alignSelf:"center"}}>
        <ComboSteps initialSize={strategyTableSize(params.size)} initialScope={params.scope === "yours" ? "yours" : "global"} initialStage={comboStage(params.stage)}
          initialBasis={comboBasis(params.basis)} initialCount={comboCount(params.count)}/>
      </PageShell>}
  </SafeAreaView>;
}
