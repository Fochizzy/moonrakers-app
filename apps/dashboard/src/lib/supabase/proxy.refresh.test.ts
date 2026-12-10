import { DEFAULT_COOKIE_OPTIONS } from "@supabase/ssr";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  SESSION_EXPIRED_COOKIE,
  SESSION_EXPIRED_COOKIE_MAX_AGE_SECONDS,
  signInReasonForCookies,
} from "../auth/signInReasons";
import { dashboardEnv } from "../env";
import { updateSession } from "./proxy";

// Real NextRequest/NextResponse and the real @supabase/ssr client; only the
// Supabase Auth server is faked, through `fetch`.

const projectRef = new URL(dashboardEnv.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
const SESSION_COOKIE = `sb-${projectRef}-auth-token`;

const user = {
  id: "user-1",
  aud: "authenticated",
  role: "authenticated",
  email: "player@example.test",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

const expiredSession = {
  access_token: "expired-access",
  refresh_token: "refresh-1",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: nowSeconds() - 60,
  user,
};

function encodeSession(session: object) {
  return `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}

function decodeSession(value: string) {
  return JSON.parse(
    Buffer.from(value.slice("base64-".length), "base64url").toString(),
  );
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function fakeAuthServer(refresh: (refreshToken: string) => Response) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(
        typeof input === "string" ? input : "url" in input ? input.url : input.href,
      );

      if (
        url.pathname === "/auth/v1/token" &&
        url.searchParams.get("grant_type") === "refresh_token"
      ) {
        return refresh(JSON.parse(String(init?.body)).refresh_token);
      }

      if (url.pathname === "/auth/v1/user") {
        const authorization = new Headers(init?.headers).get("authorization");
        return authorization === "Bearer fresh-access"
          ? json(200, user)
          : json(401, { code: "bad_jwt", error_code: "bad_jwt", msg: "invalid JWT" });
      }

      throw new Error(`Unexpected request to ${url.href}`);
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function refreshesTo(session: object) {
  return (refreshToken: string) =>
    refreshToken === "refresh-1"
      ? json(200, session)
      : json(400, { code: "refresh_token_not_found", error_code: "refresh_token_not_found" });
}

const freshSession = {
  access_token: "fresh-access",
  refresh_token: "refresh-2",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: nowSeconds() + 3600,
  user,
};

function browserRequest(cookies: Record<string, string>) {
  const headers = new Headers();
  const cookieHeader = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  if (cookieHeader) {
    headers.set("cookie", cookieHeader);
  }

  return new NextRequest("https://dashboard.example.test/stats", { headers });
}

function setCookieLine(response: Response, name: string) {
  return response.headers
    .getSetCookie()
    .find((line) => line.startsWith(`${name}=`));
}

/** The cookie header Next forwards to this request's Server Components. */
function forwardedCookies(response: Response) {
  const header = response.headers.get("x-middleware-request-cookie") ?? "";
  return new Map(
    header
      .split("; ")
      .filter(Boolean)
      .map((pair) => {
        const at = pair.indexOf("=");
        return [pair.slice(0, at), decodeURIComponent(pair.slice(at + 1))];
      }),
  );
}

/** What the browser keeps after applying the response's Set-Cookie headers. */
function browserCookiesAfter(
  sent: Record<string, string>,
  response: Response,
) {
  const jar = new Map(Object.entries(sent));
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = pair.indexOf("=");
    const name = pair.slice(0, at);
    const value = pair.slice(at + 1);
    if (/;\s*Max-Age=0(?:;|$)/i.test(line) || value === "") {
      jar.delete(name);
    } else {
      jar.set(name, decodeURIComponent(value));
    }
  }

  return jar;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("updateSession against the Supabase Auth server", () => {
  it("writes a refreshed session onto the response, with @supabase/ssr's cookie options", async () => {
    const fetchMock = fakeAuthServer(refreshesTo(freshSession));
    const sent = { [SESSION_COOKIE]: encodeSession(expiredSession) };

    const response = await updateSession(browserRequest(sent));

    const line = setCookieLine(response, SESSION_COOKIE);
    expect(line).toBeDefined();
    const value = decodeURIComponent(line!.split(";")[0].slice(SESSION_COOKIE.length + 1));
    expect(decodeSession(value)).toMatchObject({
      access_token: "fresh-access",
      refresh_token: "refresh-2",
    });

    // The options @supabase/ssr chose survive into the Set-Cookie header.
    expect(line).toContain(`Path=${DEFAULT_COOKIE_OPTIONS.path}`);
    expect(line).toContain(`Max-Age=${DEFAULT_COOKIE_OPTIONS.maxAge}`);
    expect(line).toContain(`SameSite=${DEFAULT_COOKIE_OPTIONS.sameSite}`);
    expect(line).not.toContain("HttpOnly");

    // A response carrying tokens must not be cached and served to someone else.
    expect(response.headers.get("cache-control")).toContain("no-store");

    // This request's Server Components read the new tokens instead of
    // refreshing the spent refresh token a second time.
    const forwarded = forwardedCookies(response).get(SESSION_COOKIE);
    expect(decodeSession(forwarded!).access_token).toBe("fresh-access");

    expect(setCookieLine(response, SESSION_EXPIRED_COOKIE)).toBeUndefined();
    expect(
      fetchMock.mock.calls.filter(([input]) => String(input).includes("/token")),
    ).toHaveLength(1);
  });

  it("does not report an expiry when a refresh only drops stale cookie chunks", async () => {
    fakeAuthServer(refreshesTo(freshSession));
    const encoded = encodeSession(expiredSession);
    const middle = Math.floor(encoded.length / 2);
    const sent = {
      [`${SESSION_COOKIE}.0`]: encoded.slice(0, middle),
      [`${SESSION_COOKIE}.1`]: encoded.slice(middle),
    };

    const response = await updateSession(browserRequest(sent));

    expect(setCookieLine(response, `${SESSION_COOKIE}.0`)).toMatch(/Max-Age=0/);
    expect(setCookieLine(response, `${SESSION_COOKIE}.1`)).toMatch(/Max-Age=0/);
    expect(setCookieLine(response, SESSION_COOKIE)).toMatch(
      new RegExp(`Max-Age=${DEFAULT_COOKIE_OPTIONS.maxAge}`),
    );
    expect(setCookieLine(response, SESSION_EXPIRED_COOKIE)).toBeUndefined();
  });

  it("keeps 'session expired' for the next request when a failed refresh clears the session", async () => {
    fakeAuthServer(() =>
      json(400, {
        code: "refresh_token_not_found",
        error_code: "refresh_token_not_found",
        msg: "Invalid Refresh Token: Refresh Token Not Found",
      }),
    );
    const sent = { [SESSION_COOKIE]: encodeSession(expiredSession) };

    const response = await updateSession(browserRequest(sent));

    // @supabase/ssr clears the dead session...
    expect(setCookieLine(response, SESSION_COOKIE)).toMatch(/Max-Age=0/);

    // ...and the proxy leaves a short-lived marker in its place.
    const marker = setCookieLine(response, SESSION_EXPIRED_COOKIE);
    expect(marker).toContain(`Max-Age=${SESSION_EXPIRED_COOKIE_MAX_AGE_SECONDS}`);
    expect(marker).toContain("Path=/");
    expect(marker).toContain("HttpOnly");
    expect(marker).toContain("SameSite=lax");
    expect(marker).toContain("Secure");

    // This request's own page still sends the visitor to "session expired"...
    expect(signInReasonForCookies(forwardedCookies(response).keys())).toBe(
      "session-expired",
    );

    // ...and so does the next one, once the browser has dropped the session
    // cookie (a link prefetch can clear it before the click that follows).
    const kept = browserCookiesAfter(sent, response);
    expect([...kept.keys()]).toEqual([SESSION_EXPIRED_COOKIE]);
    expect(signInReasonForCookies(kept.keys())).toBe("session-expired");
  });

  it("leaves a visitor who never signed in alone", async () => {
    const fetchMock = fakeAuthServer(refreshesTo(freshSession));

    const response = await updateSession(browserRequest({}));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get("cache-control")).toBeNull();
    expect(signInReasonForCookies(browserCookiesAfter({}, response).keys())).toBe(
      "sign-in-required",
    );
  });
});
