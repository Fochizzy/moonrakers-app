// Every third-party action in .github/workflows must be pinned to a full
// commit SHA, with the release it came from in a trailing comment. A tag
// such as @v5 can be moved to point at different code, a SHA cannot, and
// the comment is what lets Dependabot propose the next release.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const workflowsDir = path.resolve(__dirname, "..", ".github", "workflows");
const workflows = fs
  .readdirSync(workflowsDir)
  .filter((file) => /\.ya?ml$/.test(file));
assert.ok(workflows.length > 0, "expected at least one workflow file");

const problems = [];
let checked = 0;
for (const file of workflows) {
  const lines = fs
    .readFileSync(path.join(workflowsDir, file), "utf8")
    .split(/\r?\n/);
  lines.forEach((line, index) => {
    const match = line.match(/^\s*(?:-\s*)?uses:\s*(\S+)(.*)$/);
    if (!match) return;
    const [, target, rest] = match;
    // Local actions (./path) and container images run code from this repo
    // or a digest-pinned image, not from a movable tag.
    if (target.startsWith("./") || target.startsWith("docker://")) return;
    checked += 1;
    const where = `${file}:${index + 1}`;
    if (!/@[0-9a-f]{40}$/.test(target)) {
      problems.push(`${where} ${target} is not pinned to a full commit SHA`);
    } else if (!/^\s*#\s*v\d+(\.\d+){0,2}\s*$/.test(rest)) {
      problems.push(`${where} ${target} needs a "# vX.Y.Z" release comment`);
    }
  });
}

assert.ok(checked > 0, "expected at least one `uses:` step to check");
assert.deepEqual(problems, [], problems.join("\n"));

console.log("workflow-pinned-actions.test.cjs passed");
