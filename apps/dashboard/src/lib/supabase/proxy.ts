import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  isSupabaseSessionCookie,
  SESSION_EXPIRED_COOKIE,
  SESSION_EXPIRED_COOKIE_MAX_AGE_SECONDS,
} from "../auth/signInReasons";
import { dashboardEnv } from "../env";

type CookieToSet = { name: string; value: string; options: CookieOptions };

/**
 * Runs ahead of every matched request (`src/middleware.ts`). Server Components
 * cannot write cookies, so this is the one place a refreshed Supabase session
 * is saved: on the forwarded request, so this render sees the new tokens, and
 * on the response, so the browser keeps them.
 */
export async function updateSession(request: NextRequest) {
  const sessionCookies = new Map<string, string>();
  for (const { name, value } of request.cookies.getAll()) {
    if (isSupabaseSessionCookie(name)) {
      sessionCookies.set(name, value);
    }
  }
  const hadSession = hasLiveSession(sessionCookies);

  const cookiesToSet: CookieToSet[] = [];
  const headersToSet: Record<string, string> = {};

  const supabase = createServerClient(
    dashboardEnv.NEXT_PUBLIC_SUPABASE_URL,
    dashboardEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookies, headers) {
          for (const cookie of cookies) {
            setRequestCookie(request, cookie.name, cookie.value);
            if (isSupabaseSessionCookie(cookie.name)) {
              sessionCookies.set(cookie.name, cookie.value);
            }
            cookiesToSet.push(cookie);
          }

          // No-store headers that keep a CDN from serving one visitor's
          // tokens to another. Only needed alongside a cookie.
          if (cookies.length > 0) {
            Object.assign(headersToSet, headers);
          }
        },
      },
    },
  );

  try {
    await supabase.auth.getUser();
  } catch {
    // Fall back to the current request state so auth refresh issues
    // do not turn every navigation into a hard middleware failure.
  }

  // @supabase/ssr clears a session it could not refresh (empty value,
  // max-age 0). The page that sends the visitor to /auth reads the cookie
  // names to pick "session expired" over "sign in", so leave a marker that
  // outlives the cleared cookies.
  if (hadSession && !hasLiveSession(sessionCookies)) {
    setRequestCookie(request, SESSION_EXPIRED_COOKIE, "1");
    cookiesToSet.push({
      name: SESSION_EXPIRED_COOKIE,
      value: "1",
      options: {
        path: "/",
        maxAge: SESSION_EXPIRED_COOKIE_MAX_AGE_SECONDS,
        httpOnly: true,
        sameSite: "lax",
        secure: request.nextUrl.protocol === "https:",
      },
    });
  }

  // Built last so it forwards the request cookies as they now stand.
  const response = NextResponse.next({ request });
  for (const { name, value, options } of cookiesToSet) {
    response.cookies.set(name, value, options);
  }
  for (const [key, value] of Object.entries(headersToSet)) {
    response.headers.set(key, value);
  }

  return response;
}

function hasLiveSession(sessionCookies: Map<string, string>) {
  for (const value of sessionCookies.values()) {
    if (value !== "") {
      return true;
    }
  }

  return false;
}

function setRequestCookie(request: NextRequest, name: string, value: string) {
  try {
    request.cookies.set(name, value);
  } catch {
    // Cloudflare middleware may not always allow mutating request cookies.
  }
}
