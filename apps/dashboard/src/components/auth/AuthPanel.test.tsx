import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import AuthPage from "@/app/auth/page";

import { AuthPanel } from "./AuthPanel";

describe("AuthPanel", () => {
  it("shows create-account controls alongside sign-in and recovery actions", () => {
    render(<AuthPanel />);

    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /create account/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /send reset link/i }),
    ).toBeInTheDocument();
  });

  it("marks only the active mode as pressed and switches on click", async () => {
    render(<AuthPanel />);

    const signIn = screen.getByRole("button", { name: "Sign In" });
    const createAccount = screen.getByRole("button", { name: "Create Account" });

    expect(signIn).toHaveAttribute("aria-pressed", "true");
    expect(createAccount).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(createAccount);

    expect(createAccount).toHaveAttribute("aria-pressed", "true");
    expect(signIn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Join the crew")).toBeInTheDocument();
  });

  it("renders the sign-in notice from the incoming request", async () => {
    render(await AuthPage({
      searchParams: Promise.resolve({ reason: "session-expired" }),
    }));

    expect(screen.getByRole("status")).toHaveTextContent(/session expired/i);
  });

  it("renders the recovery notice from the callback mode", async () => {
    render(await AuthPage({
      searchParams: Promise.resolve({ mode: "reset-sent" }),
    }));

    expect(screen.getByRole("status")).toHaveTextContent(/check your email/i);
  });

  it("offers the signed-out preview so the form is not a dead end", () => {
    render(<AuthPanel />);

    expect(
      screen.getByRole("link", { name: /charts, stats, and game entry/i }),
    ).toHaveAttribute("href", "/preview");
  });

  it("asks for an email before requesting a reset link", async () => {
    render(<AuthPanel />);

    await userEvent.click(
      screen.getByRole("button", { name: /send reset link/i }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      /Enter your email address first/i,
    );
  });
});
