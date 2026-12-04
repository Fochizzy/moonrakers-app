import assert from "node:assert/strict";

import {
  DOWNLOAD_URL_LIFETIME_MS,
  downloadTextFile,
  readBrowserPickedFile,
  readPickedTextFile,
  shareTextFile,
} from "../utils/files/textFiles.web.ts";

// The browser build's file export and import (utils/files/textFiles.web.ts).
// An export must become a download through a temporary <a download> link whose
// object URL is revoked after the click; an import must read the picked File.

type Timer = { callback: () => void; delayMs: number };

function createDownloadHarness() {
  const events: string[] = [];
  const timers: Timer[] = [];
  const blobs: Blob[] = [];
  let nextUrl = 1;
  const link = {
    href: "",
    download: "",
    style: { display: "" },
    click() {
      events.push(`click ${link.href} as ${link.download}`);
    },
  };
  const apis = {
    document: {
      createElement(tagName: string) {
        events.push(`createElement ${tagName}`);
        return link;
      },
      body: {
        appendChild(node: unknown) {
          assert.equal(node, link, "expected the download link to be attached");
          events.push("appendChild");
          return node;
        },
        removeChild(node: unknown) {
          assert.equal(node, link, "expected the download link to be detached");
          events.push("removeChild");
          return node;
        },
      },
    },
    URL: {
      createObjectURL(blob: Blob) {
        blobs.push(blob);
        const url = `blob:test/${nextUrl++}`;
        events.push(`createObjectURL ${url}`);
        return url;
      },
      revokeObjectURL(url: string) {
        events.push(`revokeObjectURL ${url}`);
      },
    },
    setTimeout(callback: () => void, delayMs: number) {
      timers.push({ callback, delayMs });
    },
  };

  return { apis: apis as never, blobs, events, link, timers };
}

// --- download: blob, temporary link, click, delayed revoke -------------------------
{
  const harness = createDownloadHarness();
  const contents = JSON.stringify({ version: 3, players: [{ name: "Zoë" }] }, null, 2);

  downloadTextFile(
    { fileName: "Moonrakers-backup-2026-12-04.json", contents, mimeType: "application/json" },
    harness.apis,
  );

  assert.deepEqual(harness.events, [
    "createObjectURL blob:test/1",
    "createElement a",
    "appendChild",
    "click blob:test/1 as Moonrakers-backup-2026-12-04.json",
    "removeChild",
  ]);
  assert.equal(harness.link.style.display, "none", "expected the link to stay invisible");

  const [blob] = harness.blobs;
  assert.ok(blob, "expected the contents to go into a Blob");
  assert.equal(blob.type, "application/json");
  assert.equal(await blob.text(), contents, "expected the exact contents, non-ASCII names included");

  assert.equal(harness.timers.length, 1, "expected the object URL release to be scheduled");
  assert.equal(harness.timers[0]?.delayMs, DOWNLOAD_URL_LIFETIME_MS);
  assert.ok(
    DOWNLOAD_URL_LIFETIME_MS >= 30_000,
    "expected the URL to outlive iOS Safari's download prompt",
  );
  harness.timers[0]?.callback();
  assert.equal(harness.events.at(-1), "revokeObjectURL blob:test/1", "expected the URL revoked after the click");
}

// A CSV keeps its own type.
{
  const harness = createDownloadHarness();
  downloadTextFile(
    { fileName: "Moonrakers-players-2026-12-04.csv", contents: "id,name\n1,Ada", mimeType: "text/csv" },
    harness.apis,
  );
  assert.equal(harness.blobs[0]?.type, "text/csv");
}

// A failed click still cleans up the link and releases the URL.
{
  const harness = createDownloadHarness();
  harness.link.click = () => {
    throw new Error("blocked");
  };

  assert.throws(
    () =>
      downloadTextFile(
        { fileName: "backup.json", contents: "{}", mimeType: "application/json" },
        harness.apis,
      ),
    /blocked/,
  );
  assert.ok(harness.events.includes("removeChild"), "expected the link removed after a failed click");
  assert.equal(harness.timers.length, 1, "expected the URL release scheduled after a failed click");
}

// --- shareTextFile: the shared contract, as a download -------------------------------
{
  const scheduled: number[] = [];
  const clicked: string[] = [];
  const fakeDocument = {
    createElement: () => ({
      href: "",
      download: "",
      style: { display: "" },
      click(this: { download: string }) {
        clicked.push(this.download);
      },
    }),
    body: { appendChild: (node: unknown) => node, removeChild: (node: unknown) => node },
  };

  const globals = globalThis as Record<string, unknown>;
  const originalDocument = globals.document;
  const originalSetTimeout = globalThis.setTimeout;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  try {
    globals.document = fakeDocument;
    globalThis.setTimeout = ((_callback: () => void, delayMs: number) => {
      scheduled.push(delayMs);
      return 0;
    }) as unknown as typeof setTimeout;
    URL.createObjectURL = () => "blob:test/shared";
    URL.revokeObjectURL = () => undefined;

    const exported = shareTextFile({
      fileName: "Moonrakers-players-2026-12-04.csv",
      contents: "id,name",
      mimeType: "text/csv",
      uti: "public.comma-separated-values-text",
      dialogTitle: "Choose where to send your roster CSV",
    });

    assert.deepEqual(clicked, ["Moonrakers-players-2026-12-04.csv"], "expected the download to start right away");
    assert.deepEqual(await exported, {
      uri: "Moonrakers-players-2026-12-04.csv",
      fileName: "Moonrakers-players-2026-12-04.csv",
      delivery: "download",
    });
    assert.deepEqual(scheduled, [DOWNLOAD_URL_LIFETIME_MS]);
  } finally {
    if (originalDocument === undefined) {
      delete globals.document;
    } else {
      globals.document = originalDocument;
    }
    globalThis.setTimeout = originalSetTimeout;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
}

// --- reading a picked file ------------------------------------------------------------
{
  const backupJson = JSON.stringify({ version: 3, games: [] });
  const file = new File([backupJson], "Moonrakers-backup.json", { type: "application/json" });
  let fetched = 0;
  const fetchText = async () => {
    fetched += 1;
    return { ok: true, status: 200, text: async () => "from fetch" };
  };

  assert.equal(
    await readBrowserPickedFile({ uri: "blob:test/picked", file }, fetchText),
    backupJson,
    "expected the picked File itself to be read",
  );
  assert.equal(fetched, 0, "expected no fetch when the File can be read directly");

  assert.equal(await readPickedTextFile({ uri: "blob:test/picked", file }), backupJson);
}

// Without File#text (or without the File), the picker's blob: URI is fetched.
{
  const requested: string[] = [];
  const fetchText = async (url: string) => {
    requested.push(url);
    return { ok: true, status: 200, text: async () => '{"version":2}' };
  };

  assert.equal(
    await readBrowserPickedFile({ uri: "blob:test/no-text", file: {} as Blob }, fetchText),
    '{"version":2}',
  );
  assert.equal(await readBrowserPickedFile({ uri: "blob:test/no-file" }, fetchText), '{"version":2}');
  assert.deepEqual(requested, ["blob:test/no-text", "blob:test/no-file"]);

  await assert.rejects(
    readBrowserPickedFile({ uri: "blob:test/missing" }, async () => ({
      ok: false,
      status: 404,
      text: async () => "not found",
    })),
    /404/,
    "expected a failed read to raise an error rather than import an error page",
  );
}

console.log("web-text-files.test.ts passed");
