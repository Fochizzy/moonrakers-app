const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const source = fs.readFileSync(
  path.join(projectRoot, "app", "analytics.tsx"),
  "utf8"
);

assert.match(
  source,
  /compare:\s*\{\s*category:\s*"correlations"\s+as const,\s*label:\s*"What is Compare\?"\s*\}/,
  "expected Compare to expose a glossary link in the same question format as ELO"
);

assert.match(
  source,
  /charts:\s*\{\s*category:\s*"scoring"\s+as const,\s*label:\s*"Chart glossary"\s*\}/,
  "expected Chart Explorer to expose the chart glossary"
);

assert.match(
  source,
  /stats:\s*\{\s*category:\s*"scoring"\s+as const,\s*label:\s*"Stats glossary"\s*\}/,
  "expected League Stats to expose the stats glossary"
);

assert.match(
  source,
  /elo:\s*\{\s*category:\s*"elo"\s+as const,\s*label:\s*"What is ELO\?"\s*\}/,
  "expected ELO to keep the question-format glossary link"
);

assert.match(
  source,
  /insights:\s*\{\s*category:\s*"correlations"\s+as const,\s*label:\s*"Insights glossary"\s*\}/,
  "expected Performance Insights to expose the correlations glossary"
);

assert.match(
  source,
  /<AnalyticsLink[\s\S]*?href=\{card\.route\}[\s\S]*?<\/AnalyticsLink>\s*\{glossaryTarget \? \(\s*<AnalyticsDefinitionsJumpLink/,
  "expected the glossary link to follow the primary destination as a separate action"
);

assert.match(
  source,
  /href=\{buildDefinitionsRoute\(\{\s*category:\s*target\.category,\s*sourceLabel:\s*resolveDefinitionSourceLabel\(APP_ROUTES\.analytics\)/,
  "expected glossary links to preserve their Definitions category and Analytics return source"
);

assert.doesNotMatch(
  source,
  /This directory stays aligned with the published Supabase analytics hub payload\./,
  "expected the analytics directory helper sentence to be removed"
);

console.log("analytics-hub-glossary-links.test.cjs passed");
