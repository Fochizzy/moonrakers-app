// The repo is public. Admins are rows in private.beta_admins, managed outside
// versioned SQL, so no migration from the digest beta-admin gate onward may
// carry a personal email address. Older migrations are already applied and
// already public; they are left as written rather than edited after the fact.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const migrationDir = path.resolve(__dirname, "..", "supabase", "migrations");

// When this rule began. The digest gate migration was first written under
// this version. Renaming it to sort after newer applied migrations, or to its
// stamped version once applied, only moves it later, so the cutoff still
// covers it.
const FIRST_GUARDED_VERSION = "20261210060343";

// Product mailboxes and reserved example domains are fine; a person is not.
const ALLOWED_DOMAINS = [
  /(^|\.)moonrakersapp\.org$/i,
  /(^|\.)example\.(com|org|net)$/i,
  /\.invalid$/i,
];

const emailPattern = /[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})/gi;

const guarded = fs
  .readdirSync(migrationDir)
  .filter((file) => file.endsWith(".sql"))
  .filter((file) => file.slice(0, 14) >= FIRST_GUARDED_VERSION)
  .sort();

assert.ok(
  guarded.length > 0,
  "expected at least one migration at or after the beta-admin gate",
);

const offenders = [];
for (const file of guarded) {
  const source = fs.readFileSync(path.join(migrationDir, file), "utf8");
  for (const match of source.matchAll(emailPattern)) {
    const domain = match[1];
    if (!ALLOWED_DOMAINS.some((allowed) => allowed.test(domain))) {
      // Report the domain only, so a failing run does not print the address.
      offenders.push(`${file}: address at …@${domain}`);
    }
  }
}

assert.deepEqual(
  offenders,
  [],
  "migrations must not name people by email; use private.beta_admins rows instead",
);

console.log("migrations-name-no-personal-email.test.cjs passed");
