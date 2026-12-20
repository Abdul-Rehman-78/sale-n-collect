import "server-only";

import { buildFromIdentity, formatFromHeader } from "@/lib/email-center/engine/from-identity";
import { hasActiveCompanySendRoute } from "@/lib/email-center/engine/readiness";
import { createEmailCenterStores } from "@/lib/email-center/store";
import { platformSendingFromEmail } from "@/lib/email-center/platform-send-accounts";
import { JADEEDX_EMAIL_BRAND } from "@/lib/email/brand";

const DEFAULT_PLATFORM_FROM = "Amekit Sales and Collect <hi@moizdev.tech>";

/** Bare platform address from EMAIL_FROM (strips a display name when present). */
function platformFromAddress(): string {
  const raw = process.env.EMAIL_FROM?.trim() || DEFAULT_PLATFORM_FROM;
  const angle = raw.match(/<([^>]+)>\s*$/);
  return (angle ? angle[1] : raw).trim();
}

export type CompanySendIdentity = {
  /** Bare From address the gateway will use for a company send. */
  from: string;
  fromName: string;
  /** Reply-To the gateway will set. Never equal to From. */
  replyTo: string;
  /** RFC From header for display, e.g. in the branded preview. */
  fromLine: string;
};

/**
 * The sender identity a company send will use. Mirrors the gateway's own rules
 * (buildFromIdentity with the company settings row) so previews show the same
 * From and Reply-To that the send uses. Pass fromOverride only for an explicit teammate From.
 */
export async function resolveCompanySendIdentity(input: {
  tenantId: string;
  companyName?: string | null;
  fromOverride?: string;
}): Promise<CompanySendIdentity> {
  // A failed settings read falls back to "no company settings", the same input the gateway uses
  // when a company has no settings row. The send itself still fails closed through the gateway.
  const settings = await createEmailCenterStores()
    .settings.getCompanySettings(input.tenantId)
    .catch(() => null);
  // With no send route of its own the company sends through managed sending, which replies to its From address.
  const states = await (async () => createEmailCenterStores().connections.listConnectionStates(input.tenantId))().catch(
    () => null,
  );
  const managed = states !== null && !hasActiveCompanySendRoute(states, input.tenantId);
  const identity = buildFromIdentity({
    companySettings: settings,
    fromOverride: input.fromOverride,
    companyName: input.companyName ?? null,
    platformFromEmail: await platformSendingFromEmail().catch(() => platformFromAddress()),
    supportEmail: JADEEDX_EMAIL_BRAND.supportEmail,
    replyToSelf: managed,
  });
  return {
    from: identity.from,
    fromName: identity.fromName,
    replyTo: identity.replyTo,
    fromLine: formatFromHeader(identity.fromName, identity.from),
  };
}
