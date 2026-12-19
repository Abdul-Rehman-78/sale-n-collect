import { escapeHtml } from "@/lib/document-email/escape";

/** Content-ID the HTML uses for the inline Lake City logo. The sender attaches the PNG under this id. */
export const LAKE_CITY_BILL_LOGO_CID = "lake-city-bill-logo";

/** Public asset (the same logo the printed bills use). */
export const LAKE_CITY_BILL_LOGO_PUBLIC_PATH =
  "invoice-templates/inv_fbr_utility_bill/assets/logo-lake-city.png";

const LOGO_WIDTH = 132;
const LOGO_HEIGHT = 89;
const GOLD = "#f0b323";

function bodyToHtml(bodyText: string): string {
  return bodyText
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;">${paragraph
          .split("\n")
          .map((line) => escapeHtml(line))
          .join("<br />")}</p>`,
    )
    .join("\n");
}

/**
 * The Lake City bill email: logo on top, the message below. Table layout and inline styles only, so it
 * renders the same in Gmail and Outlook. `logoSrc` is `cid:<LAKE_CITY_BILL_LOGO_CID>` when sending and a
 * data URL for the in-app preview.
 */
export function buildLakeCityBillEmailHtml(input: {
  bodyText: string;
  logoSrc: string;
  preheader?: string;
}): string {
  const preheader = (input.preheader ?? "").trim();
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Lake City</title>
</head>
<body style="margin:0;padding:0;background:#f4f2ec;">
${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f2ec;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e6e1d3;border-radius:12px;">
<tr><td align="center" style="padding:28px 32px 20px;border-bottom:3px solid ${GOLD};border-radius:12px 12px 0 0;">
<img src="${escapeHtml(input.logoSrc)}" width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}" alt="Lake City" style="display:block;border:0;outline:none;width:${LOGO_WIDTH}px;height:${LOGO_HEIGHT}px;" />
</td></tr>
<tr><td style="padding:28px 32px 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#1f2933;">
${bodyToHtml(input.bodyText)}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
