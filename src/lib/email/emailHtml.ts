/**
 * Shared HTML building blocks for Amekit Sales and Collect transactional email.
 * Structure follows the PharmAssist email layout; colors come from the ERP tokens in globals.css.
 */

export const EMAIL_COLORS = {
  forest: "#274b3f",
  onForest: "#ffffff",
  lime: "#d9edbf",
  limeStrong: "#8bd450",
  ink: "#131313",
  muted: "#5e5e5a",
  page: "#f1f0ec",
  card: "#ffffff",
  field: "#f1f0ec",
  border: "#e7e5e0",
} as const;

const FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

type ColorLock = { className: string; background?: string; color?: string; border?: string };

const COLOR_LOCKS: ColorLock[] = [
  { className: "erp-page", background: EMAIL_COLORS.page, color: EMAIL_COLORS.ink },
  { className: "erp-card", background: EMAIL_COLORS.card, color: EMAIL_COLORS.ink },
  { className: "erp-forest", background: EMAIL_COLORS.forest, color: EMAIL_COLORS.onForest },
  { className: "erp-lime", background: EMAIL_COLORS.lime, color: EMAIL_COLORS.ink },
  { className: "erp-ink", color: EMAIL_COLORS.ink },
  { className: "erp-muted", color: EMAIL_COLORS.muted },
  { className: "erp-on-forest", color: EMAIL_COLORS.onForest },
  { className: "erp-on-ink", background: EMAIL_COLORS.ink, color: EMAIL_COLORS.card },
  { className: "erp-field", background: EMAIL_COLORS.field, color: EMAIL_COLORS.ink },
  { className: "erp-border", border: EMAIL_COLORS.border },
];

function lockDeclarations(lock: ColorLock): string {
  const parts: string[] = [];
  if (lock.background) parts.push(`background-color:${lock.background} !important`);
  if (lock.color) parts.push(`color:${lock.color} !important`);
  if (lock.border) parts.push(`border-color:${lock.border} !important`);
  return parts.join("; ");
}

/** Keeps the light palette in dark-mode clients (Gmail, Apple Mail, Outlook). */
export function renderColorLockStyle(): string {
  const rules = COLOR_LOCKS.map((lock) => `.${lock.className} { ${lockDeclarations(lock)}; }`).join("\n    ");
  return `<style>
    :root { color-scheme: light only; }
    @media (prefers-color-scheme: dark) {
    ${rules}
    }
  </style>`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function escapeAttribute(value: string): string {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

/** Lime pill on the forest header, e.g. "Team invitation". */
export function renderCategoryPill(label: string): string {
  return `<span class="erp-lime" style="display:inline-block;background-color:${EMAIL_COLORS.lime};border-radius:9999px;padding:4px 12px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;letter-spacing:-0.1px;color:${EMAIL_COLORS.ink};">${escapeHtml(label)}</span>`;
}

/** Ink pill button with a lime arrow circle (PharmAssist primary button). */
export function renderPrimaryPillButton(args: { href: string; label: string }): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;">
    <tr>
      <td class="erp-on-ink" bgcolor="${EMAIL_COLORS.ink}" style="background-color:${EMAIL_COLORS.ink};border-radius:9999px;">
        <a href="${escapeAttribute(args.href)}" style="display:block;text-decoration:none;padding:6px 6px 6px 20px;">
          <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
            <tr>
              <td class="erp-on-ink" valign="middle" style="padding-right:16px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:600;letter-spacing:-0.2px;color:${EMAIL_COLORS.card};white-space:nowrap;">${escapeHtml(args.label)}</td>
              <td class="erp-lime" width="44" height="44" bgcolor="${EMAIL_COLORS.lime}" align="center" valign="middle" style="width:44px;height:44px;background-color:${EMAIL_COLORS.lime};border-radius:22px;font-family:${FONT};font-size:18px;line-height:44px;font-weight:600;color:${EMAIL_COLORS.ink};">&#8594;</td>
            </tr>
          </table>
        </a>
      </td>
    </tr>
  </table>`;
}

/** Six (or any length) code cells in field-colored boxes. */
export function renderOtpDigits(code: string): string {
  const cells = code
    .split("")
    .map(
      (digit) =>
        `<td class="erp-field" width="44" height="52" bgcolor="${EMAIL_COLORS.field}" align="center" valign="middle" style="width:44px;height:52px;background-color:${EMAIL_COLORS.field};border-radius:14px;font-family:${FONT};font-size:26px;line-height:30px;font-weight:700;letter-spacing:-0.8px;color:${EMAIL_COLORS.ink};">${escapeHtml(digit)}</td>`,
    )
    .join(`<td width="8" style="width:8px;font-size:0;line-height:0;">&nbsp;</td>`);

  return `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="border-collapse:separate;margin:0 auto;">
    <tr>${cells}</tr>
  </table>`;
}

export function renderParagraph(html: string): string {
  return `<p class="erp-muted" style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;font-weight:400;color:${EMAIL_COLORS.muted};">${html}</p>`;
}

export function renderMutedNote(html: string): string {
  return `<p class="erp-muted" style="margin:0;font-family:${FONT};font-size:13px;line-height:18px;font-weight:400;color:${EMAIL_COLORS.muted};">${html}</p>`;
}

export function renderSpacer(height: number): string {
  return `<div style="height:${height}px;line-height:${height}px;font-size:0;">&nbsp;</div>`;
}

/** Simple forest button without marketing pill/arrow styling (better for account/invite mail). */
export function renderSimpleActionButton(args: { href: string; label: string }): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;">
    <tr>
      <td class="erp-forest" bgcolor="${EMAIL_COLORS.forest}" style="background-color:${EMAIL_COLORS.forest};border-radius:12px;">
        <a href="${escapeAttribute(args.href)}" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;color:${EMAIL_COLORS.onForest};text-decoration:none;">${escapeHtml(args.label)}</a>
      </td>
    </tr>
  </table>`;
}

/**
 * Plain account/transactional shell — no forest banner or lime category pill (reduces Gmail Promotions routing).
 */
export function renderTransactionalEmailDocument(args: {
  title: string;
  preheader?: string;
  headline: string;
  bodyHtml: string;
  footerHtml: string;
}): string {
  const preheader = args.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(args.preheader)}</div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(args.title)}</title>
  ${renderColorLockStyle()}
</head>
<body class="erp-page" bgcolor="${EMAIL_COLORS.page}" style="margin:0;padding:0;background-color:${EMAIL_COLORS.page};font-family:${FONT};color:${EMAIL_COLORS.ink};">
  ${preheader}
  <table class="erp-page" role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:${EMAIL_COLORS.page};padding:24px 16px 32px 16px;">
    <tr>
      <td align="center">
        <table class="erp-card erp-border" role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;background-color:${EMAIL_COLORS.card};border:1px solid ${EMAIL_COLORS.border};border-radius:16px;overflow:hidden;">
          <tr>
            <td class="erp-card" bgcolor="${EMAIL_COLORS.card}" style="background-color:${EMAIL_COLORS.card};padding:28px 28px 8px 28px;">
              <p class="erp-muted" style="margin:0 0 16px 0;font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:${EMAIL_COLORS.muted};">Amekit Sales and Collect</p>
              <h1 class="erp-ink" style="margin:0 0 20px 0;font-family:${FONT};font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.4px;color:${EMAIL_COLORS.ink};">${escapeHtml(args.headline)}</h1>
              ${args.bodyHtml}
            </td>
          </tr>
          <tr>
            <td class="erp-card" bgcolor="${EMAIL_COLORS.card}" style="background-color:${EMAIL_COLORS.card};padding:16px 28px 28px 28px;">
              ${args.footerHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Outer email document: forest header, white body card, muted footer on a warm grey page. */
export function renderEmailDocument(args: {
  title: string;
  preheader?: string;
  eyebrow: string;
  headline?: string;
  bodyHtml: string;
  footerHtml: string;
}): string {
  const preheader = args.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(args.preheader)}</div>`
    : "";
  const headline = args.headline
    ? `<p class="erp-on-forest" style="margin:10px 0 0 0;font-family:${FONT};font-size:24px;line-height:28px;font-weight:700;letter-spacing:-0.5px;color:${EMAIL_COLORS.onForest};">${escapeHtml(args.headline)}</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(args.title)}</title>
  ${renderColorLockStyle()}
</head>
<body class="erp-page" bgcolor="${EMAIL_COLORS.page}" style="margin:0;padding:0;background-color:${EMAIL_COLORS.page};font-family:${FONT};color:${EMAIL_COLORS.ink};">
  ${preheader}
  <table class="erp-page" role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:${EMAIL_COLORS.page};padding:20px 16px 28px 16px;">
    <tr>
      <td align="center">
        <table class="erp-card erp-border" role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;background-color:${EMAIL_COLORS.card};border:1px solid ${EMAIL_COLORS.border};border-radius:24px;overflow:hidden;">
          <tr>
            <td class="erp-forest" bgcolor="${EMAIL_COLORS.forest}" style="background-color:${EMAIL_COLORS.forest};padding:22px 28px 24px 28px;">
              <p class="erp-on-forest" style="margin:0 0 14px 0;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.24em;color:${EMAIL_COLORS.onForest};">AMEKIT SALES AND COLLECT</p>
              ${renderCategoryPill(args.eyebrow)}
              ${headline}
            </td>
          </tr>
          <tr>
            <td class="erp-card" bgcolor="${EMAIL_COLORS.card}" style="background-color:${EMAIL_COLORS.card};padding:26px 28px 8px 28px;">
              ${args.bodyHtml}
            </td>
          </tr>
          <tr>
            <td class="erp-card" bgcolor="${EMAIL_COLORS.card}" style="background-color:${EMAIL_COLORS.card};padding:20px 28px 32px 28px;">
              ${args.footerHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
