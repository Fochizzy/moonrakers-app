import type { OnlineGameLog } from "@/lib/online-game/onlineGameLog";
import { sectorName } from "@moonrakers/analytics-contract";

/** Somebody at the table. The same key is the same player in every game. */
export type OnlineDataSeat = { key: string; name: string };

export type OnlineDataGame = {
  gameId: string;
  finishedAt: string;
  winner: number;
  /** The signed-in player's seat, or -1. */
  mySeat: number;
  seats: OnlineDataSeat[];
  /** Prestige at the end, by seat. */
  prestige: number[];
  log: OnlineGameLog;
};

export type PlaceLine = { name: string; flown: number; won: number; offered: number };
export type MissionLine = PlaceLine & { id: string; place: string | null };
export type AssistLine = {
  key: string;
  name: string;
  led: number;
  helped: number;
  helpedWon: number;
  prestige: number;
  credits: number;
  refused: number;
};
export type ArmoryLine = {
  id: string;
  name: string;
  /** Times it lay in the Armory. */
  seen: number;
  /** Times it was bought. */
  bought: number;
  boughtByMe: number;
  /** Times it was taken without paying, from the Armory or a deck. */
  gained: number;
  cleared: number;
  left: number;
  /** Average credits paid, or null when nobody paid. */
  price: number | null;
  /** Players who had it, and how many of them won that game. */
  owners: number;
  ownersWithResult: number;
  ownersWon: number;
};
export type UpgradeLine = { id: string; name: string; bought: number; boughtByMe: number };

export type OnlineGameStats = {
  places: PlaceLine[];
  missions: MissionLine[];
  calledOff: number;
  assists: AssistLine[];
  parts: ArmoryLine[];
  crew: ArmoryLine[];
  upgrades: UpgradeLine[];
};

const UPGRADE_KINDS: Record<string, string> = {
  reactor: "Reactor",
  thruster: "Thruster",
  shield: "Shield",
  damage: "Damage",
};

/** "reactorPlus" is a Reactor +, "shieldX" a Shield ×. */
export function getUpgradeName(card: string) {
  const [, kind = "", sign] = /^(reactor|thruster|shield|damage)(Plus|X)$/.exec(card) ?? [];
  return sign ? `${UPGRADE_KINDS[kind]} ${sign === "Plus" ? "+" : "×"}` : card;
}

function createLines<T>(create: (name: string, id: string) => T) {
  const lines = new Map<string, T>();
  return {
    get(key: string, name = key): T {
      let line = lines.get(key);
      if (!line) {
        line = create(name, key);
        lines.set(key, line);
      }
      return line;
    },
    all: () => [...lines.values()],
  };
}

type PaidLine = Omit<ArmoryLine, "price"> & { paid: number; paidTimes: number };

// The log has no within-turn ordering. Once an AI takes a seat, only earlier
// turns are certain to belong to the original player. The Armory's "to"
// records the acquisition (the "from" turn is when the card first appeared).
export function belongsToPlayer(log: OnlineGameLog, seat: number, turn: number | null): boolean {
  const replacement = log.concessions?.find((change) => change.seat === seat && change.mode === "ai");
  return !replacement || (turn !== null && turn < replacement.turn);
}

/** Everything the page shows, for one game or for many. Pure, and never part of any ranking. */
export function buildOnlineGameStats(games: readonly OnlineDataGame[]): OnlineGameStats {
  const places = createLines<PlaceLine>((name) => ({ name, flown: 0, won: 0, offered: 0 }));
  const missions = createLines<MissionLine>((name, id) => ({ id, name, place: null, flown: 0, won: 0, offered: 0 }));
  const assists = createLines<AssistLine>((name) => ({
    key: "", name, led: 0, helped: 0, helpedWon: 0, prestige: 0, credits: 0, refused: 0,
  }));
  const createPaid = (name: string, id: string): PaidLine => ({
    id, name, seen: 0, bought: 0, boughtByMe: 0, gained: 0, cleared: 0, left: 0,
    owners: 0, ownersWithResult: 0, ownersWon: 0, paid: 0, paidTimes: 0,
  });
  const parts = createLines(createPaid);
  const crew = createLines(createPaid);
  const upgrades = createLines<UpgradeLine>((name, id) => ({ id, name, bought: 0, boughtByMe: 0 }));
  let calledOff = 0;

  for (const game of games) {
    const { log, mySeat, winner } = game;
    const person = (seat: number) => {
      const { key, name } = game.seats[seat] ?? { key: `seat-${seat}`, name: `Player ${seat + 1}` };
      const line = assists.get(key, name);
      line.key = key;
      return line;
    };
    game.seats.forEach((_, seat) => person(seat));

    for (const mission of log.missions) {
      for (const id of mission.offered) {
        const card = log.cards[id];
        if (!card) continue;
        const line = missions.get(id, card.name);
        line.place = sectorName(card.place) ?? card.place;
        line.offered += 1;
        if (line.place) places.get(line.place).offered += 1;
      }
      // A contest has rivals instead of helpers, and a leader who gives up a deal said no to nobody.
      const helpers = mission.contest ? [] : mission.crew.slice(1);
      const refused = mission.contest ? [] : mission.refused.filter((seat) => seat !== mission.leader);
      for (const seat of refused) if (belongsToPlayer(log, seat, mission.turn)) person(seat).refused += 1;
      if (mission.outcome === "called-off") {
        calledOff += 1;
        continue;
      }
      const won = mission.outcome === "success" ? 1 : 0;
      const line = missions.get(mission.mission, log.cards[mission.mission]?.name);
      line.place = sectorName(mission.place) ?? mission.place;
      line.flown += 1;
      line.won += won;
      if (line.place) {
        const place = places.get(line.place);
        place.flown += 1;
        place.won += won;
      }
      if (belongsToPlayer(log, mission.leader, mission.turn)) person(mission.leader).led += 1;
      for (const helper of helpers) {
        if (!belongsToPlayer(log, helper.seat, mission.turn)) continue;
        const assist = person(helper.seat);
        assist.helped += 1;
        assist.helpedWon += won;
        assist.prestige += helper.prestige;
        assist.credits += helper.credits;
      }
    }

    const owners = new Map<string, Set<number>>();
    const getLine = (id: string) => {
      const card = log.cards[id];
      return (card?.kind === "crew" ? crew : parts).get(id, card?.name);
    };
    const own = (id: string, seat: number) => {
      const seats = owners.get(id) ?? new Set<number>();
      owners.set(id, seats.add(seat));
    };
    for (const entry of log.armory) {
      const line = getLine(entry.card);
      line.seen += 1;
      if (entry.outcome === "replaced") line.cleared += 1;
      if (entry.outcome === "left") line.left += 1;
      if (entry.seat === null || !belongsToPlayer(log, entry.seat, entry.to)) continue;
      own(entry.card, entry.seat);
      if (entry.outcome === "gained") {
        line.gained += 1;
        continue;
      }
      line.bought += 1;
      if (entry.seat === mySeat) line.boughtByMe += 1;
      if (entry.price !== null) {
        line.paid += entry.price;
        line.paidTimes += 1;
      }
    }
    for (const entry of log.gained) {
      if (!belongsToPlayer(log, entry.seat, entry.turn)) continue;
      getLine(entry.card).gained += 1;
      own(entry.card, entry.seat);
    }
    for (const [id, seats] of owners) {
      const line = getLine(id);
      line.owners += seats.size;
      if (winner >= 0 && winner < game.seats.length) {
        line.ownersWithResult += seats.size;
        if (seats.has(winner)) line.ownersWon += 1;
      }
    }
    for (const entry of log.upgrades) {
      if (!belongsToPlayer(log, entry.seat, entry.turn)) continue;
      const line = upgrades.get(entry.card, getUpgradeName(entry.card));
      line.bought += 1;
      if (entry.seat === mySeat) line.boughtByMe += 1;
    }
  }

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const finish = (lines: PaidLine[]): ArmoryLine[] =>
    lines
      .map(({ paid, paidTimes, ...line }) => ({
        ...line,
        price: paidTimes ? Math.round((paid / paidTimes) * 10) / 10 : null,
      }))
      .sort((a, b) => b.bought - a.bought || b.gained - a.gained || b.seen - a.seen || byName(a, b));
  const byFlown = (a: PlaceLine, b: PlaceLine) => b.flown - a.flown || b.offered - a.offered || byName(a, b);

  return {
    places: places.all().sort(byFlown),
    missions: missions.all().sort(byFlown),
    calledOff,
    assists: assists.all().sort((a, b) => b.helped - a.helped || b.led - a.led || byName(a, b)),
    parts: finish(parts.all()),
    crew: finish(crew.all()),
    upgrades: upgrades.all().sort((a, b) => b.bought - a.bought || byName(a, b)),
  };
}
