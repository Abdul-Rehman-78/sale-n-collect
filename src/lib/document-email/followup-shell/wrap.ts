import { escapeHtml } from "@/lib/document-email/escape";
import {
  DOCUMENT_EMAIL_BRANDS,
  DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID,
  DOCUMENT_FOLLOWUP_EMAIL_THEME,
  type DocumentEmailBrand,
} from "@/lib/document-email/followup-shell/theme";
import type { DocumentFollowupFooterSnapshot } from "@/lib/document-email/followup-shell/types";

export type WrapFollowupDocumentOptions = {
  middleHtml: string;
  preheader: string;
  footer: DocumentFollowupFooterSnapshot;
  headerLogoSrc: string;
  companyLogoSrc?: string | null;
  brand?: DocumentEmailBrand;
};

function shellTheme(brand: DocumentEmailBrand) {
  return {
    ...DOCUMENT_FOLLOWUP_EMAIL_THEME,
    accent1: brand.accent1,
    accent1Dark: brand.accent1Dark,
  };
}

function footerDetailRow(label: string, value: string, brand: DocumentEmailBrand): string {
  const v = value.trim();
  if (!v) return "";
  const t = shellTheme(brand);
  return `<p style="margin:4px 0 0 0;font-size:12px;line-height:1.45;color:${t.foreground};font-family:${t.fontStack};-webkit-font-smoothing:antialiased;"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(v)}</p>`;
}

function companyFooterHtml(options: {
  footer: DocumentFollowupFooterSnapshot;
  companyLogoSrc?: string | null;
  brand: DocumentEmailBrand;
}): string {
  const t = shellTheme(options.brand);
  const f = options.footer;
  const name = f.name.trim();
  const logoBlock = options.companyLogoSrc
    ? `<img src="${options.companyLogoSrc}" alt="${escapeHtml(name || "Company")}" width="96" style="display:block;border:0;outline:none;text-decoration:none;max-width:96px;width:96px;height:auto;background-color:transparent;margin-bottom:8px;" />`
    : "";

  const rows = [
    name
      ? `<p style="margin:0 0 4px 0;font-size:14px;line-height:1.4;font-weight:600;color:${t.foreground};font-family:${t.fontStack};">${escapeHtml(name)}</p>`
      : "",
    footerDetailRow("NTN", f.ntn, options.brand),
    f.strn?.trim() ? footerDetailRow("STRN", f.strn, options.brand) : "",
    footerDetailRow("Address", f.address, options.brand),
    footerDetailRow("Province", f.province, options.brand),
    footerDetailRow("Phone", f.phone, options.brand),
    f.landline?.trim() ? footerDetailRow("Landline", f.landline, options.brand) : "",
  ]
    .filter(Boolean)
    .join("");

  return `<hr style="border:none;border-top:1px solid ${t.border};margin:8px 0 16px;" />
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
<tr>
<td align="left" style="padding:0;-webkit-font-smoothing:antialiased;">
${logoBlock}
${rows}
</td>
</tr>
</table>`;
}

export function wrapDocumentFollowupEmail(options: WrapFollowupDocumentOptions): string {
  const brand = options.brand ?? DOCUMENT_EMAIL_BRANDS.jadeedx;
  const t = shellTheme(brand);
  const year = new Date().getFullYear();
  const companyName = options.footer.name.trim() || "Company";
  const pre = options.preheader.trim()
    ? `<span style="display:none !important;visibility:hidden;mso-hide:all;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(options.preheader.trim())}</span>`
    : "";
  const footer = companyFooterHtml({
    footer: options.footer,
    companyLogoSrc: options.companyLogoSrc ?? null,
    brand,
  });
  const stripe = brand.accentStripe
    ? `<tr><td bgcolor="${brand.accentStripe}" style="height:3px;line-height:3px;font-size:0;background-color:${brand.accentStripe};">&nbsp;</td></tr>`
    : "";
  const headerPadding = brand.headerLogoPadding ?? "20px 24px 12px 24px";

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(companyName)}</title>
<style type="text/css">
:root { color-scheme: light only; supported-color-schemes: light; }
body, table, td { background-color: ${t.canvas} !important; }
.sf-plat-card, .sf-plat-card td { background-color: ${t.white} !important; }
@media only screen and (max-width: 600px) {
  .sf-plat-outer-pad { padding: 14px 10px !important; }
  .sf-plat-card-pad { padding: 20px 16px !important; }
}
</style>
</head>
<body bgcolor="${t.canvas}" style="margin:0;padding:0;background-color:${t.canvas} !important;-webkit-font-smoothing:antialiased;font-family:${t.fontStack};">
${pre}
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" bgcolor="${t.canvas}" style="background-color:${t.canvas} !important;">
<tr>
<td align="center" class="sf-plat-outer-pad" bgcolor="${t.canvas}" style="padding:24px 16px;background-color:${t.canvas} !important;font-family:${t.fontStack};">
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" class="sf-plat-card" style="max-width:560px;margin:0 auto;background-color:${t.white} !important;border:1px solid ${t.border};border-radius:14px;overflow:hidden;">
<tr>
<td bgcolor="${t.accent1}" style="height:5px;line-height:5px;font-size:0;background-color:${t.accent1};">&nbsp;</td>
</tr>
${stripe}
<tr>
<td bgcolor="${t.white}" style="padding:${headerPadding};background-color:${t.white} !important;border-bottom:1px solid ${t.border};">
<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
<tr>
<td align="center" bgcolor="${t.white}" style="padding:0;line-height:0;font-size:0;background-color:${t.white} !important;">
<img src="${options.headerLogoSrc}" alt="${escapeHtml(brand.headerAlt)}" width="${brand.headerLogoWidth}" style="display:block;border:0;outline:none;text-decoration:none;max-width:${brand.headerLogoWidth}px;width:${brand.headerLogoWidth}px;height:auto;margin:0 auto;background-color:${t.white};vertical-align:bottom;" />
</td>
</tr>
</table>
</td>
</tr>
<tr>
<td dir="auto" class="sf-plat-card-pad sf-plat-body" bgcolor="${t.white}" style="padding:24px 24px 8px 24px;color:${t.foreground};font-size:15px;line-height:1.65;font-family:${t.fontStack};background-color:${t.white} !important;">
${options.middleHtml}
</td>
</tr>
<tr>
<td class="sf-plat-card-pad" bgcolor="${t.white}" style="padding:8px 24px 28px 24px;background-color:${t.white} !important;">
${footer}
</td>
</tr>
</table>
<p style="margin:16px 0 0;font-size:11px;line-height:1.4;color:#a3a3a3;text-align:center;font-family:${t.fontStack};max-width:560px;">© ${year} ${escapeHtml(companyName)}</p>
</td>
</tr>
</table>
</body>
</html>`;
}

/** Reference for tests — company footer uses inline CID, never remote URLs in final mail. */
export const COMPANY_FOOTER_LOGO_CID_REF = `cid:${DOCUMENT_FOLLOWUP_COMPANY_LOGO_CID}`;
