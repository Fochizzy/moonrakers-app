// Google Play Developer API helper for what `eas submit` does not do: moving a
// build that is already uploaded to another track, and setting release notes.
//
//   node scripts/play/play.mjs tracks [--notes]
//   node scripts/play/play.mjs promote <track> <versionCode> <releaseName> [--fraction <0-1>] [--commit]
//   node scripts/play/play.mjs notes <versionCode> <notes.txt> <track>... [--commit]
//
// Each run works in one Play "edit". Without --commit the edit is discarded,
// so a run only shows what would change. `tracks` never commits.
//
// The service account key is read from credentials/play-service-account.json
// (gitignored), PLAY_SERVICE_ACCOUNT or --key. Never commit it.
//
// Play accepts each versionCode only once, so a build reaches a second track by
// promotion, not by another upload. The production track refuses every release
// with "Precondition check failed" until Play grants the account production
// access (a closed test with 12 opted-in testers for 14 days, then an approved
// application in Play Console).
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

const usage = `usage:
  play.mjs tracks [--notes]
  play.mjs promote <track> <versionCode> <releaseName> [--fraction <0-1>] [--commit]
  play.mjs notes <versionCode> <notes.txt> <track>... [--commit]
options: --key <service-account.json>  --package <applicationId>`;

const argv = process.argv.slice(2);
const valueOptions = ["--fraction", "--key", "--package"];
const option = (name) => {
  const index = argv.indexOf(name);
  return index === -1 ? undefined : argv[index + 1];
};
const [command, ...args] = argv.filter((arg, index) => !arg.startsWith("--") && !valueOptions.includes(argv[index - 1]));
const commit = argv.includes("--commit");
const packageName = option("--package") ?? "com.fochizzy.moonrakers";
const keyPath = option("--key") ?? process.env.PLAY_SERVICE_ACCOUNT
  ?? path.resolve(import.meta.dirname, "../../credentials/play-service-account.json");
const api = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${packageName}`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

async function accessToken() {
  const key = JSON.parse(readFileSync(keyPath, "utf8"));
  const b64 = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: key.client_email,
    scope: "https://www.googleapis.com/auth/androidpublisher",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 600,
  })}`;
  const assertion = `${unsigned}.${crypto.sign("RSA-SHA256", Buffer.from(unsigned), key.private_key).toString("base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const body = await response.json();
  if (!body.access_token) throw new Error(`token request failed: ${body.error} ${body.error_description ?? ""}`);
  return body.access_token;
}

let token;
async function call(method, route, body) {
  const response = await fetch(api + route, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : {};
  if (!response.ok) {
    const message = json.error?.message ?? text;
    const hint = /precondition check failed/i.test(message)
      ? " (on the production track: Play has not granted production access yet)"
      : "";
    throw new Error(`${method} ${route}: ${response.status} ${message}${hint}`);
  }
  return json;
}

const describe = (release) => [
  release.status,
  JSON.stringify(release.name ?? ""),
  `vc ${(release.versionCodes ?? []).join(",") || "-"}`,
  release.userFraction ? `fraction ${release.userFraction}` : "",
  `notes ${(release.releaseNotes ?? []).map((note) => `${note.language} ${note.text.length} chars`).join(", ") || "none"}`,
].filter(Boolean).join(" ");
const describeAll = (releases) => (releases?.length ? releases.map(describe).join("; ") : "(no releases)");

async function listTracks(edit) {
  const { tracks = [] } = await call("GET", `/edits/${edit}/tracks`);
  for (const track of tracks) {
    console.log(track.track.padEnd(24), describeAll(track.releases));
    if (!argv.includes("--notes")) continue;
    for (const release of track.releases ?? []) {
      for (const note of release.releaseNotes ?? []) console.log(`  [${note.language}]\n  ${note.text.replace(/\n/g, "\n  ")}`);
    }
  }
}

async function promote(edit) {
  const [track, versionCode, releaseName] = args;
  if (!track || !/^\d+$/.test(versionCode ?? "") || !releaseName) fail(usage);
  const fractionOption = option("--fraction");
  const fraction = fractionOption === undefined ? undefined : Number(fractionOption);
  if (fraction !== undefined && !(fraction > 0 && fraction < 1)) fail("--fraction must be above 0 and below 1");

  const { bundles = [] } = await call("GET", `/edits/${edit}/bundles`);
  if (!bundles.some((bundle) => String(bundle.versionCode) === versionCode)) {
    throw new Error(`versionCode ${versionCode} has not been uploaded to Play`);
  }
  const { tracks = [] } = await call("GET", `/edits/${edit}/tracks`);
  console.log(`${track} before:`, describeAll(tracks.find((t) => t.track === track)?.releases));

  // Carry the notes over from a track that already has this build.
  const source = tracks
    .flatMap((t) => (t.releases ?? []).map((release) => ({ track: t.track, release })))
    .find(({ track: from, release }) => from !== track
      && (release.versionCodes ?? []).includes(versionCode)
      && release.releaseNotes?.length);
  console.log(`notes: ${source ? `copied from ${source.track}` : "none on any other track"}`);

  const release = {
    name: releaseName,
    versionCodes: [versionCode],
    status: fraction ? "inProgress" : "completed",
    ...(fraction ? { userFraction: fraction } : {}),
    ...(source ? { releaseNotes: source.release.releaseNotes } : {}),
  };
  const updated = await call("PUT", `/edits/${edit}/tracks/${track}`, { track, releases: [release] });
  console.log(`${track} after: `, describeAll(updated.releases));
}

async function setNotes(edit) {
  const [versionCode, notesPath, ...tracks] = args;
  if (!/^\d+$/.test(versionCode ?? "") || !notesPath || tracks.length === 0) fail(usage);
  const text = readFileSync(notesPath, "utf8").replace(/\r\n/g, "\n").trim();
  if (text.length === 0 || text.length > 500) throw new Error(`the notes are ${text.length} characters; Play allows 1 to 500`);

  for (const track of tracks) {
    const { releases = [] } = await call("GET", `/edits/${edit}/tracks/${track}`);
    const matching = releases.filter((release) => (release.versionCodes ?? []).includes(versionCode));
    if (matching.length !== 1) throw new Error(`${track}: expected one release with versionCode ${versionCode}, found ${matching.length}`);
    // Only the en-US notes of that release change; other releases and languages stay.
    const next = releases.map((release) => (release === matching[0]
      ? { ...release, releaseNotes: [...(release.releaseNotes ?? []).filter((note) => note.language !== "en-US"), { language: "en-US", text }] }
      : release));
    const updated = await call("PUT", `/edits/${edit}/tracks/${track}`, { track, releases: next });
    console.log(`${track}:`, describeAll(updated.releases));
  }
}

const commands = { tracks: listTracks, promote, notes: setNotes };
if (!commands[command]) fail(usage);

try {
  token = await accessToken();
  const { id: edit } = await call("POST", "/edits");
  let committed = false;
  try {
    await commands[command](edit);
    if (command !== "tracks") {
      if (commit) {
        await call("POST", `/edits/${edit}:commit`);
        committed = true;
        console.log("committed");
      } else {
        console.log("dry run: nothing was published; add --commit to publish this change");
      }
    }
  } finally {
    if (!committed) await call("DELETE", `/edits/${edit}`).catch((error) => console.error(`could not discard the edit: ${error.message}`));
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
