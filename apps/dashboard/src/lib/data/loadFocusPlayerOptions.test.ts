import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { loadFocusPlayerOptions } from "./loadFocusPlayerOptions";

type Row = Record<string, unknown>;

/**
 * Behaves like PostgREST for the calls the loader makes: `select()` alone
 * returns every row, and `.is(column, value)` keeps only matching rows. A
 * loader that forgets the filter therefore gets the tombstone back.
 */
function fakeProfiles(rows: Row[]) {
  const query = (current: Row[]) => ({
    is(column: string, value: unknown) {
      return query(current.filter((row) => (row[column] ?? null) === value));
    },
    then<T>(resolve: (result: { data: Row[]; error: null }) => T) {
      return Promise.resolve({ data: current, error: null }).then(resolve);
    },
  });

  return {
    from(table: string) {
      expect(table).toBe("profiles");
      return { select: () => query(rows) };
    },
  } as unknown as Pick<SupabaseClient, "from">;
}

describe("loadFocusPlayerOptions", () => {
  it("leaves deleted-account tombstones out of the focus dropdown", async () => {
    const options = await loadFocusPlayerOptions(
      fakeProfiles([
        { id: "p-1", player_name: "Rook", display_name: null, deleted_at: null },
        {
          id: "p-2",
          player_name: "deleted-0f9e8d7c6b5a49382716051423324150",
          display_name: null,
          deleted_at: "2026-12-10T05:39:19Z",
        },
        { id: "p-3", player_name: "Ash", display_name: "Captain Ash", deleted_at: null },
      ]),
    );

    expect(options.map((option) => option.id)).toEqual(["p-3", "p-1"]);
    expect(options.some((option) => option.label.startsWith("deleted-"))).toBe(false);
  });

  it("labels players the way the topbar chip does and sorts them by label", async () => {
    const options = await loadFocusPlayerOptions(
      fakeProfiles([
        { id: "p-1", player_name: "zed", display_name: null, deleted_at: null },
        { id: "p-2", player_name: "amy", display_name: "Amy B", deleted_at: null },
      ]),
    );

    expect(options).toEqual([
      { id: "p-2", label: "Amy B" },
      { id: "p-1", label: "zed" },
    ]);
  });
});
