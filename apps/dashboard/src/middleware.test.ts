import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";

import { config } from "./middleware";

const srcDir = __dirname;
const dashboardRoot = path.dirname(srcDir);

describe("session middleware", () => {
  it("sits beside `app`, the only place Next looks for it", () => {
    expect(existsSync(path.join(srcDir, "app"))).toBe(true);
    // A copy at the dashboard root is silently ignored: that is how the
    // session refresh never ran.
    for (const ignored of ["middleware.ts", "proxy.ts"]) {
      expect(existsSync(path.join(dashboardRoot, ignored))).toBe(false);
    }
  });

  it("stays on the edge runtime that @opennextjs/cloudflare can bundle", () => {
    // `src/proxy.ts` (what the middleware-to-proxy codemod creates) always
    // runs on Node.js. With `middleware.external: false` the Cloudflare build
    // fails on it ("Compiled Node.js middleware not found").
    expect(existsSync(path.join(srcDir, "proxy.ts"))).toBe(false);
    expect(readFileSync(path.join(srcDir, "middleware.ts"), "utf8")).not.toMatch(
      /export\s+const\s+runtime/,
    );
  });

  it.each([
    "/",
    "/stats",
    "/charts/elo-trend",
    "/auth",
    "/auth/callback?code=abc",
    "/onboarding",
    "/api/beta-access",
  ])("refreshes the session on %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
  });

  it.each([
    "/_next/static/chunks/main.js",
    "/_next/image?url=%2Fcard.png&w=640&q=75",
    "/favicon.ico",
    "/card-art/ship.png",
    "/logo.svg",
  ])("skips the static asset %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});
