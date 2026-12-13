import { describe, expect, it } from "vitest";

import { getPlayerAccentColor } from "../../../../utils/turnTheme";
import { resolveStoredPlayerColor } from "../../../../utils/playerColor";

import { assignDistinctAccents, playerAccent } from "./playerColor";

describe("playerAccent", () => {
  it("maps the color words the participant rows actually store to the app palette", () => {
    expect(playerAccent("purple")).toBe("#D283C4");
    expect(playerAccent("blue")).toBe("#00C5FF");
    expect(playerAccent("green")).toBe("#93B241");
    expect(playerAccent("yellow")).toBe("#FFC800");
    expect(playerAccent("orange")).toBe("#FE8E3E");
  });

  it("never returns a bare CSS color word", () => {
    for (const word of ["purple", "blue", "green", "yellow", "orange", "Blue"]) {
      expect(playerAccent(word)).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("is case and whitespace insensitive, matching the app's normalizer", () => {
    expect(playerAccent("  Purple ")).toBe(playerAccent("purple"));
    expect(playerAccent("BLUE")).toBe(playerAccent("blue"));
  });

  it("preserves legacy player identities across turn and dashboard colors", () => {
    const legacy = [
      ["#96c260", "green"],
      ["#d082d7", "purple"],
      ["#40acc9", "blue"],
      ["#ecc58a", "yellow"],
      ["#f28413", "orange"],
    ] as const;

    for (const [oldHex, name] of legacy) {
      const accent = playerAccent(name);
      expect(resolveStoredPlayerColor(oldHex)).toBe(name);
      expect(resolveStoredPlayerColor(accent)).toBe(name);
      expect(playerAccent(oldHex)).toBe(accent);
      expect(getPlayerAccentColor(oldHex)).toBe(accent);
      expect(getPlayerAccentColor(name)).toBe(accent);
    }
  });

  it("keeps unique colors and moves a clash to a free palette entry", () => {
    // Mirrors the archived games where Lurker and GregMTG are both stored blue.
    const accents = assignDistinctAccents([
      { id: "a-cyrus", color: "Blue" },
      { id: "b-glen", color: "blue" },
      { id: "c-jonah", color: "green" },
    ]);

    expect(accents["a-cyrus"]).toBe("#00C5FF");
    expect(accents["c-jonah"]).toBe("#93B241");
    expect(accents["b-glen"]).not.toBe("#00C5FF");
    expect(new Set(Object.values(accents)).size).toBe(3);
  });

  it("assigns the same accent regardless of the order rows are displayed in", () => {
    const players = [
      { id: "a-cyrus", color: "blue" },
      { id: "b-glen", color: "blue" },
      { id: "c-jonah", color: "green" },
    ];

    expect(assignDistinctAccents([...players].reverse())).toEqual(
      assignDistinctAccents(players),
    );
  });

  it("gives every player a distinct accent when a whole table clashes", () => {
    const accents = assignDistinctAccents(
      ["p1", "p2", "p3", "p4"].map((id) => ({ id, color: "blue" })),
    );

    expect(new Set(Object.values(accents)).size).toBe(4);
  });

  it("still resolves players that have no stored color", () => {
    const accents = assignDistinctAccents([
      { id: "p1", color: "purple" },
      { id: "p2", color: null },
    ]);

    expect(accents.p1).toBe("#D283C4");
    expect(accents.p2).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(accents.p2).not.toBe(accents.p1);
  });

  it("uses the caller's fallback only when no color is stored", () => {
    expect(playerAccent(null)).toBe("var(--accent)");
    expect(playerAccent("", "var(--blue)")).toBe("var(--blue)");
    // An unrecognized word is still a stored color, so it takes the app default.
    expect(playerAccent("chartreuse")).toBe("#00C5FF");
  });
});
