import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEMPLATE_CATALOG } from "@/lib/superadmin/template-catalog-list";
import { isRetiredBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import {
  CANONICAL_PLATFORM_TEMPLATES,
  COLLECTION_FLYER_ID_TO_TEMPLATE_ID,
  COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID,
  DOCUMENT_EMAIL_TYPE_TO_TEMPLATE_ID,
  LEGACY_MESSAGE_GRANT_TO_TEMPLATE_ID,
  getCanonicalSeedTemplate,
} from "@/lib/templates/catalog";
import {
  extractTemplateVariables,
  plainTextToHtmlBody,
  renderTemplateString,
} from "@/lib/templates/placeholders";

const mockPlatformRows: Array<Record<string, unknown>> = [];
const mockTenantConfigRows: Array<Record<string, unknown>> = [];

vi.mock("@/lib/tenant-scope", () => ({
  PLATFORM_TENANT: "platform",
  runUnscoped: async <T>(fn: () => Promise<T>) => fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    platformTemplate: {
      findMany: vi.fn(async () => [...mockPlatformRows]),
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) =>
        mockPlatformRows.find((r) => r.id === where.id) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        mockPlatformRows.push({ ...data });
        return data;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const idx = mockPlatformRows.findIndex((r) => r.id === where.id);
          if (idx >= 0) {
            mockPlatformRows[idx] = { ...mockPlatformRows[idx], ...data };
          }
          return mockPlatformRows[idx];
        },
      ),
    },
    tenantTemplateConfig: {
      findMany: vi.fn(async ({ where }: { where?: { tenantId?: string } }) =>
        where?.tenantId
          ? mockTenantConfigRows.filter((r) => r.tenantId === where.tenantId)
          : [...mockTenantConfigRows],
      ),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { tenantId: string; templateId: string };
        }) =>
          mockTenantConfigRows.find(
            (r) =>
              r.tenantId === where.tenantId &&
              r.templateId === where.templateId,
          ) ?? null,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `cfg-${mockTenantConfigRows.length + 1}`, ...data };
        mockTenantConfigRows.push(row);
        return row;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const idx = mockTenantConfigRows.findIndex((r) => r.id === where.id);
          if (idx >= 0) {
            mockTenantConfigRows[idx] = {
              ...mockTenantConfigRows[idx],
              ...data,
            };
          }
          return mockTenantConfigRows[idx];
        },
      ),
    },
  },
}));

describe("Centralized Template Catalog & Placeholder Engine", () => {
  it.each(["doc_email_bill_electricity", "doc_email_bill_rental"])(
    "%s is a Lake City email that only a superadmin grant turns on",
    (id) => {
      const seed = getCanonicalSeedTemplate(id);
      expect(seed?.channel).toBe("email");
      expect(seed?.grantPolicy).toBe("explicit_grant");
      expect(seed?.companyEditable).toBe(false);
      expect(seed?.variables).toContain("bill_month");
      expect(String(seed?.definition.bodyText)).toContain("{{bill_month}}");
      // Picked by bill type, not by document type, so it stays out of the document-type map.
      expect(Object.values(DOCUMENT_EMAIL_TYPE_TO_TEMPLATE_ID)).not.toContain(id);
    },
  );

  it("covers all three channels (email, whatsapp, invoice) and all modules", () => {
    const channels = new Set(CANONICAL_PLATFORM_TEMPLATES.map((t) => t.channel));
    expect(channels).toEqual(new Set(["email", "whatsapp", "invoice"]));

    const modules = new Set(CANONICAL_PLATFORM_TEMPLATES.map((t) => t.module));
    expect(modules).toEqual(
      new Set([
        "platform",
        "sales",
        "purchases",
        "collections",
        "whatsapp_inbox",
      ]),
    );

    // Every legacy grant maps to a real canonical template
    for (const tplId of Object.values(LEGACY_MESSAGE_GRANT_TO_TEMPLATE_ID)) {
      expect(getCanonicalSeedTemplate(tplId)).toBeDefined();
    }
    // Every document email type maps to a real canonical template
    for (const tplId of Object.values(DOCUMENT_EMAIL_TYPE_TO_TEMPLATE_ID)) {
      expect(getCanonicalSeedTemplate(tplId)).toBeDefined();
    }
    // Every collection invoice structure maps to a real canonical template
    for (const tplId of Object.values(COLLECTION_STRUCTURE_ID_TO_TEMPLATE_ID)) {
      expect(getCanonicalSeedTemplate(tplId)).toBeDefined();
    }
    // Every collection flyer maps to a real canonical template
    for (const tplId of Object.values(COLLECTION_FLYER_ID_TO_TEMPLATE_ID)) {
      expect(getCanonicalSeedTemplate(tplId)).toBeDefined();
    }

    // Superadmin TEMPLATE_CATALOG and CANONICAL_PLATFORM_TEMPLATES share the exact same IDs 1-for-1
    // The retired electricity bill is left out of the catalog on purpose; every other canonical template is listed.
    const canonicalIds = new Set(CANONICAL_PLATFORM_TEMPLATES.map((t) => t.id).filter((id) => !isRetiredBillTemplateId(id)));
    const uiCatalogIds = new Set<string>(TEMPLATE_CATALOG.map((t) => t.id));
    expect(uiCatalogIds).toEqual(canonicalIds);
  });

  it("renders both {{double_brace}} and {single_brace} placeholders cleanly", () => {
    const rendered = renderTemplateString(
      "Dear {{party_name}}, invoice {invoice_no} for {{amount}} is due on {due_date}.",
      {
        party_name: "Acme Corp",
        invoice_no: "INV-0042",
        amount: "PKR 150,000",
        due_date: "30 Nov 2026",
      },
    );
    expect(rendered).toBe(
      "Dear Acme Corp, invoice INV-0042 for PKR 150,000 is due on 30 Nov 2026.",
    );
  });

  it("extracts variables from both double and single brace templates", () => {
    const vars = extractTemplateVariables(
      "Hello {{client_name}}, ref {invoice_no} total {{amount_due}}.",
    );
    expect(vars).toEqual(["client_name", "amount_due", "invoice_no"]);
  });

  it("converts plain text newlines to HTML breaks", () => {
    expect(plainTextToHtmlBody("Line 1\nLine 2")).toBe("Line 1<br />\nLine 2");
  });
});

describe("Central Template Service (Grants & Overrides)", () => {
  beforeEach(() => {
    mockPlatformRows.length = 0;
    mockTenantConfigRows.length = 0;
    vi.clearAllMocks();
  });

  it("resolves one tenant template with targeted reads and the same defaults as the matrix", async () => {
    const { getTenantTemplateMatrix, resolveEffectiveTemplate } = await import("@/lib/templates/service");
    const { db } = await import("@/lib/db");
    mockTenantConfigRows.push({ tenantId: "company-a", templateId: "doc_email_sale_invoice", granted: false, isDefault: true, overrideDefinition: { subject: "Company subject" } });
    const expected = (await getTenantTemplateMatrix("company-a")).find((item) => item.template.id === "doc_email_sale_invoice");
    vi.clearAllMocks();
    expect(await resolveEffectiveTemplate("company-a", "doc_email_sale_invoice")).toEqual(expected);
    expect(db.platformTemplate.findFirst).toHaveBeenCalledWith({ where: { id: "doc_email_sale_invoice" } });
    expect(db.tenantTemplateConfig.findFirst).toHaveBeenCalledWith({ where: { tenantId: "company-a", templateId: "doc_email_sale_invoice" } });
    expect(db.platformTemplate.findMany).not.toHaveBeenCalled();
    expect(db.tenantTemplateConfig.findMany).not.toHaveBeenCalled();
    expect((await resolveEffectiveTemplate("company-b", "doc_email_sale_invoice"))?.granted).toBe(true);
    expect((await resolveEffectiveTemplate("company-a", "email_signup_otp"))?.granted).toBe(false);
    expect(await resolveEffectiveTemplate("company-a", "missing-template")).toBeNull();
  });

  it("resolves several template grants in two reads with the same answers as one-by-one resolution", async () => {
    const { resolveEffectiveTemplate, resolveTemplateGrants } = await import("@/lib/templates/service");
    const { db } = await import("@/lib/db");
    const ids = ["doc_email_sale_invoice", "email_document_followup", "email_signup_otp", "missing-template"];
    mockTenantConfigRows.push({ tenantId: "company-a", templateId: "email_document_followup", granted: true });
    mockTenantConfigRows.push({ tenantId: "company-a", templateId: "doc_email_sale_invoice", granted: false });

    for (const tenant of ["company-a", "company-b", "platform"]) {
      const expected = Object.fromEntries(
        await Promise.all(ids.map(async (id) => [id, Boolean((await resolveEffectiveTemplate(tenant, id))?.granted)] as const)),
      );
      vi.clearAllMocks();
      expect(await resolveTemplateGrants(tenant, ids)).toEqual(expected);
      expect(db.platformTemplate.findMany).toHaveBeenCalledTimes(1);
      expect(db.platformTemplate.findFirst).not.toHaveBeenCalled();
      expect(db.tenantTemplateConfig.findFirst).not.toHaveBeenCalled();
      expect(db.tenantTemplateConfig.findMany).toHaveBeenCalledTimes(tenant === "platform" ? 0 : 1);
    }

    // An explicit config row wins over the default policy, and platform_only is never granted to a company.
    expect(await resolveTemplateGrants("company-a", ids)).toEqual({
      doc_email_sale_invoice: false,
      email_document_followup: true,
      email_signup_otp: false,
      "missing-template": false,
    });
    expect(await resolveTemplateGrants("company-a", [])).toEqual({});
  });

  it("computes default grants and explicit grants accurately for a tenant", async () => {
    const {
      getTenantTemplateMatrix,
      setTenantTemplateGrant,
      saveTenantTemplateOverride,
      resetTenantTemplateOverride,
    } = await import("@/lib/templates/service");

    const initialMatrix = await getTenantTemplateMatrix("acme-tenant");
    const saleInvoice = initialMatrix.find(
      (m) => m.template.id === "doc_email_sale_invoice",
    );
    const followup = initialMatrix.find(
      (m) => m.template.id === "email_document_followup",
    );
    const signupOtp = initialMatrix.find(
      (m) => m.template.id === "email_signup_otp",
    );

    expect(saleInvoice?.granted).toBe(true); // default_granted
    expect(followup?.granted).toBe(false); // explicit_grant
    expect(signupOtp?.granted).toBe(false); // platform_only

    // Grant explicit template
    await setTenantTemplateGrant(
      "acme-tenant",
      "email_document_followup",
      true,
      "superadmin",
    );

    const afterGrant = await getTenantTemplateMatrix("acme-tenant");
    expect(
      afterGrant.find((m) => m.template.id === "email_document_followup")
        ?.granted,
    ).toBe(true);

    // Customize a company-editable template
    const customized = await saveTenantTemplateOverride(
      "acme-tenant",
      "doc_email_sale_invoice",
      {
        subject: "Custom Tax Invoice {{invoice_number}}",
        bodyText: "Custom body for {{party_name}}",
      },
      "admin-1",
    );
    expect(customized.hasOverride).toBe(true);
    expect(customized.effectiveDefinition.subject).toBe(
      "Custom Tax Invoice {{invoice_number}}",
    );

    // Reset override back to platform default
    await resetTenantTemplateOverride("acme-tenant", "doc_email_sale_invoice");
    const afterReset = await getTenantTemplateMatrix("acme-tenant");
    const resetItem = afterReset.find(
      (m) => m.template.id === "doc_email_sale_invoice",
    );
    expect(resetItem?.hasOverride).toBe(false);
    expect(resetItem?.effectiveDefinition.subject).toBe(
      "Invoice {{invoice_number}} – {{total_amount}}",
    );
  });

  it("creates a missing PlatformTemplate row from the seed before writing a tenant grant", async () => {
    const { setTenantTemplateGrant } = await import("@/lib/templates/service");
    const { db } = await import("@/lib/db");
    expect(mockPlatformRows.find((r) => r.id === "wa_payment_thanks_partial")).toBeUndefined();

    await setTenantTemplateGrant("acme-tenant", "wa_payment_thanks_partial", true, "admin-1");

    expect(db.platformTemplate.create).toHaveBeenCalledTimes(1);
    expect(db.platformTemplate.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ id: "wa_payment_thanks_partial", channel: "whatsapp" }),
      }),
    );
    expect(mockTenantConfigRows.find((r) => r.templateId === "wa_payment_thanks_partial")?.granted).toBe(true);

    // A second grant reuses the row that now exists and does not insert it again.
    await setTenantTemplateGrant("acme-tenant", "wa_payment_thanks_partial", false, "admin-1");
    expect(db.platformTemplate.create).toHaveBeenCalledTimes(1);
    expect(mockTenantConfigRows.find((r) => r.templateId === "wa_payment_thanks_partial")?.granted).toBe(false);
  });
});
