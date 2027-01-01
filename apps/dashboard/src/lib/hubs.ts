import type { HubTile } from "@/components/ui/HubTileGrid";
import { APP_ROUTES, companionHref } from "./companion";

/** Mirrors the analytics hub cards in the app's `utils/appHubs.ts`. */
export const ANALYTICS_HUB_TILES: HubTile[] = [
  {
    key: "build-lab",
    eyebrow: "Armory",
    title: "Build a combination",
    description: "Put crew and ship parts together and see them graded.",
    href: "/build-lab",
  },
  {
    key: "combos",
    eyebrow: "Armory",
    title: "Combos",
    description: "Compare pairs, trios and four-card loadouts across finished games.",
    href: "/combos",
  },
  {
    key: "card-rankings",
    eyebrow: "Armory",
    title: "Card Rankings",
    description: "Crew and ship-part tiers, artwork and the evidence behind each grade.",
    href: "/card-rankings",
  },
  {
    key: "flight-statistics",
    eyebrow: "Online games",
    title: "Flight statistics",
    description: "Explore deck composition, mission outcomes, Armory trades and card effectiveness.",
    href: "/flight-statistics",
  },
  {
    key: "compare",
    eyebrow: "Matchup",
    title: "Compare",
    description: "Head-to-head reads between two players or two groups.",
    bestFor: "rivalry reads",
    href: "/compare",
  },
  {
    key: "charts",
    eyebrow: "Browse",
    title: "Charts",
    description: "Question-first chart catalog across every tracked metric.",
    bestFor: "pattern reads",
    href: "/charts",
  },
  {
    key: "stats",
    eyebrow: "Summary",
    title: "Stats",
    description: "League totals, playstyle reads, and table correlations.",
    bestFor: "league totals",
    href: "/stats",
  },
  {
    key: "elo",
    eyebrow: "Trend",
    title: "ELO",
    description: "Ratings leaderboard, history, and matchup gaps.",
    bestFor: "ratings",
    href: "/elo",
  },
  {
    key: "insights",
    eyebrow: "Meta",
    title: "Insights",
    description: "Server-authored signals about how the table is trending.",
    bestFor: "signals",
    href: "/insights",
  },
  {
    key: "quarterly-trends", title: "Quarterly trends", eyebrow: "Form",
    description: "Compare a player's recent quarter with their lifetime record.",
    href: companionHref(APP_ROUTES.quarterlyTrends),
  },
  {
    key: "pace", title: "Pace", eyebrow: "Timing",
    description: "See game lengths and median turn times by player.",
    href: companionHref(APP_ROUTES.pace),
  },
  {
    key: "game-coach", title: "Game Coach", eyebrow: "Review",
    description: "Review the turns that decided each game.",
    href: companionHref(APP_ROUTES.gameCoach),
  },
  {
    key: "online-data", title: "Online game data", eyebrow: "Table",
    description: "Explore your online games and their replays.",
    href: companionHref(APP_ROUTES.onlineData),
  },
  {
    key: "ai-crew", title: "AI crew games", eyebrow: "Records",
    description: "See your results, deck grades and coaching from games with AI crew.",
    href: companionHref(APP_ROUTES.aiCrewGames),
  },
];

/** Mirrors the players hub cards in the app's `utils/appHubs.ts`. */
export const PLAYERS_HUB_TILES: HubTile[] = [
  {
    key: "directory",
    eyebrow: "Browse",
    title: "Profiles",
    description: "Search every visible player and open their full intel read.",
    href: "/player-profile",
  },
  {
    key: "cards",
    eyebrow: "Gallery",
    title: "Player Cards",
    description: "Rating-ranked fleet cards with each player's record.",
    href: "/player-cards",
  },
  {
    key: "profile",
    eyebrow: "Account",
    title: "Your Profile",
    description: "The signed-in player's own profile and quick compare jump.",
    href: "/profile",
  },
];

/** Mirrors the bridge destinations on the app's hubs tab. */
export const BRIDGE_HUB_TILES: HubTile[] = [
  {
    key: "history",
    eyebrow: "Archive",
    title: "History",
    description: "Every finished game, with summaries and postgame trends.",
    bestFor: "past sessions",
    href: "/history",
  },
  {
    key: "analytics",
    eyebrow: "Data",
    title: "Data",
    description: "The analytics hub: compare, charts, stats, ELO, and insights.",
    bestFor: "league reads",
    href: "/analytics",
  },
  {
    key: "players",
    eyebrow: "Roster",
    title: "Profile",
    description: "People surfaces: directory, player cards, and your profile.",
    bestFor: "people surfaces",
    href: "/players",
  },
  {
    key: "definitions",
    eyebrow: "Reference",
    title: "Definitions",
    description: "How every published metric is calculated.",
    bestFor: "metric lookup",
    href: "/definitions",
  },
];
