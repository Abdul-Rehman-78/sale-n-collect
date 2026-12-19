"use client";

import { useI18n } from "@/components/language-provider";
import { documentValidationMessage } from "@/lib/i18n/document-validation-copy";
import type { FbrValidationIssue } from "@/lib/fbr-validation";
import type { InvoiceMode } from "@/lib/sale-invoice-workflow";
import { cn } from "@/lib/utils";

export function InvoiceIssuesAlert({
  issues,
  error,
  mode,
  partyKind,
  onLocateIssue,
  checkDetailsLabel,
}: {
  issues: FbrValidationIssue[];
  error: string | null;
  mode: InvoiceMode;
  partyKind?: "customer" | "vendor" | null;
  onLocateIssue: (issue: FbrValidationIssue) => void;
  /** When set, used instead of `invoice.checkDetails` (purchase/sale documents). */
  checkDetailsLabel?: string;
}) {
  const { t, dir } = useI18n();
  const rtl = dir === "rtl";

  if (!issues.length && !error) return null;

  const summary = error && issues.length === 0 ? error : null;
  const heading =
    mode === "review" ? t("invoice.checkBeforeComplete") : (checkDetailsLabel ?? t("invoice.checkDetails"));

  return (
    <div
      className="invoice-issues mb-5 rounded-2xl border border-destructive/20 bg-destructive/5 px-5 py-4"
      role="alert"
    >
      <h2 className={cn("text-sm font-medium text-destructive", rtl && "text-end")}>{heading}</h2>
      {summary ? (
        <p
          className={cn("mt-2 text-sm text-destructive [overflow-wrap:anywhere]", rtl && "text-end")}
          dir="auto"
        >
          {summary}
        </p>
      ) : null}
      {issues.length > 0 ? (
        <ul className={cn("space-y-1", summary ? "mt-2" : "mt-2")}>
          {issues.map((issue, i) => (
            <li key={`${issue.code}-${issue.field ?? "f"}-${issue.lineIndex ?? "doc"}-${i}`}>
              {issue.field === "accountMappings" ? (
                <div className={cn("py-1 text-sm text-destructive", rtl ? "text-end" : "text-left")}>
                  <span>{documentValidationMessage(issue, t, partyKind)}</span>
                </div>
              ) : (
                <button
                  type="button"
                  className={cn(
                    "min-h-9 w-full cursor-pointer text-sm text-destructive underline-offset-4 hover:underline",
                    rtl ? "text-end" : "text-left",
                  )}
                  onClick={() => onLocateIssue(issue)}
                >
                  {documentValidationMessage(issue, t, partyKind)}
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
