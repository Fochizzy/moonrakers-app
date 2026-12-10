import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

const ORIGIN = "https://dashboard.test";
const SESSION_COOKIE = "sb-demo-auth-token";

const state = vi.hoisted(() => ({
  cookieNames: [] as string[],
  exchangeError: null as Error | null,
  user: { id: "user-1" } as { id: string } | null,
  profile: { id: "user-1", player_name: "Izzy" } as Record<string, unknown> | null,
  exchangeCodeForSession: undefined as unknown as ReturnType<typeof vi.fn>,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => state.cookieNames.map((name) => ({ name, value: "x" })),
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      exchangeCodeForSession: state.exchangeCodeForSession,
      getUser: async () => ({ data: { user: state.user } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: state.profile }),
        }),
      }),
    }),
  }),
}));

async function callback(query: string) {
  const response = await GET(new Request(`${ORIGIN}/auth/callback${query}`));
  return new URL(response.headers.get("location") ?? "");
}

beforeEach(() => {
  state.cookieNames = [];
  state.exchangeError = null;
  state.user = { id: "user-1" };
  state.profile = { id: "user-1", player_name: "Izzy" };
  state.exchangeCodeForSession = vi.fn(async () => ({
    error: state.exchangeError,
  }));
});

describe("auth callback: password recovery", () => {
  it("sends a recovery link to the new-password form once the code is exchanged", async () => {
    const location = await callback("?type=recovery&code=abc");

    expect(state.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(location.origin).toBe(ORIGIN);
    expect(location.pathname).toBe("/auth/reset");
  });

  it("asks for a fresh link when the code is expired, reused or from another browser", async () => {
    state.exchangeError = new Error("invalid flow state");

    const location = await callback("?type=recovery&code=stale");

    expect(location.pathname).toBe("/auth");
    expect(location.searchParams.get("reason")).toBe("recovery-expired");
  });

  it("asks for a fresh link when Supabase returns an error instead of a code", async () => {
    const location = await callback(
      "?type=recovery&error=access_denied&error_code=otp_expired",
    );

    expect(state.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(location.searchParams.get("reason")).toBe("recovery-expired");
  });

  it("ignores next on a recovery link", async () => {
    const location = await callback("?type=recovery&code=abc&next=/stats");

    expect(location.pathname).toBe("/auth/reset");
  });
});

describe("auth callback: next", () => {
  // Written exactly as they would appear in a crafted link.
  it.each([
    ["/stats", "/stats"],
    ["%2Fcharts%2Felo%3FfocusPlayerId%3Dizzy", "/charts/elo?focusPlayerId=izzy"],
    ["https://evil.example/phish", "/"],
    ["https%3A%2F%2Fevil.example", "/"],
    ["//evil.example", "/"],
    ["%2F%2Fevil.example", "/"],
    ["/\\evil.example", "/"],
    ["/%5Cevil.example", "/"],
    ["/%09/evil.example", "/"],
    ["/%0A/evil.example", "/"],
    ["javascript:alert(1)", "/"],
    ["evil.example", "/"],
  ])("next=%s lands on %j on this origin", async (next, expected) => {
    const location = await callback(`?code=abc&next=${next}`);

    expect(location.origin).toBe(ORIGIN);
    expect(`${location.pathname}${location.search}`).toBe(expected);
  });

  it("goes home when next is absent", async () => {
    const location = await callback("?code=abc");

    expect(location.origin).toBe(ORIGIN);
    expect(location.pathname).toBe("/");
  });

  it("sends an incomplete profile to onboarding whatever next says", async () => {
    state.profile = { id: "user-1", player_name: "" };

    const location = await callback("?code=abc&next=/stats");

    expect(location.pathname).toBe("/onboarding");
  });
});

describe("auth callback: no session", () => {
  it("gives a first-time visitor a neutral reason", async () => {
    state.user = null;

    const location = await callback("");

    expect(location.searchParams.get("reason")).toBe("sign-in-required");
  });

  it("says the session expired when a session cookie was there", async () => {
    state.user = null;
    state.cookieNames = [SESSION_COOKIE];

    const location = await callback("");

    expect(location.searchParams.get("reason")).toBe("session-expired");
  });
});
