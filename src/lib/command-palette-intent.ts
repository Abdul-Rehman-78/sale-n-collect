import type { ElementType } from "react";
import { AlertCircle, Clock, History, ShieldCheck } from "lucide-react";
import type { CommandSearchScope } from "@/lib/command-search-types";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { NavEntry, QuickCreateDef } from "@/lib/sidebar-entries";

const PREFIX_TO_SCOPE: Record<string, CommandSearchScope> = {
  "#": "documents",
  "@": "parties",
  "$": "items",
  "!": "collections",
  ">": "actions",
  "?": "ai",
};

export function parseCommandInput(
  raw: string,
  explicitScope: CommandSearchScope,
  allowedScopes?: ReadonlySet<CommandSearchScope>,
): {
  effectiveScope: CommandSearchScope;
  cleanQuery: string;
  prefixTriggered: CommandSearchScope | null;
} {
  const trimmedStart = raw.trimStart();
  if (explicitScope === "all" && trimmedStart.length > 0) {
    const scope = PREFIX_TO_SCOPE[trimmedStart[0]];
    if (scope && (!allowedScopes || allowedScopes.has(scope))) {
      return {
        effectiveScope: scope,
        cleanQuery: trimmedStart.slice(1).trim(),
        prefixTriggered: scope,
      };
    }
  }
  return {
    effectiveScope: explicitScope,
    cleanQuery: raw.trim(),
    prefixTriggered: null,
  };
}

/** High-signal ERP acronyms, UR/EN terms, and workflows mapped to canonical sidebar routes. */
export const ERP_ROUTE_SYNONYMS: Record<string, string[]> = {
  "/": ["home", "overview", "dashboard", "kpi", "sales overview"],
  "/ai": [
    "insights", "analytics", "report", "business report", "charts", "trends", "profit",
    "storage", "activity", "whatsapp delivery", "email history", "bank reconciliation",
    "pulse", "command center", "usage", "overview",
  ],
  "/approvals/fiscalize": ["fbr", "approve", "approval", "pending fbr", "fiscalize", "pral"],
  "/whatsapp/inbox": ["wa", "whatsapp", "chat", "inbox", "handoff", "messages", "copilot"],
  "/email/inbox": ["email", "mail", "inbox", "thread", "imap"],
  "/docs/sale_invoice": ["si", "inv", "invoice", "tax invoice", "bill", "fbr", "sales", "receipt"],
  "/docs/sale_invoice_nontax": ["nontax", "non-tax", "cash sale", "si nontax"],
  "/docs/sale_quotation": ["qt", "quote", "quotation", "estimate", "proposal"],
  "/docs/sale_order": ["so", "sale order", "order"],
  "/docs/delivery_challan": ["dc", "challan", "delivery", "dispatch", "gate"],
  "/docs/sale_return": ["sr", "credit note", "return", "sale return"],
  "/sales/import": ["csv", "excel", "import sales", "bulk invoice"],
  "/docs/purchase_invoice": ["pi", "vendor bill", "supplier bill", "purchase", "khareedari"],
  "/docs/purchase_invoice_nontax": ["nontax purchase", "cash purchase"],
  "/docs/purchase_order": ["po", "purchase order"],
  "/docs/goods_receipt": ["grn", "goods receipt", "received", "receiving"],
  "/docs/purchase_return": ["pr", "debit note", "purchase return"],
  "/docs/import_purchase": ["import", "customs", "gd", "lc"],
  "/purchases/import": ["csv", "pdf", "import purchase", "bill scan"],
  "/collections/receivables": ["collections", "cash", "dues", "pending cash", "overdue", "receivables", "recovery", "ageing", "udhar", "baqaya"],
  "/collections/board": ["kanban", "board", "collection board"],
  "/collections/parents": ["parent", "group", "branch"],
  "/collections/recurring": ["recurring", "recurring invoicing", "monthly billing", "subscription", "due queue"],
  "/collections/whatsapp": ["wa billing", "whatsapp billing", "reminder", "reminders"],
  "/collections/whatsapp?tab=logs": [
    "whatsapp",
    "wa",
    "delivery",
    "delivery history",
    "message delivery",
    "message delivery history",
    "message history",
    "messages",
    "whatsapp logs",
    "wa logs",
    "sent messages",
    "failed messages",
  ],
  "/collections/email": ["email billing", "reminders"],
  "/collections/email?tab=logs": [
    "email",
    "mail",
    "delivery",
    "delivery history",
    "email history",
    "email logs",
    "sent emails",
    "failed emails",
  ],
  "/collections/bank-statements": ["bank", "statement", "reconcile", "reconciliation"],
  "/collections/templates": ["billing template", "whatsapp template", "email template"],
  "/maintain/clients": ["customer", "customers", "client", "clients", "buyer", "buyers", "party", "ntn", "strn", "cnic"],
  "/maintain/vendors": ["supplier", "suppliers", "vendor", "vendors", "party", "ntn"],
  "/maintain/items": ["item", "items", "product", "products", "sku", "catalog", "hs", "hs code", "stock", "rate", "price"],
  "/add-inventory": ["stock", "inventory", "quantity", "warehouse", "location", "opening stock"],
  "/maintain/import": ["import", "csv", "bulk import", "import clients", "import vendors", "import items", "import inventory"],
  "/maintain/print-formats": ["logo", "template", "pdf", "print", "header", "footer", "a4", "print format"],
  "/maintain/users": ["team", "staff", "user", "users", "invite", "members", "roles"],
  "/settings/access": ["permissions", "rights", "rbac", "access control"],
  "/settings/company": ["company", "ntn", "strn", "address", "province", "pos", "financial year", "fy", "bank", "bank details", "account", "iban", "deposit"],
  "/settings/usage": ["usage", "storage", "quota", "plan", "limits"],
  "/settings/usage?tab=activity": [
    "activity",
    "active",
    "active time",
    "active users",
    "active hours",
    "daily active time",
    "daily active hours",
    "team activity",
    "user activity",
    "usage activity",
    "hours",
  ],
  "/settings/ai": ["ai", "llm", "gemini", "openai", "knowledge base", "assistant"],
  "/settings/email": ["smtp", "resend", "email settings"],
  "/settings/approvals": ["approval settings", "fiscalize workflow"],
  "/settings/profile": ["profile", "password", "avatar", "phone", "account", "sign out"],
  "/settings/language": ["urdu", "roman urdu", "english", "rtl", "locale", "language", "zaban"],
  "/superadmin/companies": ["companies", "tenants", "platform", "sandbox", "fbr config"],
  "/superadmin/analytics": ["platform analytics", "usage", "cpu"],
  "/superadmin/approvals": ["platform approvals", "self signup"],
  "/superadmin/plans": ["plans", "modules", "limits"],
  "/superadmin/templates": ["templates", "whatsapp templates", "invoice templates"],
  "/superadmin/settings": ["platform settings", "general"],
  "/superadmin/settings/ai": ["ai providers", "llm keys"],
  "/superadmin/settings/email": ["email settings", "smtp"],
};

const COMMAND_SUB_PAGES: ReadonlyArray<{
  id: string;
  gate: string;
  href: string;
  title: string;
  fallbackParent: string;
  icon: ElementType;
}> = [
  {
    id: "/collections/whatsapp?tab=logs",
    gate: "/collections/whatsapp",
    href: "/collections/whatsapp?tab=logs",
    title: "WhatsApp Delivery History",
    fallbackParent: "WhatsApp Billing",
    icon: History,
  },
  {
    id: "/collections/email?tab=logs",
    gate: "/collections/email",
    href: "/collections/email?tab=logs",
    title: "Email Delivery History",
    fallbackParent: "Email Billing",
    icon: History,
  },
  {
    id: "/settings/usage?tab=activity",
    gate: "/settings/usage",
    href: "/settings/usage?tab=activity",
    title: "Usage Activity",
    fallbackParent: "Usage",
    icon: Clock,
  },
];

/** Deep-link sub-pages (e.g. tabbed views) surfaced in Cmd+K Pages search when their parent route is permitted. */
export function getCommandSubPages(entries: NavEntry[]): NavEntry[] {
  const byHref = new Map(entries.map((entry) => [entry.href, entry]));
  const out: NavEntry[] = [];
  for (const sub of COMMAND_SUB_PAGES) {
    const parentEntry = byHref.get(sub.gate);
    if (!parentEntry) continue;
    out.push({
      id: sub.id,
      title: sub.title,
      href: sub.href,
      icon: sub.icon,
      parent: parentEntry.title || sub.fallbackParent,
      parentId: parentEntry.parentId,
    });
  }
  return out;
}

function fuzzySubsequenceScore(query: string, target: string): number {
  let qi = 0;
  let consecutive = 0;
  let bestRun = 0;
  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) {
      qi += 1;
      consecutive += 1;
      if (consecutive > bestRun) bestRun = consecutive;
    } else {
      consecutive = 0;
    }
  }
  if (qi < query.length) return 0;
  return 18 + bestRun * 4 - Math.min(12, Math.floor((target.length - query.length) / 3));
}

function wordStartMatch(target: string, query: string): boolean {
  const words = target.split(/[\s/\-_]+/);
  return words.some((word) => word.startsWith(query));
}

/** Returns 0 if no match, higher positive number for stronger relevance. */
export function scoreCommandMatch(query: string, title: string, keywords: string[] = []): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;

  const t = title.toLowerCase();
  let best = 0;

  if (t === q) best = Math.max(best, 120);
  else if (t.startsWith(q)) best = Math.max(best, 100);
  else if (wordStartMatch(t, q)) best = Math.max(best, 86);
  else if (t.includes(q)) best = Math.max(best, 72);

  for (const rawKw of keywords) {
    const kw = rawKw.trim().toLowerCase();
    if (!kw) continue;
    if (kw === q) best = Math.max(best, 92);
    else if (kw.startsWith(q)) best = Math.max(best, 78);
    else if (kw.includes(q)) best = Math.max(best, 60);
  }

  // Multi-word AND matching across title + keywords
  const terms = q.split(/\s+/).filter(Boolean);
  if (terms.length > 1) {
    const haystack = `${t} ${keywords.join(" ").toLowerCase()}`;
    if (terms.every((term) => haystack.includes(term))) {
      best = Math.max(best, 68);
    }
  }

  if (best === 0 && q.length >= 3 && !q.includes(" ")) {
    const fuzzyTitle = fuzzySubsequenceScore(q, t);
    if (fuzzyTitle > 0) best = Math.max(best, fuzzyTitle);
  }

  return best;
}

/** Case-insensitive non-overlapping substring ranges for highlighting matched text. */
export function findMatchRanges(text: string, query: string): Array<[number, number]> {
  const q = query.trim().toLowerCase();
  if (!q || !text) return [];
  const lower = text.toLowerCase();
  const terms = [...new Set(q.split(/\s+/).filter((term) => term.length >= 2))];
  const needles = terms.length > 1 ? [q, ...terms] : terms.length ? terms : [q];

  const rawRanges: Array<[number, number]> = [];
  for (const needle of needles) {
    let idx = lower.indexOf(needle);
    while (idx !== -1) {
      rawRanges.push([idx, idx + needle.length]);
      idx = lower.indexOf(needle, idx + needle.length);
    }
  }
  if (!rawRanges.length) return [];

  rawRanges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [rawRanges[0]];
  for (let i = 1; i < rawRanges.length; i++) {
    const [start, end] = rawRanges[i];
    const prev = merged[merged.length - 1];
    if (start <= prev[1]) {
      prev[1] = Math.max(prev[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

export type SmartIntentAction = {
  id: string;
  labelKey: MessageKey;
  subtitleKey: MessageKey;
  href: string;
  icon: ElementType;
  tone: "amber" | "violet" | "indigo";
};

const INTENT_RULES: Array<{
  id: string;
  gate: string;
  href: string;
  labelKey: MessageKey;
  subtitleKey: MessageKey;
  icon: ElementType;
  tone: SmartIntentAction["tone"];
  triggers: string[];
}> = [
  {
    id: "intent-overdue",
    gate: "/collections/receivables",
    href: "/collections/receivables?overdue=1",
    labelKey: "cmdk.actionOverdueCash",
    subtitleKey: "cmdk.actionOverdueCashHint",
    icon: AlertCircle,
    tone: "amber",
    triggers: ["overdue", "late", "expired", "baqaya", "defaulter"],
  },
  {
    id: "intent-awaiting",
    gate: "/collections/receivables",
    href: "/collections/receivables?status=__awaiting_payment__",
    labelKey: "cmdk.actionAwaitingCash",
    subtitleKey: "cmdk.actionAwaitingCashHint",
    icon: Clock,
    tone: "indigo",
    triggers: ["unpaid", "awaiting", "pending cash", "dues", "recovery", "udhar"],
  },
  {
    id: "intent-pending-fbr",
    gate: "/approvals/fiscalize",
    href: "/approvals/fiscalize",
    labelKey: "cmdk.actionPendingFbr",
    subtitleKey: "cmdk.actionPendingFbrHint",
    icon: ShieldCheck,
    tone: "violet",
    triggers: ["pending fbr", "fiscalize", "fbr queue", "unfiscalized", "approve fbr"],
  },
];

export function detectSmartIntents(
  cleanQuery: string,
  availableHrefs: Set<string>,
): SmartIntentAction[] {
  const q = cleanQuery.trim().toLowerCase();
  if (q.length < 2) return [];

  const matches: SmartIntentAction[] = [];
  for (const rule of INTENT_RULES) {
    if (!availableHrefs.has(rule.gate)) continue;
    const hit = rule.triggers.some(
      (trigger) =>
        trigger === q ||
        q.includes(trigger) ||
        (q.length >= 3 &&
          (trigger.startsWith(q) || trigger.split(/\s+/).some((word) => word.startsWith(q)))),
    );
    if (hit) {
      matches.push({
        id: rule.id,
        labelKey: rule.labelKey,
        subtitleKey: rule.subtitleKey,
        href: rule.href,
        icon: rule.icon,
        tone: rule.tone,
      });
    }
  }
  return matches;
}

export type ContextualSuggestion =
  | { kind: "entry"; entry: NavEntry }
  | { kind: "create"; def: QuickCreateDef };

/** Surfaces relevant next destinations for the current screen, strictly within permitted routes. */
export function getContextualSuggestions(
  pathname: string,
  entries: NavEntry[],
  createDefs: QuickCreateDef[],
): ContextualSuggestion[] {
  const entryByHref = new Map(entries.map((entry) => [entry.href, entry]));
  const createByHref = new Map(createDefs.map((def) => [def.href, def]));

  const desiredHrefs: string[] = (() => {
    if (pathname.startsWith("/docs/sale")) {
      return ["/docs/sale_invoice/new", "/docs/delivery_challan/new", "/maintain/clients", "/collections/receivables"];
    }
    if (pathname.startsWith("/docs/purchase") || pathname.startsWith("/docs/goods_receipt") || pathname.startsWith("/docs/import_purchase")) {
      return ["/docs/purchase_invoice/new", "/docs/goods_receipt/new", "/maintain/vendors", "/add-inventory"];
    }
    if (pathname.startsWith("/collections")) {
      return ["/collections/receivables", "/collections/whatsapp", "/collections/bank-statements", "/whatsapp/inbox"];
    }
    if (pathname.startsWith("/whatsapp") || pathname.startsWith("/email")) {
      return ["/collections/receivables", "/docs/sale_invoice/new", "/maintain/clients", "/ai"];
    }
    if (pathname.startsWith("/maintain/items") || pathname.startsWith("/add-inventory")) {
      return ["/add-inventory", "/docs/sale_invoice/new", "/docs/purchase_invoice/new", "/maintain/print-formats"];
    }
    if (pathname.startsWith("/settings") || pathname.startsWith("/maintain/users") || pathname.startsWith("/maintain/print-formats")) {
      return ["/maintain/print-formats", "/settings/company", "/settings/language", "/maintain/users"];
    }
    if (pathname === "/ai" || pathname.startsWith("/ai/")) {
      return ["/settings/usage", "/collections/receivables", "/collections/bank-statements", "/collections/whatsapp"];
    }
    if (pathname.startsWith("/superadmin")) {
      return ["/superadmin/companies", "/superadmin/analytics", "/superadmin/approvals", "/superadmin/plans"];
    }
    return ["/docs/sale_invoice/new", "/collections/receivables", "/whatsapp/inbox", "/ai"];
  })();

  const out: ContextualSuggestion[] = [];
  const seen = new Set<string>();
  for (const href of desiredHrefs) {
    if (out.length >= 4) break;
    if (href === pathname || seen.has(href)) continue;
    const create = createByHref.get(href);
    if (create) {
      out.push({ kind: "create", def: create });
      seen.add(href);
      continue;
    }
    const entry = entryByHref.get(href);
    if (entry) {
      out.push({ kind: "entry", entry });
      seen.add(href);
    }
  }
  return out;
}

const QUESTION_STARTERS =
  /^(who|what|why|how|when|which|where|show|list|compare|summarize|summary|total|top|best|worst|highest|lowest|kitna|kitni|kaun|kis|batao)\b/i;

export function looksLikeAiQuestion(
  raw: string,
  cleanQuery: string,
  scope: CommandSearchScope,
): boolean {
  if (scope === "ai" || raw.trimStart().startsWith("?")) return cleanQuery.length >= 2;
  if (cleanQuery.length < 4) return false;
  if (cleanQuery.endsWith("?")) return true;
  if (QUESTION_STARTERS.test(cleanQuery)) return true;
  return cleanQuery.split(/\s+/).filter(Boolean).length >= 3;
}
