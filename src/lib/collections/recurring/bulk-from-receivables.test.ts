import { describe, expect, it } from "vitest";
import {
  billingShortLabel,
  clientFromReceivable,
  contactPhoneForSave,
  defaultRecurringStartDate,
  firstBillingDate,
  firstInvoiceOverlapsCurrentMonth,
  formatGroupedAmount,
  isValidTaxId,
  missingFieldsFor,
  planRecurringBatch,
  resolveBillingChoice,
  sanitizeAmountInput,
  SKIP_REASON_ACTIVE_PLAN,
  SKIP_REASON_DUPLICATE_CUSTOMER,
  type PendingCashRecurringSource,
} from "@/lib/collections/recurring/bulk-from-receivables";
import { bulkRecurringFromReceivablesSchema } from "@/lib/collections/recurring/validation";

const row: PendingCashRecurringSource = {
  id: "rec-1",
  referenceNo: "REC-0001",
  partyId: "party-1",
  partyName: "Alpha Traders (Pvt) Ltd",
  amountTotal: 250000,
  description: "Website development milestone 2, Hosting, Website development milestone 2",
  taxId: "",
  contactEmail: "ap@alpha.example",
  contactPhone: "03001234567",
};

describe("clientFromReceivable", () => {
  it("prefills amount, services and contact from the receivable", () => {
    const client = clientFromReceivable(row);
    expect(client.monthlyAmount).toBe("250000");
    expect(client.serviceNames).toEqual(["Website development milestone 2", "Hosting"]);
    expect(client.contactEmail).toBe("ap@alpha.example");
    expect(client.excluded).toBe(false);
  });

  it("starts the monthly rate from current charges, without the carried-forward balance", () => {
    expect(clientFromReceivable({ ...row, amountTotal: 250000, previousBalance: 50000 }).monthlyAmount).toBe("200000");
  });

  it("leaves the amount blank when the receivable has none", () => {
    expect(clientFromReceivable({ ...row, amountTotal: 0 }).monthlyAmount).toBe("");
  });
});

describe("missingFieldsFor", () => {
  const complete = {
    monthlyAmount: "25,000",
    serviceNames: ["Hosting"],
    contactEmail: "ap@alpha.example",
    contactPhone: "03001234567",
    taxId: "",
  };

  it("reports nothing when every required field is filled", () => {
    expect(missingFieldsFor(complete, { email: true, whatsapp: true })).toEqual([]);
  });

  it("asks for amount and services", () => {
    expect(missingFieldsFor({ ...complete, monthlyAmount: "", serviceNames: [] }, { email: false, whatsapp: false })).toEqual([
      "amount",
      "services",
    ]);
  });

  it("asks for email and WhatsApp only when those channels are on", () => {
    const bare = { ...complete, contactEmail: "", contactPhone: "" };
    expect(missingFieldsFor(bare, { email: false, whatsapp: false })).toEqual([]);
    expect(missingFieldsFor(bare, { email: true, whatsapp: true })).toEqual(["email", "phone"]);
  });

  it("flags a typed CNIC or NTN that is not well formed, but never requires one", () => {
    expect(missingFieldsFor({ ...complete, taxId: "" }, { email: false, whatsapp: false })).toEqual([]);
    expect(missingFieldsFor({ ...complete, taxId: "12345" }, { email: false, whatsapp: false })).toEqual(["taxId"]);
    expect(missingFieldsFor({ ...complete, taxId: "1234567" }, { email: false, whatsapp: false })).toEqual([]);
  });
});

describe("tax id and amount helpers", () => {
  it("accepts 7-digit NTN and 13-digit CNIC, with spaces or dashes", () => {
    expect(isValidTaxId("1234567")).toBe(true);
    expect(isValidTaxId("35202-1234567-1")).toBe(true);
    expect(isValidTaxId("123456")).toBe(false);
  });

  it("formats amounts with thousands separators and keeps typing intact", () => {
    expect(sanitizeAmountInput("12a,500.4.5")).toBe("12500.45");
    expect(formatGroupedAmount("500000")).toBe("500,000");
    expect(formatGroupedAmount("1200.")).toBe("1,200.");
    expect(formatGroupedAmount("")).toBe("");
  });
});

describe("contactPhoneForSave", () => {
  it("normalizes a valid number and keeps an invalid one as typed", () => {
    expect(contactPhoneForSave(" 03001234567 ")).toBe(contactPhoneForSave("03001234567"));
    expect(contactPhoneForSave("12")).toBe("12");
  });
});

describe("start date and billing dates", () => {
  it("starts the plan on the first of next month", () => {
    expect(defaultRecurringStartDate("2026-11-30")).toBe("2026-12-01");
    expect(defaultRecurringStartDate("2026-12-15")).toBe("2027-01-01");
  });

  it("finds the first billing date from the start date", () => {
    expect(firstBillingDate("2026-12-01", 5, false)).toBe("2026-12-05");
    expect(firstBillingDate("2026-12-01", 1, true)).toBe("2026-12-31");
  });

  it("warns when the first invoice lands in the current month", () => {
    expect(firstInvoiceOverlapsCurrentMonth("2026-11-01", 25, false, "2026-11-10")).toBe(true);
    expect(firstInvoiceOverlapsCurrentMonth("2026-12-01", 5, false, "2026-11-10")).toBe(false);
  });
});

describe("planRecurringBatch", () => {
  const items = [
    { key: "r1", partyId: "p1", partyName: "Alpha" },
    { key: "r2", partyId: "p2", partyName: "Bismillah" },
    { key: "r3", partyId: "p1", partyName: "Alpha again" },
    { key: "r4", partyId: "p3", partyName: "Crescent" },
  ];

  it("skips parties that already have an active or paused plan", () => {
    const result = planRecurringBatch(items, new Set(["p3"]));
    expect(result.accepted.map((i) => i.key)).toEqual(["r1", "r2"]);
    expect(result.skipped).toContainEqual({ receivableId: "r4", partyName: "Crescent", reason: SKIP_REASON_ACTIVE_PLAN });
  });

  it("keeps one plan per customer when the selection repeats a customer", () => {
    const result = planRecurringBatch(items, new Set());
    expect(result.accepted.map((i) => i.key)).toEqual(["r1", "r2", "r4"]);
    expect(result.skipped).toEqual([
      { receivableId: "r3", partyName: "Alpha again", reason: SKIP_REASON_DUPLICATE_CUSTOMER },
    ]);
  });
});

describe("per-client billing day", () => {
  it("uses the batch billing day when the client has no override", () => {
    expect(resolveBillingChoice("", "1")).toEqual({ billingDay: 1, isLastDayOfMonth: false });
  });

  it("uses the client's own billing day when it is set", () => {
    expect(resolveBillingChoice("10", "1")).toEqual({ billingDay: 10, isLastDayOfMonth: false });
    expect(resolveBillingChoice("last", "15")).toEqual({ billingDay: 1, isLastDayOfMonth: true });
  });

  it("labels billing days", () => {
    expect(billingShortLabel("1")).toBe("1st");
    expect(billingShortLabel("12")).toBe("12th");
    expect(billingShortLabel("22")).toBe("22nd");
    expect(billingShortLabel("last")).toBe("Last day");
  });

  it("starts clients with no override", () => {
    expect(clientFromReceivable(row).billingChoice).toBe("");
  });
});

describe("bulkRecurringFromReceivablesSchema", () => {
  const client = {
    receivableId: "rec-1",
    monthlyAmount: 25000,
    serviceNames: ["Hosting"],
    taxId: "",
    contactEmail: "",
    contactPhone: "",
    billingDay: 5,
    isLastDayOfMonth: false,
  };
  const base = {
    clients: [client],
    startDate: "2026-12-01",
    endDate: null,
    status: "active" as const,
    sendEmailOnPost: false,
    sendWhatsAppOnPost: false,
  };

  it("accepts a complete batch without contact channels", () => {
    expect(bulkRecurringFromReceivablesSchema.safeParse(base).success).toBe(true);
  });

  it("requires a valid email for every client when email is on", () => {
    const result = bulkRecurringFromReceivablesSchema.safeParse({ ...base, sendEmailOnPost: true });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["clients", 0, "contactEmail"]);
    }
  });

  it("requires a service and an amount for every client", () => {
    expect(bulkRecurringFromReceivablesSchema.safeParse({ ...base, clients: [{ ...client, serviceNames: [] }] }).success).toBe(false);
    expect(bulkRecurringFromReceivablesSchema.safeParse({ ...base, clients: [{ ...client, monthlyAmount: 0 }] }).success).toBe(false);
  });

  it("rejects an end date before the start date", () => {
    expect(bulkRecurringFromReceivablesSchema.safeParse({ ...base, endDate: "2026-11-01" }).success).toBe(false);
  });
});
