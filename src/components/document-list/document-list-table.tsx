"use client";

import { AppLink as Link } from "@/components/loading/app-link";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { useEffect, useMemo, useState, useTransition } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EllipsisVertical } from "lucide-react";
import { toast } from "sonner";
import { deleteDraftDocument, type DocumentListRow } from "@/actions/documents";
import { isRentalBillTemplateId } from "@/lib/invoice-templates/utility-bill/config";
import { documentHref, documentPrintHref } from "@/lib/document-routes";
import { canDeleteDocumentListRow, isPostedDocumentDelete } from "@/lib/document-delete";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  PlatformMobileCardList,
  PlatformTableEmptyRow,
} from "@/components/platform/platform-table";
import {
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  CollectionsStatusPill,
  CollectionsTableBodyShell,
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SendEmailButton } from "@/components/email/send-email-button";
import { onDocumentEmailSent } from "@/components/email/document-email-events";
import { EmailStatusBadge, type DocumentEmailBadgeStatus } from "@/components/email/email-status-badge";
import {
  loadDocumentEmailStatusesAction,
} from "@/actions/email-center/document-thread";
import { useI18n } from "@/components/language-provider";
import { shouldShowDocumentListEmailButton } from "@/components/document-list/document-list-email";
import {
  documentListFbrStatusText,
  documentListStatusText,
  formatDocumentListDate,
  formatDocumentListTotal,
} from "@/lib/document-list-display";

export { shouldShowDocumentListEmailButton } from "@/components/document-list/document-list-email";

const inFlightEmailStatuses = new Map<string, Promise<Record<string, DocumentEmailBadgeStatus>>>();

function fetchDocumentEmailStatuses(type: string, postedKey: string): Promise<Record<string, DocumentEmailBadgeStatus>> {
  const key = `${type}:${postedKey}`;
  const existing = inFlightEmailStatuses.get(key);
  if (existing) return existing;
  const req = loadDocumentEmailStatusesAction(type, postedKey.split(",")).finally(() => {
    inFlightEmailStatuses.delete(key);
  });
  inFlightEmailStatuses.set(key, req);
  return req;
}

/**
 * Latest email status for the posted rows on this page. One request per page change,
 * not one per row. Rows without a document email log get no badge.
 */
function useDocumentEmailStatuses(type: string, rows: DocumentListRow[]): Record<string, DocumentEmailBadgeStatus> {
  const postedKey = useMemo(
    () => rows.filter((row) => row.status === "posted").map((row) => row.id).join(","),
    [rows],
  );
  const [statuses, setStatuses] = useState<Record<string, DocumentEmailBadgeStatus>>({});

  useEffect(() => {
    if (!postedKey) {
      setStatuses({});
      return;
    }
    let cancelled = false;
    fetchDocumentEmailStatuses(type, postedKey)
      .then((result) => {
        if (!cancelled) setStatuses(result);
      })
      .catch(() => {
        if (!cancelled) setStatuses({});
      });
    return () => {
      cancelled = true;
    };
  }, [type, postedKey]);

  // A send from the dialog shows "Sent" on that row straight away, then the server confirms it.
  useEffect(
    () =>
      onDocumentEmailSent(({ documentType, documentId }) => {
        if (documentType !== type) return;
        setStatuses((current) => ({ ...current, [documentId]: "sent" }));
        if (!postedKey) return;
        fetchDocumentEmailStatuses(type, postedKey)
          .then((result) => setStatuses((current) => ({ ...current, ...result })))
          .catch(() => undefined);
      }),
    [type, postedKey],
  );

  return statuses;
}

function PostedStatus({ status, t }: { status: string; t: ReturnType<typeof useI18n>["t"] }) {
  if (status === "posted") {
    return <CollectionsStatusPill label={t("common.posted")} tone="success" />;
  }
  if (status === "cancelled") {
    return <CollectionsStatusPill label={t("common.cancelled")} tone="danger" />;
  }
  return <CollectionsStatusPill label={documentListStatusText(status, t)} tone="warning" />;
}

function FbrStatusCell({ status, t }: { status: string; t: ReturnType<typeof useI18n>["t"] }) {
  if (status === "fiscalized") {
    return <CollectionsStatusPill label={t("common.fiscalized")} tone="success" />;
  }
  if (status === "failed") {
    return <CollectionsStatusPill label={t("common.failed")} tone="danger" />;
  }
  return <CollectionsStatusPill label={documentListFbrStatusText(status, t)} tone="muted" className="capitalize" />;
}

export function DocumentListTable({
  type,
  rows,
  pageRows,
  partyLabel,
  fiscalize,
  reduceMotion,
  pageKey,
  empty,
  canDelete = false,
  resolveDocumentHref,
}: {
  type: string;
  rows: DocumentListRow[];
  pageRows: DocumentListRow[];
  partyLabel: string;
  fiscalize: boolean;
  reduceMotion: boolean | null;
  pageKey: number;
  empty: React.ReactNode;
  canDelete?: boolean;
  resolveDocumentHref?: (row: DocumentListRow) => string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [deleteTarget, setDeleteTarget] = useState<DocumentListRow | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [pending, startTransition] = useTransition();
  const deleteCaps: Pick<DocumentCaps, "delete"> = { delete: canDelete };
  const visibleRows = useMemo(() => rows.filter((row) => !deletedIds.has(row.id)), [rows, deletedIds]);
  const visiblePageRows = useMemo(() => pageRows.filter((row) => !deletedIds.has(row.id)), [pageRows, deletedIds]);
  const emailStatuses = useDocumentEmailStatuses(type, visibleRows);
  const emailBadge = (row: DocumentListRow) =>
    emailStatuses[row.id] ? <EmailStatusBadge status={emailStatuses[row.id]} className="ml-2" /> : null;
  const hrefFor = (row: DocumentListRow) =>
    resolveDocumentHref ? resolveDocumentHref(row) : documentHref(type, row);
  const colSpan = fiscalize ? 7 : 6;

  function confirmDelete() {
    const target = deleteTarget;
    if (!target) return;
    startTransition(async () => {
      const result = await deleteDraftDocument(target.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setDeletedIds((prev) => new Set(prev).add(target.id));
      toast.success(t("docList.deleteDocumentSuccess", { number: result.number }));
      setDeleteTarget(null);
      router.refresh({ feedback: "silent" });
    });
  }

  // Shared row actions (desktop table and mobile cards use the same menu).
  function renderActions(row: DocumentListRow, buttonClassName = "size-9") {
    const showEmail = shouldShowDocumentListEmailButton(type, row.status);
    const showDelete = canDeleteDocumentListRow(
      {
        status: row.status,
        fbrStatus: row.fbrStatus,
        cancelled: row.cancelled,
        sandboxFiscalDeletable: row.sandboxFiscalDeletable,
      },
      deleteCaps,
    );
    return (
      <div className="flex items-center justify-end gap-0.5">
        {showEmail ? (
          <SendEmailButton documentType={type} documentId={row.id} className={buttonClassName} />
        ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={cn("cursor-pointer", buttonClassName)}
              aria-label={t("docList.actionsFor", { number: row.number })}
            />
          }
        >
          <EllipsisVertical className="size-4" strokeWidth={1.75} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem render={<Link href={hrefFor(row)} className="cursor-pointer" />}>
            {t("common.open")}
          </DropdownMenuItem>
          <DropdownMenuItem
            render={
              <Link
                href={documentPrintHref(type, row)}
                target="_blank"
                rel="noopener noreferrer"
                className="cursor-pointer"
              />
            }
          >
            {t("common.print")}
          </DropdownMenuItem>
          {showDelete ? (
            <DropdownMenuItem
              variant="destructive"
              className="cursor-pointer"
              onClick={() => setDeleteTarget(row)}
            >
              {t("common.delete")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      </div>
    );
  }

  function renderDesktopRows() {
    return (
      <>
        {visiblePageRows.map((row) => {
          const fiscalized = fiscalize && row.fbrStatus === "fiscalized";
          return (
            <tr
              key={row.id}
              className={collectionsTableRowClass(
                false,
                fiscalized ? "bg-[color-mix(in_oklab,var(--color-success-tint)_70%,transparent)]" : undefined
              )}
            >
              <td className={cn(COLLECTIONS_TABLE_CELL, "px-4")}>
                <Link
                  href={hrefFor(row)}
                  className="block truncate font-medium text-[var(--color-ink)] hover:underline"
                  title={row.number}
                >
                  {row.number}
                </Link>
              </td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-0")}>
                <span className="flex min-w-0 items-center gap-2.5 text-[var(--color-ink)]" title={row.partyName}>
                  <PartyAvatar name={row.partyName} phone={row.partyPhone} className="size-8" />
                  <span className="truncate">{row.partyName}</span>
                </span>
              </td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap tabular-nums text-muted-foreground")}>
                {formatDocumentListDate(row.date)}
              </td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                <PostedStatus status={row.status} t={t} />
                {emailBadge(row)}
              </td>
              {fiscalize ? (
                <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                  {isRentalBillTemplateId(row.invoiceTemplateId) ? (
                    <CollectionsStatusPill label="ERP only" tone="muted" />
                  ) : (
                    <FbrStatusCell status={row.fbrStatus} t={t} />
                  )}
                </td>
              ) : null}
              <td className={cn(COLLECTIONS_TABLE_CELL, "text-right font-medium whitespace-nowrap tabular-nums text-[var(--color-ink)]")}>
                {formatDocumentListTotal(row.grandTotal)}
              </td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>{renderActions(row)}</td>
            </tr>
          );
        })}
        {visibleRows.length === 0 ? <PlatformTableEmptyRow colSpan={colSpan}>{empty}</PlatformTableEmptyRow> : null}
      </>
    );
  }

  // Mobile (<md): stacked cards instead of a cramped table.
  const mobileRows = (
    <PlatformMobileCardList className="rounded-t-none border-t-0">
      {visibleRows.length === 0 ? (
        <div className="p-6 text-center text-sm text-muted-foreground text-pretty">{empty}</div>
      ) : (
        visiblePageRows.map((row) => {
          const fiscalized = fiscalize && row.fbrStatus === "fiscalized";
          return (
            <article
              key={row.id}
              className={cn(
                "flex items-start gap-3 p-4",
                fiscalized && "bg-[color-mix(in_oklab,var(--color-success-tint)_70%,transparent)]"
              )}
            >
              <div className="min-w-0 flex-1">
                <Link
                  href={hrefFor(row)}
                  className="block truncate font-medium text-[var(--color-ink)] hover:underline"
                  title={row.number}
                >
                  {row.number}
                </Link>
                <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={row.partyName}>
                  <PartyAvatar name={row.partyName} phone={row.partyPhone} className="size-5" />
                  <span className="truncate">{row.partyName}</span>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="tabular-nums text-muted-foreground">{formatDocumentListDate(row.date)}</span>
                  <PostedStatus status={row.status} t={t} />
                  {emailBadge(row)}
                  {fiscalize ? (
                    isRentalBillTemplateId(row.invoiceTemplateId) ? (
                      <CollectionsStatusPill label="ERP only" tone="muted" />
                    ) : (
                      <FbrStatusCell status={row.fbrStatus} t={t} />
                    )
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="ltr-isolate text-sm font-medium whitespace-nowrap tabular-nums text-[var(--color-ink)]">
                  {formatDocumentListTotal(row.grandTotal)}
                </span>
                {renderActions(row, "size-11")}
              </div>
            </article>
          );
        })
      )}
    </PlatformMobileCardList>
  );

  return (
    <>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !pending) setDeleteTarget(null);
        }}
        title={
          deleteTarget
            ? t("docList.deleteDocumentTitle", { number: deleteTarget.number })
            : t("common.delete")
        }
        description={
          deleteTarget && isPostedDocumentDelete(deleteTarget)
            ? t("docList.deletePostedDocumentDescription")
            : t("docList.deleteDocumentDescription")
        }
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        confirmVariant="destructive"
        pending={pending}
        onConfirm={confirmDelete}
      />
      <CollectionsTableBodyShell minWidth={720} ariaLabel={t("docList.documentsTable")}>
          <thead className={COLLECTIONS_TABLE_THEAD}>
            <tr>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "w-[7.25rem] px-4")}>
                {t("common.number")}
              </th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "w-[34%]")}>
                {partyLabel}
              </th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "w-[6.75rem]")}>
                {t("common.date")}
              </th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "w-[8.5rem]")}>
                {t("common.status")}
              </th>
              {fiscalize ? (
                <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "w-[9.5rem]")}>
                  {t("common.fbr")}
                </th>
              ) : null}
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "w-[7.5rem] text-right")}>
                {t("common.total")}
              </th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "w-20 text-right")}>
                {t("common.actions")}
              </th>
            </tr>
          </thead>
          {reduceMotion ? (
            <tbody>{renderDesktopRows()}</tbody>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.tbody
                key={pageKey}
                initial={{ y: "100%", opacity: 0.94 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "-10%", opacity: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                {renderDesktopRows()}
              </motion.tbody>
            </AnimatePresence>
          )}
      </CollectionsTableBodyShell>

      {reduceMotion ? (
        <div className="md:hidden">{mobileRows}</div>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={pageKey}
            className="md:hidden"
            initial={{ y: "100%", opacity: 0.94 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "-10%", opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            {mobileRows}
          </motion.div>
        </AnimatePresence>
      )}
    </>
  );
}
