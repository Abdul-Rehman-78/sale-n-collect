import type {
  ConnectionStateStore,
  ImapStore,
  InboundRouteStore,
  MailboxSyncStore,
  MessageStore,
  ProviderStore,
  SettingsStore,
  SuppressionStore,
} from "@/lib/email-center/contracts";

import { createConnectionStateStore } from "./connection-state-store";
import { createImapStore } from "./imap-store";
import { createInboundRouteStore } from "./inbound-route-store";
import { createMailboxSyncStore } from "./mailbox-sync-store";
import { createMessageStore } from "./message-store";
import { createProviderStore } from "./provider-store";
import { createSettingsStore } from "./settings-store";
import { createSuppressionStore } from "./suppression-store";
import type { EmailDb } from "./shared";

export * from "./connection-state-store";
export * from "./imap-store";
export * from "./inbound-route-store";
export * from "./mailbox-sync-store";
export * from "./message-store";
export * from "./provider-store";
export * from "./settings-store";
export * from "./suppression-store";
export { EmailStoreError, isUniqueViolation } from "./shared";
export type { EmailDb } from "./shared";

export type EmailCenterStores = {
  settings: SettingsStore;
  providers: ProviderStore;
  connections: ConnectionStateStore;
  messages: MessageStore;
  suppressions: SuppressionStore;
  inboundRoutes: InboundRouteStore;
  imap: ImapStore;
  mailboxSync: MailboxSyncStore;
};

/** Every email-center store bound to one client. Omit the client for the service-role default. */
export function createEmailCenterStores(client?: EmailDb): EmailCenterStores {
  return {
    settings: createSettingsStore(client),
    providers: createProviderStore(client),
    connections: createConnectionStateStore(client),
    messages: createMessageStore(client),
    suppressions: createSuppressionStore(client),
    inboundRoutes: createInboundRouteStore(client),
    imap: createImapStore(client),
    mailboxSync: createMailboxSyncStore(client),
  };
}
