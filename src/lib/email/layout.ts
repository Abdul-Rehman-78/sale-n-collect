import { JADEEDX_EMAIL_BRAND } from "@/lib/email/brand";
import {
  EMAIL_COLORS,
  escapeHtml,
  renderEmailDocument,
  renderTransactionalEmailDocument,
} from "@/lib/email/emailHtml";

export type EmailLayoutVariant = "simple" | "standard";

export type EmailContent = { subject: string; text: string; html: string };

function footerHtml() {
  const { websiteUrl, websiteLabel, supportEmail, productName } = JADEEDX_EMAIL_BRAND;
  return `
    <p class="erp-muted" style="margin:0;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:${EMAIL_COLORS.muted};">
      ${escapeHtml(productName)} &middot; <a href="${websiteUrl}" class="erp-muted" style="color:${EMAIL_COLORS.muted};text-decoration:none;">${escapeHtml(websiteLabel)}</a><br />
      Questions? <a href="mailto:${supportEmail}" class="erp-muted" style="color:${EMAIL_COLORS.muted};text-decoration:none;">${supportEmail}</a>
      <br />&copy; ${new Date().getFullYear()} ${escapeHtml(productName)}
    </p>`;
}

/**
 * Wraps inner body HTML in the shared Amekit Sales and Collect email shell.
 * `eyebrow` is the lime category pill, `headline` the large title on the forest header.
 */
export function wrapEmailHtml(input: {
  variant: EmailLayoutVariant;
  title?: string;
  eyebrow?: string;
  headline?: string;
  preheader?: string;
  bodyHtml: string;
}) {
  return renderEmailDocument({
    title: input.title ?? input.headline ?? JADEEDX_EMAIL_BRAND.productName,
    preheader: input.preheader,
    eyebrow: input.eyebrow ?? "Amekit Sales and Collect",
    headline: input.headline,
    bodyHtml: input.bodyHtml,
    footerHtml: footerHtml(),
  });
}

/** Account-style mail (invites, security) — avoids promotional header patterns. */
export function wrapTransactionalEmailHtml(input: {
  title?: string;
  headline: string;
  preheader?: string;
  bodyHtml: string;
}) {
  return renderTransactionalEmailDocument({
    title: input.title ?? input.headline,
    preheader: input.preheader,
    headline: input.headline,
    bodyHtml: input.bodyHtml,
    footerHtml: footerHtml(),
  });
}

export function plainFooterLines() {
  const { websiteLabel, supportEmail, productName } = JADEEDX_EMAIL_BRAND;
  return `\n\n—\n${productName}\n${websiteLabel}\n${supportEmail}\n`;
}
