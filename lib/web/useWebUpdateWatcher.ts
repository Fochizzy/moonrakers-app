import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

import { getWebAlertQueue } from "@/lib/web/webAlert";
import {
  AUTO_APPLIED_BUILD_KEY,
  DISMISSED_BUILD_KEY,
  FIRST_CHECK_DELAY_MS,
  VISIBLE_CHECK_INTERVAL_MS,
  fetchDeployedBuild,
  findRunningEntry,
  hasNewerBuild,
  isTextEntryElement,
  readStoredEntry,
  shouldAutoApplyUpdate,
  shouldCheckOnReturn,
  writeStoredEntry,
  type EntryStorage,
  type VersionFetch,
  type WebBuildInfo,
} from "@/lib/web/webUpdates";

// Watches /version.json for a newer web deploy; lib/web/webUpdates.ts holds
// the rules. Web only: native builds update through the store and EAS, and the
// dev server has no hashed entry bundle to compare against, so both no-op.

export type WebUpdateWatcher = {
  /** The deployed build, when it differs from the running one and was not dismissed. */
  availableUpdate: WebBuildInfo | null;
  applyUpdate: () => void;
  /** Hides this build's notice for the rest of the tab's session. */
  dismissUpdate: () => void;
};

function readRunningEntry(): string | null {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return null;
  }

  return findRunningEntry(Array.from(document.scripts, (script) => script.src));
}

function sessionStore(): EntryStorage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    // Privacy settings can block storage outright.
    return null;
  }
}

// Called through a wrapper so the browser's fetch keeps its global receiver.
const fetchVersion: VersionFetch = (url, init) => fetch(url, init);

/** Any modal on screen: react-native-web marks each open one with aria-modal. */
function isModalOpen() {
  return (
    getWebAlertQueue().length > 0 ||
    document.querySelector('[aria-modal="true"]') !== null
  );
}

export function useWebUpdateWatcher(): WebUpdateWatcher {
  const [runningEntry] = useState(readRunningEntry);
  const [deployed, setDeployed] = useState<WebBuildInfo | null>(null);
  const [dismissedEntry, setDismissedEntry] = useState<string | null>(() =>
    runningEntry ? readStoredEntry(sessionStore(), DISMISSED_BUILD_KEY) : null,
  );

  useEffect(() => {
    if (!runningEntry) {
      return undefined;
    }

    const storage = sessionStore();
    let disposed = false;
    let checking = false;
    let lastCheckAt: number | null = null;
    let latest: WebBuildInfo | null = null;
    let hiddenSince: number | null =
      document.visibilityState === "hidden" ? Date.now() : null;
    let lastReturn: { at: number; hiddenForMs: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight: AbortController | null = null;

    // "When the user returns to a stale tab on a safe route": the reload
    // happens right as they come back, never while they are using the page.
    function applyIfReturningToStaleTab() {
      if (!lastReturn || !latest) {
        return;
      }

      const autoApply = shouldAutoApplyUpdate({
        updateAvailable: hasNewerBuild(runningEntry, latest),
        hiddenForMs: lastReturn.hiddenForMs,
        sinceVisibleMs: Date.now() - lastReturn.at,
        pathname: window.location.pathname,
        editingText: isTextEntryElement(document.activeElement),
        modalOpen: isModalOpen(),
        alreadyAttempted:
          readStoredEntry(storage, AUTO_APPLIED_BUILD_KEY) === latest.entry,
      });
      if (!autoApply) {
        return;
      }

      lastReturn = null;
      // Remembered so a reload that does not land this build (a stale cache
      // somewhere) cannot turn into a reload on every return.
      writeStoredEntry(storage, AUTO_APPLIED_BUILD_KEY, latest.entry);
      window.location.reload();
    }

    function schedule(delayMs: number) {
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(onTimer, delayMs);
    }

    function onTimer() {
      timer = null;
      schedule(VISIBLE_CHECK_INTERVAL_MS);
      if (document.visibilityState === "visible") {
        void check();
      }
    }

    async function check() {
      if (checking || disposed) {
        return;
      }

      checking = true;
      lastCheckAt = Date.now();
      schedule(VISIBLE_CHECK_INTERVAL_MS);
      inFlight = typeof AbortController === "function" ? new AbortController() : null;

      try {
        const build = await fetchDeployedBuild(fetchVersion, {
          signal: inFlight?.signal,
        });
        // An unreadable answer means "unknown": keep what was known before.
        if (disposed || !build) {
          return;
        }

        latest = build;
        setDeployed((current) =>
          current?.entry === build.entry ? current : build,
        );
        applyIfReturningToStaleTab();
      } finally {
        checking = false;
        inFlight = null;
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        if (hiddenSince === null) {
          hiddenSince = Date.now();
        }
        lastReturn = null;
        return;
      }

      if (hiddenSince === null) {
        return;
      }

      const now = Date.now();
      lastReturn = { at: now, hiddenForMs: now - hiddenSince };
      hiddenSince = null;

      // A build found before the tab was hidden can apply right away; the
      // check below covers one deployed while it was away.
      applyIfReturningToStaleTab();
      if (shouldCheckOnReturn(lastCheckAt, now)) {
        void check();
      }
    }

    function onPageShow(event: PageTransitionEvent) {
      // A tab restored from the back/forward cache comes back without a load.
      if (event.persisted) {
        onVisibilityChange();
      }
    }

    schedule(FIRST_CHECK_DELAY_MS);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      disposed = true;
      if (timer) {
        clearTimeout(timer);
      }
      inFlight?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [runningEntry]);

  const applyUpdate = useCallback(() => {
    window.location.reload();
  }, []);

  const dismissUpdate = useCallback(() => {
    if (!deployed) {
      return;
    }

    setDismissedEntry(deployed.entry);
    writeStoredEntry(sessionStore(), DISMISSED_BUILD_KEY, deployed.entry);
  }, [deployed]);

  const availableUpdate =
    deployed &&
    hasNewerBuild(runningEntry, deployed) &&
    deployed.entry !== dismissedEntry
      ? deployed
      : null;

  return { availableUpdate, applyUpdate, dismissUpdate };
}
