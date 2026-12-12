// Shared by the race tests: a throwaway PostgreSQL server and this repository's
// migrations. embedded-postgres downloads real PostgreSQL binaries, so it needs
// no Docker, admin rights or local install.
import { readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

const migrationsDir = path.resolve(import.meta.dirname, "../../supabase/migrations");

export const migration = (name) => readFileSync(path.join(migrationsDir, name), "utf8");

// The named migrations, then every later one whose text matches redefinition,
// so a test always runs the newest definition of what it tests. UP_TO (a
// version such as 20261212061817) stops there, to rerun against an older one.
export function migrationsFor(base, redefinition) {
  const last = base[base.length - 1];
  const later = readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql") && name > last)
    .sort()
    .filter((name) => redefinition.test(migration(name)));
  const upTo = process.env.UP_TO;
  return [...base, ...later].filter((name) => !upTo || name.slice(0, 14) <= upTo.slice(0, 14));
}

export async function startServer() {
  const port = Number(process.env.RACE_PG_PORT ?? 54331);
  const databaseDir = path.join(os.tmpdir(), `moonrakers-race-${process.pid}`);
  rmSync(databaseDir, { recursive: true, force: true });
  // The server log is silent unless RACE_PG_LOG is set; errors always print.
  const onLog = process.env.RACE_PG_LOG ? (message) => console.log(message) : () => {};
  const server = new EmbeddedPostgres({ databaseDir, user: "postgres", password: "postgres", port, persistent: false, onLog });
  await server.initialise();
  await server.start();
  const connect = async (name) => {
    const client = new pg.Client({ host: "localhost", port, user: "postgres", password: "postgres", database: "postgres", application_name: name });
    await client.connect();
    return client;
  };
  const stop = async () => {
    await server.stop();
    rmSync(databaseDir, { recursive: true, force: true });
  };
  return { connect, stop };
}

// A promise's outcome as a value, so two sessions can be awaited together.
export const settle = (promise) =>
  promise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, code: error.code, error }));

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
