"use client";

import { useMemo } from "react";
import type { RecurringRunLike } from "@/components/collections/recurring/recurring-invoice-actions";
import {
  AttachmentPreviewModal,
  type AttachmentPreviewItem,
} from "@/components/whatsapp/inbox/attachment-preview-modal";
import { recurringRunInvoiceLinks } from "@/lib/collections/recurring/invoice-links";

export type RecurringViewTarget = { run: RecurringRunLike; partyName: string };

/** Opens a generated recurring invoice in the same in-app PDF viewer the WhatsApp inbox uses. */
export function RecurringInvoiceViewer({
  target,
  onClose,
}: {
  target: RecurringViewTarget | null;
  onClose: () => void;
}) {
  const items = useMemo<AttachmentPreviewItem[]>(() => {
    const links = target ? recurringRunInvoiceLinks(target.run) : null;
    if (!target || !links) return [];
    return [
      {
        id: target.run.id,
        messageId: target.run.id,
        type: "document",
        mime: "application/pdf",
        filename: `${target.run.documentNo || "invoice"}.pdf`,
        state: "ready",
        sourceUrl: links.downloadHref,
        senderLabel: target.partyName,
      },
    ];
  }, [target]);

  return (
    <AttachmentPreviewModal
      open={items.length > 0}
      items={items}
      activeIndex={0}
      dir="ltr"
      locale="en"
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onSelectIndex={() => undefined}
    />
  );
}
