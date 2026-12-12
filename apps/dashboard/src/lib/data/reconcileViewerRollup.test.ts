import { afterEach, describe, expect, it, vi } from "vitest";

import { reconcileViewerRollup } from "./reconcileViewerRollup";

describe("reconcileViewerRollup", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks the server to reconcile the signed-in player's rollup", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: {}, error: null });

    await reconcileViewerRollup({ rpc });

    expect(rpc).toHaveBeenCalledWith("reconcile_stale_rollup", {});
  });

  it("lets the page render when the server reports an error", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });

    await expect(reconcileViewerRollup({ rpc })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("lets the page render when the request itself fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const rpc = vi.fn().mockRejectedValue(new Error("network down"));

    await expect(reconcileViewerRollup({ rpc })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
