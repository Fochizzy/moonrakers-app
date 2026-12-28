const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const read = (relativePath) =>
  fs.readFileSync(path.join(projectRoot, relativePath), "utf8");

// History opened on a game (Back to History after reloading a summary) used to
// crash on web: react-native-web's findNodeHandle always throws. The web branch
// must measure with DOM elements and return before findNodeHandle is reached.
{
  const source = read("app/history.tsx");
  const webBranch = source.indexOf("if (Platform.OS === 'web') {");
  const scrollableNode = source.indexOf("getScrollableNode");
  const findNodeHandleCall = source.indexOf(
    "const scrollNode = scrollViewRef.current ? findNodeHandle(scrollViewRef.current)",
  );

  assert.ok(webBranch > 0, "history has a web branch for snapping to the focused game");
  assert.ok(
    scrollableNode > webBranch && scrollableNode < findNodeHandleCall,
    "the web branch measures against the ScrollView's DOM node",
  );
  assert.ok(
    findNodeHandleCall > webBranch,
    "findNodeHandle is only reached after the web branch has returned",
  );
  const webBlock = source.slice(webBranch, findNodeHandleCall);
  assert.match(webBlock, /return;\s*}\s*$/, "the web branch ends with a return");
}

// /login is an ordinary URL on the web. A signed-in visitor must be sent home,
// not signed out: signOut() defaults to the global scope and would end the
// account's sessions on every device, Android included.
{
  const source = read("app/login.tsx");
  const effectStart = source.indexOf("async function ensureLoggedOutForLoginScreen()");
  const webBranch = source.indexOf('if (Platform.OS === "web") {', effectStart);
  const signOut = source.indexOf("await supabase.auth.signOut();", effectStart);

  assert.ok(effectStart > 0, "login keeps its mount-time session check");
  assert.ok(webBranch > effectStart && webBranch < signOut, "the web branch runs before signOut()");
  const webBlock = source.slice(webBranch, signOut);
  assert.match(webBlock, /keptSession = true;/);
  assert.match(webBlock, /router\.replace\(buildHomeRoute\("launch"\)\);/);
  assert.match(webBlock, /return;/);
  assert.match(
    source.slice(signOut),
    /if \(active && !keptSession\) \{/,
    "a kept session is not cleared from local state afterwards",
  );
  assert.doesNotMatch(
    source,
    /signOut\(\s*\{\s*scope:\s*["']global["']/,
    "login never asks for a global sign-out explicitly",
  );
}

// The web alert dialog lets go of the button that raised it as soon as it
// mounts, so a second key press during the fade-in can't raise it again.
{
  const source = read("components/web/WebAlertHost.tsx");
  assert.match(source, /useLayoutEffect\(\(\) => \{\s*if \(typeof document === "undefined"\)/);
  assert.match(source, /active\.blur\?\.\(\);/);
}

console.log("web-review-fixes.test.cjs passed");
