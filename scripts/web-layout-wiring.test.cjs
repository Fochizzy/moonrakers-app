const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Guards the browser build's wiring: the root layout installs the web Alert
// replacement and mounts its host, the update banner and the desktop column on
// web only, and the shared infrastructure keeps its web-specific paths.

const projectRoot = path.resolve(__dirname, "..");

function read(...parts) {
  return fs.readFileSync(path.join(projectRoot, ...parts), "utf8");
}

function count(source, needle) {
  return source.split(needle).length - 1;
}

const layoutSource = read("app", "_layout.tsx");
const rootLayoutStart = layoutSource.indexOf("export default function RootLayout");
const appNavigatorStart = layoutSource.indexOf("function AppNavigator()");
assert.ok(appNavigatorStart > 0 && rootLayoutStart > appNavigatorStart, "expected AppNavigator and RootLayout");

const appNavigatorSource = layoutSource.slice(appNavigatorStart, rootLayoutStart);
const rootLayoutSource = layoutSource.slice(rootLayoutStart);

// --- Alert.alert replacement ------------------------------------------------
assert.match(
  layoutSource,
  /import \{ installWebAlert \} from "@\/lib\/web\/webAlert";/,
  "expected the root layout to import installWebAlert",
);
assert.match(
  layoutSource,
  /^installErrorReporting\(\);\n(?:\n|\/\/[^\n]*\n)*if \(Platform\.OS === "web"\) \{\n {2}installWebAlert\(Alert\);\n\}$/m,
  "expected installWebAlert(Alert) at module scope, right after installErrorReporting(), on web only",
);
assert.equal(count(layoutSource, "installWebAlert(Alert)"), 1, "expected a single, guarded installWebAlert call");

assert.match(
  appNavigatorSource,
  /\{Platform\.OS === "web" \? <WebAlertHost \/> : null\}/,
  "expected AppNavigator (inside ThemeProvider) to mount WebAlertHost on web only",
);
assert.equal(count(layoutSource, "<WebAlertHost"), 1, "expected WebAlertHost to be mounted once");

// --- update banner -------------------------------------------------------------
assert.match(
  rootLayoutSource,
  /<ThemeProvider>[\s\S]*<\/RootErrorBoundary>\s*(?:\{\/\*[^]*?\*\/\}\s*)?\{Platform\.OS === "web" \? <WebUpdateBanner \/> : null\}\s*<\/ThemeProvider>/,
  "expected the update banner inside ThemeProvider, outside the error boundary, on web only",
);
assert.equal(count(layoutSource, "<WebUpdateBanner"), 1, "expected WebUpdateBanner to be mounted once");

// --- desktop column ---------------------------------------------------------------
assert.match(
  appNavigatorSource,
  /<WebAppFrame>\s*<Stack[\s\S]*?<\/Stack>\s*<\/WebAppFrame>/,
  "expected WebAppFrame to wrap the Stack",
);
const frameOpen = appNavigatorSource.indexOf("<WebAppFrame>");
const frameClose = appNavigatorSource.indexOf("</WebAppFrame>");
assert.ok(
  appNavigatorSource.indexOf("<AppBackground />") < frameOpen,
  "expected the starfield background to stay outside (behind) the column",
);
for (const outside of ["<LoadingOverlay", "<MissingPasscodePrompt"]) {
  assert.ok(
    appNavigatorSource.indexOf(outside) > frameClose,
    `expected ${outside} to stay outside the column`,
  );
}

// --- background follows the browser window ------------------------------------------
assert.match(
  layoutSource,
  /const IS_WEB = Platform\.OS === "web";/,
  "expected the background to branch on the web build",
);
assert.match(
  layoutSource,
  /IS_WEB \? `\$\{fraction \* 100\}%` as `\$\{number\}%` : SCREEN_HEIGHT \* fraction/,
  "expected the orbit rings to follow the browser height while native keeps its startup pixel offsets",
);
assert.doesNotMatch(
  layoutSource,
  /(?:top|left|bottom): SCREEN_(?:HEIGHT|WIDTH) \*/,
  "expected no background offset to read the startup window size directly on web",
);
assert.match(
  layoutSource,
  /\{IS_WEB \? <WebStarField \/> : <StarField \/>\}/,
  "expected native to keep the single star tile and web to tile it across the window",
);
assert.match(layoutSource, /nativeID=\{IS_WEB \? "web-nebula" : undefined\}/);
assert.match(read("public", "index.html"), /#web-nebula\s*\{\s*background-image:\s*radial-gradient/);

// Existing guards this wiring must not disturb.
assert.match(layoutSource, /installErrorReporting\(\)/);
assert.match(layoutSource, /<RootErrorBoundary>/);
assert.match(layoutSource, /useSharedCloudBootstrap/);

// --- the web components themselves -----------------------------------------------------
const frameSource = read("components", "web", "WebAppFrame.tsx");
assert.match(frameSource, /export default function WebAppFrame\(\{ children \}: Props\)/);
assert.match(
  frameSource,
  /if \(Platform\.OS !== "web"\) \{\s*return <>\{children\}<\/>;/,
  "expected native to render the navigator untouched",
);
assert.match(
  frameSource,
  /const framed = !fullWidth && width > WEB_APP_COLUMN_WIDTH;/,
  "expected gutters only outside a centered desktop canvas",
);
assert.match(
  frameSource,
  /<View nativeID="web-app-canvas" ref=\{columnRef\} style=\{\[styles\.column, framed && styles\.framed, fullWidth && styles\.fullWidth\]\}>/,
  "expected one element at every width so crossing the breakpoint never remounts the navigator",
);
assert.ok(Number(frameSource.match(/const WEB_APP_COLUMN_WIDTH = (\d+);/)?.[1]) >= 1440,
  "every route must have a desktop-width default canvas");
assert.match(frameSource, /column: \{\s*flex: 1,\s*width: "100%",\s*maxWidth: WEB_APP_COLUMN_WIDTH/);
assert.match(frameSource, /const fullWidth = pathname === "\/card-rankings";/);
assert.match(frameSource, /fullWidth: \{\s*maxWidth: "100%"/);
const rankingsScreen = read("app", "card-rankings.tsx");
const webHtml = read("public", "index.html");
for (const id of ["card-rankings-header", "card-rankings-controls", "card-rankings-list"]) {
  assert.ok(rankingsScreen.includes(`nativeID="${id}"`) && webHtml.includes(`#${id}`), `expected desktop layout for ${id}`);
}
assert.match(webHtml, /#card-rankings-list\s*\{\s*display: grid;\s*grid-template-columns: repeat\(auto-fill,/);
assert.match(frameSource, /useWindowDimensions\(\)/, "expected the column to follow window resizes");
assert.match(frameSource, /event\.target === frame && scrollFromGutter\(event, column\)/);
assert.match(frameSource, /frame\.removeEventListener\("wheel", onWheel\)/);

const bannerSource = read("components", "web", "WebUpdateBanner.tsx");
assert.match(bannerSource, /export default function WebUpdateBanner\(\)/);
assert.match(
  bannerSource,
  /if \(Platform\.OS !== "web" \|\| !availableUpdate\) \{\s*return null;/,
  "expected the banner to render nothing on native or without an update",
);
assert.match(bannerSource, /top: insets\.top \+ 8/, "expected the banner below the top safe-area inset");
assert.match(bannerSource, /pointerEvents: "box-none"/, "expected the banner layer to pass touches through");
assert.match(bannerSource, /accessibilityLabel="A new version of the app is ready"/);
assert.match(bannerSource, /onPress=\{applyUpdate\}/);
assert.ok(count(bannerSource, "minHeight: 44") + count(bannerSource, "height: 44") >= 2, "expected 44px tap targets");

const watcherSource = read("lib", "web", "useWebUpdateWatcher.ts");
assert.match(watcherSource, /window\.location\.reload\(\)/, "expected Update to reload the page");
assert.match(watcherSource, /if \(!runningEntry\) \{\s*return undefined;/, "expected the dev server (no hashed entry) to no-op");
assert.match(watcherSource, /document\.removeEventListener\("visibilitychange", onVisibilityChange\)/);
assert.match(watcherSource, /window\.removeEventListener\("pageshow", onPageShow\)/);
assert.match(watcherSource, /clearTimeout\(timer\)/);
assert.match(watcherSource, /inFlight\?\.abort\(\)/);
assert.match(watcherSource, /if \(checking \|\| disposed\) \{\s*return;/, "expected checks never to overlap");
assert.match(watcherSource, /editingText: isTextEntryElement\(document\.activeElement\)/);
assert.match(watcherSource, /sessionStorage/, "expected a dismissed build to persist for the session");

const hostSource = read("components", "web", "WebAlertHost.tsx");
assert.match(hostSource, /useLayoutEffect\(\(\) => subscribeWebAlerts\(setQueue\), \[\]\)/);
assert.match(hostSource, /onRequestClose=\{\(\) => cancelWebAlert\(request\.id\)\}/, "expected Escape to follow cancelWebAlert");
assert.match(hostSource, /onClick=\{\(\) => dismissCancelableWebAlert\(request\.id\)\}/, "expected backdrop taps to follow dismissCancelableWebAlert");
assert.match(hostSource, /<ScrollView/, "expected long messages to scroll inside the dialog");
assert.match(hostSource, /maxHeight: "100%"/);
assert.match(hostSource, /minHeight: 48/, "expected dialog buttons at least 44px tall");
assert.match(hostSource, /pickInitialFocusIndex\(request\.buttons\)/, "expected focus to land on a safe button");

// --- shared infrastructure -------------------------------------------------------------
const telemetrySource = read("lib", "telemetry", "errorReporting.ts");
assert.match(
  telemetrySource,
  /if \(Platform\.OS === "web"\) \{\s*installBrowserErrorReporting\(\);\s*return;/,
  "expected the web build to report through window error events",
);
assert.match(telemetrySource, /addEventListener\("error"/);
assert.doesNotMatch(
  telemetrySource,
  /addEventListener\("unhandledrejection"/,
  "unhandled rejections stay unreported (noise, and React Native never reports them)",
);
assert.match(telemetrySource, /previousHandler\?\.\(error, isFatal\)/, "expected the native hook to keep chaining");

const supabaseSource = read("lib", "supabase.ts");
assert.match(
  supabaseSource,
  /\.\.\.\(usesBrowserAuthLock\(\) \? \{\} : \{ lock: processLock \}\)/,
  "expected processLock everywhere except a browser with Web Locks",
);
assert.equal(count(supabaseSource, "lock: processLock"), 1);

console.log("web-layout-wiring.test.cjs passed");
