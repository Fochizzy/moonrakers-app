const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(projectRoot, "app", "analytics.tsx"), "utf8");

assert.match(
  source,
  /<PageShell\s+preset="analytics"[\s\S]*?viewport="scroll"/,
  "expected analytics tiles to scroll when the viewport cannot fit their contents",
);

assert.match(
  source,
  /<View \{\.\.\.desktopLayout\("hub-rows"\)\} style=\{styles\.grid\}>[\s\S]*style=\{styles\.gridRow\}/,
  "expected analytics destinations to keep their paired rows",
);

assert.match(
  source,
  /<Text style=\{styles\.cardTitle\}>\{card\.title\}<\/Text>/,
  "expected the destination link to display a plain text label",
);

assert.doesNotMatch(
  source,
  /iconShell|iconPreviewFrame/,
  "expected the shared artwork button, without an additional screen-specific frame",
);
assert.match(source, /<ArtworkButtonIcon[\s\S]*?pressed=\{pressed\}/, "expected the destination artwork to depress with its parent link");

assert.match(
  source,
  /<Link href=\{href\} asChild push>[\s\S]*?<Pressable[\s\S]*?accessibilityLabel=\{label\}/,
  "expected a real named navigation link around each primary action",
);

assert.match(
  source,
  /style=\{StyleSheet\.flatten\(\[[\s\S]*?hovered && styles\.linkHovered,[\s\S]*?pressed && styles\.linkPressed,[\s\S]*?focused && \{ borderColor: accent \}/,
  "expected link feedback styles to survive Expo Router's style merging",
);

assert.match(
  source,
  /cardGlossaryLink:\s*\{[^}]*minHeight:\s*44,/,
  "expected the separate glossary link to provide a full touch target",
);

console.log("analytics-hub-polish.test.cjs passed");
