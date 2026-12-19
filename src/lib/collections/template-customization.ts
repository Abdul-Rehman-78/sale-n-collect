/** Shared collection-invoice branding. Stored in AppSetting, not FBR print formats. */

export const COLLECTIONS_TEMPLATE_CUSTOM_KEY = "collections_template_custom_v1";

export const COLLECTION_LOGO_MAX_BYTES = 512_000;

/** Logo, contact numbers, address, and footer — one record for every collection invoice. */
export type CollectionInvoiceBranding = {
  logoDataUrl: string;
  address: string;
  phone: string;
  secondaryPhone: string;
  footerText: string;
};

/** Optional document-title overrides. Structure ids keep INVOICE vs PAYMENT REQUEST and similar. */
export type CollectionTemplateTitles = Record<string, string>;

export type CollectionCustomizationStore = {
  /** False when nothing has been saved yet (preview may fall back to the company profile). */
  saved: boolean;
  /** True when the stored JSON was still keyed by template id and should be rewritten. */
  legacy: boolean;
  branding: CollectionInvoiceBranding;
  titles: CollectionTemplateTitles;
};

const LIMITS = {
  address: 600,
  phone: 80,
  secondaryPhone: 80,
  footerText: 400,
  titleText: 80,
} as const;

const LOGO_PREFIX = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i;

export function emptyCollectionInvoiceBranding(): CollectionInvoiceBranding {
  return {
    logoDataUrl: "",
    address: "",
    phone: "",
    secondaryPhone: "",
    footerText: "",
  };
}

function clip(value: unknown, max: number): string {
  return String(value ?? "").replace(/\u0000/g, "").slice(0, max);
}

export function logoDataUrlByteSize(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return dataUrl.length;
  const b64 = dataUrl.slice(comma + 1).replace(/\s/g, "");
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function logoError(logoDataUrl: string): string | null {
  if (!logoDataUrl) return null;
  if (!LOGO_PREFIX.test(logoDataUrl)) return "Upload a PNG, JPG, WebP, or SVG logo.";
  if (logoDataUrlByteSize(logoDataUrl) > COLLECTION_LOGO_MAX_BYTES) return "Logo must be 500 KB or smaller.";
  return null;
}

export function sanitizeCollectionInvoiceBranding(
  input: Partial<CollectionInvoiceBranding> | null | undefined,
): { ok: true; value: CollectionInvoiceBranding } | { ok: false; message: string } {
  const logoDataUrl = String(input?.logoDataUrl ?? "").trim();
  const invalidLogo = logoError(logoDataUrl);
  if (invalidLogo) return { ok: false, message: invalidLogo };
  return {
    ok: true,
    value: {
      logoDataUrl,
      address: clip(input?.address, LIMITS.address),
      phone: clip(input?.phone, LIMITS.phone),
      secondaryPhone: clip(input?.secondaryPhone, LIMITS.secondaryPhone),
      footerText: clip(input?.footerText, LIMITS.footerText),
    },
  };
}

export function sanitizeCollectionTemplateTitle(value: unknown): string {
  return clip(value, LIMITS.titleText).trim();
}

function brandingFilled(branding: CollectionInvoiceBranding): boolean {
  return [branding.logoDataUrl, branding.address, branding.phone, branding.secondaryPhone, branding.footerText].some(
    (part) => part.trim().length > 0,
  );
}

type LegacyRow = CollectionInvoiceBranding & { titleText: string };

function readLegacyRow(value: unknown): LegacyRow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<LegacyRow>;
  const logoDataUrl = String(row.logoDataUrl ?? "").trim();
  if (logoError(logoDataUrl)) return null;
  return {
    logoDataUrl,
    address: clip(row.address, LIMITS.address),
    phone: clip(row.phone, LIMITS.phone),
    secondaryPhone: "",
    footerText: clip(row.footerText, LIMITS.footerText),
    titleText: sanitizeCollectionTemplateTitle(row.titleText),
  };
}

function titlesFromLegacy(rows: Record<string, LegacyRow>): CollectionTemplateTitles {
  const titles: CollectionTemplateTitles = {};
  for (const [id, row] of Object.entries(rows)) {
    if (row.titleText) titles[id] = row.titleText;
  }
  return titles;
}

/** Prefer Standard Invoice branding, otherwise the first structure that has any shared field. */
export function sharedBrandingFromLegacy(rows: Record<string, LegacyRow>): CollectionInvoiceBranding {
  const standard = rows.standard;
  if (standard && brandingFilled(standard)) {
    const { titleText: _title, ...branding } = standard;
    return branding;
  }
  for (const row of Object.values(rows)) {
    if (!brandingFilled(row)) continue;
    const { titleText: _title, ...branding } = row;
    return branding;
  }
  if (standard) {
    const { titleText: _title, ...branding } = standard;
    return branding;
  }
  return emptyCollectionInvoiceBranding();
}

function readTitles(value: unknown): CollectionTemplateTitles {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const titles: CollectionTemplateTitles = {};
  for (const [id, title] of Object.entries(value)) {
    if (!id || id.length > 80) continue;
    const clean = sanitizeCollectionTemplateTitle(title);
    if (clean) titles[id] = clean;
  }
  return titles;
}

export function serializeCollectionCustomizationStore(input: {
  branding: CollectionInvoiceBranding;
  titles: CollectionTemplateTitles;
}): string {
  return JSON.stringify({ v: 2, branding: input.branding, titles: input.titles });
}

/**
 * Reads either the shared v2 object or the older per-structure map.
 * `legacy` is true only when the JSON still needs to be rewritten as one shared record.
 */
export function readCollectionCustomizationStore(raw: string | null | undefined): CollectionCustomizationStore {
  const empty: CollectionCustomizationStore = {
    saved: false,
    legacy: false,
    branding: emptyCollectionInvoiceBranding(),
    titles: {},
  };
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return empty;

    const record = parsed as Record<string, unknown>;
    if (record.v === 2 && record.branding && typeof record.branding === "object") {
      const branding = sanitizeCollectionInvoiceBranding(record.branding as Partial<CollectionInvoiceBranding>);
      return {
        saved: true,
        legacy: false,
        branding: branding.ok ? branding.value : emptyCollectionInvoiceBranding(),
        titles: readTitles(record.titles),
      };
    }

    const rows: Record<string, LegacyRow> = {};
    for (const [id, value] of Object.entries(record)) {
      if (!id || id.length > 80 || id === "v" || id === "branding" || id === "titles") continue;
      const row = readLegacyRow(value);
      if (row) rows[id] = row;
    }
    if (!Object.keys(rows).length) return empty;
    return {
      saved: true,
      legacy: true,
      branding: sharedBrandingFromLegacy(rows),
      titles: titlesFromLegacy(rows),
    };
  } catch {
    return empty;
  }
}
