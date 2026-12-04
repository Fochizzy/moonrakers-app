import assert from "node:assert/strict";
import fs from "node:fs";
import { checkProductionWeb } from "./check-production-web.mjs";

const head = "a".repeat(40);
const cleanGit = (...args: string[]) => args[0] === "rev-parse" ? head : "";

await assert.rejects(checkProductionWeb({
  git: () => " M app/game.tsx",
  liveVersion: async () => assert.fail("dirty releases should stop before polling production"),
}), /Commit your app changes/);

await assert.rejects(checkProductionWeb({
  git: cleanGit,
  liveVersion: async () => ({ commit: "b".repeat(40) }),
}), /Wait for the production web deployment/);

assert.equal(await checkProductionWeb({
  git: cleanGit,
  liveVersion: async () => ({ commit: head }),
}), head);

const { scripts } = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
for (const command of ["update:production", "build:android:prod", "release:android"]) {
  assert.equal(scripts[`pre${command}`], "node scripts/check-production-web.mjs");
}
assert.doesNotMatch(scripts["release:android"], /release:patch|npm version/);

console.log("production-web-release.test.ts passed");
