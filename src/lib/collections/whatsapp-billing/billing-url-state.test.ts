import { describe, expect, it } from "vitest";
import { billingLocationParams, readBillingLocation } from "@/lib/collections/whatsapp-billing/billing-url-state";

describe("WAB-B URL state", () => {
  it("WAB-B001 default tab pending without query", () => {
    const loc = readBillingLocation(new URLSearchParams());
    expect(loc.tab).toBe("pending");
    expect(billingLocationParams(loc).toString()).toBe("");
  });

  it("WAB-B004 unknown tab falls back to pending", () => {
    expect(readBillingLocation(new URLSearchParams("tab=NOT_REAL")).tab).toBe("pending");
  });

  it("legacy tab=automations and tab=monthly fall back to To remind (pages redirect them to Recurring Invoicing)", () => {
    for (const legacy of ["automations", "monthly"]) {
      expect(readBillingLocation(new URLSearchParams(`tab=${legacy}`)).tab).toBe("pending");
    }
    const loc = readBillingLocation(new URLSearchParams("tab=automations&q=noor"));
    expect(loc.tab).toBe("pending");
    expect(loc.filters.q).toBe("noor");
    expect(billingLocationParams(loc).get("tab")).toBeNull();
    expect(billingLocationParams(loc).get("q")).toBe("noor");
  });

  it("retired tab=usage falls back to pending and drops tab and month params", () => {
    const loc = readBillingLocation(new URLSearchParams("tab=usage&month=2026-11"));
    expect(loc.tab).toBe("pending");
    expect(billingLocationParams(loc).get("tab")).toBeNull();
    expect(billingLocationParams(loc).get("month")).toBeNull();
  });
});
