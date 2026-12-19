import { describe, expect, it } from "vitest";
import { takeImportSlot } from "./import-rate";

describe("import rate slot", () => {
  it("allows twenty imports in a minute and refuses the next without locking the account out forever", () => {
    let stamps: number[] = [];
    for (let n = 0; n < 20; n += 1) {
      const taken = takeImportSlot(stamps, 1_000 + n);
      expect(taken.ok).toBe(true);
      if (taken.ok) stamps = taken.stamps;
    }
    expect(takeImportSlot(stamps, 1_020).ok).toBe(false);
    expect(takeImportSlot(stamps, 1_000 + 60_000).ok).toBe(true);
  });
});
