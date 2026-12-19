import { describe, expect, it } from "vitest";
import { defaultBillingFilters } from "./filters";
import type { BillingRow, BillingSelectionRow } from "./types";
import { audienceFilterKey, applyBillingPayment, billingPaymentTone, mergeSelection, retainSessionPaidRows, summarizeBillingRows } from "./workspace";

const row = (id: string, balance: number, selectable = true, ageDays = 0) =>
  ({ id, balance, selectable, ageDays, phoneOk: selectable } as BillingRow);

describe("billing workspace", () => {
  it("summarizes every matching invoice including blocked and overdue balances", () => {
    expect(summarizeBillingRows([row("a", 5000), row("b", 7000, false, 28), row("c", 2500, true, 3)]))
      .toEqual({ outstanding: 14500, readyCount: 2, overdueCount: 2, blockedCount: 1 });
  });

  it("keeps selections from other pages and accepts a row beyond the bulk window", () => {
    const first = row("first", 5000);
    const later = row("row-1050", 2000);
    const result = mergeSelection(new Map([[first.id, first]]), [later]);
    expect([...result.keys()]).toEqual(["first", "row-1050"]);
    expect([...result.values()].reduce((sum, entry) => sum + entry.balance, 0)).toBe(7000);
  });

  it("deduplicates selected IDs and refuses more than 1000 without dropping previous selections", () => {
    const rows = Array.from({ length: 1000 }, (_, i) => row(String(i), 1));
    const current = mergeSelection(new Map<string, BillingSelectionRow>(), rows);
    expect(mergeSelection(current, [rows[0]]).size).toBe(1000);
    expect(() => mergeSelection(current, [row("extra", 1)])).toThrow(/1,000/);
    expect(current.size).toBe(1000);
  });

  it("does not add blocked invoices", () => {
    expect(mergeSelection(new Map(), [row("blocked", 5000, false)]).size).toBe(0);
  });

  it("preserves selection for pagination and sorting but resets for audience changes", () => {
    const filters = defaultBillingFilters();
    expect(audienceFilterKey({ ...filters, page: 2, pageSize: 100, sort: "amount", dir: "desc" }))
      .toBe(audienceFilterKey(filters));
    expect(audienceFilterKey({ ...filters, overdueOnly: true })).not.toBe(audienceFilterKey(filters));
    expect(audienceFilterKey({ ...filters, partyName: "Noor" })).not.toBe(audienceFilterKey(filters));
  });

  it("leaves a zero balance out of outstanding, ready, and overdue totals", () => {
    const settled = { ...row("paid", 0, false, 12), paid: 5000, receivableStatus: "paid" } as BillingRow;
    const partial = { ...row("part", 2000, true, 9), paid: 3000, receivableStatus: "in_process" } as BillingRow;
    expect(summarizeBillingRows([settled, partial])).toEqual({
      outstanding: 2000,
      readyCount: 1,
      overdueCount: 1,
      blockedCount: 0,
    });
  });

  it("paints partial payments amber and a zero balance green, even when overdue", () => {
    const unpaid = { ...row("due", 5000, true, 4), paid: 0, receivableStatus: "sent" } as BillingRow;
    const partial = { ...row("part", 1500, true, 4), paid: 3500, receivableStatus: "in_process" } as BillingRow;
    const paid = applyBillingPayment({ ...unpaid, amount: 5000, paid: 0 }, 5000);
    expect(billingPaymentTone(unpaid)).toBe("overdue");
    expect(billingPaymentTone(partial)).toBe("partial");
    expect(billingPaymentTone(paid)).toBe("paid");
    expect(paid.balance).toBe(0);
    expect(paid.receivableStatus).toBe("paid");
    const partialPayment = applyBillingPayment({ ...unpaid, amount: 5000, paid: 0, phoneOk: true, doNotMessage: false }, 2000);
    expect(partialPayment).toMatchObject({
      balance: 3000,
      paid: 2000,
      receivableStatus: "in_process",
      selectable: true,
    });
    expect(billingPaymentTone(partialPayment)).toBe("partial");
  });

  it("keeps a just fully paid row when the server list drops it", () => {
    const open = row("open", 1000);
    const paid = { ...row("paid", 0, false, 3), paid: 4000, receivableStatus: "paid" } as BillingRow;
    expect(retainSessionPaidRows([open], [paid]).map((entry) => entry.id)).toEqual(["paid", "open"]);
    expect(retainSessionPaidRows([paid, open], [paid]).map((entry) => entry.id)).toEqual(["paid", "open"]);
  });
});
