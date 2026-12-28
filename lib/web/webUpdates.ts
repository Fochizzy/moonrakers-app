// Keeps an open browser tab on the build that is currently deployed. Every web
// build writes /version.json next to index.html; a tab compares the entry
// bundle it is running with the deployed one, then offers the reload or, when
// that is safe, applies it the way an over-the-air update would.
//
// Pure logic only (no react-native imports) so Node tests can load it. The
// browser wiring lives in useWebUpdateWatcher.ts.

export type WebBuildInfo = {
  /** Root-relative path of the hashed entry bundle, e.g. /_expo/static/js/web/entry-<hash>.js */
  entry: string;
  version: string;
  commit: string | null;
  builtAt: string;
};

export const WEB_VERSION_PATH = (process.env.EXPO_BASE_URL || "") + "/version.json";

/** First check after the page loads. */
export const FIRST_CHECK_DELAY_MS = 15_000;
/** Re-check cadence while the tab is visible. */
export const VISIBLE_CHECK_INTERVAL_MS = 10 * 60_000;
/** Returning to the tab re-checks only if the last check is at least this old. */
export const RETURN_CHECK_MIN_GAP_MS = 60_000;
/** A tab must have been hidden this long before an update applies by itself. */
export const AUTO_APPLY_MIN_HIDDEN_MS = 10 * 60_000;
/** An answer that arrives later than this after the return no longer auto-applies. */
export const AUTO_APPLY_RETURN_WINDOW_MS = 15_000;
/** Phones on a weak signal can hang a request; checks give up after this. */
export const CHECK_TIMEOUT_MS = 10_000;

export const DISMISSED_BUILD_KEY = "moonrakers:web-update-dismissed";
export const AUTO_APPLIED_BUILD_KEY = "moonrakers:web-update-auto-applied";

// Same pattern scripts/build-web.mjs checks before writing version.json.
const ENTRY_PATH_PATTERN = /^(?:\/app)?\/_expo\/static\/js\/web\/entry-[^/]+\.js$/;

/**
 * Reduces a script src (absolute URL or path, with or without a query) to the
 * entry bundle's path, or null when it is not a hashed Expo web entry bundle.
 */
export function normalizeEntryPath(src: unknown): string | null {
  if (typeof src !== "string" || !src.trim()) {
    return null;
  }

  let pathname: string;
  try {
    pathname = new URL(src.trim(), "https://entry.invalid/").pathname;
  } catch {
    return null;
  }

  return ENTRY_PATH_PATTERN.test(pathname) ? pathname : null;
}

/**
 * The entry bundle this page is running, from its script tags. Null under the
 * dev server, which serves an unhashed bundle, so the watcher stays off there.
 */
export function findRunningEntry(scriptSrcs: Iterable<unknown>): string | null {
  for (const src of scriptSrcs) {
    const entry = normalizeEntryPath(src);
    if (entry) {
      return entry;
    }
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates a version.json body. The SPA fallback answers a missing file with
 * index.html, and anything that is not the expected shape means "unknown",
 * never "update available".
 */
export function parseWebBuildInfo(raw: unknown): WebBuildInfo | null {
  let value: unknown = raw;

  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text.startsWith("{")) {
      return null;
    }

    try {
      value = JSON.parse(text);
    } catch {
      return null;
    }
  }

  if (!isRecord(value)) {
    return null;
  }

  const entry = normalizeEntryPath(value.entry);
  const version = typeof value.version === "string" ? value.version.trim() : "";
  const builtAt = typeof value.builtAt === "string" ? value.builtAt.trim() : "";
  // JSON.stringify drops an undefined commit, so a missing key reads as null.
  const rawCommit = value.commit ?? null;

  if (!entry || !version || !builtAt || Number.isNaN(Date.parse(builtAt))) {
    return null;
  }

  if (rawCommit !== null && typeof rawCommit !== "string") {
    return null;
  }

  return {
    entry,
    version,
    commit: rawCommit?.trim() || null,
    builtAt,
  };
}

/**
 * True when the deployed build differs from the running one. Any difference
 * counts, so rolling a deploy back reaches open tabs too.
 */
export function hasNewerBuild(
  runningEntry: string | null | undefined,
  deployed: WebBuildInfo | null | undefined,
): boolean {
  const running = normalizeEntryPath(runningEntry);
  const target = normalizeEntryPath(deployed?.entry);

  return Boolean(running && target && running !== target);
}

/**
 * Read-only screens, where a reload loses nothing but scroll position. Never
 * a live game, game setup, a form or the auth callback.
 */
export const AUTO_APPLY_ROUTES = [
  "/ai-crew-games",
  "/analytics",
  "/charts",
  "/definitions",
  "/elo",
  "/game-coach",
  "/game-trends",
  "/history",
  "/insights",
  "/leaderboard",
  "/online-data",
  "/pace",
  "/player-profile",
  "/players",
  "/player-cards",
  "/stats",
  "/summary",
] as const;

function normalizeRoutePath(pathname: unknown): string | null {
  if (typeof pathname !== "string" || !pathname.trim().startsWith("/")) {
    return null;
  }

  try {
    const path = new URL(pathname.trim(), "https://route.invalid").pathname
      .replace(/^\/app(?=\/|$)/, "") || "/";
    return path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
  } catch {
    return null;
  }
}

/** Whether the route is on the read-only allowlist (nested paths included). */
export function canAutoApplyOnRoute(pathname: string | null | undefined): boolean {
  const path = normalizeRoutePath(pathname);
  if (!path) {
    return false;
  }

  return AUTO_APPLY_ROUTES.some(
    (route) => path === route || path.startsWith(`${route}/`),
  );
}

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** True for an element the user types into (document.activeElement). */
export function isTextEntryElement(element: unknown): boolean {
  if (!isRecord(element)) {
    return false;
  }

  if (element.isContentEditable === true) {
    return true;
  }

  const tagName = typeof element.tagName === "string" ? element.tagName.toUpperCase() : "";
  if (tagName === "TEXTAREA") {
    return true;
  }

  if (tagName !== "INPUT") {
    return false;
  }

  const type = typeof element.type === "string" ? element.type.toLowerCase() : "text";
  return !NON_TEXT_INPUT_TYPES.has(type);
}

export type AutoApplyInput = {
  updateAvailable: boolean;
  /** How long the tab was hidden before it last became visible. */
  hiddenForMs: number;
  /** How long ago it became visible; a late answer must not reload under the user. */
  sinceVisibleMs?: number;
  pathname: string | null | undefined;
  /** A text field has focus. */
  editingText?: boolean;
  /** An alert or any other modal is on screen. */
  modalOpen?: boolean;
  /** An earlier automatic reload already targeted this build and did not land it. */
  alreadyAttempted?: boolean;
};

/**
 * Applies an update without asking only when the user comes back to a tab
 * that sat hidden for a while, on a read-only screen, with nothing typed or
 * open that a reload would throw away.
 */
export function shouldAutoApplyUpdate(input: AutoApplyInput): boolean {
  const sinceVisibleMs = input.sinceVisibleMs ?? 0;

  return (
    input.updateAvailable &&
    Number.isFinite(input.hiddenForMs) &&
    input.hiddenForMs >= AUTO_APPLY_MIN_HIDDEN_MS &&
    sinceVisibleMs >= 0 &&
    sinceVisibleMs <= AUTO_APPLY_RETURN_WINDOW_MS &&
    canAutoApplyOnRoute(input.pathname) &&
    !input.editingText &&
    !input.modalOpen &&
    !input.alreadyAttempted
  );
}

/** Whether returning to the tab should trigger a check. */
export function shouldCheckOnReturn(lastCheckAt: number | null, now: number): boolean {
  return lastCheckAt === null || now - lastCheckAt >= RETURN_CHECK_MIN_GAP_MS;
}

type VersionResponse = {
  ok: boolean;
  headers?: { get(name: string): string | null } | null;
  text(): Promise<string>;
};

export type VersionFetch = (
  url: string,
  init: { cache: "no-store"; credentials: "same-origin"; signal?: AbortSignal },
) => Promise<VersionResponse>;

/**
 * Fetches and validates the deployed build. Resolves null on any failure:
 * being offline is normal on a phone, so a failed check stays silent.
 */
export async function fetchDeployedBuild(
  fetchImpl: VersionFetch,
  options: { now?: number; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<WebBuildInfo | null> {
  const controller =
    typeof AbortController === "function" ? new AbortController() : null;
  const abort = () => controller?.abort();
  const timeout = setTimeout(abort, options.timeoutMs ?? CHECK_TIMEOUT_MS);
  const signal = options.signal;

  if (signal?.aborted) {
    abort();
  }
  signal?.addEventListener?.("abort", abort);

  try {
    // no-store plus a unique query keeps any cache between here and the
    // Worker from answering with an older file.
    const response = await fetchImpl(
      `${WEB_VERSION_PATH}?t=${options.now ?? Date.now()}`,
      {
        cache: "no-store",
        credentials: "same-origin",
        ...(controller ? { signal: controller.signal } : {}),
      },
    );
    if (!response.ok) {
      return null;
    }

    const contentType = response.headers?.get("content-type") ?? "";
    if (/text\/html/i.test(contentType)) {
      return null;
    }

    return parseWebBuildInfo(await response.text());
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener?.("abort", abort);
  }
}

export type EntryStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

/** Reads a remembered build entry; storage can be blocked, so failures read as none. */
export function readStoredEntry(
  storage: EntryStorage | null | undefined,
  key: string,
): string | null {
  try {
    return normalizeEntryPath(storage?.getItem(key));
  } catch {
    return null;
  }
}

export function writeStoredEntry(
  storage: EntryStorage | null | undefined,
  key: string,
  entry: string,
) {
  try {
    storage?.setItem(key, entry);
  } catch {
    // Blocked or full storage only means the choice lasts as long as the page.
  }
}
