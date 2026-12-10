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
 * Set by the session proxy (`lib/supabase/proxy.ts`) when a failed refresh
 * makes it clear the session cookies. The request that clears them still
 * carries their names, but the browser drops them, so whatever it asks for
 * next looks like a visitor who never signed in. That next request is often a
 * link prefetch, which would leave the click that follows with the wrong
 * notice. The marker only has to bridge that gap, so it is short-lived.
 */
export const SESSION_EXPIRED_COOKIE = "mr-session-expired";
export const SESSION_EXPIRED_COOKIE_MAX_AGE_SECONDS = 10 * 60;

/**
 * A session cookie that no longer verifies, or the marker left when one was
 * just cleared, means the session really did expire. With neither, the
 * visitor never signed in (or signed out), and telling them their session
 * expired would be wrong.
 */
export function signInReasonForCookies(
  cookieNames: Iterable<string>,
): SignInReason {
  for (const name of cookieNames) {
    if (isSupabaseSessionCookie(name) || name === SESSION_EXPIRED_COOKIE) {
      return "session-expired";
    }
  }

  return "sign-in-required";
}
