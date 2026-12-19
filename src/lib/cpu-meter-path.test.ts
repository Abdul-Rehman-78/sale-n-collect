import { describe, expect, it } from "vitest";
import { meterPathLabel } from "./cpu-meter-path";

describe("meterPathLabel", () => {
  it("keeps static segments and collapses ids", () => {
    expect(meterPathLabel("/collections/receivables")).toBe("/collections/receivables");
    expect(meterPathLabel("/docs/sale_invoice/SI-0024")).toBe("/docs/sale_invoice/[id]");
    expect(meterPathLabel("/docs/sale_invoice/5273ee87-ad8f-48fb-99cb-9a78d5b9466f")).toBe("/docs/sale_invoice/[id]");
  });

  it("cuts long paths and handles a missing path", () => {
    expect(meterPathLabel("/a/b/c/d/e")).toBe("/a/b/c");
    expect(meterPathLabel("/")).toBe("/");
    expect(meterPathLabel(null)).toBe("unknown");
    expect(meterPathLabel("/x?y=1")).toBe("/x");
  });
});
