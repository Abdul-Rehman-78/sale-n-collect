import { describe, expect, it } from "vitest";
import { parseUserTags } from "./user-tags";

describe("descriptive user tags", () => {
  it("keeps optional metadata empty by default", () => {
    expect(parseUserTags({})).toEqual({ ok: true, tags: { department: "", roleTags: [] } });
  });
  it("trims and deduplicates roles without treating them as permissions", () => {
    expect(parseUserTags({ department: " Finance ", roleTags: [" Reviewer ", "reviewer", "", "Initiator"] })).toEqual({ ok: true, tags: { department: "Finance", roleTags: ["Reviewer", "Initiator"] } });
  });
  it("rejects invalid types and oversized metadata", () => {
    for (const input of [{ department: 1 }, { roleTags: "Admin" }, { roleTags: [3] }, { department: "x".repeat(101) }, { roleTags: ["x".repeat(61)] }, { roleTags: Array.from({ length: 11 }, (_, i) => `role${i}`) }]) {
      expect(parseUserTags(input).ok).toBe(false);
    }
  });
});
