const fs = require("fs");
const path = require("path");

function read(relPath) {
  return fs.readFileSync(path.join(__dirname, "..", relPath), "utf8");
}

function assertMatch(source, pattern, label) {
  if (!pattern.test(source)) {
    throw new Error(`Missing ${label}`);
  }
}

const analyticsSource = read(path.join("app", "analytics.tsx"));
const artworkSource = read(path.join("components", "ui", "ArtworkButtonIcon.tsx"));
const appHubsSource = read(path.join("utils", "appHubs.ts"));

assertMatch(
  analyticsSource,
  /iconKey=\{card\.iconKey\}/,
  "the analytics tile forwards its photographed artwork"
);

assertMatch(
  artworkSource,
  /source=\{artwork \?\? APP_ICONS\[iconKey\]\}/,
  "the shared icon face renders the photo from the artwork registry"
);

assertMatch(
  appHubsSource,
  /key:\s*"compare"[\s\S]*?iconKey:\s*"compare"/,
  "compare card semantic icon mapping"
);

assertMatch(
  appHubsSource,
  /key:\s*"charts"[\s\S]*?iconKey:\s*"charts"/,
  "charts card semantic icon mapping"
);

assertMatch(
  appHubsSource,
  /key:\s*"stats"[\s\S]*?iconKey:\s*"statistics"/,
  "stats card semantic icon mapping"
);

assertMatch(
  appHubsSource,
  /key:\s*"elo"[\s\S]*?iconKey:\s*"elo"/,
  "elo card semantic icon mapping"
);

assertMatch(
  appHubsSource,
  /key:\s*"insights"[^}]*iconKey:\s*"ships"/,
  "fleet artwork on the Insights card"
);

assertMatch(
  appHubsSource,
  /key:\s*"directory"[\s\S]*?iconKey:\s*"profile"/,
  "holographic portrait on the Player Directory card"
);

console.log("analytics-hub-preview.test.cjs passed");
