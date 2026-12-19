import { describe, expect, it } from "vitest";
import {
  autoMapRecurringHeaders,
  planRecurringPlansCsvImport,
  recurringPlansImportTemplateCsv,
  recurringPlansImportTemplateHeaders,
  type RecurringPlanCsvContext,
} from "@/lib/collections/recurring/import-csv";
import { serializeCsv } from "@/lib/csv/tabular-file";
import type {
  Party,
  RecurringBillingRun,
  RecurringPlan,
  RecurringPlanService,
} from "@/types/database";

function makeParty(overrides: Partial<Party> = {}): Party {
  return {
    id: "party-1",
    tenantId: "t1",
    kind: "customer",
    name: "Alpha Traders (Pvt) Ltd",
    ntn: "1234567-8",
    strn: "",
    phone: "+923001234567",
    address: "123 Main St, Lahore",
    regionId: null,
    registrationType: "Registered",
    cnic: "",
    province: "Punjab",
    email: "billing@alphatraders.pk",
    ...overrides,
  };
}

function makePlan(overrides: Partial<RecurringPlan> = {}): RecurringPlan {
  return {
    id: "plan-1",
    tenantId: "t1",
    partyId: "party-1",
    partyName: "Alpha Traders (Pvt) Ltd",
    invoiceMode: "collection_receivable",
    description: "Original scope",
    serviceNames: ["Monthly Retainership Fee"],
    subtotal: 25000,
    taxAmount: 0,
    monthlyAmount: 25000,
    startDate: "2026-10-01",
    endDate: "2027-10-01",
    billingDay: 5,
    isLastDayOfMonth: false,
    status: "active",
    postingBehavior: "post",
    submitToFbr: false,
    sendEmailOnPost: true,
    sendWhatsAppOnPost: false,
    createdBy: "u1",
    createdByName: "Admin",
    updatedBy: "u1",
    updatedByName: "Admin",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeRun(overrides: Partial<RecurringBillingRun> = {}): RecurringBillingRun {
  return {
    id: "run-1",
    tenantId: "t1",
    planId: "plan-1",
    billingMonth: "2026-11",
    billingDate: "2026-11-05",
    invoiceMode: "collection_receivable",
    status: "generated",
    documentId: null,
    documentNo: "COL-001",
    receivableId: "rec-1",
    collectionInvoiceId: "cinv-1",
    amount: 25000,
    fbrOutcome: "not_applicable",
    fbrMessage: "",
    emailOutcome: "sent",
    emailMessage: "",
    whatsappOutcome: "not_applicable",
    whatsappMessage: "",
    errorMessage: "",
    triggeredBy: "u1",
    triggeredByName: "Admin",
    triggeredAt: "2026-11-05T08:00:00.000Z",
    sendAttempts: 0,
    lastAttemptAt: null,
    ...overrides,
  };
}

function baseContext(overrides: Partial<RecurringPlanCsvContext> = {}): RecurringPlanCsvContext {
  return {
    parties: [makeParty()],
    serviceItems: [
      {
        id: "svc-1",
        sku: "SVC-IT",
        name: "IT Support Retainer",
        hsCode: "9983.1400",
        uomCode: "pcs",
        saleRate: 50000,
        taxRate: 16,
      },
      {
        id: "svc-2",
        sku: "SVC-TAX",
        name: "Tax Advisory",
        hsCode: "9982.2100",
        uomCode: "pcs",
        saleRate: 30000,
        taxRate: 16,
      },
    ],
    existingPlans: [],
    existingServicesByPlan: new Map<string, RecurringPlanService[]>(),
    runsByPlan: new Map<string, RecurringBillingRun[]>(),
    currentMonth: "2026-11",
    isSuperadmin: false,
    ...overrides,
  };
}

describe("recurring plans bulk CSV import", () => {
  it("auto-maps canonical template headers and synonym headers", () => {
    const templateHeaders = recurringPlansImportTemplateHeaders();
    expect(autoMapRecurringHeaders(templateHeaders).filter(Boolean)).toHaveLength(templateHeaders.length);

    const synonyms = [
      "Customer",
      "Service Names",
      "Monthly Fee",
      "Billing Start",
      "Bill Day",
      "NTN",
      "Mode",
      "End",
      "Remarks",
      "Tax %",
      "Plan ID",
    ];
    expect(autoMapRecurringHeaders(synonyms)).toEqual([
      "customer_name",
      "services",
      "monthly_amount",
      "start_date",
      "billing_day",
      "tax_id",
      "invoice_mode",
      "end_date",
      "description",
      "tax_rate",
      "plan_id",
    ]);
  });

  it("rejects files missing required headers", () => {
    const csv = serializeCsv(["Customer name", "Services"], [["Alpha Traders (Pvt) Ltd", "Retainer"]]);
    const res = planRecurringPlansCsvImport(csv, "skip", baseContext());
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain("Start date");
      expect(res.message).toContain("Billing day");
    }
  });

  it("creates a Collections plan when only required fields are provided and optionals are blank", () => {
    const csv = serializeCsv(
      ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day"],
      [["Alpha Traders (Pvt) Ltd", "Monthly Retainership Fee; Advisory", "25,000", "2026-12-01", "5"]],
    );
    const res = planRecurringPlansCsvImport(csv, "skip", baseContext());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.createCount).toBe(1);
    expect(res.skipCount).toBe(0);
    expect(res.writes[0]?.input).toMatchObject({
      partyId: "party-1",
      invoiceMode: "collection_receivable",
      serviceNames: ["Monthly Retainership Fee", "Advisory"],
      monthlyAmount: 25000,
      startDate: "2026-12-01",
      endDate: null,
      billingDay: 5,
      isLastDayOfMonth: false,
      status: "active",
      postingBehavior: "post",
      submitToFbr: false,
      sendEmailOnPost: false,
      sendWhatsAppOnPost: false,
    });
  });

  it("flags and skips non-existent customers, ambiguous names, CNIC/NTN mismatches, and sandbox buyers", () => {
    const ctx = baseContext({
      parties: [
        makeParty({ id: "p1", name: "Duplicate Co", ntn: "1111111-1", cnic: "" }),
        makeParty({ id: "p2", name: "Duplicate Co", ntn: "2222222-2", cnic: "" }),
        makeParty({ id: "p3", name: "Unique Co", ntn: "3333333-3", cnic: "" }),
      ],
    });
    const csv = serializeCsv(
      ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day", "CNIC or NTN"],
      [
        ["Ghost Customer Ltd", "Retainer", "10000", "2026-12-01", "1", ""],
        ["Duplicate Co", "Retainer", "10000", "2026-12-01", "1", ""],
        ["Duplicate Co", "Retainer", "10000", "2026-12-01", "1", "2222222-2"],
        ["Unique Co", "Retainer", "10000", "2026-12-01", "1", "9999999-9"],
        ["FBR Sandbox Unregistered Buyer", "Retainer", "10000", "2026-12-01", "1", ""],
      ],
    );
    const res = planRecurringPlansCsvImport(csv, "skip", ctx);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.createCount).toBe(1);
    expect(res.skipCount).toBe(4);
    expect(res.previewRows[0]?.reason).toContain("Customer does not exist");
    expect(res.previewRows[1]?.reason).toContain("Multiple customers share this name");
    expect(res.previewRows[2]?.action).toBe("create");
    expect(res.previewRows[3]?.reason).toContain("CNIC/NTN does not match");
    expect(res.previewRows[4]?.reason).toContain("Sandbox fixture");
  });

  it("validates start date, end date order, billing day 1-28 or last, and FBR/delivery constraints", () => {
    const csv = serializeCsv(
      [
        "Customer name",
        "Services",
        "Monthly amount (PKR)",
        "Start date",
        "Billing day",
        "End date",
        "Invoice type",
        "Posting behavior",
        "Submit to FBR",
        "Send email",
      ],
      [
        ["Alpha Traders (Pvt) Ltd", "Retainer", "10000", "2026-02-30", "10", "", "", "", "", ""],
        ["Alpha Traders (Pvt) Ltd", "Retainer", "10000", "2026-12-01", "31", "", "", "", "", ""],
        ["Alpha Traders (Pvt) Ltd", "Retainer", "10000", "2026-12-10", "5", "2026-12-01", "", "", "", ""],
        ["Alpha Traders (Pvt) Ltd", "Retainer", "10000", "2026-12-01", "last", "", "Collections", "", "yes", ""],
        ["Alpha Traders (Pvt) Ltd", "IT Support Retainer", "", "2026-12-01", "last", "", "Sale invoice", "draft", "no", "yes"],
      ],
    );
    const res = planRecurringPlansCsvImport(csv, "skip", baseContext());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.createCount).toBe(0);
    expect(res.skipCount).toBe(5);
    expect(res.previewRows[0]?.reason).toContain("Start date must be a valid YYYY-MM-DD");
    expect(res.previewRows[1]?.reason).toContain("1–28 or 'last'");
    expect(res.previewRows[2]?.reason).toContain("End date must be on or after the start date");
    expect(res.previewRows[3]?.reason).toContain("Submit to FBR is only available for Sale Invoice plans");
    expect(res.previewRows[4]?.reason).toContain("require Posting behavior = post");
  });

  it("supports Sale invoice plans using catalog service items and computes tax-inclusive totals", () => {
    const csv = recurringPlansImportTemplateCsv();
    const res = planRecurringPlansCsvImport(
      csv,
      "skip",
      baseContext({
        parties: [
          makeParty({ id: "party-1", name: "Alpha Traders (Pvt) Ltd" }),
          makeParty({ id: "party-2", name: "Beta Services (Pvt) Ltd", ntn: "1234567-8" }),
        ],
      }),
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.createCount).toBe(2);
    expect(res.skipCount).toBe(0);
    const saleWrite = res.writes[1]!;
    expect(saleWrite.input.invoiceMode).toBe("sale_invoice");
    expect(saleWrite.input.isLastDayOfMonth).toBe(true);
    expect(saleWrite.input.services).toHaveLength(1);
    expect(saleWrite.input.services[0]).toMatchObject({
      itemId: "svc-1",
      rate: 50000,
      taxRate: 16,
    });
    expect(saleWrite.input.monthlyAmount).toBe(58000);
  });

  it("rejects missing catalog service or amount override on multi-service Sale invoice plans", () => {
    const csv = serializeCsv(
      ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day", "Invoice type"],
      [
        ["Alpha Traders (Pvt) Ltd", "Unknown Service", "10000", "2026-12-01", "1", "Sale invoice"],
        ["Alpha Traders (Pvt) Ltd", "IT Support Retainer; Tax Advisory", "80000", "2026-12-01", "1", "Sale invoice"],
      ],
    );
    const res = planRecurringPlansCsvImport(csv, "skip", baseContext());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.skipCount).toBe(2);
    expect(res.previewRows[0]?.reason).toContain("was not found in Maintain → Items");
    expect(res.previewRows[1]?.reason).toContain("leave Monthly amount blank");
  });

  describe("update precautions", () => {
    it("skips matching existing plans by default when conflictPolicy is 'skip'", () => {
      const ctx = baseContext({ existingPlans: [makePlan()] });
      const csv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day"],
        [["Alpha Traders (Pvt) Ltd", "Monthly Retainership Fee", "30000", "2026-10-01", "5"]],
      );
      const res = planRecurringPlansCsvImport(csv, "skip", ctx);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.createCount).toBe(0);
      expect(res.updateCount).toBe(0);
      expect(res.skipCount).toBe(1);
      expect(res.previewRows[0]?.reason).toContain("enable 'Update matching plans'");
    });

    it("preserves omitted optional fields, computes readable diff, and warns when already billed this month", () => {
      const existing = makePlan();
      const ctx = baseContext({
        existingPlans: [existing],
        runsByPlan: new Map([[existing.id, [makeRun({ billingMonth: "2026-11" })]]]),
        currentMonth: "2026-11",
      });
      const csv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day"],
        [["Alpha Traders (Pvt) Ltd", "Monthly Retainership Fee", "35000", "2026-10-01", "15"]],
      );
      const res = planRecurringPlansCsvImport(csv, "update", ctx);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.updateCount).toBe(1);
      expect(res.warningsCount).toBe(1);
      const write = res.writes[0]!;
      expect(write.action).toBe("update");
      expect(write.planId).toBe("plan-1");
      expect(write.expectedUpdatedAt).toBe(existing.updatedAt);
      // Preserved optional fields from existing plan
      expect(write.input.endDate).toBe("2027-10-01");
      expect(write.input.description).toBe("Original scope");
      expect(write.input.sendEmailOnPost).toBe(true);
      expect(write.changesSummary).toContain("Amount");
      expect(write.changesSummary).toContain("Bill on");
      expect(res.previewRows[0]?.warning).toContain("Already billed for November 2026");
    });

    it("supports explicit 'clear' keyword for End date and Invoice note on update", () => {
      const ctx = baseContext({ existingPlans: [makePlan()] });
      const csv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day", "End date", "Invoice note"],
        [["Alpha Traders (Pvt) Ltd", "Monthly Retainership Fee", "25000", "2026-10-01", "5", "clear", "clear"]],
      );
      const res = planRecurringPlansCsvImport(csv, "update", ctx);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.updateCount).toBe(1);
      expect(res.writes[0]?.input.endDate).toBeNull();
      expect(res.writes[0]?.input.description).toBe("");
    });

    it("blocks updates on ambiguous multi-plan customers without Plan ID and validates Plan ID ownership", () => {
      const ctx = baseContext({
        existingPlans: [
          makePlan({ id: "plan-1", serviceNames: ["Service A"] }),
          makePlan({ id: "plan-2", serviceNames: ["Service B"] }),
        ],
      });
      const csv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day", "Plan ID"],
        [
          ["Alpha Traders (Pvt) Ltd", "New Service C", "20000", "2026-12-01", "5", ""],
          ["Alpha Traders (Pvt) Ltd", "Service A", "28000", "2026-10-01", "5", "plan-other-tenant"],
          ["Alpha Traders (Pvt) Ltd", "Service A", "28000", "2026-10-01", "5", "plan-1"],
        ],
      );
      const res = planRecurringPlansCsvImport(csv, "update", ctx);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.updateCount).toBe(1);
      expect(res.skipCount).toBe(2);
      expect(res.previewRows[0]?.reason).toContain("multiple active/paused plans");
      expect(res.previewRows[1]?.reason).toContain("Plan ID not found for this customer");
      expect(res.writes[0]?.planId).toBe("plan-1");
    });

    it("blocks updates when a run is 'generating' or when switching invoiceMode after generated runs", () => {
      const ctx = baseContext({
        parties: [
          makeParty({ id: "p1", name: "Generating Co", ntn: "1111111-1" }),
          makeParty({ id: "p2", name: "Billed Co", ntn: "2222222-2" }),
        ],
        existingPlans: [
          makePlan({ id: "plan-gen", partyId: "p1", partyName: "Generating Co" }),
          makePlan({ id: "plan-billed", partyId: "p2", partyName: "Billed Co" }),
        ],
        runsByPlan: new Map([
          ["plan-gen", [makeRun({ id: "r1", planId: "plan-gen", status: "generating" })]],
          ["plan-billed", [makeRun({ id: "r2", planId: "plan-billed", status: "generated" })]],
        ]),
      });
      const csv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day", "Invoice type"],
        [
          ["Generating Co", "Monthly Retainership Fee", "30000", "2026-10-01", "5", "Collections"],
          ["Billed Co", "IT Support Retainer", "50000", "2026-10-01", "5", "Sale invoice"],
        ],
      );
      const res = planRecurringPlansCsvImport(csv, "update", ctx);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.updateCount).toBe(0);
      expect(res.skipCount).toBe(2);
      expect(res.previewRows[0]?.reason).toContain("currently in progress");
      expect(res.previewRows[1]?.reason).toContain("Cannot change invoice type");
    });

    it("skips no-op updates, skips in-file duplicates, and ignores cancelled plans on implicit match", () => {
      const ctx = baseContext({
        parties: [
          makeParty({ id: "p1", name: "Active Co", ntn: "1111111-1" }),
          makeParty({ id: "p2", name: "Cancelled Co", ntn: "2222222-2" }),
        ],
        existingPlans: [
          makePlan({ id: "plan-active", partyId: "p1", partyName: "Active Co" }),
          makePlan({ id: "plan-canc", partyId: "p2", partyName: "Cancelled Co", status: "cancelled" }),
        ],
      });
      const csv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day"],
        [
          ["Active Co", "Monthly Retainership Fee", "25000", "2026-10-01", "5"],
          ["Cancelled Co", "Monthly Retainership Fee", "15000", "2026-12-01", "10"],
          ["Cancelled Co", "Monthly Retainership Fee", "15000", "2026-12-01", "10"],
        ],
      );
      const res = planRecurringPlansCsvImport(csv, "update", ctx);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.createCount).toBe(1);
      expect(res.updateCount).toBe(0);
      expect(res.skipCount).toBe(2);
      expect(res.previewRows[0]?.reason).toContain("No changes");
      expect(res.previewRows[1]?.action).toBe("create");
      expect(res.previewRows[1]?.warning).toContain("previous cancelled plan");
      expect(res.previewRows[2]?.reason).toContain("Duplicate row in this file");
    });

    it("does not map bare Email or WhatsApp contact columns to delivery flags", () => {
      const headers = ["Customer name", "Email", "WhatsApp", "Services", "Monthly amount (PKR)", "Start date", "Billing day", "Send email", "Send WhatsApp"];
      expect(autoMapRecurringHeaders(headers)).toEqual([
        "customer_name",
        null,
        null,
        "services",
        "monthly_amount",
        "start_date",
        "billing_day",
        "send_email",
        "send_whatsapp",
      ]);
    });

    it("matches multi-plan customers by catalog SKU and blank invoice_mode, and allows adding a distinct 2nd plan in skip mode", () => {
      const ctx = baseContext({
        parties: [
          makeParty({ id: "p1", name: "Multi Co", ntn: "1111111-1" }),
          makeParty({ id: "p2", name: "Single Co", ntn: "2222222-2" }),
        ],
        existingPlans: [
          makePlan({
            id: "plan-sale",
            partyId: "p1",
            partyName: "Multi Co",
            invoiceMode: "sale_invoice",
            serviceNames: ["IT Support Retainer"],
            postingBehavior: "post",
          }),
          makePlan({
            id: "plan-col",
            partyId: "p1",
            partyName: "Multi Co",
            invoiceMode: "collection_receivable",
            serviceNames: ["Monthly Retainership Fee"],
          }),
          makePlan({
            id: "plan-single",
            partyId: "p2",
            partyName: "Single Co",
            invoiceMode: "collection_receivable",
            serviceNames: ["Monthly Retainership Fee"],
          }),
        ],
        existingServicesByPlan: new Map([
          [
            "plan-sale",
            [
              {
                id: "s1",
                tenantId: "t1",
                planId: "plan-sale",
                itemId: "svc-1",
                itemName: "IT Support Retainer",
                description: "IT Support Retainer",
                hsCode: "9983.1400",
                uomCode: "pcs",
                qty: 1,
                rate: 50000,
                taxRate: 16,
                saleType: "Services",
                sortOrder: 0,
              },
            ],
          ],
        ]),
      });

      const updateCsv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day"],
        [["Multi Co", "SVC-IT", "60000", "2026-10-01", "5"]],
      );
      const updateRes = planRecurringPlansCsvImport(updateCsv, "update", ctx);
      expect(updateRes.ok).toBe(true);
      if (updateRes.ok) {
        expect(updateRes.updateCount).toBe(1);
        expect(updateRes.writes[0]?.planId).toBe("plan-sale");
      }

      const addSecondCsv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day", "Invoice type"],
        [["Single Co", "SVC-IT", "", "2026-12-01", "10", "Sale invoice"]],
      );
      const addRes = planRecurringPlansCsvImport(addSecondCsv, "skip", ctx);
      expect(addRes.ok).toBe(true);
      if (addRes.ok) {
        expect(addRes.createCount).toBe(1);
        expect(addRes.warningsCount).toBe(1);
        expect(addRes.previewRows[0]?.warning).toContain("creating an additional plan");
      }
    });

    it("clears stale email/WhatsApp flags when switching Collections to Sale invoice with omitted posting behavior", () => {
      const existing = makePlan({
        id: "plan-switch",
        invoiceMode: "collection_receivable",
        postingBehavior: "post",
        sendEmailOnPost: true,
        sendWhatsAppOnPost: true,
      });
      const ctx = baseContext({ existingPlans: [existing] });
      const csv = serializeCsv(
        ["Customer name", "Services", "Monthly amount (PKR)", "Start date", "Billing day", "Invoice type"],
        [["Alpha Traders (Pvt) Ltd", "IT Support Retainer", "", "2026-10-01", "5", "Sale invoice"]],
      );
      const res = planRecurringPlansCsvImport(csv, "update", ctx);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.updateCount).toBe(1);
      expect(res.writes[0]?.input).toMatchObject({
        invoiceMode: "sale_invoice",
        postingBehavior: "draft",
        submitToFbr: false,
        sendEmailOnPost: false,
        sendWhatsAppOnPost: false,
      });
    });
  });
});
