import React from "react";
import { useRouter } from "expo-router";

import ActionButton from "@/components/ui/ActionButton";
import { useHasOnlineData } from "@/lib/online-data/useOnlineDataLink";
import { buildOnlineDataRoute } from "@/utils/appRoutes";

/** The way to the online game data page. Hidden until there is some. */
export default function OnlineDataLink() {
  const router = useRouter();
  if (!useHasOnlineData()) return null;
  return (
    <ActionButton
      title="Online game data"
      variant="ghost"
      onPress={() => router.push(buildOnlineDataRoute())}
    />
  );
}
