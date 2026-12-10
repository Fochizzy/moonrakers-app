import { beforeEach, describe, expect, it, vi } from "vitest";

import { signOutAction } from "./actions";

const state = vi.hoisted(() => ({
  cookieNames: [] as string[],
  deleteCookie: undefined as unknown as ReturnType<typeof vi.fn>,
  signOut: undefined as unknown as ReturnType<typeof vi.fn>,
  signOutError: null as Error | null,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => state.cookieNames.map((name) => ({ name, value: "x" })),
    delete: state.deleteCookie,
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: { signOut: state.signOut },
  }),
}));

beforeEach(() => {
  state.cookieNames = [];
  state.signOutError = null;
  state.deleteCookie = vi.fn();
  state.signOut = vi.fn(async () => ({ error: state.signOutError }));
});

describe("signOutAction", () => {
  it("ends only this browser's session, then returns to the sign-in page", async () => {
    await expect(signOutAction()).rejects.toThrow(
      "NEXT_REDIRECT:/auth?reason=signed-out",
    );

    expect(state.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(state.deleteCookie).not.toHaveBeenCalled();
  });

  it("still clears the session cookies when the revoke call fails", async () => {
    state.signOutError = new Error("fetch failed");
    state.cookieNames = [
      "sb-demo-auth-token.0",
      "sb-demo-auth-token.1",
      "sb-demo-auth-token-code-verifier",
      "theme",
    ];

    await expect(signOutAction()).rejects.toThrow(
      "NEXT_REDIRECT:/auth?reason=signed-out",
    );

    expect(state.deleteCookie.mock.calls).toEqual([
      [{ name: "sb-demo-auth-token.0", path: "/" }],
      [{ name: "sb-demo-auth-token.1", path: "/" }],
    ]);
  });
});
