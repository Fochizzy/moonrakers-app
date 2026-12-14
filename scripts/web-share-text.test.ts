import assert from "node:assert/strict";

import {
  isShareDismissal,
  shareTextInBrowser,
} from "../utils/files/shareTextInBrowser.ts";

// The summary screen's "Share Result" in a browser: the share sheet when there
// is one (closing it is not an error), else the clipboard, else "manual" so the
// screen shows the text for copying by hand.

const RESULT = "Moonrakers - Thursday Crew\n1. Ada - 42 prestige";

function rejectWith(name: string) {
  return async () => {
    throw new DOMException("share failed", name);
  };
}

function createClipboard(result: "ok" | "fail" = "ok") {
  const written: string[] = [];
  return {
    written,
    writeText: async (text: string) => {
      if (result === "fail") {
        throw new DOMException("Write permission denied.", "NotAllowedError");
      }
      written.push(text);
    },
  };
}

// --- dismissal detection ------------------------------------------------------------
assert.equal(isShareDismissal(new DOMException("closed", "AbortError")), true);
assert.equal(
  isShareDismissal(new DOMException("busy", "InvalidStateError")),
  true,
  "a second tap while the sheet is open is not a failure",
);
assert.equal(isShareDismissal({ name: "AbortError" }), true);
assert.equal(isShareDismissal(new DOMException("blocked", "NotAllowedError")), false);
assert.equal(isShareDismissal(new TypeError("bad data")), false);
assert.equal(isShareDismissal("AbortError"), false);
assert.equal(isShareDismissal(null), false);
assert.equal(isShareDismissal(undefined), false);

// --- share sheet available ------------------------------------------------------------
{
  // A class keeps `this` checks honest: navigator.share throws "Illegal
  // invocation" when it is called detached from navigator.
  class FakeNavigator {
    shared: unknown[] = [];
    clipboard = createClipboard();
    async share(data: { text: string }) {
      this.shared.push(data);
    }
  }

  const navigator = new FakeNavigator();
  assert.equal(await shareTextInBrowser(RESULT, navigator), "shared");
  assert.deepEqual(navigator.shared, [{ text: RESULT }], "expected the result shared as text");
  assert.deepEqual(navigator.clipboard.written, [], "expected no clipboard write after a share");
}

{
  const clipboard = createClipboard();
  assert.equal(
    await shareTextInBrowser(RESULT, { share: rejectWith("AbortError"), clipboard }),
    "dismissed",
    "closing the share sheet needs no feedback",
  );
  assert.deepEqual(clipboard.written, [], "expected no clipboard fallback after the user closed the sheet");

  assert.equal(
    await shareTextInBrowser(RESULT, { share: rejectWith("InvalidStateError"), clipboard }),
    "dismissed",
  );
  assert.deepEqual(clipboard.written, []);
}

// Any other share failure falls back to the clipboard.
{
  const clipboard = createClipboard();
  assert.equal(
    await shareTextInBrowser(RESULT, { share: rejectWith("NotAllowedError"), clipboard }),
    "copied",
  );
  assert.deepEqual(clipboard.written, [RESULT]);

  assert.equal(
    await shareTextInBrowser(RESULT, {
      share: async () => {
        throw new TypeError("unsupported");
      },
      clipboard: createClipboard(),
    }),
    "copied",
  );
}

// --- no share sheet --------------------------------------------------------------------
{
  const clipboard = createClipboard();
  assert.equal(await shareTextInBrowser(RESULT, { clipboard }), "copied");
  assert.deepEqual(clipboard.written, [RESULT]);
}

// Nothing works: the caller shows the text for copying by hand.
assert.equal(
  await shareTextInBrowser(RESULT, { share: rejectWith("NotAllowedError"), clipboard: createClipboard("fail") }),
  "manual",
);
assert.equal(await shareTextInBrowser(RESULT, { clipboard: createClipboard("fail") }), "manual");
assert.equal(await shareTextInBrowser(RESULT, { clipboard: null }), "manual");
assert.equal(await shareTextInBrowser(RESULT, {}), "manual");
// The default is globalThis.navigator; Node's has neither API.
assert.equal(await shareTextInBrowser(RESULT), "manual");

console.log("web-share-text.test.ts passed");
