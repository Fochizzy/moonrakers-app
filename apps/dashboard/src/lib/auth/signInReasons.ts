/**
 * Why a visitor landed on `/auth`. The sign-in panel turns each reason into a
 * notice, so every redirect to it should name one of these.
 */
export const SIGN_IN_REASONS = [
  "session-expired",
  "sign-in-required",
  "signed-out",
  "recovery-expired",
] as const;

export type SignInReason = (typeof SIGN_IN_REASONS)[number];

export function signInHref(reason: SignInReason) {
  return `/auth?reason=${reason}`;
}

/**
 * @supabase/ssr keeps the session in `sb-<project-ref>-auth-token`, split into
 * `.0`, `.1`, … chunks once it outgrows one cookie. The PKCE
 * `…-auth-token-code-verifier` cookie is not a session and does not match.
 */
const SUPABASE_SESSION_COOKIE = /^sb-[^.]+-auth-token(?:\.\d+)?$/;

export function isSupabaseSessionCookie(name: string) {
  return SUPABASE_SESSION_COOKIE.test(name);
}

/**
 * A session cookie that no longer verifies means the session really did
 * expire. With no session cookie at all, the visitor never signed in (or
 * signed out), and telling them their session expired would be wrong.
 */
export function signInReasonForCookies(
  cookieNames: Iterable<string>,
): SignInReason {
  for (const name of cookieNames) {
    if (isSupabaseSessionCookie(name)) {
      return "session-expired";
    }
  }

  return "sign-in-required";
}
