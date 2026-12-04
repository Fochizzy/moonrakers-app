const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Guards how screens reach native-only APIs so the browser build works:
// backup/roster export and backup import go through utils/files/textFiles
// (share sheet on native, download and File reads on web), the summary's share
// has a browser fallback, and the game screen's keep-awake is safe in browsers
// without the Screen Wake Lock API. Native keeps its file names, MIME types,
// share-sheet titles, cache paths and Share.share call.

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

function count(source, needle) {
  return source.split(needle).length - 1;
}

/** A function's source: its declaration up to the "}" line at the same indent. */
function functionSource(source, declaration) {
  const start = source.indexOf(declaration);
  assert.ok(start >= 0, `expected to find ${declaration}`);
  const indent = source.slice(source.lastIndexOf("\n", start) + 1, start);
  const closing = new RegExp(`\\n${indent}\\}(?:\\n|$)`, "g");
  closing.lastIndex = start;
  const match = closing.exec(source);
  assert.ok(match, `expected to find the end of ${declaration}`);
  return source.slice(start, match.index + match[0].length);
}

/**
 * Browsers open the file chooser, start a download or show the share sheet
 * only while handling the tap, so nothing may be awaited before that call.
 */
function assertFirstAwait(source, declaration, expectedCall, label) {
  const body = functionSource(source, declaration);
  const firstAwait = body.indexOf("await ");
  assert.ok(firstAwait >= 0, `expected ${label} to await ${expectedCall}`);
  assert.ok(
    body.slice(firstAwait + "await ".length).startsWith(expectedCall),
    `expected ${expectedCall} to be the first thing ${label} awaits, so it runs during the tap`,
  );
}

// --- native implementation keeps today's behavior ------------------------------------
const nativeFilesSource = read("utils/files/textFiles.ts");
assert.match(nativeFilesSource, /const file = new File\(Paths\.cache, fileName\);/);
assert.match(nativeFilesSource, /file\.create\(\{ intermediates: true, overwrite: true \}\);/);
assert.match(nativeFilesSource, /file\.write\(contents\);/);
assert.match(nativeFilesSource, /await Sharing\.isAvailableAsync\(\)/);
assert.match(
  nativeFilesSource,
  /await Sharing\.shareAsync\(file\.uri, \{\s*mimeType,\s*dialogTitle,\s*UTI: uti,\s*\}\);/,
  "expected the native share sheet to get the same MIME type, title and UTI as before",
);
assert.match(nativeFilesSource, /return new File\(asset\.uri\)\.text\(\);/);

const webFilesSource = read("utils/files/textFiles.web.ts");
assert.doesNotMatch(
  webFilesSource,
  /^import (?!type )/m,
  "expected the browser file helpers to have no runtime imports (expo-file-system is a stub on web)",
);
assert.match(
  functionSource(webFilesSource, "export async function shareTextFile"),
  /\{\s*downloadTextFile\(input\);/,
  "expected the web export to start its download before anything else",
);

// --- backup export -------------------------------------------------------------------
const exportSource = read("utils/csv/exportCSV.ts");
assert.doesNotMatch(exportSource, /from 'expo-file-system'|from 'expo-sharing'/);
assert.match(exportSource, /import \{ shareTextFile \} from '@\/utils\/files\/textFiles';/);
assert.match(
  exportSource,
  /return shareTextFile\(\{\s*fileName: normalizedFileName,\s*contents: JSON\.stringify\(payload, null, 2\),\s*mimeType: 'application\/json',\s*uti: 'public\.json',\s*dialogTitle: 'Choose where to export your backup',\s*\}\);/,
  "expected the backup export to keep its MIME type, UTI and share-sheet title",
);
assert.doesNotMatch(
  functionSource(exportSource, "export async function exportGamesToCSV"),
  /await /,
  "expected exportGamesToCSV to reach the download without awaiting anything",
);

// --- data-backup screen ----------------------------------------------------------------
const backupScreenSource = read("app/data-backup.tsx");
assert.doesNotMatch(backupScreenSource, /from "expo-file-system"|from "expo-sharing"/);
assert.match(backupScreenSource, /import \{ shareTextFile \} from "@\/utils\/files\/textFiles";/);
assert.match(backupScreenSource, /`Moonrakers-backup-\$\{timestampSlug\(new Date\(\)\)\}\.json`/);
assert.match(
  backupScreenSource,
  /shareTextFile\(\{\s*fileName: `Moonrakers-players-\$\{timestampSlug\(new Date\(\)\)\}\.csv`,\s*contents: buildPlayersCsv\(players as never\),\s*mimeType: "text\/csv",\s*uti: "public\.comma-separated-values-text",\s*dialogTitle: "Choose where to send your roster CSV",\s*\}\)/,
  "expected the roster CSV to keep its file name, MIME type, UTI and share-sheet title",
);
assertFirstAwait(
  backupScreenSource,
  "async function handleExportBackup",
  "exportGamesToCSV(",
  "the backup export",
);
assertFirstAwait(
  backupScreenSource,
  "async function handleExportPlayersCsv",
  "shareTextFile(",
  "the roster export",
);

// A browser download has no share sheet, so the feedback says where it went.
assert.equal(count(backupScreenSource, 'exported.delivery === "download"'), 2);
assert.match(backupScreenSource, /Find it in your Downloads folder\./);
assert.match(
  backupScreenSource,
  /: `Exported \$\{summary\.games\} games, \$\{summary\.players\} players and \$\{summary\.groups\} groups\.`/,
  "expected native to keep its export message",
);
assert.match(backupScreenSource, /: `Exported \$\{summary\.players\} players as CSV\.`/);

// --- backup import -----------------------------------------------------------------------
const importSource = read("lib/migration/importBackupFromPicker.ts");
assert.doesNotMatch(importSource, /from "expo-file-system"/);
assert.match(importSource, /import \{ readPickedTextFile \} from "@\/utils\/files\/textFiles";/);
assert.match(importSource, /const raw = await readPickedTextFile\(asset\);/);
assert.match(
  importSource,
  /getDocumentAsync\(\{\s*type: \["application\/json", "text\/json"\],\s*copyToCacheDirectory: true,\s*multiple: false,[\s\S]*?base64: false,\s*\}\)/,
  "expected the picker to keep its native options and skip the base64 copy on web",
);
assertFirstAwait(
  importSource,
  "export async function importBackupFromPicker",
  "DocumentPicker.getDocumentAsync(",
  "the backup import",
);
assertFirstAwait(
  backupScreenSource,
  "async function handleImportBackup",
  "importBackupFromPicker(",
  "Import backup file",
);

// --- summary share --------------------------------------------------------------------------
const summarySource = read("app/summary.tsx");
assert.match(summarySource, /import \{ shareTextInBrowser \} from "@\/utils\/files\/shareTextInBrowser";/);
assert.match(
  summarySource,
  /if \(Platform\.OS === "web"\) \{\s*await shareResultInBrowser\(message\);\s*return;\s*\}\s*const result = await Share\.share\(\{ message \}\);\s*if \(result\.action === Share\.sharedAction\) \{\s*commitFeedback\(\);\s*\}/,
  "expected native to keep Share.share({ message }) and its feedback, with a web-only branch before it",
);
assert.match(
  summarySource,
  /\} catch \(error\) \{\s*console\.error\("Share result failed:", error\);\s*warningFeedback\(\);\s*\}/,
);
assertFirstAwait(summarySource, "async function handleShareResult", "shareResultInBrowser(", "Share Result");
assertFirstAwait(
  summarySource,
  "async function shareResultInBrowser",
  "shareTextInBrowser(",
  "the browser share",
);

const browserShareSource = functionSource(summarySource, "async function shareResultInBrowser");
assert.match(browserShareSource, /outcome === "copied"[\s\S]*?Alert\.alert\(\s*"Copied",/);
assert.match(
  browserShareSource,
  /outcome === "manual"\) \{\s*Alert\.alert\("Copy this result", message\);/,
  "expected the text itself in a dialog when neither sharing nor the clipboard works",
);
assert.equal(count(browserShareSource, "Alert.alert("), 2, "expected no dialog after a share or a dismissal");
assert.doesNotMatch(browserShareSource, /"dismissed"/, "expected closing the share sheet to need no feedback");

const shareHelperSource = read("utils/files/shareTextInBrowser.ts");
assertFirstAwait(shareHelperSource, "export async function shareTextInBrowser", "apis.share(", "the browser share helper");

const gameSetupSource = read("app/game-setup.tsx");
assert.doesNotMatch(gameSetupSource, /from ["']expo-haptics["']/);
assert.match(
  gameSetupSource,
  /await commitFeedbackAsync\(\);\s*Animated\.parallel\(/,
  "expected game setup to await the guarded haptic before animating",
);

// --- keep-awake -----------------------------------------------------------------------------
const gameSource = read("app/game.tsx");
assert.equal(count(gameSource, "useKeepAwake("), 1, "expected a single keep-awake hook on the game screen");
assert.match(
  gameSource,
  /useKeepAwake\(\s*undefined,\s*Platform\.OS === 'web' \? \{ suppressDeactivateWarnings: true \} : undefined,\s*\);/,
  "expected the keep-awake release to be guarded on web only",
);

console.log("web-runtime-wiring.test.cjs passed");
