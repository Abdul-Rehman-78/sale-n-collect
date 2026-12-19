import { createChallengeSink } from "@/lib/email-center/diagnostics/challenge-sink";
import { createInboundMessageStore } from "@/lib/email-center/store/inbound-message-store";
import { createInboundRouteStore } from "@/lib/email-center/store/inbound-route-store";
import { createSettingsStore } from "@/lib/email-center/store/settings-store";
import type { DomainLinker, InboundProcessDeps } from "@/lib/email-center/inbound/process-message";
import type { ResendInboundDeps } from "@/lib/email-center/inbound/resend-inbound";

/**
 * Until the document and receivable workstream supplies real links, inbound mail
 * is stored unlinked: no token resolves and linking is a no-op. Replies still
 * dedupe and land in the ledger, so nothing is lost while links are built.
 */
const unlinkedDomainLinker: DomainLinker = {
  async linkToDomain() {
    /* no-op until document links exist */
  },
  async resolveTokenToDomain() {
    return null;
  },
};

/**
 * Production dependencies for the shared inbound processor. Challenge messages (the
 * diagnostic subjects) reach the verification runs through the challenge sink, so an
 * inbound challenge can pass a waiting stage on every inbound path (Resend, IMAP, Gmail).
 */
export function createInboundProcessDeps(): InboundProcessDeps {
  return {
    messages: createInboundMessageStore(),
    domains: unlinkedDomainLinker,
    challenges: createChallengeSink(),
  };
}

/** Production dependencies for the Resend receiving webhooks. */
export function createInboundDeps(): ResendInboundDeps {
  return {
    ...createInboundProcessDeps(),
    routes: createInboundRouteStore(),
    settings: createSettingsStore(),
  };
}
