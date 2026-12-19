import { describe, expect, it } from "vitest";
import {
  addTag,
  addTags,
  dedupeTags,
  hasTag,
  normalizeTag,
  removeLastTag,
  removeTagAt,
  splitTagText,
} from "./chip-input-logic";

describe("normalizeTag", () => {
  it("trims and collapses internal whitespace", () => {
    expect(normalizeTag("  refund   policy ")).toBe("refund policy");
  });

  it("returns an empty string for blank input", () => {
    expect(normalizeTag("   ")).toBe("");
    expect(normalizeTag("")).toBe("");
  });
});

describe("hasTag", () => {
  it("matches case-insensitively", () => {
    expect(hasTag(["Refund"], "refund")).toBe(true);
    expect(hasTag(["Refund"], "REFUND")).toBe(true);
  });

  it("returns false when absent", () => {
    expect(hasTag(["refund"], "invoice")).toBe(false);
  });
});

describe("dedupeTags", () => {
  it("keeps the first spelling and drops later case-insensitive duplicates", () => {
    expect(dedupeTags(["Invoice", "invoice", "INVOICE", "refund"])).toEqual([
      "Invoice",
      "refund",
    ]);
  });

  it("trims entries and drops blanks", () => {
    expect(dedupeTags(["  a ", "", "   ", "b"])).toEqual(["a", "b"]);
  });
});

describe("addTag", () => {
  it("appends a trimmed tag", () => {
    expect(addTag(["a"], "  b  ")).toEqual(["a", "b"]);
  });

  it("returns the same reference for blank input", () => {
    const tags = ["a"];
    expect(addTag(tags, "   ")).toBe(tags);
  });

  it("rejects a case-insensitive duplicate and returns the same reference", () => {
    const tags = ["Invoice"];
    expect(addTag(tags, "invoice")).toBe(tags);
  });

  it("stops at maxItems", () => {
    const tags = ["a", "b"];
    expect(addTag(tags, "c", 2)).toBe(tags);
    expect(addTag(tags, "c", 3)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate the input array", () => {
    const tags = ["a"];
    addTag(tags, "b");
    expect(tags).toEqual(["a"]);
  });
});

describe("addTags", () => {
  it("adds several values in order, skipping duplicates and blanks", () => {
    expect(addTags(["a"], ["b", "A", " ", "c"])).toEqual(["a", "b", "c"]);
  });

  it("respects maxItems across the batch", () => {
    expect(addTags([], ["x", "y", "z"], 2)).toEqual(["x", "y"]);
  });
});

describe("removeLastTag", () => {
  it("removes the last tag", () => {
    expect(removeLastTag(["a", "b"])).toEqual(["a"]);
  });

  it("returns the same reference when empty", () => {
    const tags: string[] = [];
    expect(removeLastTag(tags)).toBe(tags);
  });
});

describe("removeTagAt", () => {
  it("removes the tag at the index", () => {
    expect(removeTagAt(["a", "b", "c"], 1)).toEqual(["a", "c"]);
  });

  it("returns the same reference for out-of-range indexes", () => {
    const tags = ["a"];
    expect(removeTagAt(tags, -1)).toBe(tags);
    expect(removeTagAt(tags, 1)).toBe(tags);
  });
});

describe("splitTagText", () => {
  it("splits on commas and line breaks", () => {
    expect(splitTagText("refund, invoice\nreceipt\r\nfee")).toEqual([
      "refund",
      " invoice",
      "receipt",
      "",
      "fee",
    ]);
  });
});
