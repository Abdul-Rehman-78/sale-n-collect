import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingDbMockExports, getBillingTestHarness } from "@/lib/collections/whatsapp-billing/testing/hoisted-memory";
import { KARACHI_CLOCK } from "@/lib/collections/whatsapp-billing/testing/clock";
import { billingTemplate, receivable } from "@/lib/collections/whatsapp-billing/testing/fixtures";
import { TENANT_A, TENANT_B } from "@/lib/collections/whatsapp-billing/testing/actors";

const sends = vi.hoisted(() => ({ count: 0 }));

vi.mock("@/lib/db", () => billingDbMockExports());
vi.mock("@/lib/company-context", () => ({ resolveCompanyForTenant: async () => ({ name: "Amekit Sales and Collect" }) }));
vi.mock("@/lib/collections/whatsapp-billing/document-pdf", () => ({
  loadBillingDocumentPdf: async () => ({
    ok: true,
    filename: "RCV_Noor.pdf",
    documentLabel: "Payment request",
    content: Buffer.from("pdf"),
  }),
}));
vi.mock("@/lib/collections/whatsapp-billing/party-send", () => ({
  sendBillingPartyDocument: async () => {
    sends.count += 1;
    return { ok: true, providerMessageId: "wamid.test" };
  },
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  resolveCompanyWhatsAppSendingAccount: async () => ({ status: "unavailable" }),
}));
vi.mock("@/lib/whatsapp/meta-message-templates", () => ({
  getMetaMessageTemplateDefinition: async () => null,
  getMetaMessageTemplateDefinitionForWaba: async () => null,
}));

import { filtersFromParams, filtersToParams, filterChips } from "@/components/collections/whatsapp-billing/billing-filters";
import { billingLocationParams, readBillingLocation } from "@/lib/collections/whatsapp-billing/billing-url-state";
import {
  ageBucket,
  amountBucket,
  clampPageSize,
  defaultBillingFilters,
  isoInRange,
  sanitizeBillingFilters,
  type BillingFilters,
} from "@/lib/collections/whatsapp-billing/filters";
import { periodBounds } from "@/lib/collections/whatsapp-billing/schedule";
import { audienceFilterKey, mergeSelection } from "@/lib/collections/whatsapp-billing/workspace";
import { billingPhone } from "@/lib/collections/whatsapp-billing/phone";
import { expectSourceIncludes } from "@/lib/collections/whatsapp-billing/testing/source-contract";
import {
  clearBillingQueueCache,
  listBillingAudienceNames,
  listBillingSelectionWindow,
  listBillingWorkspace,
  refreshBillingSelection,
  sendBillingReminder,
  updateBillingContact,
} from "@/lib/collections/whatsapp-billing/service";
import type { BillingSelectionRow } from "@/lib/collections/whatsapp-billing/types";
import { db } from "@/lib/db";

const memory = getBillingTestHarness().memory;
const TZ = "Asia/Karachi";

function patchFilters(current: BillingFilters, patch: Partial<BillingFilters>): BillingFilters {
  const onlyPage = Object.keys(patch).every((key) => key === "page");
  return sanitizeBillingFilters({
    ...current,
    ...patch,
    page: onlyPage ? patch.page ?? 1 : 1,
  });
}

function selectionRow(id: string, balance: number, extra: Partial<BillingSelectionRow> = {}): BillingSelectionRow {
  return {
    id,
    balance,
    amount: balance,
    selectable: true,
    phone: "03001234567",
    invoiceNo: `RCV-${id}`,
    partyName: "Noor",
    partyType: "company",
    dueDate: "2026-09-25",
    invoiceDate: "2026-09-01",
    hasCollectionInvoice: false,
    ageDays: 0,
    ...extra,
  } as BillingSelectionRow;
}

function seedOpen(id: string, overrides: Record<string, unknown> = {}) {
  memory.rows.receivable.push(receivable(id, overrides));
}

beforeEach(() => {
  clearBillingQueueCache();
  memory.reset();
  sends.count = 0;
  vi.useFakeTimers();
  vi.setSystemTime(KARACHI_CLOCK.defaultNow);
  memory.rows.whatsAppBillingTemplate.push(billingTemplate());
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("WhatsApp Billing SQA URL / SEL / CON", () => {
  it("URL-001 default pending tab filters and empty URL params", () => {
    const loc = readBillingLocation(new URLSearchParams());
    expect(loc.tab).toBe("pending");
    expect(loc.filters).toMatchObject({
      sort: "dueDate",
      dir: "asc",
      page: 1,
      pageSize: 25,
      period: "all",
    });
    expect(billingLocationParams(loc).toString()).toBe("");
  });

  it("URL-002 deep-link tabs templates logs round-trip URL state", () => {
    for (const tab of ["templates", "logs"] as const) {
      const loc = readBillingLocation(new URLSearchParams(`tab=${tab}`));
      expect(loc.tab).toBe(tab);
      expect(billingLocationParams(loc).get("tab")).toBe(tab);
    }
    const legacy = readBillingLocation(new URLSearchParams("tab=automations"));
    expect(legacy.tab).toBe("pending");
    expect(billingLocationParams(legacy).get("tab")).toBeNull();
  });

  it("URL-003 unknown tab query falls back to pending cash", () => {
    expect(readBillingLocation(new URLSearchParams("tab=not-real")).tab).toBe("pending");
  });

  it("URL-004 queue search matches party phone reference and resets page on new q", async () => {
    seedOpen("party", { partyName: "Unique Party Co", contactPhone: "03001112233", referenceNo: "RCV-PARTY" });
    seedOpen("phone", { partyName: "Other", contactPhone: "03009998877", referenceNo: "RCV-PHONE" });
    seedOpen("ref", { partyName: "Else", contactPhone: "03001234567", referenceNo: "REF-ONLY-88" });

    expect((await listBillingWorkspace(TENANT_A, { q: "Unique Party" })).rows.map((r) => r.id)).toEqual(["party"]);
    expect((await listBillingWorkspace(TENANT_A, { q: "03009998877" })).rows.map((r) => r.id)).toEqual(["phone"]);
    expect((await listBillingWorkspace(TENANT_A, { q: "REF-ONLY-88" })).rows.map((r) => r.id)).toEqual(["ref"]);

    const base = defaultBillingFilters();
    const onPage2 = { ...base, q: "old", page: 2 };
    const afterSearch = patchFilters(onPage2, { q: "Unique Party" });
    expect(afterSearch.page).toBe(1);
    expect(audienceFilterKey(afterSearch)).not.toBe(audienceFilterKey(onPage2));
  });

  it("URL-005 collection invoice display number search finds receivable by invoiceNo", async () => {
    seedOpen("a", { referenceNo: "RCV-A", partyName: "Alpha" });
    seedOpen("b", { referenceNo: "RCV-B", partyName: "Beta" });
    memory.rows.collectionInvoice.push({
      id: "inv-b",
      tenantId: TENANT_A,
      receivableId: "b",
      invoiceNo: "DISPLAY-77",
      status: "final",
      mergedIntoId: null,
    });
    const result = await listBillingWorkspace(TENANT_A, { q: "DISPLAY-77" });
    expect(result.rows.map((row) => row.id)).toEqual(["b"]);
    expect(result.rows[0]?.invoiceNo).toBe("DISPLAY-77");
  });

  it("URL-006 search wildcards stripped and q capped at 120 characters", async () => {
    seedOpen("wild", { partyName: "PercentParty", referenceNo: "RCV-WILD" });
    seedOpen("plain", { partyName: "PlainRow", referenceNo: "RCV-PLAIN" });
    const withWild = await listBillingWorkspace(TENANT_A, { q: "100%_\\" });
    expect(withWild.rows.some((row) => row.id === "wild")).toBe(false);

    const long = "x".repeat(121);
    const sanitized = sanitizeBillingFilters({ q: long });
    expect(sanitized.q.length).toBe(120);
    const cappedSearch = await listBillingWorkspace(TENANT_A, { q: long });
    expect(cappedSearch.rows).toEqual([]);
  });

  it("URL-008 debounces search commits at 300ms in pending queue source", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/pending-queue.tsx",
      "setTimeout(() => { if (query !== filters.q) onFilters({ q: query }); }, 300)",
    );
  });

  it("URL-009 this week period is Monday through Sunday Asia Karachi inclusive", () => {
    const monday = new Date("2026-10-19T04:00:00.000Z");
    const sunday = new Date("2026-10-25T18:00:00.000Z");
    expect(periodBounds("weekly", "", "", monday, TZ)).toEqual({ from: "2026-10-19", to: "2026-10-25" });
    expect(periodBounds("weekly", "", "", sunday, TZ)).toEqual({ from: "2026-10-19", to: "2026-10-25" });
  });

  it("URL-010 this month boundaries include leap February and month edges", () => {
    const leapEnd = new Date("2024-02-29T12:00:00.000Z");
    expect(periodBounds("monthly", "", "", leapEnd, TZ)).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    const monthStart = new Date("2026-10-01T04:00:00.000Z");
    const monthEnd = new Date("2026-10-31T18:00:00.000Z");
    expect(periodBounds("monthly", "", "", monthStart, TZ)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(periodBounds("monthly", "", "", monthEnd, TZ)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
  });

  it("URL-011 quarterly boundaries at January and October year edges", () => {
    const jan = new Date("2026-01-01T06:00:00.000Z");
    expect(periodBounds("quarterly", "", "", jan, TZ)).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    const oct = new Date("2026-10-23T06:00:00.000Z");
    expect(periodBounds("quarterly", "", "", oct, TZ)).toEqual({ from: "2026-10-01", to: "2026-12-31" });
  });

  it("URL-012 custom period missing dates blocked in filter drawer validation copy", () => {
    expect(periodBounds("custom", "", "2026-10-01", KARACHI_CLOCK.defaultNow, TZ)).toBeNull();
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/pending-queue.tsx",
      'setFilterError("Choose a valid start and end date.")',
    );
  });

  it("URL-013 server rejects a custom range whose start is after the end", async () => {
    await expect(
      listBillingWorkspace(TENANT_A, { period: "custom", from: "2026-10-25", to: "2026-10-01" }),
    ).rejects.toThrow(/valid start and end date/i);
  });

  it("URL-014 custom from equals to includes only that Karachi calendar day", () => {
    expect(isoInRange("2026-10-23", "2026-10-23", "2026-10-23")).toBe(true);
    expect(isoInRange("2026-10-22", "2026-10-23", "2026-10-23")).toBe(false);
    expect(isoInRange("2026-10-24", "2026-10-23", "2026-10-23")).toBe(false);
  });

  it("URL-015 dateField due versus invoice uses the chosen field only", async () => {
    seedOpen("due-only", { dueDate: "2026-10-20", invoiceDate: "2026-09-01" });
    seedOpen("inv-only", { dueDate: "2026-08-01", invoiceDate: "2026-10-20" });
    const dueFilter = await listBillingWorkspace(TENANT_A, {
      period: "custom",
      from: "2026-10-19",
      to: "2026-10-25",
      dateField: "due",
    });
    expect(dueFilter.rows.map((row) => row.id)).toEqual(["due-only"]);

    const invoiceFilter = await listBillingWorkspace(TENANT_A, {
      period: "custom",
      from: "2026-10-19",
      to: "2026-10-25",
      dateField: "invoice",
    });
    expect(invoiceFilter.rows.map((row) => row.id)).toEqual(["inv-only"]);
  });

  it("URL-016 party type filters combine with status and overdue", async () => {
    seedOpen("co", { partyType: "company", status: "pending", dueDate: "2026-09-01" });
    seedOpen("emp", { partyType: "employee", partyName: "Staff One", status: "invoiced", dueDate: "2026-09-01" });
    seedOpen("ind", { partyType: "individual", status: "disputed", dueDate: "2026-09-01" });
    expect((await listBillingWorkspace(TENANT_A, { partyType: "company" })).rows.map((r) => r.id)).toEqual(["co"]);
    expect((await listBillingWorkspace(TENANT_A, { partyType: "employee", status: "invoiced" })).rows.map((r) => r.id)).toEqual(["emp"]);
    const overdue = await listBillingWorkspace(TENANT_A, { partyType: "individual", overdueOnly: true });
    expect(overdue.rows.map((r) => r.id)).toEqual(["ind"]);
  });

  it("URL-017 audience name lists come from open tenant set not current filter slice", async () => {
    seedOpen("a", { partyName: "Alpha Co", partyType: "company" });
    seedOpen("b", { partyName: "Beta Staff", partyType: "employee" });
    const names = await listBillingAudienceNames(TENANT_A);
    expect(names.parties).toEqual(expect.arrayContaining(["Alpha Co", "Beta Staff"]));
    const filtered = await listBillingWorkspace(TENANT_A, { q: "Alpha" });
    expect(filtered.parties).toEqual(expect.arrayContaining(["Alpha Co", "Beta Staff"]));
  });

  it("URL-018 party and employee filters use exact names not substring OR", async () => {
    seedOpen("co", { partyType: "company", partyName: "Same Name" });
    seedOpen("em", { partyType: "employee", partyName: "Same Name" });
    expect((await listBillingWorkspace(TENANT_A, { partyType: "company", partyName: "Same Name" })).rows.map((r) => r.id)).toEqual(["co"]);
    expect(
      (await listBillingWorkspace(TENANT_A, { partyType: "employee", employeeName: "Same Name" })).rows.map((r) => r.id),
    ).toEqual(["em"]);
  });

  it("URL-019 collection status filter uses receivable status and omits paid written_off in UI", async () => {
    seedOpen("pending", { status: "pending" });
    seedOpen("ready", { status: "invoiced" });
    seedOpen("paid", { status: "paid", amountPaid: 5000 });
    expect((await listBillingWorkspace(TENANT_A, { status: "invoiced" })).rows.map((r) => r.id)).toEqual(["ready"]);
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/billing-filters.tsx",
      'filter((s) => s.key !== "paid" && s.key !== "written_off")',
    );
  });

  it("URL-020 null due dates sort last when dueDate ascending then reverse", async () => {
    seedOpen("dated", { dueDate: "2026-09-01" });
    seedOpen("null-due", { dueDate: null });
    const asc = await listBillingWorkspace(TENANT_A, { sort: "dueDate", dir: "asc" });
    expect(asc.rows.map((row) => row.id)).toEqual(["dated", "null-due"]);
    const desc = await listBillingWorkspace(TENANT_A, { sort: "dueDate", dir: "desc" });
    expect(desc.rows.map((row) => row.id)).toEqual(["null-due", "dated"]);
  });

  it("URL-021 every sort key orders hydrated rows deterministically", async () => {
    seedOpen("a", {
      partyName: "Alpha",
      dueDate: "2026-09-01",
      invoiceDate: "2026-08-01",
      amountTotal: 1000,
      amountPaid: 0,
      referenceNo: "RCV-A",
    });
    seedOpen("b", {
      partyName: "Beta",
      dueDate: "2026-10-01",
      invoiceDate: "2026-09-01",
      amountTotal: 9000,
      amountPaid: 0,
      referenceNo: "RCV-B",
    });
    memory.rows.collectionInvoice.push(
      { id: "i-a", tenantId: TENANT_A, receivableId: "a", invoiceNo: "INV-A", status: "final", mergedIntoId: null },
      { id: "i-b", tenantId: TENANT_A, receivableId: "b", invoiceNo: "INV-B", status: "final", mergedIntoId: null },
    );
    const sorts = [
      "dueDate",
      "invoiceDate",
      "amount",
      "balance",
      "age",
      "partyName",
      "invoiceNo",
    ] as const;
    for (const sort of sorts) {
      const asc = await listBillingWorkspace(TENANT_A, { sort, dir: "asc", pageSize: 50 });
      const desc = await listBillingWorkspace(TENANT_A, { sort, dir: "desc", pageSize: 50 });
      expect(asc.rows.length).toBe(2);
      expect(desc.rows.length).toBe(2);
      expect(asc.rows.map((row) => row.id)).not.toEqual(desc.rows.map((row) => row.id));
    }
  });

  it("URL-022 non-page filter changes reset page while page-only changes keep sort", () => {
    const base: BillingFilters = { ...defaultBillingFilters(), page: 2, sort: "balance", dir: "desc" };
    expect(patchFilters(base, { sort: "partyName" }).page).toBe(1);
    expect(patchFilters(base, { page: 3 }).page).toBe(3);
    expect(patchFilters(base, { page: 3 }).sort).toBe("balance");
  });

  it("URL-023 pageSize persists across clear filters and resets page to 1", () => {
    const cleared = { ...defaultBillingFilters(), pageSize: 100 };
    const params = filtersToParams(cleared);
    expect(params.pageSize).toBe("100");
    expect(params.page).toBeNull();
    expect(patchFilters({ ...defaultBillingFilters(), page: 4, pageSize: 100 }, { q: "x" }).page).toBe(1);
  });

  it("URL-024 invalid page and pageSize values sanitize safely", () => {
    const fromUrl = filtersFromParams(new URLSearchParams("page=-1&pageSize=17&page=NaN"));
    expect(fromUrl.page).toBe(1);
    expect(fromUrl.pageSize).toBe(25);
    expect(clampPageSize(17)).toBe(25);
    expect(sanitizeBillingFilters({ page: 0 }).page).toBe(1);
    expect(sanitizeBillingFilters({ page: 99999 }).page).toBe(99999);
  });

  it("URL-026 drawer reset preserves pageSize in pending queue source", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/pending-queue.tsx",
      "setDraft({ ...defaultBillingFilters(), pageSize: filters.pageSize })",
    );
  });

  it("URL-027 filter chips remove one field then clear all except pageSize", () => {
    const filters = { ...defaultBillingFilters(), q: "Noor", partyType: "company" as const, pageSize: 50 };
    const chips = filterChips(filters);
    const afterChip = { ...filters, ...chips[0]!.clear };
    expect(afterChip.q).toBe("");
    expect(afterChip.partyType).toBe("company");
    const cleared = { ...defaultBillingFilters(), pageSize: filters.pageSize };
    expect(cleared.pageSize).toBe(50);
    expect(cleared.q).toBe("");
    expect(cleared.partyType).toBe("");
  });

  it("URL-028 filter commits use history replaceState not per-keystroke push", () => {
    expectSourceIncludes("src/components/collections/whatsapp-billing-workspace.tsx", "window.history.replaceState");
  });

  it("URL-029 audience filter changes alter audience key page and sort do not", () => {
    const base = defaultBillingFilters();
    expect(audienceFilterKey({ ...base, page: 3, sort: "amount", dir: "desc" })).toBe(audienceFilterKey(base));
    expect(audienceFilterKey({ ...base, overdueOnly: true })).not.toBe(audienceFilterKey(base));
  });

  it("SEL-001 view-only users cannot select rows in pending queue source", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/pending-queue.tsx",
      "const canSelect = canSend || canAutomate",
      "disabled={!canSelectNow || !row.selectable}",
    );
  });

  it("SEL-002 select this page skips opted-out rows and sums selected balances", () => {
    const page = [
      selectionRow("a", 1000),
      selectionRow("b", 2000, { selectable: false }),
      selectionRow("c", 3000),
    ];
    const selectable = page.filter((row) => row.selectable);
    const selected = mergeSelection(new Map(), selectable);
    expect(selected.size).toBe(2);
    expect([...selected.values()].reduce((sum, row) => sum + row.balance, 0)).toBe(4000);
  });

  it("SEL-003 header checkbox mixed state when partially selected on page", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/pending-queue.tsx",
      "indeterminate={somePage && !allPage}",
    );
  });

  it("SEL-004 clearing this page removes only current page ids from selection map", () => {
    const pageIds = ["p1", "p2"];
    const offPage = selectionRow("off", 500);
    let selected = mergeSelection(new Map(), [selectionRow("p1", 100), selectionRow("p2", 200), offPage]);
    for (const id of pageIds) {
      const next = new Map(selected);
      next.delete(id);
      selected = next;
    }
    expect([...selected.keys()]).toEqual(["off"]);
  });

  it("SEL-005 cross-page selection persists across page and sort audience keys", () => {
    const base = defaultBillingFilters();
    const page1 = mergeSelection(new Map(), [selectionRow("a", 10)]);
    const page2 = mergeSelection(page1, [selectionRow("b", 20)]);
    expect(page2.size).toBe(2);
    expect(audienceFilterKey({ ...base, page: 2 })).toBe(audienceFilterKey(base));
    expect(audienceFilterKey({ ...base, sort: "balance", dir: "desc" })).toBe(audienceFilterKey(base));
  });

  it("SEL-006 refresh drops opted-out receivable from refreshed selection", async () => {
    seedOpen("live", { doNotMessage: false });
    memory.rows.receivable[0]!.doNotMessage = true;
    const rows = await refreshBillingSelection(TENANT_A, ["live"]);
    expect(rows).toHaveLength(0);
  });

  it("SEL-007 refreshBillingSelection returns updated balance from database", async () => {
    seedOpen("bal", { amountTotal: 5000, amountPaid: 0 });
    memory.rows.receivable[0]!.amountPaid = 2000;
    const rows = await refreshBillingSelection(TENANT_A, ["bal"]);
    expect(rows[0]?.balance).toBe(3000);
  });

  it("SEL-008 cap toast copy when selecting beyond 1000 in workspace source", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing-workspace.tsx",
      'toast.error("Select up to 1,000 invoices at a time.")',
    );
  });

  it("SEL-009 mergeSelection refuses more than 1000 rows atomically", () => {
    const base = Array.from({ length: 999 }, (_, i) => selectionRow(String(i), 1));
    const current = mergeSelection(new Map(), base);
    const next = mergeSelection(current, [selectionRow("999", 1)]);
    expect(next.size).toBe(1000);
    expect(() => mergeSelection(next, [selectionRow("1000", 1)])).toThrow(/1,000/);
    expect(current.size).toBe(999);
  });

  it("SEL-010 select all matching caps at 1000 eligible rows server-side", async () => {
    for (let i = 0; i < 1025; i += 1) seedOpen(`r${i}`);
    const window = await listBillingSelectionWindow(TENANT_A, {}, { kind: "all" });
    expect(window.rows).toHaveLength(1000);
    expect(window.capped).toBe(true);
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/pending-queue.tsx",
      'toast.message("Selected the first 1,000 matching invoices.")',
    );
  });

  it("SEL-011 bulk window selects first 1000 eligible not first 1000 raw rows", async () => {
    for (let i = 0; i < 1300; i += 1) {
      seedOpen(`e${i}`, i % 5 === 0 ? { doNotMessage: true } : {});
    }
    const window = await listBillingSelectionWindow(TENANT_A, {}, { kind: "all" });
    expect(window.rows).toHaveLength(1000);
    expect(window.rows.every((row) => row.selectable)).toBe(true);
    expect(window.capped).toBe(true);
  });

  it("SEL-012 select by party type returns only matching eligible rows", async () => {
    seedOpen("co", { partyType: "company" });
    seedOpen("em", { partyType: "employee" });
    seedOpen("in", { partyType: "individual" });
    for (const partyType of ["company", "employee", "individual"] as const) {
      const window = await listBillingSelectionWindow(TENANT_A, {}, { kind: "partyType", partyType });
      expect(window.rows.every((row) => row.partyType === partyType)).toBe(true);
    }
  });

  it("SEL-013 age bucket boundaries match menu definitions", () => {
    expect(ageBucket(0)).toBe("current");
    expect(ageBucket(1)).toBe("1-7");
    expect(ageBucket(7)).toBe("1-7");
    expect(ageBucket(8)).toBe("8-30");
    expect(ageBucket(30)).toBe("8-30");
    expect(ageBucket(31)).toBe("31-60");
    expect(ageBucket(60)).toBe("31-60");
    expect(ageBucket(61)).toBe("61+");
  });

  it("SEL-014 amount bucket boundaries have no gaps or overlaps", () => {
    expect(amountBucket(9_999.99)).toBe("under-10k");
    expect(amountBucket(10_000)).toBe("10k-50k");
    expect(amountBucket(49_999.99)).toBe("10k-50k");
    expect(amountBucket(50_000)).toBe("50k-100k");
    expect(amountBucket(100_000)).toBe("50k-100k");
    expect(amountBucket(100_000.01)).toBe("over-100k");
  });

  it("SEL-015 party bulk select chooses all invoices for that party only", async () => {
    seedOpen("x1", { partyName: "Party X" });
    seedOpen("x2", { partyName: "Party X" });
    seedOpen("y1", { partyName: "Party Y" });
    const window = await listBillingSelectionWindow(TENANT_A, {}, { kind: "party", partyName: "Party X" });
    expect(window.rows.map((row) => row.id).sort()).toEqual(["x1", "x2"]);
  });

  it("SEL-016 bulk selection trigger disabled while selecting in pending queue source", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/pending-queue.tsx",
      "disabled={loading || selecting || fuzzyReadOnly || !data?.schemaReady || !data.total}",
      "Selecting…",
    );
  });

  it("SEL-017 selection window enforces tenant scope cap and eligibility", async () => {
    seedOpen("a1", { tenantId: TENANT_A });
    seedOpen("b1", { tenantId: TENANT_B });
    const window = await listBillingSelectionWindow(TENANT_A, { pageSize: 5000 }, { kind: "all" });
    expect(window.rows.length).toBeLessThanOrEqual(1000);
    expect(window.rows.every((row) => row.id === "a1")).toBe(true);
  });

  it("SEL-018 schemaReady false when billing tables missing", async () => {
    vi.spyOn(db.whatsAppBillingTemplate, "findMany").mockRejectedValueOnce(new Error("PGRST205 schema cache"));
    seedOpen("one");
    const result = await listBillingWorkspace(TENANT_A, {});
    expect(result.schemaReady).toBe(false);
  });

  it("SEL-019 tab keepMounted preserves pending queue state in workspace source", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing-workspace.tsx",
      'keepMounted={visited.has("pending")}',
      "selected",
    );
  });

  it("SEL-020 audience filter change key differs and clears selection in workspace effect", () => {
    const before = audienceFilterKey(defaultBillingFilters());
    const after = audienceFilterKey({ ...defaultBillingFilters(), status: "disputed" });
    expect(before).not.toBe(after);
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing-workspace.tsx",
      "setSelected(new Map())",
      "audienceKey",
    );
  });

  it("SEL-021 preselected 750 plus bulk merge respects 1000 cap", () => {
    const existing = Array.from({ length: 750 }, (_, i) => selectionRow(`e${i}`, 1));
    const current = mergeSelection(new Map(), existing);
    const add = Array.from({ length: 250 }, (_, i) => selectionRow(`n${i}`, 1));
    const merged = mergeSelection(current, add);
    expect(merged.size).toBe(1000);
    expect(() => mergeSelection(merged, [selectionRow("extra", 1)])).toThrow(/1,000/);
  });

  it("SEL-022 mergeSelection deduplicates duplicate ids in incoming rows", () => {
    const rows = [selectionRow("dup", 100), selectionRow("dup", 100)];
    const selected = mergeSelection(new Map(), rows);
    expect(selected.size).toBe(1);
    expect([...selected.values()].reduce((sum, row) => sum + row.balance, 0)).toBe(100);
  });

  it("CON-001 updateBillingContact normalizes Pakistan mobile to E.164 and audits without raw phone", async () => {
    seedOpen("c", { contactPhone: "" });
    await updateBillingContact(TENANT_A, "c", "03001234567", false, "tester");
    expect(memory.rows.receivable[0]?.contactPhone).toBe("+923001234567");
    const row = (await listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "c");
    expect(row?.selectable).toBe(true);
    const audit = memory.rows.auditEvent.find((e) => e.action === "update_phone");
    expect(String(audit?.payload ?? "")).not.toMatch(/03001234567/);
  });

  it("CON-002 Saudi local mobile normalizes via billingPhone and updateBillingContact", async () => {
    seedOpen("sa", { contactPhone: "" });
    expect(billingPhone("0561234567")).toEqual({ ok: true, e164: "+966561234567" });
    await updateBillingContact(TENANT_A, "sa", "0561234567", false, "tester");
    expect(memory.rows.receivable[0]?.contactPhone).toBe("+966561234567");
  });

  it("CON-003 E.164 international numbers from any country accepted canonically", async () => {
    seedOpen("pk", { contactPhone: "" });
    seedOpen("sa", { contactPhone: "" });
    seedOpen("ae", { contactPhone: "" });
    seedOpen("uk", { contactPhone: "" });
    seedOpen("us", { contactPhone: "" });
    await updateBillingContact(TENANT_A, "pk", "+92 300 1234567", false, "tester");
    await updateBillingContact(TENANT_A, "sa", "+966561234567", false, "tester");
    await updateBillingContact(TENANT_A, "ae", "00971 50 123 4567", false, "tester");
    await updateBillingContact(TENANT_A, "uk", "+44 (0) 7911 123456", false, "tester");
    await updateBillingContact(TENANT_A, "us", "+1 (236) 881-2555", false, "tester");
    expect(memory.rows.receivable.find((r) => r.id === "pk")?.contactPhone).toBe("+923001234567");
    expect(memory.rows.receivable.find((r) => r.id === "sa")?.contactPhone).toBe("+966561234567");
    expect(memory.rows.receivable.find((r) => r.id === "ae")?.contactPhone).toBe("+971501234567");
    expect(memory.rows.receivable.find((r) => r.id === "uk")?.contactPhone).toBe("+447911123456");
    expect(memory.rows.receivable.find((r) => r.id === "us")?.contactPhone).toBe("+12368812555");
  });

  it("CON-004 invalid phone values rejected by billingPhone and updateBillingContact", async () => {
    seedOpen("bad", { contactPhone: "03001234567" });
    for (const value of ["123", "0212345678", "abc", "0300😀"]) {
      expect(billingPhone(value).ok).toBe(false);
      await expect(updateBillingContact(TENANT_A, "bad", value, false, "tester")).rejects.toThrow();
    }
    expect(memory.rows.receivable[0]?.contactPhone).toBe("03001234567");
  });

  it("CON-005 empty phone without opt-out rejected on save", async () => {
    seedOpen("empty");
    await expect(updateBillingContact(TENANT_A, "empty", "", false, "tester")).rejects.toThrow(/valid mobile number/i);
  });

  it("CON-006 empty phone allowed when opted out", async () => {
    seedOpen("opt");
    await updateBillingContact(TENANT_A, "opt", "", true, "tester");
    expect(memory.rows.receivable[0]).toMatchObject({ contactPhone: "", doNotMessage: true });
    const row = (await listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "opt");
    expect(row?.selectable).toBe(false);
  });

  it("CON-007 valid phone with opt-out blocks selection", async () => {
    seedOpen("dnm");
    await updateBillingContact(TENANT_A, "dnm", "03001234567", true, "tester");
    const row = (await listBillingWorkspace(TENANT_A, {})).rows.find((r) => r.id === "dnm");
    expect(row?.doNotMessage).toBe(true);
    expect(row?.selectable).toBe(false);
  });

  it("CON-008 sendBillingReminder skips opted-out receivable before provider", async () => {
    seedOpen("opt", { doNotMessage: true });
    const result = await sendBillingReminder({
      tenantId: TENANT_A,
      receivableId: "opt",
      templateId: "tpl-friendly",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Admin",
      createdBy: "user",
    });
    expect(result).toMatchObject({ status: "skipped", error: "This party opted out." });
    expect(sends.count).toBe(0);
  });

  it("CON-009 composer send disabled until recipient numbers saved and valid", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/recipient-numbers.tsx",
      "drafts[row.id] === saved[row.id] && billingPhone(saved[row.id]).ok",
    );
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/reminder-composer.tsx",
      "submitDisabled={!contactsReady",
    );
  });

  it("CON-010 updateBillingContact persists phone used on subsequent send", async () => {
    seedOpen("chg", { contactPhone: "03001234567" });
    await updateBillingContact(TENANT_A, "chg", "03009998877", false, "tester");
    const result = await sendBillingReminder({
      tenantId: TENANT_A,
      receivableId: "chg",
      templateId: "tpl-friendly",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Admin",
      createdBy: "user",
    });
    expect(result.status).toBe("sent");
    const msg = memory.rows.whatsAppBillingMessage.find((m) => m.receivableId === "chg");
    expect(msg?.phone).toBe("+923009998877");
  });

  it("CON-011 sendBillingReminder reads current database phone not client draft", async () => {
    seedOpen("stale", { contactPhone: "03001234567" });
    memory.rows.receivable[0]!.contactPhone = "+923001111111";
    const result = await sendBillingReminder({
      tenantId: TENANT_A,
      receivableId: "stale",
      templateId: "tpl-friendly",
      cycleKey: "manual:2026-10-23",
      trigger: "manual",
      triggeredBy: "Admin",
      createdBy: "user",
    });
    expect(result.status).toBe("sent");
    const msg = memory.rows.whatsAppBillingMessage.find((m) => m.receivableId === "stale");
    expect(msg?.phone).toBe("+923001111111");
  });

  it("CON-013 updateBillingContact surfaces write errors and keeps prior phone", async () => {
    seedOpen("fail", { contactPhone: "03001234567" });
    vi.spyOn(db.receivable, "update").mockRejectedValueOnce(new Error("db down"));
    await expect(updateBillingContact(TENANT_A, "fail", "03009998877", false, "tester")).rejects.toThrow(/db down/);
    expect(memory.rows.receivable[0]?.contactPhone).toBe("03001234567");
    expect(memory.rows.auditEvent.some((e) => e.action === "update_phone")).toBe(false);
  });

  it("CON-014 updateBillingContact rejects foreign tenant receivable", async () => {
    seedOpen("foreign", { tenantId: TENANT_B });
    await expect(updateBillingContact(TENANT_A, "foreign", "03007776655", false, "tester")).rejects.toThrow(/not found/i);
    expect(memory.rows.receivable[0]?.contactPhone).toBe("03001234567");
  });

  it("CON-016 invoice details drawer shows safe eligibility copy for missing data", () => {
    expectSourceIncludes(
      "src/components/collections/whatsapp-billing/pending-queue.tsx",
      "No due date",
      "detail.doNotMessage ? \"Opted out\" : detail.phoneOk ? \"Eligible\" : \"Contact needs attention\"",
    );
  });

  it("CON-017 malicious phone input rejected without echoing secrets in errors", async () => {
    seedOpen("inj");
    const payload = "<script>alert(1)</script>\n' OR 1=1 --";
    await expect(updateBillingContact(TENANT_A, "inj", payload, false, "tester")).rejects.toThrow();
    expect(memory.rows.receivable[0]?.contactPhone).toBe("03001234567");
    try {
      await updateBillingContact(TENANT_A, "inj", payload, false, "tester");
    } catch (err) {
      expect(String(err)).not.toContain("OR 1=1");
    }
  });
});
