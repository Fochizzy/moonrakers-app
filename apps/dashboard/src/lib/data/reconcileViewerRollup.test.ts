import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { afterMock } = vi.hoisted(() => ({ afterMock: vi.fn() }));

vi.mock("next/server", () => ({ after: afterMock }));

import { reconcileViewerRollup } from "./reconcileViewerRollup";

// The work handed to `after`, as Next.js would run it once the response is sent.
async function runAfterWork() {
  expect(afterMock).toHaveBeenCalledTimes(1);
  const callback = afterMock.mock.calls[0][0] as () => Promise<unknown>;
  return callback();
}

describe("reconcileViewerRollup", () => {
  beforeEach(() => {
    afterMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts the viewer's reconcile during render and hands it to after()", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: {}, error: null });

    reconcileViewerRollup({ rpc }, "viewer-id");

    // Started now, while the render can still read cookies, not inside after().
    expect(rpc).toHaveBeenCalledWith("reconcile_stale_rollup", {});
    await runAfterWork();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("does not make the page wait for the server", () => {
    const rpc = vi.fn().mockReturnValue(new Promise(() => {}));

    expect(reconcileViewerRollup({ rpc }, "viewer-id")).toBeUndefined();
    expect(afterMock).toHaveBeenCalledTimes(1);
  });

  it("also cleans the focused player's cache when the page shows someone else", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });

    reconcileViewerRollup({ rpc }, "viewer-id", "focused-id");

    expect(rpc).toHaveBeenCalledWith("reconcile_stale_rollup", {});
    expect(rpc).toHaveBeenCalledWith("reconcile_viewed_rollup", {
      viewed_profile_id: "focused-id",
    });
    await runAfterWork();
  });

  it.each([null, undefined, "", "viewer-id"])(
    "does not clean a focused cache for %j",
    async (viewedProfileId) => {
      const rpc = vi.fn().mockResolvedValue({ data: null, error: null });

      reconcileViewerRollup({ rpc }, "viewer-id", viewedProfileId);
      await runAfterWork();

      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith("reconcile_stale_rollup", {});
    },
  );

  it("logs a server error without failing the deferred work", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });

    reconcileViewerRollup({ rpc }, "viewer-id", "focused-id");

    await expect(runAfterWork()).resolves.toBeDefined();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("logs a failed request without failing the deferred work", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rpc = vi.fn().mockRejectedValue(new Error("network down"));

    reconcileViewerRollup({ rpc }, "viewer-id");

    await expect(runAfterWork()).resolves.toBeDefined();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
