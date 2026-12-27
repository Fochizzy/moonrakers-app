// The card log of an online game: missions, where they were flown, who helped,
// and every ship part and crew card that was in the Armory or was bought. It
// is extra: a missing or odd log never stops a game from being saved. Card and
// place names come with the log; none are written down in this app.

import { isOnlineGameId, isOnlineTableCode } from "@/lib/online-game/onlineGameLink";

export type OnlineCard = {
  kind: "mission" | "part" | "crew";
  name: string;
  /** Missions only: the sector it is flown in. */
  place: string | null;
  cost: number | null;
};

export type OnlineMission = {
  turn: number;
  leader: number;
  mission: string;
  place: string | null;
  outcome: "success" | "fail" | "called-off";
  /** Every mission that could have been picked. */
  offered: string[];
  /** The leader first, then who helped. Empty when it was called off. */
  crew: { seat: number; prestige: number; credits: number; hazards: number; crewCards: string[] }[];
  /** Who said no when asked. */
  refused: number[];
  /** The others flew against the leader, so nobody helped. */
  contest?: true;
};

export type OnlineArmoryCard = {
  card: string;
  from: number;
  to: number | null;
  outcome: "bought" | "gained" | "replaced" | "left";
  seat: number | null;
  price: number | null;
};

export type OnlineGameLog = {
  v: 1;
  /** 0 when the log has the whole game, else the turn it began. */
  from: number;
  complete: boolean;
  missions: OnlineMission[];
  armory: OnlineArmoryCard[];
  /** Taken from a deck, never on show in the Armory. */
  gained: { turn: number; seat: number; card: string }[];
  /** Upgraded action cards bought, such as "reactorPlus". */
  upgrades: { turn: number; seat: number; card: string; price: number }[];
  /** Permanent changes of control. Older logs can omit these. */
  concessions?: { turn: number; seat: number; mode: "ai" | "out" }[];
  cards: Record<string, OnlineCard>;
  /** Where the game can be watched again. Absent for games without a replay. */
  replay?: { code: string; gameId: string };
};

/** Leaves room for the rest of a result in one saved row. */
export const MAX_ONLINE_LOG_LENGTH = 180_000;
const MAX_ENTRIES = 400;
const MAX_NUMBER = 9999;
const CARD_ID_PATTERN = /^[A-Za-z0-9-]{1,80}$/;

type Fields = Record<string, unknown>;

function check(condition: boolean): asserts condition {
  if (!condition) throw new Error("odd online game log");
}

function readFields(value: unknown): Fields {
  check(typeof value === "object" && value !== null && !Array.isArray(value));
  return value as Fields;
}

function readNumber(value: unknown, max = MAX_NUMBER): number {
  check(typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max);
  return value;
}

function readText(value: unknown): string {
  check(typeof value === "string");
  const text = value.trim();
  // eslint-disable-next-line no-control-regex
  check(text.length > 0 && text.length <= 80 && !/[\u0000-\u001f\u007f]/.test(text));
  return text;
}

function readOneOf<T extends string>(value: unknown, options: readonly T[]): T {
  check((options as readonly unknown[]).includes(value));
  return value as T;
}

function readList<T>(value: unknown, read: (entry: unknown) => T): T[] {
  check(Array.isArray(value) && value.length <= MAX_ENTRIES);
  return value.map(read);
}

const orNull = <T>(value: unknown, read: (entry: unknown) => T): T | null =>
  value == null ? null : read(value);

/** A replay that is missing or odd only costs the button that opens it. */
function readReplay(value: unknown): Pick<OnlineGameLog, "replay"> {
  const { code, gameId } = (value ?? {}) as Fields;
  return isOnlineTableCode(code) && isOnlineGameId(gameId) ? { replay: { code, gameId } } : {};
}

function readLog(value: unknown, seats: number): OnlineGameLog {
  const raw = readFields(value);
  check(raw.v === 1 && typeof raw.complete === "boolean");

  const cards = new Map<string, OnlineCard>();
  for (const [id, entry] of Object.entries(readFields(raw.cards))) {
    check(CARD_ID_PATTERN.test(id) && cards.size < MAX_ENTRIES * 2);
    const card = readFields(entry);
    cards.set(id, {
      kind: readOneOf(card.kind, ["mission", "part", "crew"]),
      name: readText(card.name),
      place: orNull(card.place, readText),
      cost: orNull(card.cost, (cost) => readNumber(cost)),
    });
  }
  const readSeat = (seat: unknown) => readNumber(seat, seats - 1);
  const readCard = (kinds: readonly OnlineCard["kind"][]) => (id: unknown) => {
    check(typeof id === "string");
    const card = cards.get(id);
    check(card !== undefined && kinds.includes(card.kind));
    return id;
  };
  const readMission = readCard(["mission"]);
  const readBuy = readCard(["part", "crew"]);
  const changed = new Set<number>();
  const concessions = raw.concessions === undefined ? undefined : readList(raw.concessions, (entry) => {
    const fields = readFields(entry);
    const seat = readSeat(fields.seat);
    const turn = readNumber(fields.turn);
    check(turn > 0 && !changed.has(seat));
    changed.add(seat);
    return { turn, seat, mode: readOneOf(fields.mode, ["ai", "out"]) };
  });

  return {
    v: 1,
    from: readNumber(raw.from),
    complete: raw.complete,
    ...(concessions ? { concessions } : {}),
    missions: readList(raw.missions, (value) => {
      const entry = readFields(value);
      const outcome = readOneOf(entry.outcome, ["success", "fail", "called-off"]);
      const leader = readSeat(entry.leader);
      const crew = readList(entry.crew, (member) => {
        const fields = readFields(member);
        return {
          seat: readSeat(fields.seat),
          prestige: readNumber(fields.prestige),
          credits: readNumber(fields.credits),
          hazards: readNumber(fields.hazards),
          crewCards: readList(fields.crewCards, readCard(["crew"])),
        };
      });
      check(new Set(crew.map((member) => member.seat)).size === crew.length);
      check(outcome === "called-off" ? crew.length === 0 : crew[0]?.seat === leader);
      return {
        turn: readNumber(entry.turn),
        leader,
        mission: readMission(entry.mission),
        place: orNull(entry.place, readText),
        outcome,
        offered: readList(entry.offered, readMission),
        crew,
        refused: readList(entry.refused, readSeat),
        ...(entry.contest === true ? { contest: true as const } : {}),
      };
    }),
    armory: readList(raw.armory, (value) => {
      const entry = readFields(value);
      const outcome = readOneOf(entry.outcome, ["bought", "gained", "replaced", "left"]);
      const seat = orNull(entry.seat, readSeat);
      check((seat !== null) === (outcome === "bought" || outcome === "gained"));
      return {
        card: readBuy(entry.card),
        from: readNumber(entry.from),
        to: orNull(entry.to, (turn) => readNumber(turn)),
        outcome,
        seat,
        price: orNull(entry.price, (price) => readNumber(price)),
      };
    }),
    gained: readList(raw.gained, (value) => {
      const entry = readFields(value);
      return { turn: readNumber(entry.turn), seat: readSeat(entry.seat), card: readBuy(entry.card) };
    }),
    upgrades: readList(raw.upgrades, (value) => {
      const entry = readFields(value);
      check(typeof entry.card === "string" && CARD_ID_PATTERN.test(entry.card));
      return {
        turn: readNumber(entry.turn),
        seat: readSeat(entry.seat),
        card: entry.card,
        price: readNumber(entry.price),
      };
    }),
    cards: Object.fromEntries(cards),
    ...readReplay(raw.replay),
  };
}

/** Rebuilds the log from checked fields only, or null when there is none to use. */
export function readOnlineGameLog(value: unknown, seats: number): OnlineGameLog | null {
  if (value == null) return null;
  try {
    const log = readLog(value, seats);
    return JSON.stringify(log).length <= MAX_ONLINE_LOG_LENGTH ? log : null;
  } catch {
    return null;
  }
}
