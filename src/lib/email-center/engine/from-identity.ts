/**
 * From / Reply-To / display name for an outbound message. Pure.
 *
 * Display name: platform route fromName -> company senderName -> companyName -> "Team".
 * From address: fromOverride -> company senderEmail (not a public-mail domain) -> platform address.
 * Reply-To:     replyToOverride -> company replyTo -> company senderEmail -> supportEmail.
 *
 * Regression rule: Reply-To is never the resolved From address. When From falls
 * back to the platform address, the company's own reply-to still wins.
 */

import type { CompanyEmailSettingsRow } from "../contracts";
import { isSmtpInstanceKey } from "../diagnostics/stages";

/** Public inbox providers cannot be a company From domain; they become Reply-To. */
export const PUBLIC_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
]);

export const DEFAULT_FROM_NAME = "Team";

/** Longest From display name a platform route may store. */
export const FROM_NAME_MAX_LENGTH = 80;

/** Trimmed From display name stored on a platform route, or null when blank or absent. */
export function readStoredFromName(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function isPublicMailDomain(email: string): boolean {
  const domain = email.split("@")[1]?.trim().toLowerCase();
  return !domain || PUBLIC_MAIL_DOMAINS.has(domain);
}

export type BuildFromIdentityInput = {
  companySettings: Pick<CompanyEmailSettingsRow, "senderName" | "senderEmail" | "replyTo"> | null;
  fromOverride?: string | null;
  replyToOverride?: string | null;
  companyName?: string | null;
  /**
   * Set when the route is a platform fallback. The platform provider can only
   * send from addresses it verified, so the company sender email is not used as From.
   * The company reply-to candidates still apply.
   */
  forcePlatformFrom?: boolean;
  /**
   * The From address this company route was configured and verified with (the route's own
   * outbound identity). When this key is present the route owns its From: the company
   * sender email is not used. Null when the route has none, which falls back to the platform address.
   */
  routeFromEmail?: string | null;
  /** The route's own From display name. Blank or absent falls back to the company sender name. */
  routeFromName?: string | null;
  /** The route's own Reply-To. Blank or absent falls back to the company Reply-To. */
  routeReplyTo?: string | null;
  /**
   * Display name stored on the platform route that will send. A non-empty value
   * replaces the company or platform display name. Only platform routes carry one.
   */
  platformFromName?: string | null;
  platformFromEmail: string;
  supportEmail: string;
  /**
   * Platform-routed mail (managed sending): when nothing else sets a Reply-To, replies go back to the
   * From address itself instead of the support address.
   */
  replyToSelf?: boolean;
};

export type FromIdentity = {
  /** Bare email address for the From header. */
  from: string;
  /** Empty only when every candidate equals From, in which case the header is omitted. */
  replyTo: string;
  fromName: string;
};

function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Company send routes that send with the From saved on the route. Gmail sends as its connected account. */
const OWN_FROM_ROUTE_KEYS: ReadonlySet<string> = new Set(["resend_send", "smtp_send", "outlook_send"]);

/**
 * The route-owned From to pass to buildFromIdentity. Resend with no From saved uses the platform
 * address (its From must be verified). SMTP and Outlook with no From saved use the company sender rule.
 * Other routes own no From here.
 */
export function ownRouteFromEmail(connectionKey: string, routeFromEmail: string | null | undefined): string | null | undefined {
  // Every SMTP send mailbox owns its From, like the fixed SMTP routes.
  if (!OWN_FROM_ROUTE_KEYS.has(connectionKey) && !isSmtpInstanceKey(connectionKey)) return undefined;
  const saved = routeFromEmail?.trim() ?? "";
  if (connectionKey === "resend_send") return saved || null;
  return saved || undefined;
}

export function buildFromIdentity(input: BuildFromIdentityInput): FromIdentity {
  const settings = input.companySettings;
  const senderName = clean(settings?.senderName);
  const fromName =
    clean(input.platformFromName) || clean(input.routeFromName) || senderName || clean(input.companyName) || DEFAULT_FROM_NAME;

  const senderEmail = clean(settings?.senderEmail);
  const override = clean(input.fromOverride);
  let from: string;
  const ownFrom = input.routeFromEmail !== undefined && !input.forcePlatformFrom ? clean(input.routeFromEmail) : undefined;
  if (override) {
    from = override;
  } else if (ownFrom !== undefined) {
    from = ownFrom || clean(input.platformFromEmail);
  } else if (!input.forcePlatformFrom && senderEmail && !isPublicMailDomain(senderEmail)) {
    from = senderEmail;
  } else {
    from = clean(input.platformFromEmail);
  }

  const fromKey = from.toLowerCase();
  // A manual override that differs from From wins. Otherwise a route's own saved Reply-To is used as saved,
  // even when it equals the route's From. Only then do the company candidates apply.
  const manualReply = clean(input.replyToOverride);
  const routeReply = clean(input.routeReplyTo);
  const companyCandidates = [clean(settings?.replyTo), senderEmail];
  const support = clean(input.supportEmail);
  const replyTo =
    (manualReply && manualReply.toLowerCase() !== fromKey ? manualReply : "") ||
    routeReply ||
    companyCandidates.find((candidate) => candidate && candidate.toLowerCase() !== fromKey) ||
    (input.replyToSelf ? from : support && support.toLowerCase() !== fromKey ? support : "");

  return { from, replyTo, fromName };
}

/**
 * RFC 5322 From header ("Name <addr>"). Quotes the display name when it holds
 * specials, escaping embedded quotes and backslashes.
 */
export function formatFromHeader(fromName: string, from: string): string {
  const name = fromName.trim();
  if (!name) return from;
  const needsQuotes = /[",;:<>()@[\]\\]/.test(name);
  const display = needsQuotes ? `"${name.replace(/["\\]/g, "\\$&")}"` : name;
  return `${display} <${from}>`;
}
