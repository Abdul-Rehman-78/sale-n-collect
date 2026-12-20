import "server-only";

import { registerGmailAccessLoader } from "@/lib/email-center/diagnostics/gmail-access";
import { randomUUID } from "node:crypto";
import type { SendEmailInput, SendEmailResult } from "@/lib/email-center/contracts";
import { sendEmail, type SendGatewayDeps } from "@/lib/email-center/engine/gateway";
import { createQuotaStore } from "@/lib/email-center/quota";
import { createEmailCenterStores } from "@/lib/email-center/store";
import { createResendExhaustionStore } from "@/lib/email-center/store/resend-exhaustion-store";
import { getGmailAccess } from "@/lib/email-center/oauth/access";
import { createGatewayTransports } from "@/lib/email-center/transports";
import { listSmtpMailboxCredentials } from "@/lib/email-center/store/smtp-mailbox-store";
import { getSupabaseServiceRole } from "@/lib/supabase/server";

// Diagnostics read Gmail access through the same loader the gateway uses.
registerGmailAccessLoader(getGmailAccess);

/** Platform fallback From when no EMAIL_FROM is set. Matches the existing ERP default. */
const DEFAULT_PLATFORM_FROM = "Amekit Sales and Collect <hi@moizdev.tech>";
const DEFAULT_PLATFORM_DISPLAY_NAME = "Amekit Sales and Collect";
const SUPPORT_EMAIL = "support@salesandcollect.com";

/**
 * Splits an EMAIL_FROM value ("Name <address>" or a bare address) so the gateway
 * receives the bare address and the display name separately. Passing the whole
 * value as the address produced "Name <Name <address>>" headers.
 */
export function splitPlatformFrom(value: string): { address: string; displayName: string | null } {
  const trimmed = value.trim();
  const match = trimmed.match(/^(.*?)\s*<([^>]+)>\s*$/);
  if (match) {
    const name = match[1].trim().replace(/^"(.*)"$/, "$1").trim();
    return { address: match[2].trim(), displayName: name || null };
  }
  return { address: trimmed, displayName: null };
}

async function resolveCompanyName(tenantId: string): Promise<string | null> {
  const { data, error } = await getSupabaseServiceRole()
    .from("Company")
    .select("name")
    .eq("tenantId", tenantId)
    .maybeSingle();
  if (error) return null;
  const name = (data as { name?: string } | null)?.name?.trim();
  return name || null;
}

/**
 * Composition root for the email gateway. The only place that binds stores,
 * quota, transports and platform settings together. Every ERP email flow sends
 * through sendCompanyEmail; nothing else calls a transport directly.
 */
export function createSendDeps(): SendGatewayDeps {
  const stores = createEmailCenterStores();
  const platform = splitPlatformFrom(process.env.EMAIL_FROM?.trim() || DEFAULT_PLATFORM_FROM);
  return {
    settings: stores.settings,
    providers: stores.providers,
    connections: stores.connections,
    messages: stores.messages,
    suppression: stores.suppressions,
    quota: createQuotaStore(),
    resendExhaustion: createResendExhaustionStore(),
    transports: createGatewayTransports(),
    platformFromEmail: platform.address,
    platformDisplayName: platform.displayName ?? DEFAULT_PLATFORM_DISPLAY_NAME,
    supportEmail: SUPPORT_EMAIL,
    now: () => new Date().toISOString(),
    newId: () => randomUUID(),
    env: process.env,
    resolveCompanyName,
    gmailAccess: getGmailAccess,
    smtpMailboxes: (tenantId) => listSmtpMailboxCredentials(tenantId),
  };
}

/** Sends one email through the company route (or the platform route for system mail). */
export async function sendCompanyEmail(input: SendEmailInput): Promise<SendEmailResult> {
  return sendEmail(input, createSendDeps());
}
