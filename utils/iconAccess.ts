import type { PlayerColorName } from "./playerColor";

export const APP_ICONS = {
  addRemoves: require("../assets/card-art/navigation-icons/crew-roster.png"),
  blueHub: require("../assets/card-art/crew-icons/blue/ada-massa.png"),
  charts: require("../assets/card-art/navigation-icons/charts-art.png"),
  compare: require("../assets/card-art/navigation-icons/compare-ships.png"),
  damage: require("../assets/card-art/base-icons/damage.png"),
  definitions: require("../assets/card-art/navigation-icons/thruster-art.png"),
  elo: require("../assets/card-art/navigation-icons/prestige-art.png"),
  fullProfile: require("../assets/card-art/dark-matter/crew-cards/vila-noir.webp"),
  hazardDieHub: require("../assets/card-art/components/hazard-die-01-double.png"),
  greenHub: require("../assets/card-art/crew-icons/green/at-0k.png"),
  history: require("../assets/card-art/navigation-icons/history-art.png"),
  missionCardHub: require("../assets/card-art/contracts/nova-scout.png"),
  missionHub: require("../assets/card-art/navigation-icons/mission-trends.png"),
  miss: require("../assets/card-art/base-icons/miss.png"),
  moneyHub: require("../assets/card-art/components/coin-1-pile.png"),
  objectiveHub: require("../assets/card-art/contract-photo-extras/clandestine.png"),
  playerCard: require("../assets/card-art/navigation-icons/player-card-art.png"),
  prestigeHub: require("../assets/card-art/navigation-icons/prestige-track.png"),
  profile: require("../assets/card-art/navigation-icons/profile-art.png"),
  purpleHub: require("../assets/card-art/crew-icons/purple/sella-pelleon.png"),
  reactor: require("../assets/card-art/base-icons/reactor.png"),
  reactorCard: require("../assets/card-art/navigation-icons/reactor-card-art.png"),
  shield: require("../assets/card-art/navigation-icons/shield-art.png"),
  shieldCard: require("../assets/card-art/navigation-icons/shield-card-art.png"),
  ships: require("../assets/card-art/navigation-icons/ship-fleet.png"),
  statistics: require("../assets/card-art/navigation-icons/stats-art.png"),
  thruster: require("../assets/card-art/navigation-icons/thruster-art.png"),
  thrusterCard: require("../assets/card-art/navigation-icons/thruster-card-art.png"),
  yellowHub: require("../assets/card-art/crew-icons/yellow/myla-dystra.png"),
} as const;

export const PLAYER_SHIP_ICONS = {
  blue: require("../assets/card-art/upgraded-components/cyan-upgrade.png"),
  green: require("../assets/card-art/upgraded-components/lime-upgrade.png"),
  purple: require("../assets/card-art/upgraded-components/lavender-upgrade.png"),
  orange: require("../assets/card-art/upgraded-components/copper-upgrade.png"),
  yellow: require("../assets/card-art/upgraded-components/champagne-upgrade.png"),
} as const satisfies Record<PlayerColorName, number>;

export type AppIconKey = keyof typeof APP_ICONS;
