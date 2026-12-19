import { describe, expect, it } from "vitest";
import { groupStatementsByFileName, pickBestStatement } from "@/lib/bank-statement/group";

const row = (id: string, fileName: string, status: string, createdAt: string) => ({ id, fileName, status, createdAt });

describe("bank statement duplicate names", () => {
  it("shows the usable statement as the row and the failed attempts under it", () => {
    const groups = groupStatementsByFileName([
      row("fail-new", "pages_11_to_30.pdf", "failed", "2026-11-15T10:00:00Z"),
      row("good", "pages_11_to_30.pdf", "needs_review", "2026-11-14T10:00:00Z"),
      row("fail-old", "pages_11_to_30.pdf", "failed", "2026-11-13T10:00:00Z"),
      row("other", "first_10_pages.pdf", "applied", "2026-11-12T10:00:00Z"),
    ]);
    expect(groups.map((g) => g.primary.id)).toEqual(["good", "other"]);
    expect(groups[0]!.attempts.map((r) => r.id)).toEqual(["fail-new", "fail-old"]);
    expect(groups[1]!.attempts).toEqual([]);
  });

  it("picks the most recent usable statement for the slug, falling back to a failed one only if nothing else exists", () => {
    expect(pickBestStatement([row("fail", "a.pdf", "failed", "2026-11-15"), row("good", "a.pdf", "needs_review", "2026-11-14")])?.id).toBe("good");
    expect(pickBestStatement([row("fail", "a.pdf", "failed", "2026-11-15")])?.id).toBe("fail");
    expect(pickBestStatement([])).toBeUndefined();
  });
});
