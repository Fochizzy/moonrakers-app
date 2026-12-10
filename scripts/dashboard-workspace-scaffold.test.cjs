const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const projectRoot = path.resolve(__dirname, "..");

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(projectRoot, relPath), "utf8"));
}

function readText(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const rootPackage = readJson("package.json");

assert.deepEqual(
  rootPackage.workspaces,
  ["apps/*", "packages/*"],
  "expected root package.json to declare app and package workspaces",
);

for (const scriptName of [
  "dashboard:dev",
  "dashboard:build",
  "dashboard:typecheck",
  "dashboard:test",
  "dashboard:e2e",
]) {
  assert.ok(
    rootPackage.scripts?.[scriptName],
    `expected root package.json to expose ${scriptName}`,
  );
}

const envExample = readText(".env.example");
assert.match(envExample, /NEXT_PUBLIC_SUPABASE_URL=/);
assert.match(envExample, /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=/);

const dashboardPackage = readJson(path.join("apps", "dashboard", "package.json"));
assert.equal(
  dashboardPackage.name,
  "@moonrakers/dashboard",
  "expected the dashboard workspace name to be @moonrakers/dashboard",
);
// The range itself moves with security updates; what matters is that the
// workspace declares supabase-js itself, on the 2.x line.
assert.match(
  dashboardPackage.dependencies?.["@supabase/supabase-js"] ?? "",
  /^\^2\.\d+\.\d+$/,
  "expected the dashboard workspace to declare its own supabase-js dependency",
);

const nextConfig = readText(path.join("apps", "dashboard", "next.config.ts"));
assert.match(
  nextConfig,
  /transpilePackages:\s*\["@moonrakers\/analytics-contract"\]/,
  "expected the dashboard app to transpile the shared analytics workspace package",
);

assert.equal(
  fs.existsSync(path.join(projectRoot, "apps", "dashboard", "vitest.config.ts")),
  true,
  "expected the dashboard workspace to include a Vitest config",
);
assert.equal(
  fs.existsSync(path.join(projectRoot, "apps", "dashboard", "open-next.config.ts")),
  true,
  "expected the dashboard workspace to include an OpenNext config",
);
assert.equal(
  fs.existsSync(path.join(projectRoot, "apps", "dashboard", "wrangler.jsonc")),
  true,
  "expected the dashboard workspace to include a wrangler config",
);
assert.equal(
  fs.existsSync(path.join(projectRoot, "apps", "dashboard", "cloudflare-env.d.ts")),
  true,
  "expected the dashboard workspace to generate cloudflare-env.d.ts",
);
assert.equal(
  fs.existsSync(path.join(projectRoot, "apps", "dashboard", "src", "test", "setup.ts")),
  true,
  "expected the dashboard workspace to include test setup",
);

const layoutText = readText(path.join("apps", "dashboard", "src", "app", "layout.tsx"));
// The product is "Moonraker's Analytics"; "Moonrakers" alone is the board game.
assert.match(layoutText, /Moonraker’s Analytics/);

// The scaffold held /launchpad only until the protected home route existed.
// Now that `(dashboard)/page.tsx` owns `/`, shipping the scaffold alongside it
// left an unlinked, unauthenticated copy of the old preview in production.
assert.equal(
  fs.existsSync(
    path.join(projectRoot, "apps", "dashboard", "src", "app", "launchpad", "page.tsx"),
  ),
  false,
  "expected the temporary /launchpad scaffold to be removed once the real home route shipped",
);
assert.equal(
  fs.existsSync(path.join(projectRoot, "apps", "dashboard", "src", "app", "page.tsx")),
  false,
  "expected the root route to stay inside the (dashboard) group so it keeps the auth gate",
);
assert.equal(
  fs.existsSync(
    path.join(projectRoot, "apps", "dashboard", "src", "app", "(dashboard)", "page.tsx"),
  ),
  true,
  "expected the protected dashboard home to own the root route",
);

const globalsCss = readText(path.join("apps", "dashboard", "src", "app", "globals.css"));
assert.match(
  globalsCss,
  /--accent:\s*#A855F7/i,
  "expected globals.css to keep the app primary accent color",
);
assert.match(
  globalsCss,
  /--blue:\s*#3B82F6/i,
  "expected globals.css to keep the app comparison accent color",
);
assert.match(
  globalsCss,
  /--green:\s*#22C55E/i,
  "expected globals.css to keep the app success accent color",
);
assert.match(
  globalsCss,
  /radial-gradient/i,
  "expected globals.css to use layered atmospheric backgrounds instead of a flat fill",
);

const dashboardGitignore = readText(path.join("apps", "dashboard", ".gitignore"));
assert.match(
  dashboardGitignore,
  /^\/\.open-next\/$/m,
  "expected dashboard .gitignore to ignore OpenNext build output",
);

console.log("dashboard-workspace-scaffold.test.cjs passed");
