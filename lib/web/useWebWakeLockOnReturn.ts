import { useEffect, useId } from "react";
import { Platform } from "react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";

import { reacquireWakeLockOnReturn } from "@/lib/web/wakeLockOnReturn";

/**
 * Pairs with useKeepAwake on web: the browser drops the screen lock whenever
 * the tab is hidden, so this takes it again under its own tag each time the
 * page comes back. Does nothing on native, where the OS keeps the lock.
 */
export function useWebWakeLockOnReturn() {
  const tag = useId();

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") {
      return undefined;
    }

    return reacquireWakeLockOnReturn(document, {
      activate: () => activateKeepAwakeAsync(tag),
      release: () => deactivateKeepAwake(tag),
    });
  }, [tag]);
}
