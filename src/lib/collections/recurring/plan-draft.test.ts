import { describe, expect, it } from "vitest";
import {
  buildRecurringPlanDraft,
  matchRecurringCustomer,
  newPartyFromDraft,
  planDefaultsFromDraft,
  splitServiceNames,
} from "@/lib/collections/recurring/plan-draft";

const base = {
  partyId: null,
  partyName: "  Moiz Khan ",
  contactEmail: " milk@example.com ",
  contactPhone: "+92 3185076407",
  taxId: "",
  description: "Filing of Income Tax Return FY-2026, Electricity",
  invoiceDate: "2026-12-15",
  amountTotal: 2000,
};

describe("splitServiceNames", () => {
  it("splits the chip text back into names and drops duplicates and blanks", () => {
    expect(splitServiceNames("Monthly rent, Electricity,  monthly rent, ,")).toEqual(["Monthly rent", "Electricity"]);
  });
});

describe("buildRecurringPlanDraft", () => {
  it("trims the receivable fields and keeps the amount and services", () => {
    const draft = buildRecurringPlanDraft(base, "k1");
    expect(draft).toMatchObject({
      key: "k1",
      partyId: null,
      partyName: "Moiz Khan",
      contactEmail: "milk@example.com",
      contactPhone: "+92 3185076407",
      monthlyAmount: 2000,
      invoiceDate: "2026-12-15",
      serviceNames: ["Filing of Income Tax Return FY-2026", "Electricity"],
    });
  });

  it("drops an unusable amount and an unparseable invoice date", () => {
    const draft = buildRecurringPlanDraft({ ...base, amountTotal: Number.NaN, invoiceDate: "15/12/2026" }, "k2");
    expect(draft.monthlyAmount).toBe(0);
    expect(draft.invoiceDate).toBe("");
  });
});

describe("planDefaultsFromDraft", () => {
  it("starts on the invoice date when it is in the future and bills on its day", () => {
    const draft = buildRecurringPlanDraft(base, "k");
    expect(planDefaultsFromDraft(draft, "2026-11-30")).toEqual({ startDate: "2026-12-15", billingDayChoice: "15" });
  });

  it("never starts in the past: an earlier invoice date falls back to today", () => {
    const draft = buildRecurringPlanDraft({ ...base, invoiceDate: "2026-01-05" }, "k");
    expect(planDefaultsFromDraft(draft, "2026-11-30")).toEqual({ startDate: "2026-11-30", billingDayChoice: "last" });
  });

  it("uses the last day of the month for days 29 to 31", () => {
    const draft = buildRecurringPlanDraft({ ...base, invoiceDate: "2027-01-31" }, "k");
    expect(planDefaultsFromDraft(draft, "2026-11-30")).toEqual({ startDate: "2027-01-31", billingDayChoice: "last" });
  });

  it("falls back to today when there is no invoice date", () => {
    const draft = buildRecurringPlanDraft({ ...base, invoiceDate: "" }, "k");
    expect(planDefaultsFromDraft(draft, "2026-11-08")).toEqual({ startDate: "2026-11-08", billingDayChoice: "8" });
  });
});

describe("matchRecurringCustomer", () => {
  const customers = [
    { id: "c1", name: "Acme Traders" },
    { id: "c2", name: "Moiz Khan" },
  ];

  it("prefers the party id picked on the receivable form", () => {
    const draft = buildRecurringPlanDraft({ ...base, partyId: "c1", partyName: "Someone else" }, "k");
    expect(matchRecurringCustomer(customers, draft)).toBe("c1");
  });

  it("matches an existing customer by name, ignoring case and extra spaces", () => {
    const draft = buildRecurringPlanDraft({ ...base, partyName: "  moiz   KHAN " }, "k");
    expect(matchRecurringCustomer(customers, draft)).toBe("c2");
  });

  it("returns null for a new customer so it is created on save", () => {
    const draft = buildRecurringPlanDraft({ ...base, partyName: "Ayesha Foods" }, "k");
    expect(matchRecurringCustomer(customers, draft)).toBeNull();
    expect(newPartyFromDraft(draft)).toEqual({
      name: "Ayesha Foods",
      email: "milk@example.com",
      phone: "+92 3185076407",
      taxId: "",
    });
  });

  it("gives no new customer when the receivable has no name", () => {
    const draft = buildRecurringPlanDraft({ ...base, partyName: "  " }, "k");
    expect(newPartyFromDraft(draft)).toBeNull();
  });
});
