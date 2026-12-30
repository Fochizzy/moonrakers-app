import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { getCardSimulations, type CardSimulations } from "@moonrakers/analytics-contract";

// Simulation totals are public and independent of the signed-in player's reports.
export function useCardSimulations(enabled = true, withHistory = false) {
  const [live, setLive] = useState<CardSimulations | null>();
  const request = useRef(0);
  const refresh = useCallback(async () => {
    if (!enabled || AppState.currentState !== "active") return;
    const id = ++request.current;
    const snapshot = await getCardSimulations(withHistory).catch(() => null);
    if (id === request.current) setLive(snapshot);
  }, [enabled, withHistory]);

  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    void refresh();
    const timer = setInterval(refresh, 90_000);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void refresh();
    });
    return () => {
      request.current++;
      clearInterval(timer);
      subscription.remove();
    };
  }, [enabled, refresh]));

  return { live: enabled ? live : undefined, refresh };
}
