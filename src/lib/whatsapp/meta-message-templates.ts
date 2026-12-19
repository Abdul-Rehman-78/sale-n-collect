import "server-only";

import { getAccountSetting, setAccountSetting } from "@/lib/app-settings";
import type { MetaTemplateApproval, WhatsAppButtonPreview } from "@/lib/superadmin/template-catalog-list";
import { runUnscoped } from "@/lib/tenant-scope";
import { WHATSAPP_TEMPLATE_LANGUAGE } from "@/lib/whatsapp/templates";

export const WHATSAPP_BUSINESS_ACCOUNT_SETTING_KEY = "whatsapp_business_account_id";

const GRAPH_API_BASE = "https://graph.facebook.com/v21.0";
const CACHE_TTL_MS = 10 * 60 * 1000;

type MetaComponent = {
  type?: string;
  text?: string;
  buttons?: Array<{
    type?: string;
    text?: string;
    otp_type?: string;
    url?: string;
  }>;
};

export type MetaMessageTemplateDefinition = {
  name: string;
  language: string;
  status?: string;
  bodyText: string;
  buttons: WhatsAppButtonPreview[];
};

type CacheEntry = { fetchedAt: number; templates: Map<string, MetaMessageTemplateDefinition> };

let cache: CacheEntry | null = null;
const wabaBodyCache = new Map<string, { fetchedAt: number; definition: MetaMessageTemplateDefinition | null }>();

function normalizeLanguage(language: string): string {
  return language.toLowerCase().replace("_", "-");
}

function languageMatches(templateLang: string, preferred: string): boolean {
  const a = normalizeLanguage(templateLang);
  const b = normalizeLanguage(preferred);
  return a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`);
}

function parseDefinition(row: {
  name: string;
  language: string;
  status?: string;
  components?: MetaComponent[];
}): MetaMessageTemplateDefinition {
  const components = row.components ?? [];
  const body = components.find((c) => c.type === "BODY")?.text ?? "";
  const footer = components.find((c) => c.type === "FOOTER")?.text ?? "";
  const bodyText = footer ? `${body}\n\n${footer}`.trim() : body.trim();

  const buttons: WhatsAppButtonPreview[] = [];
  const buttonBlock = components.find((c) => c.type === "BUTTONS");
  for (const button of buttonBlock?.buttons ?? []) {
    const type = (button.type ?? "").toUpperCase();
    if (type === "OTP" && (button.otp_type ?? "").toUpperCase() === "COPY_CODE") {
      buttons.push({ kind: "copy_code", label: button.text?.trim() || "Copy code", value: "" });
      continue;
    }
    if (type === "URL") {
      buttons.push({ kind: "url", label: button.text?.trim() || "Open link", value: "" });
    }
  }

  return {
    name: row.name,
    language: row.language,
    status: row.status,
    bodyText,
    buttons,
  };
}

export async function resolveWhatsAppBusinessAccountId(): Promise<string | null> {
  const fromEnv = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim();
  if (fromEnv) return fromEnv;
  try {
    const stored = await runUnscoped(() => getAccountSetting(WHATSAPP_BUSINESS_ACCOUNT_SETTING_KEY));
    return stored?.trim() || null;
  } catch {
    return null;
  }
}

/** Persists the WABA id for Meta template sync (superadmin). Env var takes precedence when set. */
export async function saveWhatsAppBusinessAccountId(wabaId: string): Promise<void> {
  const trimmed = wabaId.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error("WhatsApp Business Account ID must be numeric.");
  }
  await runUnscoped(() => setAccountSetting(WHATSAPP_BUSINESS_ACCOUNT_SETTING_KEY, trimmed));
  clearMetaMessageTemplateCache();
}

async function fetchAllMetaTemplates(knownWabaId?: string | null): Promise<Map<string, MetaMessageTemplateDefinition>> {
  const wabaId = knownWabaId === undefined ? await resolveWhatsAppBusinessAccountId() : knownWabaId;
  if (!wabaId) {
    return new Map();
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (!accessToken) {
    return new Map();
  }

  const now = Date.now();
  if (cache && now - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.templates;
  }

  const url = `${GRAPH_API_BASE}/${wabaId}/message_templates?limit=250`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    next: { revalidate: 0 },
  });

  let body: { data?: Array<{ name: string; language: string; status?: string; components?: MetaComponent[] }> } =
    {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    body = {};
  }

  if (!response.ok || !Array.isArray(body.data)) {
    console.warn(
      JSON.stringify({
        event: "whatsapp_meta_templates_fetch_failed",
        status: response.status,
      }),
    );
    return cache?.templates ?? new Map();
  }

  const templates = new Map<string, MetaMessageTemplateDefinition>();
  for (const row of body.data) {
    if (!row?.name || !row.language) continue;
    const key = `${row.name}:${normalizeLanguage(row.language)}`;
    templates.set(key, parseDefinition(row));
  }

  cache = { fetchedAt: now, templates };
  return templates;
}

function approvalStateFromMetaStatus(rawStatus: string | undefined, found: boolean, wabaConfigured: boolean): MetaTemplateApproval {
  if (!wabaConfigured) {
    return { state: "unconfigured" };
  }
  if (!found) {
    return { state: "not_found" };
  }
  const status = (rawStatus ?? "").toUpperCase();
  if (status === "APPROVED") {
    return { state: "approved", rawStatus };
  }
  if (status === "REJECTED" || status === "FAILED") {
    return { state: "rejected", rawStatus };
  }
  if (status.includes("PENDING") || status === "IN_APPEAL") {
    return { state: "pending", rawStatus };
  }
  if (status === "PAUSED" || status === "DISABLED") {
    return { state: "rejected", rawStatus };
  }
  return { state: "pending", rawStatus };
}

/** Meta review state for a template name (does not load body text). */
export async function getMetaTemplateApproval(
  templateName: string,
  language = WHATSAPP_TEMPLATE_LANGUAGE,
): Promise<MetaTemplateApproval> {
  const wabaConfigured = Boolean(await resolveWhatsAppBusinessAccountId());
  const def = await getMetaMessageTemplateDefinition(templateName, language);
  return {
    ...approvalStateFromMetaStatus(def?.status, Boolean(def), wabaConfigured),
    language: def?.language,
  };
}

/** Resolve all catalog approvals from one account lookup and one Meta response. */
export async function getMetaTemplateApprovals(names: string[]): Promise<Record<string, MetaTemplateApproval>> {
  const wabaId = await resolveWhatsAppBusinessAccountId();
  const templates = await fetchAllMetaTemplates(wabaId);
  const out: Record<string, MetaTemplateApproval> = {};
  for (const name of new Set(names)) {
    const candidates = [...templates.values()].filter((item) => item.name === name);
    const def = candidates.find((item) => languageMatches(item.language, WHATSAPP_TEMPLATE_LANGUAGE)) ?? candidates[0];
    out[name] = { ...approvalStateFromMetaStatus(def?.status, Boolean(def), Boolean(wabaId)), language: def?.language };
  }
  return out;
}

/** Loads the approved Meta template body and buttons for preview (cached). */
export async function getMetaMessageTemplateDefinition(
  templateName: string,
  language = WHATSAPP_TEMPLATE_LANGUAGE,
): Promise<MetaMessageTemplateDefinition | null> {
  const templates = await fetchAllMetaTemplates();
  if (templates.size === 0) return null;

  const preferred = normalizeLanguage(language);
  let match: MetaMessageTemplateDefinition | null = null;
  for (const def of templates.values()) {
    if (def.name !== templateName) continue;
    if (languageMatches(def.language, preferred)) {
      match = def;
      break;
    }
    if (!match) match = def;
  }
  return match;
}

/** Clears the in-memory Meta template cache (superadmin refresh). */
export function clearMetaMessageTemplateCache(): void {
  cache = null;
  wabaBodyCache.clear();
}

async function fetchWabaTemplate(args: {
  templateName: string;
  wabaId: string;
  accessToken: string;
  language?: string;
  fetchImpl?: typeof fetch;
}): Promise<MetaMessageTemplateDefinition | null> {
  const wabaId = args.wabaId.trim();
  const accessToken = args.accessToken.trim();
  if (!wabaId || !accessToken) return null;
  const language = args.language ?? WHATSAPP_TEMPLATE_LANGUAGE;
  const fetchImpl = args.fetchImpl ?? fetch;
  const url = `${GRAPH_API_BASE}/${wabaId}/message_templates?limit=50&name=${encodeURIComponent(args.templateName)}`;
  const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!response.ok) return null;
  const body = (await response.json()) as {
    data?: Array<{ name: string; language: string; status?: string; components?: MetaComponent[] }>;
  };
  const rows = body.data ?? [];
  const preferred = normalizeLanguage(language);
  const match =
    rows.find((row) => row.name === args.templateName && languageMatches(row.language, preferred)) ??
    rows.find((row) => row.name === args.templateName);
  return match ? parseDefinition(match) : null;
}

/** Approval lookup for one company's WABA. Reuses the 10-minute WABA cache unless a custom fetch is injected. */
export async function getMetaTemplateApprovalForWaba(args: {
  templateName: string;
  wabaId: string;
  accessToken: string;
  language?: string;
  fetchImpl?: typeof fetch;
}): Promise<MetaTemplateApproval> {
  if (!args.wabaId.trim() || !args.accessToken.trim()) return { state: "unconfigured" };
  try {
    const match = await getMetaMessageTemplateDefinitionForWaba(args);
    return {
      ...approvalStateFromMetaStatus(match?.status, Boolean(match), true),
      language: match?.language,
    };
  } catch {
    return { state: "not_found" };
  }
}

/** Single cached lookup returning both Meta approval status and template definition for a WABA. */
export async function getMetaTemplateForWaba(args: {
  templateName: string;
  wabaId: string;
  accessToken: string;
  language?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ approval: MetaTemplateApproval; definition: MetaMessageTemplateDefinition | null }> {
  if (!args.wabaId.trim() || !args.accessToken.trim()) {
    return { approval: { state: "unconfigured" }, definition: null };
  }
  try {
    const definition = await getMetaMessageTemplateDefinitionForWaba(args);
    return {
      approval: {
        ...approvalStateFromMetaStatus(definition?.status, Boolean(definition), true),
        language: definition?.language,
      },
      definition,
    };
  } catch {
    return { approval: { state: "not_found" }, definition: null };
  }
}

/** Approved body text for one company's WABA. Cached for 10 minutes unless a custom fetch is injected. */
export async function getMetaMessageTemplateDefinitionForWaba(args: {
  templateName: string;
  wabaId: string;
  accessToken: string;
  language?: string;
  fetchImpl?: typeof fetch;
}): Promise<MetaMessageTemplateDefinition | null> {
  const key = `${args.wabaId.trim()}:${args.templateName}:${normalizeLanguage(args.language ?? WHATSAPP_TEMPLATE_LANGUAGE)}`;
  const hit = args.fetchImpl ? null : wabaBodyCache.get(key);
  if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) return hit.definition;
  try {
    const definition = await fetchWabaTemplate(args);
    if (!args.fetchImpl) wabaBodyCache.set(key, { fetchedAt: Date.now(), definition });
    return definition;
  } catch {
    return hit?.definition ?? null;
  }
}
