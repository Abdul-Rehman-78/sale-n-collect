"use client";

import { useI18n } from "@/components/language-provider";
import { PlatformStatusLabel } from "@/components/platform/platform-table";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";

/** Latest document email status for a list row. Values come from the batched status action. */
export type DocumentEmailBadgeStatus = "not_sent" | "queued" | "sent" | "failed" | "skipped" | "opened";

const LABEL_KEY: Record<DocumentEmailBadgeStatus, MessageKey> = {
  not_sent: "emailStatus.not_sent",
  queued: "emailStatus.queued",
  sent: "emailStatus.sent",
  failed: "emailStatus.failed",
  skipped: "emailStatus.skipped",
  opened: "emailStatus.opened",
};

const VARIANT: Record<DocumentEmailBadgeStatus, "success" | "warning" | "danger" | "muted"> = {
  not_sent: "muted",
  queued: "warning",
  sent: "success",
  failed: "danger",
  skipped: "muted",
  opened: "success",
};

/** Presentational only. The parent loads statuses for many rows in one request. */
export function EmailStatusBadge({
  status,
  className,
}: {
  status: DocumentEmailBadgeStatus;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <span className={cn(className)}>
      <PlatformStatusLabel label={t(LABEL_KEY[status])} variant={VARIANT[status]} icon="dot" />
    </span>
  );
}
