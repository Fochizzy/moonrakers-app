const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");

function read(...parts) {
  return fs.readFileSync(path.join(projectRoot, ...parts), "utf8");
}

// The browser build is used mostly on phones, often from the home screen. These
// guards keep the page shell (public/index.html), the install manifest and the
// icons phone-ready: viewport, notches, keyboard, zoom, colors and splash.

const appConfig = require(path.join(projectRoot, "app.config.js")).expo;
const html = read("public", "index.html");
const manifest = JSON.parse(read("public", "manifest.webmanifest"));

function attributesOf(tag) {
  const attributes = {};
  for (const match of tag.matchAll(/([a-z-]+)="([^"]*)"/gi)) {
    attributes[match[1].toLowerCase()] = match[2];
  }
  return attributes;
}

function tags(name) {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((match) =>
    attributesOf(match[0]),
  );
}

function metaContent(name) {
  const found = tags("meta").filter((meta) => meta.name === name);
  assert.equal(found.length, 1, `expected exactly one <meta name="${name}">`);
  return found[0].content;
}

function linkHref(rel) {
  const found = tags("link").filter((link) => link.rel === rel);
  assert.equal(found.length, 1, `expected exactly one <link rel="${rel}">`);
  return found[0].href;
}

function publicFile(urlPath) {
  assert.match(urlPath, /^\/[^/]/, `expected a same-origin path, got ${urlPath}`);
  const file = path.join(projectRoot, "public", ...urlPath.slice(1).split("/"));
  assert.ok(fs.existsSync(file), `expected public${urlPath} to exist`);
  return file;
}

function pngInfo(file) {
  const bytes = fs.readFileSync(file);
  assert.equal(
    bytes.subarray(0, 8).toString("hex"),
    "89504e470d0a1a0a",
    `${path.relative(projectRoot, file)} is not a PNG`,
  );
  assert.equal(bytes.subarray(12, 16).toString("latin1"), "IHDR");
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    // 2 is RGB (opaque), 6 is RGBA.
    colorType: bytes[25],
  };
}

// Any casing, attributes on the opening tag and whitespace before the closing
// tag's ">" all still count, so a reformatted template can't hide a script.
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)]
  .filter((match) => !/\ssrc\s*=/i.test(match[1]))
  .map((match) => match[2]);
assert.equal(inlineScripts.length, 2, "expected the iOS zoom guard and the load-failure retry");
const [zoomGuardScript, retryScript] = inlineScripts;

// --- Expo template contract ---------------------------------------------------

// Expo replaces only the first occurrence of each of these, so a second copy
// (even in a comment) would leave a raw placeholder or misplace injected tags.
for (const marker of ["%LANG_ISO_CODE%", "%WEB_TITLE%", "</head>", "</body>"]) {
  assert.equal(html.split(marker).length - 1, 1, `expected exactly one ${marker}`);
}
for (const name of ["theme-color", "description"]) {
  assert.equal(
    tags("meta").some((meta) => meta.name === name),
    false,
    `Expo adds <meta name="${name}"> from app.config.js; a second copy would conflict`,
  );
}

// --- Viewport: notches, keyboard and zoom ---------------------------------------

const BASE_VIEWPORT =
  "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content";
assert.equal(metaContent("viewport"), BASE_VIEWPORT);

function viewportAfterZoomGuard(userAgent, maxTouchPoints) {
  const viewport = {
    content: BASE_VIEWPORT,
    getAttribute: (name) => (name === "content" ? viewport.content : null),
    setAttribute: (name, value) => {
      if (name === "content") viewport.content = value;
    },
  };
  vm.runInNewContext(zoomGuardScript, {
    navigator: { userAgent, maxTouchPoints },
    document: {
      querySelector: (selector) =>
        selector === 'meta[name="viewport"]' ? viewport : null,
    },
  });
  return viewport.content;
}

const IOS_VIEWPORT = `${BASE_VIEWPORT}, maximum-scale=1`;
const userAgents = {
  iPhone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iPadOS:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  android:
    "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36",
};
// iOS zooms into focused fields with text under 16px and stays zoomed.
assert.equal(viewportAfterZoomGuard(userAgents.iPhone, 5), IOS_VIEWPORT);
// iPadOS reports a desktop Mac user agent; touch points give it away.
assert.equal(viewportAfterZoomGuard(userAgents.iPadOS, 5), IOS_VIEWPORT);
// Android and desktops keep pinch-zoom (maximum-scale=1 disables it there).
assert.equal(viewportAfterZoomGuard(userAgents.android, 5), BASE_VIEWPORT);
assert.equal(viewportAfterZoomGuard(userAgents.iPadOS, 0), BASE_VIEWPORT);

// --- Install as an app ------------------------------------------------------------

assert.equal(linkHref("manifest"), "/manifest.webmanifest");
const appleTouchIcon = pngInfo(publicFile(linkHref("apple-touch-icon")));
assert.equal(appleTouchIcon.width, 180);
assert.equal(appleTouchIcon.height, 180);
assert.equal(
  appleTouchIcon.colorType,
  2,
  "iOS paints transparent apple-touch-icon pixels black, so it must be opaque",
);
assert.equal(metaContent("mobile-web-app-capable"), "yes");
assert.equal(metaContent("apple-mobile-web-app-capable"), "yes");
assert.equal(metaContent("apple-mobile-web-app-title"), manifest.short_name);
// Draws the page under the iOS status bar. Fine only because every screen pads
// by the safe-area insets (viewport-fit=cover above).
assert.equal(metaContent("apple-mobile-web-app-status-bar-style"), "black-translucent");
assert.equal(metaContent("color-scheme"), "dark");

// --- Page styles ------------------------------------------------------------------

const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)]
  .map((match) => match[1])
  .join("\n")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\s+/g, " ");
const background = appConfig.web.themeColor.toLowerCase();
for (const [declaration, why] of [
  ["height: 100dvh", "follow the visible viewport as mobile toolbars come and go"],
  ["overflow: hidden", "scroll inside the app's ScrollViews, not the page"],
  ["overscroll-behavior: none", "no pull-to-refresh or rubber-band bounce mid-game"],
  ["-webkit-text-size-adjust: 100%", "no font inflation in landscape"],
  ["-webkit-tap-highlight-color: transparent", "no gray flash on every tap"],
  [`background-color: ${background}`, "dark from the first paint, matching theme-color"],
]) {
  assert.ok(css.includes(declaration), `expected "${declaration}" to ${why}`);
}
assert.match(
  css,
  /input, textarea \{ min-width: 0; \}/,
  "expected text fields to shrink in rows as on Android, keeping buttons beside them on screen",
);
assert.match(
  css,
  /@media \(prefers-reduced-motion: reduce\) \{ \.boot-spinner \{ animation: none; \} \}/,
);

// --- Splash before the bundle loads --------------------------------------------

const root = html.match(/<div id="root">([\s\S]*?)\n {4}<\/div>\n {2}<\/body>/);
assert.ok(root, "expected the splash inside #root, where React replaces it on mount");
assert.match(root[1], /<div class="boot" id="boot-splash">/);
assert.ok(
  root[1].includes(`<h1 class="boot-title">${appConfig.name}</h1>`),
  "expected the splash title to match the app name",
);
assert.match(root[1], /id="boot-message" role="status"/);
assert.match(root[1], /<button class="boot-retry" id="boot-retry" type="button" hidden>/);
assert.match(root[1], /<noscript>[\s\S]*needs JavaScript[\s\S]*<\/noscript>/);

function fakeElement() {
  const attributes = {};
  return {
    hidden: true,
    disabled: false,
    textContent: "Loading…",
    focused: false,
    onclick: null,
    getAttribute: (name) => (name in attributes ? attributes[name] : null),
    setAttribute: (name, value) => {
      attributes[name] = String(value);
    },
    focus() {
      this.focused = true;
    },
  };
}

function loadRetryScript({ splashMounted = true } = {}) {
  const elements = {
    "boot-splash": fakeElement(),
    "boot-message": fakeElement(),
    "boot-retry": fakeElement(),
  };
  const calls = { fetch: [], reload: 0 };
  let errorListener = null;
  const sandbox = {
    Promise,
    addEventListener(type, listener, capture) {
      assert.equal(type, "error");
      assert.equal(capture, true, "resource load errors only reach capturing listeners");
      errorListener = listener;
    },
    document: {
      getElementById: (id) => (splashMounted ? (elements[id] ?? null) : null),
      querySelector: () => ({
        src: "https://app.moonrakersapp.org/_expo/static/js/web/entry-af4c7cf5c08110d1af4b4dbdd875fabe.js",
      }),
    },
    fetch(url, init) {
      calls.fetch.push({ url, init });
      return Promise.resolve({});
    },
    location: {
      reload() {
        calls.reload += 1;
      },
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(retryScript, context);
  assert.ok(errorListener, "expected the retry script to listen for load errors");
  return {
    elements,
    calls,
    // The page's own window, as the script sees it.
    window: vm.runInContext("window", context),
    fire: (target) => errorListener({ target }),
  };
}

(async () => {
  // A failed image load is not a failed app load.
  const image = loadRetryScript();
  image.fire({ tagName: "IMG" });
  assert.equal(image.elements["boot-retry"].hidden, true);
  assert.equal(image.elements["boot-splash"].getAttribute("data-state"), null);

  // The bundle failed to download: offer a retry instead of an endless spinner.
  const failed = loadRetryScript();
  failed.fire({ tagName: "SCRIPT" });
  const retry = failed.elements["boot-retry"];
  assert.equal(failed.elements["boot-splash"].getAttribute("data-state"), "error");
  assert.equal(retry.hidden, false);
  assert.equal(retry.focused, true);
  assert.match(failed.elements["boot-message"].textContent, /didn’t load/);
  retry.onclick();
  assert.equal(retry.disabled, true, "expected one retry per tap");
  await new Promise((resolve) => setTimeout(resolve, 0));
  // Past the browser cache: the bundle URL is cached as immutable.
  assert.equal(failed.calls.fetch.length, 1);
  assert.equal(failed.calls.fetch[0].init.cache, "reload");
  assert.match(failed.calls.fetch[0].url, /\/_expo\/static\/js\/web\/entry-[0-9a-f]+\.js$/);
  assert.equal(failed.calls.reload, 1);

  // A script error thrown before React mounts (window is the target).
  const crashed = loadRetryScript();
  crashed.fire(crashed.window);
  assert.equal(crashed.elements["boot-retry"].hidden, false);

  // After React replaces the splash, later errors are left to the app.
  const mounted = loadRetryScript({ splashMounted: false });
  assert.doesNotThrow(() => mounted.fire({ tagName: "SCRIPT" }));

  // --- app.config.js web keys ------------------------------------------------------

  assert.equal(appConfig.web.output, "single", "Cloudflare's SPA fallback serves one index.html");
  assert.equal(appConfig.web.lang, "en");
  const paletteDeep = read("theme", "colors.ts").match(/MOONRAKERS_PALETTE = \{[^}]*?deep:\s*"(#[0-9A-Fa-f]{6})"/)?.[1];
  assert.equal(
    appConfig.web.themeColor,
    paletteDeep,
    "expected the browser chrome and first paint to use the palette's deepest surface",
  );
  assert.equal(typeof appConfig.web.description, "string");
  assert.ok(appConfig.web.description.length > 0);
  assert.doesNotMatch(
    appConfig.web.description,
    /["<>]/,
    "Expo pastes the description into a <meta> tag without escaping it",
  );
  const favicon = path.join(projectRoot, appConfig.web.favicon);
  assert.ok(fs.existsSync(favicon), `expected the favicon ${appConfig.web.favicon} to exist`);
  pngInfo(favicon);

  // --- manifest.webmanifest -------------------------------------------------------

  assert.equal(manifest.name, appConfig.name);
  assert.ok(manifest.short_name.length <= 12, "home screens truncate longer short names");
  assert.equal(manifest.id, "/");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, appConfig.orientation);
  assert.equal(manifest.theme_color, appConfig.web.themeColor);
  assert.equal(manifest.background_color, appConfig.web.themeColor);
  assert.equal(manifest.description, appConfig.web.description);

  const iconKeys = [];
  for (const icon of manifest.icons) {
    const info = pngInfo(publicFile(icon.src));
    assert.equal(icon.type, "image/png");
    assert.equal(icon.sizes, `${info.width}x${info.height}`, `${icon.src} has the wrong sizes`);
    if (icon.purpose === "maskable") {
      assert.equal(info.colorType, 2, "maskable icons are cropped by the launcher, so no transparency");
    }
    iconKeys.push(`${icon.sizes} ${icon.purpose}`);
  }
  for (const required of ["192x192 any", "512x512 any", "512x512 maskable"]) {
    assert.ok(iconKeys.includes(required), `expected a ${required} manifest icon`);
  }

  console.log("web shell config checks passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
