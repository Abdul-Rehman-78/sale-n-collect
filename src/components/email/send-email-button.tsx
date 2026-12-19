"use client";

import { useCallback, useRef, useState } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { prewarmDocumentEmailPdf } from "@/actions/document-email";
import { getCompanyMessageTemplateGrants } from "@/actions/superadmin-message-template-grants";
import { grantedEmailBrandIds } from "@/lib/document-email/followup-shell/theme";
import { mintBrandedDocumentSendIdempotencyKey } from "@/components/email/document-send-payloads";
import { DocumentSendSkeletonDialog } from "@/components/email/document-send-skeleton";
import { useI18n } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type BrandedModule = typeof import("@/components/email/branded-document-send-dialog");
type LegacyModule = typeof import("@/components/email/legacy-document-email-dialog");

type DialogMode =
  | { kind: "branded"; Dialog: BrandedModule["BrandedDocumentSendDialog"] }
  | { kind: "legacy"; Dialog: LegacyModule["LegacyDocumentEmailDialog"] };

/**
 * Grant lookups are shared by every send button on the page and cached briefly, so hovering a button warms
 * the lookup and the dialog opens without waiting on the server.
 */
const GRANTS_TTL_MS = 60_000;
let grantsCache: { at: number; promise: ReturnType<typeof getCompanyMessageTemplateGrants> } | null = null;

function loadGrants() {
  const now = Date.now();
  if (grantsCache && now - grantsCache.at < GRANTS_TTL_MS) return grantsCache.promise;
  const promise = getCompanyMessageTemplateGrants();
  grantsCache = { at: now, promise };
  promise.catch(() => {
    if (grantsCache?.promise === promise) grantsCache = null;
  });
  return promise;
}

async function resolveDialogMode(): Promise<DialogMode> {
  const [grants, branded] = await Promise.all([
    loadGrants(),
    import("@/components/email/branded-document-send-dialog"),
  ]);
  const followupGranted = grants.ok && grantedEmailBrandIds(grants.grants).length > 0;
  if (followupGranted) {
    return { kind: "branded", Dialog: branded.BrandedDocumentSendDialog };
  }
  const { LegacyDocumentEmailDialog } = await import("@/components/email/legacy-document-email-dialog");
  return { kind: "legacy", Dialog: LegacyDocumentEmailDialog };
}

export function SendEmailButton({
  documentType,
  documentId,
  className,
  iconOnly = true,
  presentation = "icon",
  disabled,
}: {
  documentType: string;
  documentId: string;
  className?: string;
  iconOnly?: boolean;
  presentation?: "icon" | "invoice";
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<DialogMode | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  /** Bumped on every open and close, so a late resolve from an earlier click is ignored. */
  const requestRef = useRef(0);

  function warmDialog() {
    if (disabled) return;
    void import("@/components/email/branded-document-send-dialog");
    void loadGrants().catch(() => undefined);
  }

  function openDialog() {
    if (disabled) return;
    const request = ++requestRef.current;
    setMode(null);
    setIdempotencyKey(mintBrandedDocumentSendIdempotencyKey());
    setOpen(true);
    // Render the PDF while the dialog loads and the user reads the draft, so Send is quick.
    void prewarmDocumentEmailPdf(documentType, documentId).catch(() => undefined);
    resolveDialogMode()
      .then((next) => {
        if (request === requestRef.current) setMode(next);
      })
      .catch((e) => {
        if (request !== requestRef.current) return;
        setOpen(false);
        toast.error(e instanceof Error ? e.message : t("documentEmail.openFailed"));
      });
  }

  const handleOpenChange = useCallback((next: boolean) => {
    if (!next) {
      requestRef.current += 1;
      setIdempotencyKey("");
    }
    setOpen(next);
  }, []);

  const trigger =
    presentation === "invoice" ? (
      <Button
        type="button"
        variant="outline"
        className={cn("invoice-button gap-2", className)}
        disabled={disabled}
        onMouseEnter={warmDialog}
        onFocus={warmDialog}
        onClick={openDialog}
      >
        <Mail className="size-4" strokeWidth={1.75} />
        {t("documentEmail.sendShort")}
      </Button>
    ) : (
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className={cn("cursor-pointer text-[var(--color-ink)]", className)}
        aria-label={t("documentEmail.send")}
        title={t("documentEmail.send")}
        disabled={disabled}
        onMouseEnter={warmDialog}
        onFocus={warmDialog}
        onClick={openDialog}
      >
        <Mail className="size-4" strokeWidth={1.75} />
        {!iconOnly ? <span className="sr-only">{t("documentEmail.send")}</span> : null}
      </Button>
    );

  return (
    <>
      {trigger}
      <EmailComposeDialog
        open={open}
        mode={mode}
        idempotencyKey={idempotencyKey}
        onOpenChange={handleOpenChange}
        documentType={documentType}
        documentId={documentId}
      />
    </>
  );
}

function EmailComposeDialog({
  open,
  mode,
  idempotencyKey,
  onOpenChange,
  documentType,
  documentId,
}: {
  open: boolean;
  mode: DialogMode | null;
  idempotencyKey: string;
  onOpenChange: (open: boolean) => void;
  documentType: string;
  documentId: string;
}) {
  if (!mode) {
    return open ? <DocumentSendSkeletonDialog open onOpenChange={onOpenChange} /> : null;
  }
  if (mode.kind === "branded") {
    const Dialog = mode.Dialog;
    return (
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        documentType={documentType}
        documentId={documentId}
        clientIdempotencyKey={idempotencyKey}
      />
    );
  }
  const Dialog = mode.Dialog;
  return <Dialog open={open} onOpenChange={onOpenChange} documentType={documentType} documentId={documentId} />;
}
