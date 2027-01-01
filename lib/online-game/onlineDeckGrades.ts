// How good each deck was in an online game with AI crew, graded by the table
// from A to F against the decks AI crews have at the same point of a game. It is
// extra, like the card log: missing or odd grades never stop a game from being
// saved. Only sums come with it, never the cards somebody held.

export type DeckGradeLetter = "A" | "B" | "C" | "D" | "F";

/** What a grade is made of. */
export type DeckTrait = "crew" | "flex" | "parts" | "upgraded" | "engine" | "blocks" | "damage" | "dead";

export type DeckGrade = {
  grade: DeckGradeLetter;
  /** 0 to 100. An average AI deck has 50. */
  score: number;
  cards: number;
  crew: number;
  /** Crew that also fill another need. */
  flex: number;
  parts: number;
  /** + and x cards. */
  upgraded: number;
  /** For every ten cards: Actions gained and cards drawn. */
  engine: number;
  /** For every ten cards: hazards stopped. */
  blocks: number;
  /** For every ten cards: points of Damage. */
  damage: number;
  /** Miss and Dark Matter cards nothing aboard uses, as a share of the deck. */
  dead: number;
  /** What this deck did best and worst in, next to the others at the table. */
  ahead: DeckTrait | null;
  behind: DeckTrait | null;
};

export type OnlineDeckGrades = {
  v: 1;
  /** The turn when the first player had 40% of the target at the start of a round. */
  half: number | null;
  seats: { seat: number; half: DeckGrade | null; end: DeckGrade }[];
};

const LETTERS: readonly unknown[] = ["A", "B", "C", "D", "F"];
const TRAITS: readonly unknown[] = ["crew", "flex", "parts", "upgraded", "engine", "blocks", "damage", "dead"];

type Fields = Record<string, unknown>;

function check(condition: boolean): asserts condition {
  if (!condition) throw new Error("odd deck grades");
}

function readFields(value: unknown): Fields {
  check(typeof value === "object" && value !== null && !Array.isArray(value));
  return value as Fields;
}

function readNumber(value: unknown, max = 999): number {
  check(typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max);
  return value;
}

function readTrait(value: unknown): DeckTrait | null {
  // A trait added later only costs the words for it.
  return TRAITS.includes(value) ? (value as DeckTrait) : null;
}

function readGrade(value: unknown): DeckGrade {
  const raw = readFields(value);
  check(LETTERS.includes(raw.grade));
  return {
    grade: raw.grade as DeckGradeLetter,
    score: readNumber(raw.score, 100),
    cards: readNumber(raw.cards),
    crew: readNumber(raw.crew),
    flex: readNumber(raw.flex),
    parts: readNumber(raw.parts),
    upgraded: readNumber(raw.upgraded),
    engine: readNumber(raw.engine),
    blocks: readNumber(raw.blocks),
    damage: readNumber(raw.damage),
    dead: readNumber(raw.dead, 1),
    ahead: readTrait(raw.ahead),
    behind: readTrait(raw.behind),
  };
}

/** Rebuilds the grades from checked fields only, or null when there are none to use. */
export function readOnlineDeckGrades(value: unknown, seats: number): OnlineDeckGrades | null {
  if (value == null) return null;
  try {
    const raw = readFields(value);
    check(raw.v === 1 && Array.isArray(raw.seats) && raw.seats.length === seats);
    return {
      v: 1,
      half: raw.half == null ? null : readNumber(raw.half),
      seats: raw.seats.map((entry, seat) => {
        const fields = readFields(entry);
        check(fields.seat === seat);
        return { seat, half: fields.half == null ? null : readGrade(fields.half), end: readGrade(fields.end) };
      }),
    };
  } catch {
    return null;
  }
}
