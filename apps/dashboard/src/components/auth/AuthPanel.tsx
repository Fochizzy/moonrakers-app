"use client";

import Link from "next/link";
import { useState } from "react";

import { FullAppLink } from "@/components/ui/FullAppLink";
import { FlightCardLinks } from "@/components/stats/FlightCardGallery";
import type { SignInReason } from "@/lib/auth/signInReasons";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type AuthMode = "sign-in" | "create-account";
type Notice = { tone: "error" | "info"; text: string } | null;

/**
 * The session guard, the sign-out action and the recovery callback all bounce
 * here with a reason in the query string, and the panel used to ignore it — the
 * user arrived at a login form with no idea why. Typed against every reason so
 * a new one cannot ship without its notice.
 */
const ARRIVAL_NOTICES = {
  "session-expired": {
    tone: "info",
    text: "Your session expired. Sign in again to pick up where you left off.",
  },
  "sign-in-required": {
    tone: "info",
    text: "Sign in to open your games, ratings, and analytics.",
  },
  "signed-out": {
    tone: "info",
    text: "You are signed out.",
  },
  "recovery-expired": {
    tone: "error",
    text: "That reset link has expired or was already used. Enter your email to get a new one.",
  },
} satisfies Record<SignInReason, NonNullable<Notice>>;

/** Own keys only, so `?reason=toString` cannot reach Object.prototype. */
function arrivalNotice(reason: string | undefined): Notice {
  return reason && Object.hasOwn(ARRIVAL_NOTICES, reason)
    ? ARRIVAL_NOTICES[reason as SignInReason]
    : null;
}

export function AuthPanel({
  arrivalReason, returnTo = "/",
}: { arrivalReason?: string; returnTo?: string }) {
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [notice, setNotice] = useState<Notice>(() =>
    arrivalNotice(arrivalReason),
  );
  const [pending, setPending] = useState(false);

  const isCreating = mode === "create-account";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    setPending(true);
    setNotice(null);

    try {
      const supabase = createBrowserSupabaseClient();
      const result = isCreating
        ? await supabase.auth.signUp({ email, password })
        : await supabase.auth.signInWithPassword({ email, password });

      if (result.error) {
        setNotice({ tone: "error", text: result.error.message });
        return;
      }

      if (isCreating && !result.data.session) {
        setNotice({
          tone: "info",
          text: "Account created. Confirm your email address, then sign in.",
        });
        setMode("sign-in");
        return;
      }

      window.location.assign(returnTo);
    } catch (error) {
      setNotice({
        tone: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not reach the analytics service. Try again.",
      });
    } finally {
      setPending(false);
    }
  }

  async function handleReset(event: React.MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    if (!form) {
      return;
    }

    const email = String(new FormData(form).get("email") ?? "").trim();
    if (!email) {
      setNotice({
        tone: "error",
        text: "Enter your email address first, then request the reset link.",
      });
      return;
    }

    setPending(true);
    setNotice(null);

    try {
      const supabase = createBrowserSupabaseClient();
      const result = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?type=recovery`,
      });

      setNotice(
        result.error
          ? { tone: "error", text: result.error.message }
          : { tone: "info", text: `Password reset email sent to ${email}.` },
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="auth-panel">
      <p className="eyebrow" style={{ margin: 0 }}>
        Moonraker&rsquo;s Analytics dashboard
      </p>
      <h1 className="auth-panel__title">
        {isCreating ? "Join the crew" : "Sign in"}
      </h1>
      <p className="auth-panel__copy">
        {isCreating
          ? "Use one account for your games and statistics."
          : "Sign in to score games, review statistics, and play online."}
      </p>
      <FullAppLink />
      <FlightCardLinks publicGuide />

      <div
        className="segmented auth-panel__modes"
        role="group"
        aria-label="Authentication mode"
      >
        <button
          aria-pressed={!isCreating}
          className="segmented__item"
          onClick={() => setMode("sign-in")}
          type="button"
        >
          Sign In
        </button>
        <button
          aria-pressed={isCreating}
          className="segmented__item"
          onClick={() => setMode("create-account")}
          type="button"
        >
          Create Account
        </button>
      </div>

      {notice ? (
        <p
          className={
            notice.tone === "error" ? "notice notice--error" : "notice"
          }
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
        </p>
      ) : null}

      <form className="auth-panel__form" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field__label">Email</span>
          <input
            aria-label="Email"
            autoComplete="email"
            className="input"
            name="email"
            required
            type="email"
          />
        </label>

        <label className="field">
          <span className="field__label">Password</span>
          <input
            aria-label="Password"
            autoComplete={isCreating ? "new-password" : "current-password"}
            className="input"
            minLength={6}
            name="password"
            required
            type="password"
          />
        </label>

        <button
          className="btn btn--primary auth-panel__submit"
          disabled={pending}
          type="submit"
        >
          {pending
            ? "Working…"
            : isCreating
              ? "Create account"
              : "Continue"}
        </button>

        <button
          className="btn auth-panel__reset"
          disabled={pending}
          onClick={handleReset}
          type="button"
        >
          Send reset link
        </button>
      </form>

      {/* The login form is the first thing most visitors see, and it says
          nothing about what is behind it. */}
      <p className="auth-panel__preview">
        Want to look around first?{" "}
        <Link className="term-link" href="/preview">
          See the charts, stats, and game entry screen
        </Link>{" "}
        — no account needed.
      </p>
    </section>
  );
}
