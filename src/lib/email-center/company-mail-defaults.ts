/**
 * Pure helpers for company-wide mail defaults. No I/O, so the gateway and every send flow share
 * one set of rules: default CC and BCC are added once, never duplicate a recipient, and never
 * reach a party who is already a recipient; the signature is appended as plain text or HTML.
 */

export type CompanyMailDefaultsLike = {
  defaultCc: readonly string[];
  defaultBcc: readonly string[];
  signature: string;
};

/** Joins address lists, dropping blanks and case-insensitive duplicates. Keeps the first spelling. */
export function mergeAddressLists(...lists: readonly (readonly string[])[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list) {
      const address = raw.trim();
      const key = address.toLowerCase();
      if (!address || seen.has(key)) continue;
      seen.add(key);
      out.push(address);
    }
  }
  return out;
}

export type RecipientSet = { to: string[]; cc: string[]; bcc: string[] };

/**
 * Adds the company default CC and BCC to a send. Typed recipients keep their place. A default
 * address is skipped when it is already a To, CC or BCC recipient. Returns the addresses that
 * came from the defaults so the gateway can drop suppressed ones without blocking the send.
 */
export function withCompanyRecipientDefaults(
  recipients: RecipientSet,
  defaults: Pick<CompanyMailDefaultsLike, "defaultCc" | "defaultBcc"> | null | undefined,
): { recipients: RecipientSet; added: string[] } {
  if (!defaults) return { recipients: { to: [...recipients.to], cc: [...recipients.cc], bcc: [...recipients.bcc] }, added: [] };
  const lower = (list: readonly string[]) => new Set(list.map((a) => a.trim().toLowerCase()));
  const typed = [...recipients.to, ...recipients.cc, ...recipients.bcc];
  const typedKeys = lower(typed);
  const cc = mergeAddressLists(recipients.cc, defaults.defaultCc).filter((a) => !lower(recipients.to).has(a.toLowerCase()));
  const bcc = mergeAddressLists(recipients.bcc, defaults.defaultBcc)
    .filter((a) => !lower(recipients.to).has(a.toLowerCase()) && !lower(cc).has(a.toLowerCase()));
  const added = [...cc, ...bcc].filter((a) => !typedKeys.has(a.toLowerCase()));
  return { recipients: { to: [...recipients.to], cc, bcc }, added };
}

/** Appends the company signature to a plain-text body. */
export function withSignatureText(text: string, signature: string | null | undefined): string {
  const sig = (signature ?? "").trim();
  return sig ? `${text.trimEnd()}\n\n${sig}` : text;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Appends the company signature to an HTML body, one paragraph per line. */
export function withSignatureHtml(html: string, signature: string | null | undefined): string {
  const sig = (signature ?? "").trim();
  if (!sig) return html;
  const lines = sig.split("\n").map((line) => `<p style="margin:0 0 4px">${escapeHtml(line)}</p>`).join("");
  return `${html}<div style="margin-top:16px">${lines}</div>`;
}
