// Browsers release a screen wake lock whenever the page is hidden (switching
// apps, locking the phone) and never take it back by themselves, so a phone
// used as the table's scoreboard would go dark after the user checked another
// app. This takes the lock again each time the page is visible again.
//
// Pure logic only (no react-native or expo imports) so Node tests can load it.
// useWebWakeLockOnReturn.ts wires it to expo-keep-awake.

export type VisibilityTarget = {
  readonly visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
};

export type WakeLockControls = {
  /** Takes the screen lock; rejects where the browser refuses or lacks the API. */
  activate: () => Promise<void>;
  /** Releases the lock that activate took. */
  release: () => Promise<void>;
};

/**
 * Listens for the page becoming visible again and takes the lock each time.
 * Returns a cleanup that stops listening and releases any lock it took,
 * including one that is still being granted when the cleanup runs.
 */
export function reacquireWakeLockOnReturn(
  target: VisibilityTarget,
  { activate, release }: WakeLockControls,
): () => void {
  let disposed = false;
  let holding = false;

  const releaseQuietly = () => {
    release().catch(() => {
      // Nothing to release, or the browser already did.
    });
  };

  const onVisibilityChange = () => {
    if (disposed || target.visibilityState !== "visible") {
      return;
    }

    activate().then(
      () => {
        holding = true;
        // The screen closed while the browser was still granting the lock.
        if (disposed) {
          releaseQuietly();
        }
      },
      () => {
        // No Wake Lock API, or refused: the screen may sleep, nothing breaks.
      },
    );
  };

  target.addEventListener("visibilitychange", onVisibilityChange);

  return () => {
    disposed = true;
    target.removeEventListener("visibilitychange", onVisibilityChange);
    if (holding) {
      releaseQuietly();
    }
  };
}
