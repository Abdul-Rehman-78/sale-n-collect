"use client";

import { useMemo, useState, useTransition } from "react";
import {
  approveRouteAction,
  confirmLegacyRouteAction,
  rejectRouteAction,
  requestListAction,
  revokeRouteAction,
} from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { formatEmptyCell } from "@/components/platform/format-empty-cell";
import {
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PlatformMobileCardList,
  PlatformStatusLabel,
  PlatformTableEmptyRow,
  PlatformTableShell,
  type PlatformStatusVariant,
} from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";
import {
  allowedRequestActions,
  filterRequestRows,
  isNeedsReview,
  parseRequestFilter,
  REQUEST_FILTERS,
  type RequestAction,
  type RequestFilter,
  type RequestQueueRow,
  type RequestStatus,
} from "./request-queue";
import { EMAIL_BUTTON, PromptDialog, toastResult } from "./ui";
import type { EmailActionResult } from "./view-types";

const FILTER_LABEL_KEY: Record<RequestFilter, MessageKey> = {
  pending: "emailSuper.filter.pending",
  needs_review: "emailSuper.filter.needs_review",
  approved: "emailSuper.filter.approved",
  rejected: "emailSuper.filter.rejected",
  revoked: "emailSuper.filter.revoked",
  all: "emailSuper.filter.all",
};

/** One empty state for every filter. */
const EMPTY_KEY = "emailSuper.request.empty_filter" as const;

const STATUS_LABEL_KEY: Record<RequestStatus, MessageKey> = {
  pending: "emailSuper.request.status.pending",
  approved: "emailSuper.request.status.approved",
  rejected: "emailSuper.request.status.rejected",
  revoked: "emailSuper.request.status.revoked",
};

const DONE_KEY: Record<RequestAction, MessageKey> = {
  approve: "emailSuper.request.done_approve",
  reject: "emailSuper.request.done_reject",
  revoke: "emailSuper.request.done_revoke",
  confirm_legacy: "emailSuper.request.done_confirm_legacy",
};

const ACTION_LABEL_KEY: Record<RequestAction, MessageKey> = {
  approve: "emailSuper.request.approve",
  reject: "emailSuper.request.reject",
  revoke: "emailSuper.request.revoke",
  confirm_legacy: "emailSuper.request.confirm_legacy",
};

function statusVariant(status: RequestStatus, needsReview: boolean): PlatformStatusVariant {
  if (needsReview) return "warning";
  switch (status) {
    case "pending":
      return "warning";
    case "approved":
      return "success";
    case "rejected":
    case "revoked":
      return "danger";
  }
}

function dateLabel(iso: string | null): string {
  return iso ? formatEmptyCell(iso.slice(0, 10)) : formatEmptyCell("");
}

type ReviewState = { row: RequestQueueRow; action: RequestAction } | null;

/**
 * Inbound address request queue. Platform scope loads each filter from the server.
 * Company scope filters the rows it was given, which are that company's requests only.
 */
export function RequestsQueue({
  initialRows,
  initialFilter,
  scopeTenantId,
}: {
  initialRows: RequestQueueRow[];
  initialFilter: RequestFilter;
  scopeTenantId?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [filter, setFilter] = useState<RequestFilter>(parseRequestFilter(initialFilter));
  const [platformRows, setPlatformRows] = useState<RequestQueueRow[]>(initialRows);
  const [pending, startTransition] = useTransition();
  const [review, setReview] = useState<ReviewState>(null);

  const rows = useMemo(
    () => (scopeTenantId ? filterRequestRows(initialRows, filter) : platformRows),
    [scopeTenantId, initialRows, platformRows, filter],
  );

  const filterOptions = REQUEST_FILTERS.map((value) => ({ value, label: t(FILTER_LABEL_KEY[value]) }));
  const emptyKey = EMPTY_KEY;
  const reviewAddress = review?.row.address ?? "";
  const reviewCompany = review?.row.companyName || review?.row.tenantId || "";

  function changeFilter(value: string) {
    const next = parseRequestFilter(value);
    setFilter(next);
    if (scopeTenantId) return;
    startTransition(async () => {
      const result = await requestListAction(next);
      if (result.ok) setPlatformRows(result.rows);
    });
  }

  function runReview(row: RequestQueueRow, action: RequestAction, reason?: string) {
    startTransition(async () => {
      let result: EmailActionResult;
      if (action === "approve") result = await approveRouteAction(row.id);
      else if (action === "reject") result = await rejectRouteAction(row.id, reason ?? "");
      else if (action === "revoke") result = await revokeRouteAction(row.id, reason ?? "");
      else result = await confirmLegacyRouteAction(row.id);
      toastResult(t, result, DONE_KEY[action]);
      if (result.ok) setReview(null);
      if (!scopeTenantId) {
        const refreshed = await requestListAction(filter);
        if (refreshed.ok) setPlatformRows(refreshed.rows);
      }
      router.refresh();
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <ErpDropdown
          id="email-request-filter"
          aria-label={t("emailSuper.request.filter_label")}
          value={filter}
          options={filterOptions}
          onChange={changeFilter}
          size="lg"
          disabled={pending}
          className="w-full sm:w-56"
        />
        <p className="text-xs text-muted-foreground">{t("emailSuper.request.count", { count: rows.length })}</p>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] p-6 text-center text-sm text-muted-foreground md:hidden">
          {t(emptyKey)}
        </p>
      ) : (
        <PlatformMobileCardList>
          {rows.map((row) => {
            const needsReview = isNeedsReview(row);
            return (
              <div key={row.id} className="flex min-w-0 flex-col gap-3 p-4">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all text-sm font-medium">{row.address}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{row.companyName || row.tenantId}</p>
                  </div>
                  <PlatformStatusLabel
                    label={needsReview ? t("emailSuper.request.needs_review") : t(STATUS_LABEL_KEY[row.requestStatus])}
                    variant={statusVariant(row.requestStatus, needsReview)}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("emailSuper.request.requested_by", {
                    email: formatEmptyCell(row.requestedByEmail),
                    date: dateLabel(row.requestedAt),
                  })}
                </p>
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
                  <ReviewButtons row={row} disabled={pending} onAction={(action) => setReview({ row, action })} />
                </div>
              </div>
            );
          })}
        </PlatformMobileCardList>
      )}

      <PlatformTableShell aria-label={t("emailSuper.request.table_label")} horizontalScroll={false} className="hidden md:block">
        <thead>
          <tr>
            <th className={PLATFORM_TABLE_HEAD}>{t("emailSuper.request.address")}</th>
            <th className={PLATFORM_TABLE_HEAD}>{t("emailSuper.request.company")}</th>
            <th className={PLATFORM_TABLE_HEAD}>{t("emailSuper.request.status_column")}</th>
            <th className={PLATFORM_TABLE_HEAD}>{t("emailSuper.request.requested")}</th>
            <th className={PLATFORM_TABLE_HEAD}>{t("emailSuper.request.reviewed_by")}</th>
            <th className={cn(PLATFORM_TABLE_HEAD, "text-right")}>{t("emailSuper.request.actions")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <PlatformTableEmptyRow colSpan={6}>{t(emptyKey)}</PlatformTableEmptyRow>
          ) : (
            rows.map((row) => {
              const needsReview = isNeedsReview(row);
              return (
                <tr key={row.id} className={PLATFORM_TABLE_ROW}>
                  <td className={cn(PLATFORM_TABLE_CELL, "break-all font-medium")}>{row.address}</td>
                  <td className={PLATFORM_TABLE_CELL}>{formatEmptyCell(row.companyName || row.tenantId)}</td>
                  <td className={PLATFORM_TABLE_CELL}>
                    <PlatformStatusLabel
                      label={needsReview ? t("emailSuper.request.needs_review") : t(STATUS_LABEL_KEY[row.requestStatus])}
                      variant={statusVariant(row.requestStatus, needsReview)}
                    />
                  </td>
                  <td className={PLATFORM_TABLE_CELL}>{dateLabel(row.requestedAt)}</td>
                  <td className={cn(PLATFORM_TABLE_CELL, "break-all text-muted-foreground")}>
                    {formatEmptyCell(row.reviewedByEmail)}
                  </td>
                  <td className={cn(PLATFORM_TABLE_CELL, "text-right")}>
                    <div className="flex flex-wrap justify-end gap-2">
                      <ReviewButtons
                        row={row}
                        disabled={pending}
                        compact
                        onAction={(action) => setReview({ row, action })}
                      />
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </PlatformTableShell>

      <ConfirmDialog
        open={review?.action === "approve"}
        onOpenChange={(open) => {
          if (!open) setReview(null);
        }}
        title={t("emailSuper.request.approve_title", { address: reviewAddress })}
        description={t("emailSuper.request.approve_body", { address: reviewAddress, company: reviewCompany })}
        confirmLabel={t("emailSuper.request.approve")}
        cancelLabel={t("emailSuper.common.cancel")}
        pending={pending}
        contentClassName="max-md:inset-0 max-md:h-dvh max-md:max-w-none max-md:rounded-none"
        onConfirm={() => {
          if (review) runReview(review.row, "approve");
        }}
      />

      <ConfirmDialog
        open={review?.action === "confirm_legacy"}
        onOpenChange={(open) => {
          if (!open) setReview(null);
        }}
        title={t("emailSuper.request.legacy_title", { address: reviewAddress })}
        description={t("emailSuper.request.legacy_body")}
        confirmLabel={t("emailSuper.request.confirm_legacy")}
        cancelLabel={t("emailSuper.common.cancel")}
        pending={pending}
        contentClassName="max-md:inset-0 max-md:h-dvh max-md:max-w-none max-md:rounded-none"
        onConfirm={() => {
          if (review) runReview(review.row, "confirm_legacy");
        }}
      />

      <PromptDialog
        open={review?.action === "reject"}
        onOpenChange={(open) => {
          if (!open) setReview(null);
        }}
        title={t("emailSuper.request.reject_title", { address: reviewAddress })}
        description={t("emailSuper.request.reject_body")}
        label={t("emailSuper.request.reason")}
        inputType="textarea"
        confirmLabel={t("emailSuper.request.reject")}
        confirmVariant="destructive"
        pending={pending}
        onSubmit={(reason) => {
          if (review) runReview(review.row, "reject", reason);
        }}
      />

      <PromptDialog
        open={review?.action === "revoke"}
        onOpenChange={(open) => {
          if (!open) setReview(null);
        }}
        title={t("emailSuper.request.revoke_title", { address: reviewAddress })}
        description={t("emailSuper.request.revoke_body")}
        label={t("emailSuper.request.reason")}
        inputType="textarea"
        confirmLabel={t("emailSuper.request.revoke")}
        confirmVariant="destructive"
        pending={pending}
        onSubmit={(reason) => {
          if (review) runReview(review.row, "revoke", reason);
        }}
      />
    </div>
  );
}

function ReviewButtons({
  row,
  disabled,
  onAction,
  compact = false,
}: {
  row: RequestQueueRow;
  disabled: boolean;
  onAction: (action: RequestAction) => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <>
      {allowedRequestActions(row).map((action) => (
        <Button
          key={action}
          type="button"
          size={compact ? "sm" : "default"}
          variant={action === "approve" || action === "confirm_legacy" ? "default" : "outline"}
          className={cn(EMAIL_BUTTON, !compact && "w-full sm:w-auto")}
          disabled={disabled}
          onClick={() => onAction(action)}
        >
          {t(ACTION_LABEL_KEY[action])}
        </Button>
      ))}
    </>
  );
}
