/**
 * Company options for new receivables: which party types are offered, the default, and saved services.
 * Company, Employee and Individual are built in and keep their special behaviour (filters, tax returns).
 * Any other party type is a custom label that is stored and shown as typed.
 */
export const RECEIVABLE_PARTY_TYPES = ["company", "employee", "individual"] as const;
export type BuiltInPartyType = (typeof RECEIVABLE_PARTY_TYPES)[number];
export type ReceivablePartyType = string;

export const RECEIVABLE_PARTY_TYPE_LABEL: Record<BuiltInPartyType, string> = {
  company: "Company",
  employee: "Employee",
  individual: "Individual",
};

export const MAX_SAVED_SERVICES = 500;
export const MAX_SERVICE_LENGTH = 200;
export const MAX_PARTY_TYPES = 50;
export const MAX_PARTY_TYPE_LENGTH = 40;

export type ReceivableSettings = {
  /** Offered party types, in order. Built-ins use their lower-case value, custom ones their label. */
  partyTypes: ReceivablePartyType[];
  defaultPartyType: ReceivablePartyType;
  services: string[];
};

export function defaultReceivableSettings(): ReceivableSettings {
  return { partyTypes: [...RECEIVABLE_PARTY_TYPES], defaultPartyType: "company", services: [] };
}
export const DEFAULT_RECEIVABLE_SETTINGS: ReceivableSettings = defaultReceivableSettings();

export const isBuiltInPartyType = (value: string): value is BuiltInPartyType =>
  (RECEIVABLE_PARTY_TYPES as readonly string[]).includes(value);

/** What a stored party type is called on screen. */
export function partyTypeLabel(value: string): string {
  return isBuiltInPartyType(value) ? RECEIVABLE_PARTY_TYPE_LABEL[value] : value;
}

/** One typed party type to its stored value: built-ins by name (any case), custom labels trimmed. Empty when unusable. */
export function normalizePartyType(input: unknown): string {
  if (typeof input !== "string") return "";
  const text = input.replace(/\s+/g, " ").trim().slice(0, MAX_PARTY_TYPE_LENGTH);
  const builtIn = RECEIVABLE_PARTY_TYPES.find((type) => type === text.toLowerCase());
  return builtIn ?? text;
}

function cleanList(items: unknown, take: (item: unknown) => string, limit: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of Array.isArray(items) ? items : []) {
    const text = take(item);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

/** Always returns a usable value: at least one party type, a default that is offered, trimmed unique entries. */
export function sanitizeReceivableSettings(input: unknown): ReceivableSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof ReceivableSettings, unknown>>;
  const picked = cleanList(raw.partyTypes, normalizePartyType, MAX_PARTY_TYPES);
  const partyTypes = picked.length ? picked : [...RECEIVABLE_PARTY_TYPES];
  const wanted = normalizePartyType(raw.defaultPartyType);
  const defaultPartyType = partyTypes.find((type) => type.toLowerCase() === wanted.toLowerCase()) ?? partyTypes[0]!;
  const services = cleanList(
    raw.services,
    (item) => (typeof item === "string" ? item.replace(/\s+/g, " ").trim().slice(0, MAX_SERVICE_LENGTH) : ""),
    MAX_SAVED_SERVICES,
  );
  return { partyTypes, defaultPartyType, services };
}

const cleanService = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * Saves a service typed on a receivable so it is offered next time: newest first, no duplicates (any case).
 * Returns the new list, or null when nothing changes (blank, too long, or already the most recent).
 */
export function rememberService(services: string[], description: string): string[] | null {
  const text = cleanService(description);
  if (!text || text.length > MAX_SERVICE_LENGTH) return null;
  if (services[0]?.toLowerCase() === text.toLowerCase()) return null;
  const rest = services.filter((service) => service.toLowerCase() !== text.toLowerCase());
  // A saved entry keeps the casing it was first typed with, so retyping "tax return" does not rename "Tax Return".
  const existing = services.find((service) => service.toLowerCase() === text.toLowerCase());
  return [existing ?? text, ...rest].slice(0, MAX_SAVED_SERVICES);
}

/** Services to offer while typing: starts-with matches first, then contains, hiding an exact match. All (newest first) when empty. */
export function suggestServices(services: string[], query: string, limit = 8): string[] {
  const needle = cleanService(query).toLowerCase();
  if (!needle) return services.slice(0, limit);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const service of services) {
    const lower = service.toLowerCase();
    if (lower === needle) continue;
    if (lower.startsWith(needle)) starts.push(service);
    else if (lower.includes(needle)) contains.push(service);
  }
  return [...starts, ...contains].slice(0, limit);
}

export function parseReceivableSettings(stored: string | null | undefined): ReceivableSettings {
  if (!stored) return defaultReceivableSettings();
  try {
    return sanitizeReceivableSettings(JSON.parse(stored));
  } catch {
    return defaultReceivableSettings();
  }
}
