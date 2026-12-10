import type { NextRequest } from "next/server";

import { updateSession } from "./lib/supabase/proxy";

/*
 * Next only picks this file up beside `app`, which here is `src/`. At the
 * dashboard root it is silently ignored.
 *
 * Next 16 renamed this convention to `proxy.ts`, and its build warns that
 * `middleware` is deprecated. Do not run the `middleware-to-proxy` codemod: a
 * proxy always runs on Node.js. @opennextjs/cloudflare 1.20.20 can bundle
 * Node middleware only as an external, worker-level handler ("experimental",
 * "not officially maintained"). This dashboard keeps `middleware.external:
 * false` and `scripts/repair-opennext-worker.mjs` removes that handler, so a
 * proxy fails the build with "Compiled Node.js middleware not found". The
 * deprecated `middleware.ts` still compiles for the edge runtime, and OpenNext
 * bundles it into the server function. Leave out a `runtime` export so it
 * stays there.
 */
export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
