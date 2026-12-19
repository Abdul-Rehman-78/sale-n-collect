import { describe, expect, it, vi } from "vitest";
import { getCachedPendingApprovalCount, invalidatePendingApprovalCounts } from "@/lib/approval-count-cache";

describe("pending approval count cache", () => {
  it("reuses a count per tenant and user until it is invalidated", async () => {
    const load = vi.fn(async () => 3);
    expect(await getCachedPendingApprovalCount("t1", "u1", load)).toBe(3);
    expect(await getCachedPendingApprovalCount("t1", "u1", load)).toBe(3);
    expect(load).toHaveBeenCalledTimes(1);

    // A different user is a different entry.
    await getCachedPendingApprovalCount("t1", "u2", load);
    expect(load).toHaveBeenCalledTimes(2);

    invalidatePendingApprovalCounts();
    await getCachedPendingApprovalCount("t1", "u1", load);
    expect(load).toHaveBeenCalledTimes(3);
  });
});
