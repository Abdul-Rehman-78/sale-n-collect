import { describe, expect, it } from "vitest";
import { allocateReceivableReferences } from "./reference-sequence";

describe("allocateReceivableReferences", () => {
  it("continues after the highest existing sequence", () => {
    expect(
      allocateReceivableReferences(["RCV-2026-000010", "RCV-2024-000099", "COL-0003"], 2, "RCV", 2026),
    ).toEqual(["RCV-2026-000100", "RCV-2026-000101"]);
  });

  it("skips a reference that is already taken", () => {
    expect(allocateReceivableReferences(["RCV-2026-000001", "RCV-2026-000002"], 1, "RCV", 2026)).toEqual([
      "RCV-2026-000003",
    ]);
  });
});
