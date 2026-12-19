import { describe, expect, it } from "vitest";
import { applyPercent, applySteps, describeApply, initialApplyProgress, type ApplyProgress } from "@/lib/bank-statement/apply-progress";

const base = (values: Partial<ApplyProgress>): ApplyProgress => ({
  ...initialApplyProgress(), rowCount: 79, creditCount: 40, matched: 14, lane: 26, ...values,
});
const states = (progress: ApplyProgress) => applySteps(progress).map((step) => `${step.key}:${step.state}`);

describe("apply progress", () => {
  it("starts on recording payments, with the checks already done", () => {
    expect(states(base({ phase: "working" }))).toEqual(["rows:done", "match:done", "payments:active", "lane:waiting", "refresh:waiting"]);
  });

  it("moves to the Bank statement lane once every matched credit is handled", () => {
    const progress = base({ paid: 14, laneDone: 5 });
    expect(states(progress)).toEqual(["rows:done", "match:done", "payments:done", "lane:active", "refresh:waiting"]);
    expect(applySteps(progress)[3]!.detail).toBe("5 of 26");
  });

  it("counts a failed payment as handled so the next step can start", () => {
    const progress = base({ paid: 13, failedPayment: 1 });
    expect(applySteps(progress)[2]!.state).toBe("done");
  });

  it("skips empty steps", () => {
    const progress = base({ matched: 0, lane: 3, laneDone: 1 });
    expect(applySteps(progress)[2]!.detail).toBe("None to record");
    expect(applySteps(progress)[2]!.state).toBe("done");
    expect(applySteps(progress)[3]!.state).toBe("active");
  });

  it("reports the refresh step then done", () => {
    expect(states(base({ phase: "finishing", paid: 14, laneDone: 26 }))[4]).toBe("refresh:active");
    const done = base({ phase: "done", paid: 14, laneDone: 26 });
    expect(states(done).every((entry) => entry.endsWith("done"))).toBe(true);
    expect(applyPercent(done)).toBe(100);
  });

  it("keeps the percentage between 0 and 100 and below 100 until finished", () => {
    expect(applyPercent(base({}))).toBe(0);
    expect(applyPercent(base({ paid: 14, laneDone: 13 }))).toBe(Math.round((27 / 40) * 0.9 * 100));
    expect(applyPercent(base({ phase: "finishing", paid: 14, laneDone: 26 }))).toBe(95);
  });

  it("describes the current step, the result and failures", () => {
    expect(describeApply(base({ paid: 7 })).subtitle).toBe("Recording payments · 7 of 14");
    expect(describeApply(base({ phase: "done", paid: 14, laneDone: 26 }))).toEqual({
      title: "Bank statement applied",
      subtitle: "14 payments recorded, 26 added to the Bank statement lane.",
    });
    const failed = describeApply(base({ phase: "done", paid: 13, failedPayment: 1, laneDone: 26 }));
    expect(failed.title).toBe("Applied with problems");
    expect(failed.subtitle).toContain("1 need attention");
    expect(describeApply(base({ phase: "error", message: "Network error" })).subtitle).toBe("Network error");
  });
});
