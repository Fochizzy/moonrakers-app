"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

import { SignOutForm } from "./SignOutForm";

/** Matches the sign-up form and the mobile reset screen. */
export const MIN_PASSWORD_LENGTH = 6;

type Notice = { tone: "error" | "info"; text: string } | null;

type ResetPasswordPanelProps = {
  /** The account the recovery link signed in, shown so the user can check it. */
  email: string | null;
};

/**
 * The recovery callback has already traded the emailed code for a session, so
 * all that is left is to set the new password on it.
 */
export function ResetPasswordPanel({ email }: ResetPasswordPanelProps) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");
    const confirmation = String(formData.get("confirmation") ?? "");

    if (password.length < MIN_PASSWORD_LENGTH) {
      setNotice({
        tone: "error",
        text: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }

    if (password !== confirmation) {
      setNotice({ tone: "error", text: "The two passwords do not match." });
      return;
    }

    setPending(true);
    setNotice(null);

    let failure: string | null = null;
    try {
      const { error } = await createBrowserSupabaseClient().auth.updateUser({
        password,
      });
      failure = error?.message ?? null;
    } catch (error) {
      failure =
        error instanceof Error
          ? error.message
          : "Could not reach the analytics service. Try again.";
    }

    if (failure) {
      setNotice({ tone: "error", text: failure });
      setPending(false);
      return;
    }

    // Stay pending: the button should not come back while the dashboard loads.
    setNotice({ tone: "info", text: "Password updated. Opening your dashboard…" });
    router.replace("/");
  }

  return (
    <section className="auth-panel">
      <p className="eyebrow" style={{ margin: 0 }}>
        Moonraker&rsquo;s Analytics access
      </p>
      <h1 className="auth-panel__title">Choose a new password</h1>
      <p className="auth-panel__copy">
        {email
          ? `Set the password you will use to sign in as ${email}.`
          : "Set the password you will use to sign in from now on."}
      </p>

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
        {/* Password managers file the new password under this username. */}
        {email ? (
          <input
            autoComplete="username"
            hidden
            name="username"
            readOnly
            type="email"
            value={email}
          />
        ) : null}

        <label className="field">
          <span className="field__label">New password</span>
          <input
            aria-label="New password"
            autoComplete="new-password"
            className="input"
            minLength={MIN_PASSWORD_LENGTH}
            name="password"
            required
            type="password"
          />
        </label>

        <label className="field">
          <span className="field__label">Confirm new password</span>
          <input
            aria-label="Confirm new password"
            autoComplete="new-password"
            className="input"
            minLength={MIN_PASSWORD_LENGTH}
            name="confirmation"
            required
            type="password"
          />
        </label>

        <button
          className="btn btn--primary auth-panel__submit"
          disabled={pending}
          type="submit"
        >
          {pending ? "Saving…" : "Save new password"}
        </button>
      </form>

      {/* The recovery link signed this browser in. Someone who changes their
          mind should not be left signed in. */}
      <SignOutForm className="auth-panel__cancel" label="Cancel and sign out" />
    </section>
  );
}
