import { execFileSync } from "node:child_process";

const versionUrl = "https://app.moonrakersapp.org/version.json";

function readGit(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

async function readLiveVersion() {
  const response = await fetch(versionUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Could not check the live web version (HTTP ${response.status}).`);
  }
  return response.json();
}

export async function checkProductionWeb({ git = readGit, liveVersion = readLiveVersion } = {}) {
  if (git("status", "--porcelain")) {
    throw new Error("Commit your app changes and push them to the production branch first.");
  }

  const head = git("rev-parse", "HEAD");
  const version = await liveVersion();
  if (version?.commit !== head) {
    throw new Error(`Wait for the production web deployment to serve ${head.slice(0, 7)} before publishing Android.`);
  }

  return head;
}

if (import.meta.main) {
  try {
    const commit = await checkProductionWeb();
    console.log(`Production web is serving ${commit.slice(0, 7)}.`);
  } catch (error) {
    console.error(`Android release stopped. ${error.message}`);
    process.exitCode = 1;
  }
}
