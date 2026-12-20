import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  deleteLines: vi.fn(),
  deleteMeter: vi.fn(),
  readCookieSessionPointer: vi.fn(),
  cookies: vi.fn(),
  fiscalizeInvoice: vi.fn(),
  revalidatePath: vi.fn(),
  scheduleBackground: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: () => mocks.cookies(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mocks.revalidatePath(...args),
}));

vi.mock("@/lib/auth/request-session", () => ({
  readCookieSessionPointer: () => mocks.readCookieSessionPointer(),
}));

vi.mock("@/lib/system-context", () => ({
  currentSystemActor: () => null,
}));

vi.mock("@/lib/db", () => ({
  db: {
    rpc: (...args: unknown[]) => mocks.rpc(...args),
    documentLine: { deleteMany: (...args: unknown[]) => mocks.deleteLines(...args) },
    documentMeterReading: { deleteMany: (...args: unknown[]) => mocks.deleteMeter(...args) },
  },
}));

vi.mock("@/lib/fbr", () => ({
  fiscalizeInvoice: (...args: unknown[]) => mocks.fiscalizeInvoice(...args),
}));

vi.mock("@/lib/schedule-background", () => ({
  scheduleBackground: (...args: unknown[]) => mocks.scheduleBackground(...args),
}));

vi.mock("@/lib/cpu-meter", () => ({
  meterCpu: async <T,>(_label: string, fn: () => Promise<T>) => fn(),
  cacheMeterHooks: () => ({ onHit: () => {}, onMiss: () => {} }),
}));

import {
  reviewDocumentFastCore,
  saveDocumentFastCore,
} from "@/lib/documents/save-document-core";
import type { SaveDocumentInput } from "@/lib/documents/save-types";

const BASE_ACCOUNTS = [
  { id: "acc-ar", code: "1100" },
  { id: "acc-ap", code: "2000" },
  { id: "acc-sales", code: "4000" },
  { id: "acc-tax", code: "2100" },
  { id: "acc-inv", code: "1200" },
];

function makeAdminContext(overrides: Record<string, unknown> = {}) {
  return {
    authenticated: true,
    user: { id: "user-1", role: "admin", tenantId: "tenant-1", active: true, sessionVersion: 1 },
    tenantId: "tenant-1",
    orgPolicies: [
      { permissionKey: "sales.sale_invoice.view", enabled: true },
      { permissionKey: "sales.sale_invoice.create", enabled: true },
      { permissionKey: "sales.sale_invoice.post", enabled: true },
      { permissionKey: "sales.sale_invoice.fiscalize", enabled: true },
      { permissionKey: "sales.sale_invoice.approve", enabled: true },
      { permissionKey: "purchases.purchase_invoice.view", enabled: true },
      { permissionKey: "purchases.purchase_invoice.create", enabled: true },
      { permissionKey: "purchases.purchase_invoice.post", enabled: true },
    ],
    userAssignments: [],
    existingDoc: null,
    existingChildren: [],
    sourceDoc: null,
    sourceDocLines: [],
    party: {
      id: "party-1",
      tenantId: "tenant-1",
      name: "Acme Buyer",
      kind: "customer",
      ntn: "1234567",
      strn: "",
      cnic: "",
      phone: "03001234567",
      email: "buyer@example.com",
      contactName: "Ali",
      address: "123 Main St, Lahore",
      province: "Punjab",
      registrationType: "Registered",
    },
    partyRegionName: null,
    company: {
      id: "co-1",
      tenantId: "tenant-1",
      name: "Amekit Sales and Collect",
      ntn: "7654321",
      strn: "",
      address: "Lahore, Punjab",
      province: "Punjab",
    },
    fbrConfigs: [
      {
        id: "fbr-1",
        tenantId: "tenant-1",
        environment: "production",
        useSimulator: false,
        sandboxToken: "",
        productionToken: "live-token",
        assignedScenarios: "SN001",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    productionLiveAtRaw: null,
    locationExists: true,
    defaultLocationId: "loc-1",
    validItemIds: ["item-1"],
    accounts: BASE_ACCOUNTS,
    miscItemId: "item-misc",
    catalogSyncPaused: "false",
    currentFyId: "fy-1",
    numberClash: false,
    openApproval: null,
    fbrUoms: [{ code: "pcs", name: "Numbers, pieces, units" }],
    fbrAttemptCount: 0,
    hsUomCache: {},
    collectionsFeedRaw: JSON.stringify({ feedDocumentTypes: ["sale_invoice"] }),
    collectionsSettingsRaw: JSON.stringify({ referencePrefix: "RCV", invoicePrefix: "COL" }),
    defaultCollectionTemplate: null,
    existingReceivableId: null,
    ...overrides,
  };
}

describe("saveDocumentFastCore & reviewDocumentFastCore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readCookieSessionPointer.mockResolvedValue({ sub: "user-1", sv: 1 });
    mocks.cookies.mockResolvedValue({ get: () => undefined });
    mocks.deleteLines.mockResolvedValue(undefined);
    mocks.deleteMeter.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("posts a new purchase invoice in exactly 2 RPC calls (no FBR or collections queries)", async () => {
    mocks.rpc
      .mockResolvedValueOnce(
        makeAdminContext({
          party: {
            id: "vendor-1",
            tenantId: "tenant-1",
            name: "Vendor Co",
            kind: "vendor",
            ntn: "",
            strn: "",
            phone: "",
            address: "",
          },
        }),
      )
      .mockResolvedValueOnce({
        id: "pi-doc-1",
        number: "PI-0001",
        status: "posted",
        fbrStatus: "draft",
        collectionsLinked: false,
        collectionsError: null,
        cancelledApprovals: [],
        previousLineIds: [],
        previousMeterIds: [],
      });

    const input: SaveDocumentInput = {
      type: "purchase_invoice",
      action: "post",
      date: "2026-12-03",
      partyId: "vendor-1",
      locationId: "loc-1",
      taxOn: true,
      lines: [
        {
          itemId: "item-1",
          itemCode: "SKU-1",
          description: "Raw Material",
          uomCode: "pcs",
          qty: 2,
          rate: 500,
          taxRate: 18,
          hsCode: "",
        },
      ],
    };

    const res = await saveDocumentFastCore(input);
    expect(res).toEqual({ ok: true, id: "pi-doc-1", type: "purchase_invoice", number: "PI-0001" });
    expect(mocks.rpc).toHaveBeenCalledTimes(2);

    const [ctxFn, ctxPayload] = mocks.rpc.mock.calls[0];
    expect(ctxFn).toBe("load_save_document_context");
    expect(ctxPayload.p_args.needFbr).toBe(false);
    expect(ctxPayload.p_args.needCollections).toBe(false);
    expect(ctxPayload.p_args.needAccounts).toBe(true);

    const [commitFn, commitPayload] = mocks.rpc.mock.calls[1];
    expect(commitFn).toBe("commit_save_document_bundle");
    expect(commitPayload.p_args.isNew).toBe(true);
    expect(commitPayload.p_args.postMode).toBe("post");
    expect(commitPayload.p_args.collections).toBeNull();
    expect(commitPayload.p_args.moves).toHaveLength(1);
    expect(commitPayload.p_args.journal.lines).toHaveLength(3);
    expect(mocks.scheduleBackground).toHaveBeenCalledTimes(1);
    expect(mocks.deleteLines).not.toHaveBeenCalled();
  });

  it("posts a new sale invoice with Collections link in 2 RPC calls and schedules email via background", async () => {
    mocks.rpc
      .mockResolvedValueOnce(makeAdminContext())
      .mockResolvedValueOnce({
        id: "si-doc-1",
        number: "SI-0090",
        status: "posted",
        fbrStatus: "draft",
        collectionsLinked: true,
        collectionsError: null,
        cancelledApprovals: [],
        previousLineIds: [],
        previousMeterIds: [],
      });

    const res = await saveDocumentFastCore({
      type: "sale_invoice",
      action: "post",
      date: "2026-12-03",
      partyId: "party-1",
      taxOn: true,
      lines: [
        {
          itemId: "item-1",
          itemCode: "SKU-1",
          description: "Widget",
          uomCode: "pcs",
          qty: 5,
          rate: 200,
          taxRate: 18,
          hsCode: "8471.3000",
        },
      ],
    });

    expect(res).toEqual({ ok: true, id: "si-doc-1", type: "sale_invoice", number: "SI-0090" });
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    const commitArgs = mocks.rpc.mock.calls[1][1].p_args;
    expect(commitArgs.collections).toMatchObject({
      enabled: true,
      referencePrefix: "RCV",
      partyName: "Acme Buyer",
      contactPhone: "+923001234567",
      templateTitleKey: "standard",
      templateType: "standard",
    });
    expect(commitArgs.updatePrintTemplate).toBe(false);
  });

  it("cleans up previousLineIds after committing an existing draft", async () => {
    mocks.rpc
      .mockResolvedValueOnce(
        makeAdminContext({
          existingDoc: {
            id: "si-draft-1",
            tenantId: "tenant-1",
            type: "sale_invoice",
            number: "SI-0088",
            status: "draft",
            fbrStatus: "draft",
            cancelled: false,
            fyId: "fy-1",
          },
        }),
      )
      .mockResolvedValueOnce({
        id: "si-draft-1",
        number: "SI-0088",
        status: "posted",
        fbrStatus: "draft",
        collectionsLinked: true,
        collectionsError: null,
        cancelledApprovals: [],
        previousLineIds: ["old-line-1", "old-line-2"],
        previousMeterIds: [],
      });

    const res = await saveDocumentFastCore({
      id: "si-draft-1",
      type: "sale_invoice",
      action: "post",
      date: "2026-12-03",
      partyId: "party-1",
      taxOn: true,
      lines: [
        {
          itemId: "item-1",
          itemCode: "SKU-1",
          description: "Widget",
          uomCode: "pcs",
          qty: 1,
          rate: 1000,
          taxRate: 18,
          hsCode: "8471.3000",
        },
      ],
    });

    expect(res).toEqual({ ok: true, id: "si-draft-1", type: "sale_invoice", number: "SI-0088" });
    // The old draft lines are removed inside the atomic commit RPC (previousLineIds is informational),
    // so the application code must not delete them a second time.
    expect(mocks.deleteLines).not.toHaveBeenCalled();
  });

  it("blocks FBR fiscalize on monthly rental bills before touching the database", async () => {
    const res = await saveDocumentFastCore({
      type: "sale_invoice",
      action: "fiscalize",
      invoiceTemplateId: "inv_fbr_rental_bill",
      partyId: "party-1",
      lines: [],
    });
    expect(res.ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("reviews a purchase document in 1 RPC call and surfaces missing posting accounts", async () => {
    mocks.rpc.mockResolvedValueOnce(
      makeAdminContext({
        party: {
          id: "vendor-1",
          tenantId: "tenant-1",
          name: "Vendor Co",
          kind: "vendor",
        },
        accounts: [{ id: "acc-inv", code: "1200" }], // missing 2000 & 2100
      }),
    );

    const res = await reviewDocumentFastCore(
      {
        type: "purchase_invoice",
        action: "post",
        date: "2026-12-03",
        partyId: "vendor-1",
        locationId: "loc-1",
        taxOn: true,
        lines: [
          {
            itemId: "item-1",
            itemCode: "SKU-1",
            description: "Steel",
            uomCode: "pcs",
            qty: 1,
            rate: 100,
            taxRate: 18,
            hsCode: "",
          },
        ],
      },
      "purchase_document",
    );

    expect(res.ok).toBe(false);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(res.issues.some((i) => i.field === "accountMappings")).toBe(true);
  });
});
