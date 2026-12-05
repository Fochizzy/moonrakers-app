const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");

function read(...parts) {
  return fs.readFileSync(path.join(projectRoot, ...parts), "utf8");
}

const compareRouteSource = read("app", "charts", "compare", "index.tsx");
const heroCardSource = read("components", "ui", "HeroCard.tsx");
const conditionalCardSource = read(
  "components",
  "charts",
  "compare",
  "ConditionalComparisonCard.tsx"
);

assert.doesNotMatch(
  compareRouteSource,
  /subtitleNumberOfLines|numberOfLines=/,
  "expected the Compare route headings and subtitles to wrap at larger font sizes"
);

assert.match(
  compareRouteSource,
  /subtitle=\{activeTab === "conditional" \? liveSentenceSubtitle : undefined\}/,
  "expected the conditional rule to remain visible in the hero"
);

assert.doesNotMatch(
  compareRouteSource,
  /\{activeTab === "conditional" \? "Conditional Effect" : "Cohesion Effect"\}/,
  "expected the conditional setup header to stop rendering the truncated Conditional Effect title"
);

assert.doesNotMatch(
  compareRouteSource,
  /title="Conditional Effect"/,
  "expected the conditional builder card to stop passing the duplicate Conditional Effect eyebrow"
);

assert.match(
  compareRouteSource,
  /<Text style=\{styles\.sectionTitle\}>\s*Conditional Builder\s*<\/Text>/,
  "expected the conditional builder title to remain visible"
);

assert.doesNotMatch(
  compareRouteSource,
  /Keep the sentence structure and live build behavior/,
  "expected the conditional builder helper copy to stay removed"
);

assert.match(
  heroCardSource,
  /subtitleNumberOfLines\?: number;/,
  "expected HeroCard to expose a subtitle line-clamp prop"
);

assert.match(
  heroCardSource,
  /subtitleStyle\?: StyleProp<TextStyle>;/,
  "expected HeroCard to expose a subtitle style override for route-specific tightening"
);

assert.match(
  heroCardSource,
  /<DefinitionRichText[\s\S]*text=\{subtitle\}[\s\S]*variant="heroSubtitle"[\s\S]*numberOfLines=\{subtitleNumberOfLines\}[\s\S]*style=\{subtitleStyle\}[\s\S]*\/>/,
  "expected HeroCard to forward subtitle line-clamp and style overrides to the subtitle text"
);

assert.match(
  conditionalCardSource,
  /\{title \? <Text style=\{styles\.eyebrow\}>\{title\}<\/Text> : null\}/,
  "expected the conditional builder eyebrow to render only when explicit title copy is provided"
);

console.log("compare-conditional-copy-tightening.test.cjs passed");
