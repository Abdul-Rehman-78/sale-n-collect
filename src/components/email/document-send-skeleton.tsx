"use client";

import { useI18n } from "@/components/language-provider";
import { ErpFormDialog } from "@/components/ui/erp-form-dialog";
import { cn } from "@/lib/utils";

/**
 * Loading state for the document send dialogs. It mirrors the real layout (forest panel on the left, form
 * fields on the right), so the dialog opens at its final size and the content fills in place. No full-page
 * loader is shown while the draft loads.
 */

function Bone({ light = false, className }: { light?: boolean; className?: string }) {
  return <div aria-hidden="true" className={cn("erp-ld-bone", light && "erp-ld-bone-light", className)} />;
}

function FieldBone({ labelWidth, height }: { labelWidth: string; height: string }) {
  return (
    <div>
      <Bone className={cn("mb-2 h-3", labelWidth)} />
      <div className={cn("flex items-center rounded-[14px] border border-border bg-[var(--color-field)] px-3.5", height)}>
        <Bone className="h-3 w-2/5" />
      </div>
    </div>
  );
}

/** Form fields: To, CC, Subject and the message body. `compact` matches the smaller legacy dialog. */
export function DocumentSendFieldsSkeleton({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const fieldHeight = compact ? "h-11 md:h-10" : "h-12";
  return (
    <div role="status" aria-busy="true" className={cn("flex flex-col", compact ? "gap-3" : "gap-4")}>
      <span className="sr-only">{t("loading.preparingEmail")}</span>
      <FieldBone labelWidth="w-7" height={fieldHeight} />
      <FieldBone labelWidth="w-8" height={fieldHeight} />
      <FieldBone labelWidth="w-14" height={fieldHeight} />
      <div>
        <Bone className="mb-2 h-3 w-20" />
        <div
          className={cn(
            "flex flex-col gap-2.5 overflow-hidden rounded-[14px] border border-border bg-[var(--color-field)] p-3.5",
            compact ? "h-24" : "h-40",
          )}
        >
          <Bone className="h-3 w-11/12" />
          <Bone className="h-3 w-4/5" />
          <Bone className="h-3 w-2/3" />
        </div>
      </div>
    </div>
  );
}

/** Forest panel: identity, channel and the two summary rows. */
export function DocumentSendAsideSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <div className="size-11 shrink-0 overflow-hidden rounded-full bg-white/20">
          <Bone light className="h-full w-full" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Bone light className="h-3.5 w-3/5" />
          <Bone light className="h-3 w-4/5" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Bone light className="h-3 w-24" />
        <div className="h-11 rounded-full bg-white/10" />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3.5">
        <Bone light className="h-3 w-16" />
        <Bone light className="h-3.5 w-28" />
      </div>
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3.5">
        <Bone light className="h-3 w-20" />
        <Bone light className="h-3.5 w-24" />
      </div>
    </div>
  );
}

/** Whole send dialog in its loading state, shown until the dialog variant has been resolved. */
export function DocumentSendSkeletonDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <ErpFormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("brandedDocumentSend.title")}
      size="lg"
      aside={<DocumentSendAsideSkeleton />}
      cancelLabel={t("brandedDocumentSend.cancel")}
      submitLabel={t("brandedDocumentSend.sendEmail")}
      submitIcon={null}
      submitDisabled
    >
      <DocumentSendFieldsSkeleton />
    </ErpFormDialog>
  );
}
