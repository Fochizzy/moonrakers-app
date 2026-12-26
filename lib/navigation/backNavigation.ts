import type { Href } from "expo-router";

import {
  APP_ROUTES,
  buildHistoryRoute,
  buildHomeRoute,
} from "@/utils/appRoutes";

/** The router methods an in-app Back button needs; useRouter() fits. */
export type BackNavigator = {
  back: () => void;
  canGoBack: () => boolean;
  replace: (href: Href) => void;
};

/**
 * For in-app Back buttons: go back when there is a previous screen, otherwise
 * replace this screen with `fallback`. In a browser, a refresh or an opened
 * link starts the stack at the current screen, where router.back() does
 * nothing. Native flows normally have a previous screen, so there this stays
 * router.back().
 */
export function goBackOrReplace(router: BackNavigator, fallback: Href) {
  if (router.canGoBack()) {
    router.back();
    return;
  }

  router.replace(fallback);
}

/**
 * Where the Definitions screen's "Back to <source>" button lands when there is
 * nothing to go back to. The labels come from resolveDefinitionSourceLabel in
 * utils/appRoutes.ts; an unknown label lands on Command, like the button shown
 * when there is no source.
 */
export function resolveDefinitionsBackFallback(
  sourceLabel: string | null | undefined,
): Href {
  switch (String(sourceLabel ?? "").trim()) {
    case "Analytics":
      return APP_ROUTES.analytics;
    case "Stats":
      return APP_ROUTES.stats;
    case "ELO":
      return APP_ROUTES.elo;
    case "Trends":
      return APP_ROUTES.quarterlyTrends;
    case "Insights":
      return APP_ROUTES.insights;
    case "Player Cards":
      return APP_ROUTES.playerCards;
    case "Player Profile":
      return APP_ROUTES.playerDirectory;
    case "Summary":
      // A summary needs its game id, which the label doesn't carry.
      return buildHistoryRoute();
    case "Game Coach":
      return APP_ROUTES.gameCoach;
    case "Compare":
      return APP_ROUTES.compare;
    case "Charts":
      return APP_ROUTES.charts;
    case "Players":
      return APP_ROUTES.players;
    default:
      return buildHomeRoute();
  }
}
