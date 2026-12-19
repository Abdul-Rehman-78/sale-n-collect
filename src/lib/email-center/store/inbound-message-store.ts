import type { EmailMessageRow } from "@/lib/email-center/contracts";
import type { InboundMessageStore } from "@/lib/email-center/inbound/process-message";
import { COLUMNS, createMessageStore, fromDb } from "./message-store";
import { requireTenant, requireText, resolveDb, throwOnDbError, type EmailDb } from "./shared";

const TABLE = "EmailMessage";

/**
 * Ledger store for inbound processing: the base MessageStore plus the two
 * dedupe and reply-matching lookups. Always tenant-scoped.
 */
export function createInboundMessageStore(client?: EmailDb): InboundMessageStore {
  const db = () => resolveDb(client);
  const base = createMessageStore(client);

  return {
    ...base,

    async findByExternalMessageId(tenantId, provider, externalMessageId) {
      const tenant = requireTenant(tenantId);
      const external = requireText(externalMessageId, "external message id");
      const { data, error } = await db()
        .from(TABLE)
        .select(COLUMNS)
        .eq("tenantId", tenant)
        .eq("provider", provider)
        .eq("externalMessageId", external)
        .limit(1)
        .maybeSingle();
      throwOnDbError(error, "load inbound email by external id");
      return data ? fromDb(data as unknown as Record<string, unknown>) : null;
    },

    async findOutboundByRfcMessageId(tenantId, rfcMessageId) {
      const tenant = requireTenant(tenantId);
      const rfc = requireText(rfcMessageId, "rfc message id");
      const { data, error } = await db()
        .from(TABLE)
        .select(COLUMNS)
        .eq("tenantId", tenant)
        .eq("direction", "outbound")
        .eq("rfcMessageId", rfc)
        .order("createdAt", { ascending: false })
        .limit(1)
        .maybeSingle();
      throwOnDbError(error, "load outbound email by rfc message id");
      return data ? (fromDb(data as unknown as Record<string, unknown>) as EmailMessageRow) : null;
    },
  };
}
