"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { convertSaleDocument } from "@/actions/documents";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { documentHref } from "@/lib/document-routes";
import { DOCUMENT_META } from "@/lib/nav";
import { getLocalizedDocumentTitle } from "@/lib/i18n/breadcrumb";
import { cn } from "@/lib/utils";

/**
 * "Convert to ..." for a saved sales document (quotation → order → challan → invoice).
 * The server builds the new document from the saved lines. A second conversion asks first.
 */
export function SaleDocumentConvertButton({
  documentId,
  type,
  disabled = false,
  className,
}: {
  documentId: string;
  type: string;
  disabled?: boolean;
  className?: string;
}) {
  const { t, dir } = useI18n();
  const router = useRouter();
  const target = DOCUMENT_META[type]?.convertTo;
  const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState<{ id: string; number: string } | null>(null);
  if (!target) return null;

  const sourceTitle = getLocalizedDocumentTitle(type, t);
  const targetTitle = getLocalizedDocumentTitle(target, t);

  async function convert(allowDuplicate: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await convertSaleDocument(documentId, target!, { allowDuplicate });
      if (!result.ok) {
        if (result.existing && !allowDuplicate) {
          setExisting(result.existing);
          return;
        }
        toast.error(result.message);
        return;
      }
      setExisting(null);
      toast.success(t("docWorkspace.convertedTo", { doc: targetTitle }));
      router.push(documentHref(result.type, { id: result.id, number: result.number }));
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not convert the document.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={cn("invoice-button", className)}
        disabled={disabled || busy}
        onClick={() => void convert(false)}
      >
        <ArrowRight className="size-4 icon-directional" />
        {t("docWorkspace.convertTo", { doc: targetTitle })}
      </Button>
      <ConfirmDialog
        open={existing !== null}
        onOpenChange={(open) => {
          if (!open) setExisting(null);
        }}
        title={t("docWorkspace.convertAgain", { doc: targetTitle, source: sourceTitle })}
        description={existing ? existing.number : undefined}
        confirmLabel={t("docWorkspace.convertTo", { doc: targetTitle })}
        cancelLabel={t("docWorkspace.keepEditing")}
        pending={busy}
        dir={dir}
        onConfirm={() => void convert(true)}
      />
    </>
  );
}
