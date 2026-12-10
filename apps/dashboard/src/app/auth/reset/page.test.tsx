import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ResetPasswordPage from "./page";

const state = vi.hoisted(() => ({
  claims: null as { sub: string; email?: string } | null,
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      getClaims: async () => ({
        data: state.claims ? { claims: state.claims } : null,
        error: null,
      }),
    },
  }),
}));

vi.mock("@/app/auth/actions", () => ({
  signOutAction: vi.fn(),
}));

beforeEach(() => {
  state.claims = null;
});

describe("/auth/reset", () => {
  it("shows the new-password form for the session the recovery link created", async () => {
    state.claims = { sub: "user-1", email: "pilot@example.test" };

    render(await ResetPasswordPage());

    expect(
      screen.getByRole("heading", { name: "Choose a new password" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/pilot@example\.test/)).toBeInTheDocument();
  });

  it("sends a visitor without a recovery session back to ask for a new link", async () => {
    await expect(ResetPasswordPage()).rejects.toThrow(
      "NEXT_REDIRECT:/auth?reason=recovery-expired",
    );
  });
});
