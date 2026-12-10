import { beforeEach, describe, expect, it, vi } from "vitest";

import { requireDashboardAccess } from "./serverAccess";
import { signInReasonForCookies } from "./signInReasons";

const state = vi.hoisted(() => ({
  cookieNames: [] as string[],
  claims: null as { sub: string } | null,
  claimsError: null as Error | null,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => state.cookieNames.map((name) => ({ name, value: "x" })),
  }),
}));

vi.mock("../supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      getClaims: async () => ({
        data: state.claims ? { claims: state.claims } : null,
        error: state.claimsError,
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: "user-1", player_name: "Rook" },
            error: null,
          }),
        }),
      }),
    }),
  }),
}));

beforeEach(() => {
  state.cookieNames = [];
  state.claims = null;
  state.claimsError = null;
});

describe("requireDashboardAccess", () => {
  it("gives a visitor who never signed in a neutral reason", async () => {
    await expect(requireDashboardAccess()).rejects.toThrow(
      "NEXT_REDIRECT:/auth?reason=sign-in-required",
    );
  });

  it("says the session expired when a session cookie no longer verifies", async () => {
    state.cookieNames = ["sb-demo-auth-token"];
    state.claimsError = new Error("JWT expired");

    await expect(requireDashboardAccess()).rejects.toThrow(
      "NEXT_REDIRECT:/auth?reason=session-expired",
    );
  });

  it("still says the session expired after the proxy cleared the session cookies", async () => {
    state.cookieNames = ["mr-session-expired"];

    await expect(requireDashboardAccess()).rejects.toThrow(
      "NEXT_REDIRECT:/auth?reason=session-expired",
    );
  });

  it("lets a signed-in player with a complete profile through", async () => {
    state.cookieNames = ["sb-demo-auth-token"];
    state.claims = { sub: "user-1" };

    await expect(requireDashboardAccess()).resolves.toMatchObject({
      userId: "user-1",
    });
  });
});

describe("signInReasonForCookies", () => {
  it.each([
    [["sb-demo-auth-token"], "session-expired"],
    [["sb-demo-auth-token.0", "sb-demo-auth-token.1"], "session-expired"],
    [["sb-127-auth-token"], "session-expired"],
    [["mr-session-expired"], "session-expired"],
    [["theme", "mr-session-expired"], "session-expired"],
    [[], "sign-in-required"],
    [["sb-demo-auth-token-code-verifier"], "sign-in-required"],
    [["theme", "_ga"], "sign-in-required"],
  ])("%j → %s", (names, expected) => {
    expect(signInReasonForCookies(names)).toBe(expected);
  });
});
