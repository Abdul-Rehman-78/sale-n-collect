import { describe, expect, it } from "vitest";
import { STAFF_BUNDLE } from "@/lib/permissions/staff-bundle";

describe("STAFF_BUNDLE", () => {
  it("does not include post or fiscalize", () => {
    expect(STAFF_BUNDLE).not.toContain("sales.sale_invoice.post");
    expect(STAFF_BUNDLE).not.toContain("sales.sale_invoice.fiscalize");
  });
});
