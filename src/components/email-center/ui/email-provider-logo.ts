/**
 * Provider logo resolution for email tiles. PURE.
 *
 * Logos are the same public SVGs salesflow uses, copied to public/email-providers/.
 * Mailboxes that are not a known vendor fall back to a monogram.
 */

export type EmailProviderKey =
  | "resend"
  | "gmail"
  | "smtp"
  | "outlook"
  | "hostinger"
  | "godaddy"
  | "imap"
  | "custom"
  | "platform";

export type ProviderLogo =
  | { kind: "logo"; src: string; alt: string; framed: boolean }
  | { kind: "icon"; surface: string }
  | { kind: "monogram"; text: string; surface: string };

const LOGO_BY_VENDOR: Partial<Record<EmailProviderKey, { src: string; alt: string; framed: boolean }>> = {
  resend: { src: "/email-providers/resend.svg", alt: "Resend", framed: true },
  gmail: { src: "/email-providers/gmail.svg", alt: "Gmail", framed: false },
  outlook: { src: "/email-providers/outlook.svg", alt: "Outlook", framed: false },
  hostinger: { src: "/email-providers/hostinger.svg", alt: "Hostinger", framed: false },
  godaddy: { src: "/email-providers/godaddy.svg", alt: "GoDaddy", framed: false },
  platform: { src: "/branding/jadeedx-erp-logo.svg", alt: "Amekit Sales and Collect", framed: false },
};

const MONOGRAM: Record<EmailProviderKey, { text: string; surface: string }> = {
  resend: { text: "R", surface: "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]" },
  gmail: { text: "G", surface: "bg-[var(--color-lime)] text-[var(--color-ink-solid)]" },
  smtp: { text: "S", surface: "bg-[var(--color-field)] text-foreground" },
  outlook: { text: "O", surface: "bg-[var(--color-blue)] text-[var(--color-ink-solid)]" },
  hostinger: { text: "H", surface: "bg-[var(--color-field)] text-foreground" },
  godaddy: { text: "G", surface: "bg-[var(--color-field)] text-foreground" },
  imap: { text: "I", surface: "bg-[var(--color-violet-soft)] text-[var(--color-ink-solid)]" },
  custom: { text: "@", surface: "bg-[var(--color-field)] text-foreground" },
  platform: { text: "JX", surface: "bg-[var(--color-forest)] text-[var(--color-on-ink)]" },
};

/** Maps a mailbox host to a known vendor, or null. Matches on the host name only. */
export function vendorForMailboxHost(host: string | null | undefined): EmailProviderKey | null {
  const value = (host ?? "").trim().toLowerCase();
  if (!value) return null;
  if (value.includes("hostinger")) return "hostinger";
  if (value.includes("godaddy") || value.includes("secureserver")) return "godaddy";
  if (value.includes("gmail") || value.includes("googlemail") || value.includes("google.com")) return "gmail";
  if (value.includes("outlook") || value.includes("office365") || value.includes("office.com") || value.includes("microsoft")) return "outlook";
  return null;
}

/** Logo or monogram for a tile. Generic SMTP, IMAP and custom tiles use the host when one is given. */
export function providerLogoFor(provider: EmailProviderKey, host?: string | null): ProviderLogo {
  const effective =
    provider === "smtp" || provider === "imap" || provider === "custom"
      ? vendorForMailboxHost(host) ?? provider
      : provider;
  const logo = LOGO_BY_VENDOR[effective];
  if (logo) return { kind: "logo", ...logo };
  if (effective === "smtp") return { kind: "icon", surface: "bg-card text-foreground" };
  const mark = MONOGRAM[effective];
  return { kind: "monogram", text: mark.text, surface: mark.surface };
}
