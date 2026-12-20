/** Shared follow-up card tokens. Accent and header logo come from the brand. */

export const DOCUMENT_FOLLOWUP_EMAIL_THEME = {
  accent1: "#FA806B",
  accent1Dark: "#e5654f",
  foreground: "#171717",
  mutedForeground: "#737373",
  border: "#e5e5e5",
  white: "#ffffff",
  canvas: "#f4f4f5",
  fontStack:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
} as const;

export const DOCUMENT_FOLLOWUP_HEADER_LOGO_CID = "jadeedx-services-logo";
export const DOCUMENT_FOLLOWUP_HEADER_LOGO_FILENAME = "jadeedx-services-logo.png";

export const DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID = "company-email-logo";

/** Code-owned document email shells. Footer is company details only — no CTA buttons. */
export const DOCUMENT_EMAIL_BRAND_IDS = ["jadeedx", "isp"] as const;

export type DocumentEmailBrandId = (typeof DOCUMENT_EMAIL_BRAND_IDS)[number];

export type DocumentEmailBrand = {
  id: DocumentEmailBrandId;
  grantId: "document-followup" | "document-followup-isp";
  label: string;
  headerAlt: string;
  headerLogoCid: string;
  headerLogoFilename: string;
  headerLogoWidth: number;
  /** Padding on the white logo band (top right bottom left). */
  headerLogoPadding?: string;
  accent1: string;
  accent1Dark: string;
  /** Thin stripe under the accent bar. ISP uses the grey from isp-logo.png. */
  accentStripe?: string;
};

export const DOCUMENT_EMAIL_BRANDS: Record<DocumentEmailBrandId, DocumentEmailBrand> = {
  jadeedx: {
    id: "jadeedx",
    grantId: "document-followup",
    label: "Amekit Sales and Collect follow-up",
    headerAlt: "Amekit Sales and Collect",
    headerLogoCid: DOCUMENT_FOLLOWUP_HEADER_LOGO_CID,
    headerLogoFilename: DOCUMENT_FOLLOWUP_HEADER_LOGO_FILENAME,
    headerLogoWidth: 180,
    accent1: DOCUMENT_FOLLOWUP_EMAIL_THEME.accent1,
    accent1Dark: DOCUMENT_FOLLOWUP_EMAIL_THEME.accent1Dark,
  },
  isp: {
    id: "isp",
    grantId: "document-followup-isp",
    label: "ISP Engineering",
    headerAlt: "ISP Engineering",
    headerLogoCid: "isp-logo",
    headerLogoFilename: "isp-logo.png",
    headerLogoWidth: 176,
    headerLogoPadding: "8px 20px 6px 20px",
    /** Magenta sampled from isp-logo.png (#901878), darkened for links. */
    accent1: "#901878",
    accent1Dark: "#681156",
    /** Grey wordmark / gear from the same logo. */
    accentStripe: "#909090",
  },
};

export function isDocumentEmailBrandId(value: string): value is DocumentEmailBrandId {
  return (DOCUMENT_EMAIL_BRAND_IDS as readonly string[]).includes(value);
}

export function documentEmailBrand(id?: string | null): DocumentEmailBrand {
  if (id && isDocumentEmailBrandId(id)) return DOCUMENT_EMAIL_BRANDS[id];
  return DOCUMENT_EMAIL_BRANDS.jadeedx;
}

/** Granted email shells in catalog order (Amekit Sales and Collect, then ISP). */
export function grantedEmailBrandIds(grants: readonly string[]): DocumentEmailBrandId[] {
  return DOCUMENT_EMAIL_BRAND_IDS.filter((id) => grants.includes(DOCUMENT_EMAIL_BRANDS[id].grantId));
}
