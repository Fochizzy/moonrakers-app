import type { AppIconKey } from "@/utils/iconAccess";
import { APP_ROUTES, type AppRoute } from "@/utils/appRoutes";

export type HubCard = {
  key: string;
  title: string;
  description: string;
  route: AppRoute;
  iconKey?: AppIconKey | null;
  /** A plain vector symbol, for cards without artwork. */
  symbol?: "analytics-outline";
  layout?: "graphic" | "text" | "graphic-horizontal";
  fullWidth?: boolean;
  eyebrow?: string;
  bestFor?: string;
};

const ANALYTICS_HUB_CARDS: HubCard[] = [
  {key:"combos",title:"Combos",description:"Pairs, trios and four-card loadouts",route:APP_ROUTES.combos,symbol:"analytics-outline"},
  {
    key: "card-rankings",
    title: "Card Rankings",
    description: "Card grades and play evidence",
    route: APP_ROUTES.cardRankings,
    symbol: "analytics-outline",
  },
  {
    key: "flight-statistics",
    title: "Flight statistics",
    description: "Contracts, trades and card ratings",
    route: APP_ROUTES.flightStatistics,
    symbol: "analytics-outline",
  },
  {
    key: "compare",
    title: "Compare",
    description: "Rivalries",
    route: APP_ROUTES.compare,
    iconKey: "compare",
    eyebrow: "Matchup",
    bestFor: "Rivalry reads",
  },
  {
    key: "charts",
    title: "Chart Explorer",
    description: "Question-first charts",
    route: APP_ROUTES.charts,
    iconKey: "charts",
    eyebrow: "Browse",
    bestFor: "Pattern reads",
  },
  {
    key: "stats",
    title: "League Stats",
    description: "League totals",
    route: APP_ROUTES.stats,
    iconKey: "statistics",
    eyebrow: "Summary",
    bestFor: "League totals",
  },
  {
    key: "elo",
    title: "ELO Ratings",
    description: "Ratings history",
    route: APP_ROUTES.elo,
    iconKey: "elo",
    eyebrow: "Trend",
    bestFor: "Ratings",
  },
  {
    key: "quarterly-trends",
    title: "Quarterly Trends",
    description: "Quarter vs all time",
    route: APP_ROUTES.quarterlyTrends,
    iconKey: "missionHub",
    eyebrow: "Quarter",
    bestFor: "Form reads",
  },
  {
    key: "game-coach",
    title: "Game Coach",
    description: "Turns that decided games",
    route: APP_ROUTES.gameCoach,
    // A plain symbol: new features carry no publisher art.
    symbol: "analytics-outline",
    eyebrow: "Review",
    bestFor: "Game reviews",
  },
  {
    key: "insights",
    title: "Performance Insights",
    description: "Meta signals",
    route: APP_ROUTES.insights,
    iconKey: "ships",
    eyebrow: "Meta",
    bestFor: "Signals",
  },
];

export const PROFILE_MANAGEMENT_CARD: HubCard = {
  key: "profile-management",
  title: "Account & Groups",
  description: "Username, passcode & groups",
  route: APP_ROUTES.roster,
  iconKey: "addRemoves",
  eyebrow: "Account",
  layout: "graphic-horizontal",
  fullWidth: true,
};

const PLAYERS_HUB_CARDS: HubCard[] = [
  {
    key: "roster",
    title: PROFILE_MANAGEMENT_CARD.title,
    description: "",
    route: APP_ROUTES.roster,
    iconKey: "addRemoves",
    eyebrow: "Manage",
  },
  {
    key: "directory",
    title: "Player Directory",
    description: "",
    route: APP_ROUTES.playerDirectory,
    iconKey: "profile",
    eyebrow: "Browse",
  },
  {
    key: "cards",
    title: "Player Cards",
    description: "",
    route: APP_ROUTES.playerCards,
    iconKey: "playerCard",
    eyebrow: "Gallery",
  },
];

const BRIDGE_DESTINATIONS: HubCard[] = [
  {
    key: "history",
    title: "Game History",
    description: "",
    route: APP_ROUTES.history,
    iconKey: "history",
    eyebrow: "Archive",
    bestFor: "Past sessions",
  },
  {
    key: "analytics",
    title: "Analytics",
    description: "",
    route: APP_ROUTES.analytics,
    iconKey: "reactorCard",
    eyebrow: "Data",
    bestFor: "League reads",
  },
  {
    key: "players",
    title: "Players",
    description: "",
    route: APP_ROUTES.players,
    iconKey: "shieldCard",
    eyebrow: "Roster",
    bestFor: "People surfaces",
  },
  {
    key: "definitions",
    title: "Definitions",
    description: "",
    route: APP_ROUTES.definitions,
    iconKey: "thrusterCard",
    eyebrow: "Reference",
    bestFor: "Metric lookup",
  },
  PROFILE_MANAGEMENT_CARD,
];

function clone(cards: HubCard[]) {
  return cards.map((card) => ({ ...card }));
}

export function getAnalyticsHubCards() {
  return clone(ANALYTICS_HUB_CARDS);
}

export function getPlayersHubCards() {
  return clone(PLAYERS_HUB_CARDS);
}

export function getBridgeDestinations() {
  return clone(BRIDGE_DESTINATIONS);
}
