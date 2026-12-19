import { Receipt, FileInput, Users, Wallet, MessageCircle, BarChart3 } from "lucide-react";
import { describe, expect, it } from "vitest";
import {
  detectSmartIntents,
  ERP_ROUTE_SYNONYMS,
  findMatchRanges,
  getCommandSubPages,
  getContextualSuggestions,
  looksLikeAiQuestion,
  parseCommandInput,
  scoreCommandMatch,
} from "@/lib/command-palette-intent";
import type { NavEntry, QuickCreateDef } from "@/lib/sidebar-entries";

const SAMPLE_ENTRIES: NavEntry[] = [
  { id: "si", title: "Sale Invoice", href: "/docs/sale_invoice", icon: Receipt, parent: "Sales", parentId: "sales" },
  { id: "pi", title: "Purchase Invoice", href: "/docs/purchase_invoice", icon: FileInput, parent: "Purchases", parentId: "purchases" },
  { id: "clients", title: "Clients", href: "/maintain/clients", icon: Users, parent: "Maintain", parentId: "maintain" },
  { id: "rec", title: "Pending Cash List", href: "/collections/receivables", icon: Wallet, parent: "Collections", parentId: "collections" },
  { id: "wa", title: "WhatsApp Inbox", href: "/whatsapp/inbox", icon: MessageCircle, parent: "Inbox", parentId: "inbox" },
  { id: "ai", title: "Insights", href: "/ai", icon: BarChart3, parent: "", parentId: "" },
];

const SAMPLE_CREATE: QuickCreateDef[] = [
  { id: "sale_invoice", gate: "/docs/sale_invoice", href: "/docs/sale_invoice/new", icon: Receipt, labelKey: "sidebar.newSaleInvoice", primary: true },
  { id: "purchase_invoice", gate: "/docs/purchase_invoice", href: "/docs/purchase_invoice/new", icon: FileInput, labelKey: "sidebar.newPurchaseInvoice", primary: true },
];

describe("command-palette-intent", () => {
  it("extracts prefix scopes only when explicitScope is all", () => {
    expect(parseCommandInput("#SI-0024", "all")).toEqual({
      effectiveScope: "documents",
      cleanQuery: "SI-0024",
      prefixTriggered: "documents",
    });
    expect(parseCommandInput("@acme", "all")).toEqual({
      effectiveScope: "parties",
      cleanQuery: "acme",
      prefixTriggered: "parties",
    });
    expect(parseCommandInput("$8504", "all")).toEqual({
      effectiveScope: "items",
      cleanQuery: "8504",
      prefixTriggered: "items",
    });
    expect(parseCommandInput("!overdue", "all")).toEqual({
      effectiveScope: "collections",
      cleanQuery: "overdue",
      prefixTriggered: "collections",
    });
    expect(parseCommandInput(">dark", "all")).toEqual({
      effectiveScope: "actions",
      cleanQuery: "dark",
      prefixTriggered: "actions",
    });
    expect(parseCommandInput("?top buyer", "all")).toEqual({
      effectiveScope: "ai",
      cleanQuery: "top buyer",
      prefixTriggered: "ai",
    });
    expect(parseCommandInput("#SI-0024", "parties")).toEqual({
      effectiveScope: "parties",
      cleanQuery: "#SI-0024",
      prefixTriggered: null,
    });

    const platformScopes = new Set(["actions"] as const);
    expect(parseCommandInput("#SI-0024", "all", platformScopes)).toEqual({
      effectiveScope: "all",
      cleanQuery: "#SI-0024",
      prefixTriggered: null,
    });
    expect(parseCommandInput(">dark", "all", platformScopes)).toEqual({
      effectiveScope: "actions",
      cleanQuery: "dark",
      prefixTriggered: "actions",
    });
  });

  it("ranks exact, prefix, acronym synonyms, and fuzzy subsequence matches", () => {
    const exact = scoreCommandMatch("Sale Invoice", "Sale Invoice", ERP_ROUTE_SYNONYMS["/docs/sale_invoice"]);
    const prefix = scoreCommandMatch("Sale", "Sale Invoice", ERP_ROUTE_SYNONYMS["/docs/sale_invoice"]);
    const acronym = scoreCommandMatch("si", "Sale Invoice", ERP_ROUTE_SYNONYMS["/docs/sale_invoice"]);
    const fuzzy = scoreCommandMatch("slinv", "Sale Invoice");
    const shortNonKeyword = scoreCommandMatch("ae", "Sale Invoice");
    const miss = scoreCommandMatch("zzzz", "Sale Invoice", ERP_ROUTE_SYNONYMS["/docs/sale_invoice"]);

    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(acronym);
    expect(acronym).toBeGreaterThan(fuzzy);
    expect(fuzzy).toBeGreaterThan(0);
    expect(shortNonKeyword).toBe(0);
    expect(miss).toBe(0);
  });

  it("computes merged highlight ranges safely", () => {
    expect(findMatchRanges("Acme Trading Co.", "acme trading")).toEqual([[0, 12]]);
    expect(findMatchRanges("Sale Invoice", "inv")).toEqual([[5, 8]]);
    expect(findMatchRanges("Sale Invoice", "xyz")).toEqual([]);
  });

  it("gates smart intents by permitted routes and avoids 2-char false triggers", () => {
    const withReceivables = new Set(["/collections/receivables", "/approvals/fiscalize"]);
    const withoutReceivables = new Set(["/docs/sale_invoice"]);

    expect(detectSmartIntents("overdue", withReceivables).map((i) => i.href)).toContain(
      "/collections/receivables?overdue=1",
    );
    expect(detectSmartIntents("unpaid", withReceivables).map((i) => i.href)).toContain(
      "/collections/receivables?status=__awaiting_payment__",
    );
    expect(detectSmartIntents("show overdue", withReceivables).map((i) => i.href)).toContain(
      "/collections/receivables?overdue=1",
    );
    expect(detectSmartIntents("fbr", withReceivables).map((i) => i.href)).toContain(
      "/approvals/fiscalize",
    );
    expect(detectSmartIntents("pi", withReceivables)).toEqual([]);
    expect(detectSmartIntents("pr", withReceivables)).toEqual([]);
    expect(detectSmartIntents("ai", withReceivables)).toEqual([]);
    expect(detectSmartIntents("ca", withReceivables)).toEqual([]);
    expect(detectSmartIntents("ar", withReceivables)).toEqual([]);
    expect(detectSmartIntents("overdue", withoutReceivables)).toEqual([]);
  });

  it("builds contextual suggestions excluding the current page and respecting permissions", () => {
    const suggestions = getContextualSuggestions("/docs/sale_invoice", SAMPLE_ENTRIES, SAMPLE_CREATE);
    expect(suggestions.length).toBeGreaterThan(0);
    const hrefs = suggestions.map((s) => (s.kind === "entry" ? s.entry.href : s.def.href));
    expect(hrefs).not.toContain("/docs/sale_invoice");
    expect(hrefs).toContain("/docs/sale_invoice/new");
    expect(hrefs).toContain("/maintain/clients");
  });

  it("identifies AI questions without over-triggering on short keywords", () => {
    expect(looksLikeAiQuestion("?sales this month", "sales this month", "ai")).toBe(true);
    expect(looksLikeAiQuestion("who owes the most?", "who owes the most?", "all")).toBe(true);
    expect(looksLikeAiQuestion("total sales in october", "total sales in october", "all")).toBe(true);
    expect(looksLikeAiQuestion("acme", "acme", "all")).toBe(false);
    expect(looksLikeAiQuestion("SI-0042", "SI-0042", "all")).toBe(false);
  });

  it("includes telemetry synonyms for /ai and /ai contextual suggestions", () => {
    expect(ERP_ROUTE_SYNONYMS["/ai"]).toContain("bank reconciliation");
    expect(ERP_ROUTE_SYNONYMS["/ai"]).toContain("whatsapp delivery");
    expect(ERP_ROUTE_SYNONYMS["/ai"]).toContain("email history");
    expect(ERP_ROUTE_SYNONYMS["/ai"]).toContain("storage");

    const entries = [
      ...SAMPLE_ENTRIES,
      { id: "col", title: "Pending Cash List", href: "/collections/receivables", icon: Wallet, parent: "Collections", parentId: "collections" },
      { id: "bank", title: "Bank Statements", href: "/collections/bank-statements", icon: Wallet, parent: "Collections", parentId: "collections" },
      { id: "usage", title: "Usage & Storage", href: "/settings/usage", icon: BarChart3, parent: "Settings", parentId: "settings" },
    ];
    const aiSuggestions = getContextualSuggestions("/ai", entries, SAMPLE_CREATE);
    const aiHrefs = aiSuggestions.map((s) => (s.kind === "entry" ? s.entry.href : s.def.href));
    expect(aiHrefs).toContain("/collections/receivables");
    expect(aiHrefs).toContain("/collections/bank-statements");
    expect(aiHrefs).toContain("/settings/usage");
  });

  it("surfaces WhatsApp and Email Delivery History sub-pages when their parent billing routes are permitted", () => {
    expect(getCommandSubPages(SAMPLE_ENTRIES)).toEqual([]);

    const withBilling: NavEntry[] = [
      ...SAMPLE_ENTRIES,
      { id: "wa-billing", title: "WhatsApp Billing", href: "/collections/whatsapp", icon: MessageCircle, parent: "Collections", parentId: "collections" },
      { id: "email-billing", title: "Email Billing", href: "/collections/email", icon: Wallet, parent: "Collections", parentId: "collections" },
      { id: "usage", title: "Usage", href: "/settings/usage", icon: BarChart3, parent: "Settings", parentId: "settings" },
    ];
    const subPages = getCommandSubPages(withBilling);
    const waHistory = subPages.find((entry) => entry.href === "/collections/whatsapp?tab=logs");
    const emailHistory = subPages.find((entry) => entry.href === "/collections/email?tab=logs");
    const usageActivity = subPages.find((entry) => entry.href === "/settings/usage?tab=activity");

    expect(waHistory).toBeDefined();
    expect(waHistory?.title).toBe("WhatsApp Delivery History");
    expect(waHistory?.parent).toBe("WhatsApp Billing");
    expect(emailHistory).toBeDefined();
    expect(usageActivity).toBeDefined();
    expect(usageActivity?.title).toBe("Usage Activity");
    expect(usageActivity?.parent).toBe("Usage");

    const waSynonyms = ERP_ROUTE_SYNONYMS["/collections/whatsapp?tab=logs"] ?? [];
    expect(scoreCommandMatch("deli", waHistory!.title, [waHistory!.parent, waHistory!.href, ...waSynonyms])).toBeGreaterThan(0);
    expect(scoreCommandMatch("delivery history", waHistory!.title, [waHistory!.parent, waHistory!.href, ...waSynonyms])).toBeGreaterThan(0);
    expect(scoreCommandMatch("whatsapp message delivery history", waHistory!.title, [waHistory!.parent, waHistory!.href, ...waSynonyms])).toBeGreaterThan(0);

    const activitySynonyms = ERP_ROUTE_SYNONYMS["/settings/usage?tab=activity"] ?? [];
    expect(scoreCommandMatch("active", usageActivity!.title, [usageActivity!.parent, usageActivity!.href, ...activitySynonyms])).toBeGreaterThan(0);
    expect(scoreCommandMatch("activity", usageActivity!.title, [usageActivity!.parent, usageActivity!.href, ...activitySynonyms])).toBeGreaterThan(0);
    expect(scoreCommandMatch("daily active time", usageActivity!.title, [usageActivity!.parent, usageActivity!.href, ...activitySynonyms])).toBeGreaterThan(0);
  });
});
