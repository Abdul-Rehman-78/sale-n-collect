"use client";

import { useCallback, useEffect, useState } from "react";
import {
  loadDocumentEmailThreadAction,
  type DocumentThreadEntry,
} from "@/actions/email-center/document-thread";
import { useI18n } from "@/components/language-provider";
import { EmailSectionCard, EmailStatusBadge } from "@/components/email-center/ui";
import { messageStatusTone } from "@/components/email-center/document/message-status-tone";
import { formatThreadWhen } from "@/components/email-center/document/thread-format";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import type { EmailMessageStatus } from "@/lib/email-center/contracts";
import type { MessageKey } from "@/lib/i18n/message-keys";

const STATUS_KEY: Record<EmailMessageStatus, MessageKey> = {
  queued: "emailThread.status.queued",
  sent: "emailThread.status.sent",
  delivered: "emailThread.status.delivered",
  opened: "emailThread.status.opened",
  received: "emailThread.status.received",
  bounced: "emailThread.status.bounced",
  complained: "emailThread.status.complained",
  failed: "emailThread.status.failed",
  blocked: "emailThread.status.blocked",
};

type PanelState =
  | { kind: "loading" }
  | { kind: "ready"; entries: DocumentThreadEntry[] }
  | { kind: "error" };

const inFlightThreads = new Map<string, Promise<DocumentThreadEntry[]>>();

function fetchDocumentEmailThread(documentType: string, documentId: string, attempt: number): Promise<DocumentThreadEntry[]> {
  const key = `${documentType}:${documentId}:${attempt}`;
  const existing = inFlightThreads.get(key);
  if (existing) return existing;
  const req = loadDocumentEmailThreadAction(documentType, documentId).finally(() => {
    inFlightThreads.delete(key);
  });
  inFlightThreads.set(key, req);
  return req;
}

/**
 * Ledger rows for one saved document: outbound sends and inbound replies. Loaded through
 * the thread action, which enforces the document's view permission. Mount only on saved documents.
 */
export function EmailThreadPanel({
  documentType,
  documentId,
  className,
  initialEntries,
}: {
  documentType: string;
  documentId: string;
  className?: string;
  /** Server-preloaded ledger entries so the panel renders immediately with zero mount fetch. */
  initialEntries?: DocumentThreadEntry[];
}) {
  const { t, locale } = useI18n();
  const hasServerEntries = initialEntries !== undefined;
  const [state, setState] = useState<PanelState>(() =>
    hasServerEntries ? { kind: "ready", entries: initialEntries } : { kind: "loading" },
  );
  /** Bumped by Retry so the load effect runs again for the same document. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (hasServerEntries && attempt === 0) {
      setState({ kind: "ready", entries: initialEntries });
      return;
    }
    let cancelled = false;
    setState({ kind: "loading" });
    fetchDocumentEmailThread(documentType, documentId, attempt)
      .then((entries) => {
        if (!cancelled) setState({ kind: "ready", entries });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [documentType, documentId, attempt, hasServerEntries, initialEntries]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  return (
    <EmailSectionCard
      title={t("emailThread.title")}
      className={cn("[&_h2]:text-lg [&_h2]:font-bold [&_h2]:tracking-normal", className)}
    >
      {state.kind === "loading" ? (
        <div role="status" aria-live="polite" className="space-y-3">
          <span className="sr-only">{t("emailThread.loading")}</span>
          <div aria-hidden className="space-y-2">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        </div>
      ) : null}

      {state.kind === "error" ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-sm text-destructive">
            {t("emailThread.loadFailed")}
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 md:min-h-8"
            onClick={retry}
          >
            {t("emailThread.retry")}
          </Button>
        </div>
      ) : null}

      {state.kind === "ready" && state.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("emailThread.empty")}</p>
      ) : null}

      {state.kind === "ready" && state.entries.length > 0 ? (
        <ul className="divide-y divide-border">
          {state.entries.map((entry) => (
            <li key={entry.id} className="flex min-w-0 flex-col gap-1 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {entry.direction === "inbound"
                    ? t("emailThread.direction.inbound")
                    : t("emailThread.direction.outbound")}
                </span>
                <EmailStatusBadge
                  tone={messageStatusTone(entry.status)}
                  label={t(STATUS_KEY[entry.status])}
                />
              </div>
              <p className="truncate text-sm font-medium text-foreground">{entry.subject || "—"}</p>
              <p className="truncate text-xs text-muted-foreground">
                {entry.direction === "inbound"
                  ? `${t("emailThread.from")} ${entry.fromEmail}`
                  : `${t("emailThread.to")} ${entry.toEmails.join(", ")}`}
              </p>
              {entry.failureMessage ? (
                <p className="text-xs text-destructive">{entry.failureMessage}</p>
              ) : null}
              <time dateTime={entry.createdAt} className="text-xs text-muted-foreground">
                {formatThreadWhen(entry.sentAt ?? entry.createdAt, locale)}
              </time>
            </li>
          ))}
        </ul>
      ) : null}
    </EmailSectionCard>
  );
}
