import { describe, expect, it } from "vitest";

import { safeNextPath } from "./safeNextPath";

describe("safeNextPath", () => {
  it.each([
    ["/", "/"],
    ["/stats", "/stats"],
    ["/charts/relationship_graph?focusPlayerId=izzy#top", "/charts/relationship_graph?focusPlayerId=izzy#top"],
    ["/a/../stats", "/stats"],
    // Encoded slashes stay inside the path; browsers do not decode them into
    // an authority.
    ["/%2F%2Fevil.example", "/%2F%2Fevil.example"],
  ])("keeps the same-site path %j", (raw, expected) => {
    expect(safeNextPath(raw)).toBe(expected);
  });

  it.each([
    ["missing", null],
    ["undefined", undefined],
    ["empty", ""],
    ["absolute https", "https://evil.example/stats"],
    ["absolute http", "http://evil.example"],
    ["scheme without slashes", "http:evil.example"],
    ["javascript scheme", "javascript:alert(1)"],
    ["data scheme", "data:text/html,hi"],
    ["protocol-relative", "//evil.example"],
    ["protocol-relative with path", "//evil.example/stats"],
    ["triple slash", "///evil.example"],
    ["slash-backslash", "/\\evil.example"],
    ["double backslash", "\\\\evil.example"],
    ["bare host", "evil.example"],
    ["relative path", "stats"],
    ["leading space", " /stats"],
    ["tab smuggled between slashes", "/\t/evil.example"],
    ["newline smuggled between slashes", "/\n/evil.example"],
    ["carriage return smuggled between slashes", "/\r/evil.example"],
  ])("falls back to / for %s", (_label, raw) => {
    expect(safeNextPath(raw)).toBe("/");
  });

  it("uses the caller's fallback when one is given", () => {
    expect(safeNextPath("//evil.example", "/onboarding")).toBe("/onboarding");
  });
});
