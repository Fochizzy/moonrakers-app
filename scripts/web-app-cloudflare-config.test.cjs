const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const projectRoot = path.resolve(__dirname, "..");

function read(...parts) {
  return fs.readFileSync(path.join(projectRoot, ...parts), "utf8");
}

// The browser build ships as an assets-only Cloudflare Worker at
// app.moonrakersapp.org and redeploys after every verified push to master.
// These guards keep the hosting, caching and deploy wiring from drifting.

// --- wrangler.jsonc -----------------------------------------------------------

const wranglerText = read("wrangler.jsonc");
const parsedWrangler = ts.parseConfigFileTextToJson("wrangler.jsonc", wranglerText);
assert.equal(parsedWrangler.error, undefined, "expected wrangler.jsonc to parse");
const wrangler = parsedWrangler.config;

assert.equal(wrangler.name, "moonrakers-app");
assert.equal(
  "main" in wrangler,
  false,
  "expected an assets-only Worker: a main script would run (and bill) on every request",
);
assert.equal(
  "account_id" in wrangler,
  false,
  "expected the account to come from CLOUDFLARE_ACCOUNT_ID, not the public repo",
);
assert.deepEqual(wrangler.assets, {
  directory: "./dist-web",
  not_found_handling: "single-page-application",
});
assert.deepEqual(
  wrangler.routes,
  [{ pattern: "app.moonrakersapp.org", custom_domain: true }],
  "expected the app subdomain as a custom domain",
);
assert.equal(
  wrangler.workers_dev,
  true,
  "expected the workers.dev fallback URL to stay on (routes turn it off by default)",
);

assert.match(wrangler.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
const workerdVersion = require(
  require.resolve("workerd/package.json", {
    paths: [path.dirname(require.resolve("wrangler/package.json"))],
  }),
).version;
const workerdDate = workerdVersion.split(".")[1];
assert.match(workerdDate, /^\d{8}$/, `unexpected workerd version ${workerdVersion}`);
assert.ok(
  wrangler.compatibility_date.replace(/-/g, "") <= workerdDate,
  `expected compatibility_date ${wrangler.compatibility_date} to be one the installed workerd (${workerdVersion}) supports, so wrangler dev runs`,
);

// --- public/_headers ----------------------------------------------------------

const headersText = read("public", "_headers");

function parseHeaders(text) {
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line.trim(), set: [], detach: [] });
      continue;
    }
    const rule = rules[rules.length - 1];
    assert.ok(rule, `header line before any URL pattern: ${line}`);
    const detach = line.trim().match(/^!\s*([A-Za-z0-9-]+)$/);
    if (detach) {
      rule.detach.push(detach[1].toLowerCase());
      continue;
    }
    const header = line.trim().match(/^([A-Za-z0-9-]+):\s*(.+)$/);
    assert.ok(header, `not a "Name: value" header line: ${line}`);
    rule.set.push([header[1].toLowerCase(), header[2].trim()]);
  }
  return rules;
}

const headerRules = parseHeaders(headersText);

// Cloudflare's matching: a splat matches anything, a placeholder one path
// segment (or one host label), and absolute rules only match their host.
function patternToRegExp(pattern) {
  const absolute = pattern.match(/^https:\/\/([^/]+)(\/.*)$/);
  const host = absolute ? absolute[1] : null;
  const pathPattern = absolute ? absolute[2] : pattern;
  const toSource = (part, placeholder) =>
    part
      .split(/(\*|:[A-Za-z]\w*)/)
      .map((token) => {
        if (token === "*") return ".*";
        if (/^:[A-Za-z]\w*$/.test(token)) return placeholder;
        return token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("");
  return new RegExp(
    `^${host ? `https://${toSource(host, "[^./]+")}` : "https://[^/]+"}${toSource(pathPattern, "[^/]+")}$`,
  );
}

function headersFor(url) {
  const { origin, pathname } = new URL(url);
  const headers = new Map();
  for (const rule of headerRules) {
    if (!patternToRegExp(rule.pattern).test(`${origin}${pathname}`)) continue;
    for (const name of rule.detach) headers.delete(name);
    for (const [name, value] of rule.set) {
      headers.set(name, headers.has(name) ? `${headers.get(name)}, ${value}` : value);
    }
  }
  return headers;
}

assert.ok(headerRules.length <= 100, "Cloudflare reads at most 100 _headers rules");
for (const line of headersText.split(/\r?\n/)) {
  assert.ok(line.length <= 2000, "Cloudflare ignores _headers lines over 2,000 characters");
}

const APP = "https://app.moonrakersapp.org";
const ENTRY = "/_expo/static/js/web/entry-af4c7cf5c08110d1af4b4dbdd875fabe.js";
const IMMUTABLE = "public, max-age=31536000, immutable";

const catchAll = headerRules.find((rule) => rule.pattern === "/*");
assert.ok(catchAll, "expected a catch-all /* rule for the security headers");
assert.equal(
  catchAll.set.some(([name]) => name === "cache-control"),
  false,
  "the catch-all rule must not set Cache-Control: it would be comma-joined onto every other rule's value",
);

for (const url of [
  `${APP}${ENTRY}`,
  `${APP}${ENTRY}?v=2`,
  `${APP}/_expo/static/css/web-0123abcd.css`,
  `${APP}/assets/assets/icon.a48e290aee377c9ef2318f7aab15f770.png`,
]) {
  assert.equal(
    headersFor(url).get("cache-control"),
    IMMUTABLE,
    `expected content-hashed ${url} to be cached for a year`,
  );
}

assert.equal(
  headersFor(`${APP}/version.json?t=123`).get("cache-control"),
  "no-store",
  "open tabs poll version.json to notice a deploy, so it must never be cached",
);

// The page and its install files keep Cloudflare's revalidating default, so a
// deploy reaches the next load.
for (const pathname of [
  "/",
  "/index.html",
  "/login",
  "/player-profile/abc",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/apple-touch-icon.png",
  "/favicon.ico",
  "/robots.txt",
]) {
  assert.equal(
    headersFor(`${APP}${pathname}`).has("cache-control"),
    false,
    `expected ${pathname} to keep the default revalidating Cache-Control`,
  );
}

const securityHeaders = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "content-security-policy": "frame-ancestors 'none'",
};
for (const pathname of ["/", "/login", ENTRY, "/version.json", "/manifest.webmanifest"]) {
  const headers = headersFor(`${APP}${pathname}`);
  for (const [name, value] of Object.entries(securityHeaders)) {
    assert.equal(headers.get(name), value, `expected ${name}: ${value} on ${pathname}`);
  }
}

assert.equal(
  headersFor("https://moonrakers-app.example-account.workers.dev/login").get("x-robots-tag"),
  "noindex",
  "expected the workers.dev fallback URL to stay out of search results",
);
assert.equal(
  headersFor(`${APP}/login`).has("x-robots-tag"),
  false,
  "expected app.moonrakersapp.org to stay indexable",
);

// Public repo: only placeholders for the account's workers.dev subdomain.
for (const [file, text] of [
  ["wrangler.jsonc", wranglerText],
  ["public/_headers", headersText],
]) {
  for (const match of text.matchAll(/([^\s/.]+)\.workers\.dev/g)) {
    assert.ok(
      match[1] === "<account-subdomain>" || match[1] === ":subdomain",
      `${file} names a real workers.dev subdomain (${match[0]}); use <account-subdomain>`,
    );
  }
}

// --- package.json and .gitignore -------------------------------------------------

const pkg = JSON.parse(read("package.json"));
assert.equal(pkg.scripts?.web, "expo start --web");
assert.equal(
  pkg.scripts?.["web:build"],
  "npm run validate:assets && node scripts/build-web.mjs",
);
assert.equal(pkg.scripts?.["web:preview"], "npm run web:build && wrangler dev");
assert.equal(pkg.scripts?.["web:deploy"], "npm run web:build && wrangler deploy");
assert.ok(pkg.devDependencies?.wrangler, "expected wrangler as a dev dependency");

const gitignore = read(".gitignore").split(/\r?\n/).map((line) => line.trim());
assert.ok(gitignore.includes("dist-web/"), "expected the web build output to stay untracked");
assert.ok(gitignore.includes(".wrangler/"), "expected wrangler dev's local state to stay untracked");

// --- .github/workflows/deploy-web.yml -------------------------------------------

const workflow = read(".github", "workflows", "deploy-web.yml");
const verifyWorkflow = read(".github", "workflows", "verify.yml");

assert.match(
  workflow,
  /\n {2}workflow_run:\n {4}workflows: \[verify\]\n {4}types: \[completed\]\n {4}branches: \[master\]\n/,
  "expected deploys to follow completed verify runs on master",
);
assert.match(workflow, /\n {2}workflow_dispatch:\n/, "expected a manual deploy button");
assert.ok(
  workflow.includes(
    "\n    if: github.event_name == 'workflow_dispatch' || (github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push')\n",
  ),
  "expected the job to deploy only manual runs and verify runs that passed for a push",
);
assert.match(workflow, /\npermissions:\n {2}contents: read\n/);
assert.match(workflow, /\n {4}environment: web-production\n/, "expected the deploy job to use the restricted production environment");
assert.match(workflow, /\nconcurrency:\n {2}group: deploy-web\n {2}queue: max\n/);
assert.match(
  workflow,
  /\n {6}WEB_BUILD_COMMIT: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}\n/,
  "expected the deploy to build the commit verify tested",
);
assert.match(
  workflow,
  /\n {6}HAS_CLOUDFLARE_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN != '' \}\}\n/,
);

const steps = workflow
  .slice(workflow.indexOf("\n    steps:\n"))
  .replace(/^\s*#.*\n/gm, "")
  .split(/\n(?= {6}- )/)
  .slice(1);
assert.ok(steps.length >= 6, "expected skip, checkout, setup-node, install, build and deploy steps");

const [skipStep, ...deploySteps] = steps;
assert.match(skipStep, /if: env\.HAS_CLOUDFLARE_TOKEN != 'true'/);
assert.match(skipStep, /run: echo "::notice[^"]*CLOUDFLARE_API_TOKEN/);
for (const step of deploySteps) {
  assert.match(
    step,
    /\n {8}if: env\.HAS_CLOUDFLARE_TOKEN == 'true'(?: && [^\n]+)?\n/,
    `expected this step to be skipped without the Cloudflare token:\n${step}`,
  );
}

const stepWith = (pattern) => {
  const found = deploySteps.filter((step) => pattern.test(step));
  assert.equal(found.length, 1, `expected exactly one step matching ${pattern}`);
  return found[0];
};
assert.match(stepWith(/uses: actions\/checkout@/), /ref: \$\{\{ env\.WEB_BUILD_COMMIT \}\}/);
assert.match(stepWith(/uses: actions\/setup-node@/), /node-version: 24\n/);
const installStep = stepWith(/run: npm ci\n?$/);
const buildStep = stepWith(/run: npm run web:build\n?$/);
const masterTipStep = stepWith(/id: master-tip\n/);
const websiteBuild = stepWith(/run: npm run web:build:website\n?$/);
const deployStep = stepWith(/npx wrangler deploy --message/);
assert.ok(deploySteps.indexOf(websiteBuild) < deploySteps.indexOf(masterTipStep));
assert.match(deployStep, /WRANGLER_OUTPUT_FILE_PATH="\$version_log" npx wrangler versions upload --config wrangler\.website-app\.jsonc/);
assert.match(deployStep, /select\(\.type == "version-upload"\).*\.version_id/);
assert.match(deployStep, /npx wrangler versions deploy --config wrangler\.website-app\.jsonc "\$\{version_id\}@100%" --yes/);
assert.doesNotMatch(deployStep, /npx wrangler deploy --config wrangler\.website-app\.jsonc/);
const website = JSON.parse(read("wrangler.website-app.jsonc"));
assert.equal(website.assets.base_path, "/app");
assert.equal(website.assets.not_found_handling, "single-page-application");
assert.deepEqual(website.routes.map((route) => route.pattern), [
  "www.moonrakersapp.org/app", "www.moonrakersapp.org/app/*",
]);
assert.ok(
  deploySteps.indexOf(installStep) < deploySteps.indexOf(buildStep) &&
    deploySteps.indexOf(buildStep) < deploySteps.indexOf(masterTipStep) &&
    deploySteps.indexOf(masterTipStep) < deploySteps.indexOf(deployStep),
  "expected the master tip check to run immediately before deploying the build",
);
assert.match(masterTipStep, /&& github\.event_name == 'workflow_run'/);
assert.match(masterTipStep, /gh api "repos\/\$\{GITHUB_REPOSITORY\}\/git\/ref\/heads\/master" --jq \.object\.sha/);
assert.match(masterTipStep, /if \[\[ "\$WEB_BUILD_COMMIT" == "\$master_sha" \]\]; then\s+echo "current=true" >> "\$GITHUB_OUTPUT"/);
assert.match(deployStep, /&& \(github\.event_name == 'workflow_dispatch' \|\| steps\.master-tip\.outputs\.current == 'true'\)/);
assert.match(deployStep, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
assert.match(deployStep, /CLOUDFLARE_ACCOUNT_ID: \$\{\{ vars\.CLOUDFLARE_ACCOUNT_ID \|\| secrets\.CLOUDFLARE_ACCOUNT_ID \}\}/);
assert.equal(
  (workflow.match(/vars\.CLOUDFLARE_ACCOUNT_ID/g) ?? []).length,
  1,
  "expected the account ID variable only in the deploy step",
);
assert.equal(
  (workflow.match(/secrets\.[A-Z_]+/g) ?? []).length,
  3,
  "expected secrets only in the token check and the deploy step, never where install scripts run",
);

const actionsUsed = (text) => [...text.matchAll(/uses: (\S+)/g)].map((match) => match[1]);
const verifyActions = new Set(actionsUsed(verifyWorkflow));
for (const action of actionsUsed(workflow)) {
  assert.ok(verifyActions.has(action), `expected ${action} at the version verify.yml uses`);
}

console.log("web app Cloudflare config checks passed");
