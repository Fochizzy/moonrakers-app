const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The email helpers must keep an empty search_path (Supabase lint 0011,
// function_search_path_mutable). CREATE OR REPLACE FUNCTION replaces a
// function's settings with the ones it lists, so a later redefinition that
// leaves out SET search_path silently undoes an earlier ALTER FUNCTION. This
// reads every migration in order and checks the last word on each helper.

const migrationsDir = path.resolve(__dirname, "..", "supabase", "migrations");
const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort();

const helpers = [
  { name: "html_escape", signature: "text" },
  { name: "moonrakers_email_shell", signature: "text,\\s*text,\\s*text" },
];

for (const helper of helpers) {
  const qualified = `"?private"?\\."?${helper.name}"?`;
  const definition = new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+${qualified}\\s*\\(`, "gi");
  const pin = new RegExp(`alter\\s+function\\s+${qualified}\\s*\\(\\s*${helper.signature}\\s*\\)\\s+set\\s+search_path\\s*(?:=|to)\\s*''`, "gi");

  const events = [];
  for (const file of migrationFiles) {
    const source = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    const inFile = [];
    for (const match of source.matchAll(definition)) {
      // The settings sit between the signature and the body's opening "as $tag$".
      const header = source.slice(match.index).split(/\bas\s+\$[A-Za-z_]*\$/i)[0];
      inFile.push({ file, at: match.index, kind: "create", pinned: /\bset\s+search_path\s*(?:=|to)\s*''/i.test(header) });
    }
    for (const match of source.matchAll(pin)) {
      inFile.push({ file, at: match.index, kind: "alter", pinned: true });
    }
    events.push(...inFile.sort((a, b) => a.at - b.at));
  }

  assert.ok(events.some((event) => event.kind === "create"), `expected a migration that defines private.${helper.name}`);
  const last = events[events.length - 1];
  assert.ok(
    last.pinned,
    `private.${helper.name}: the last migration to define it (${last.file}) does not set search_path = ''; repeat the setting there or add an ALTER FUNCTION after it`,
  );
}

console.log("email helpers keep an empty search_path");
