import { describe, expect, it } from "vitest";
import { computeNextBackoffMs } from "@/lib/document-email/queue";

describe("document email queue", () => {
  it("backs off exponentially with a cap", () => {
    expect(computeNextBackoffMs(0)).toBe(60_000);
    expect(computeNextBackoffMs(1)).toBe(120_000);
    expect(computeNextBackoffMs(10)).toBe(60 * 60 * 1000);
  });
});
