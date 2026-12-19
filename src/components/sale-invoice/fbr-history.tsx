"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, CircleHelp, Clock3, Copy, Download, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { groupFbrHistory } from "@/lib/fbr-history";
import { fbrLogResponseText } from "@/lib/fbr-audit-trail-text";
import { getFbrAuditTrailText } from "@/actions/fbr-audit-trail";
import type { FbrSubmissionLog } from "@/types/database";

export async function copyInvoiceText(text: string) {
  try { await navigator.clipboard.writeText(text); toast.success("Copied"); }
  catch { toast.error("Could not copy. Select the text and copy it manually."); }
}

function prettyPayload(value: string) {
  try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; }
}

export function FbrHistory({
  logs,
  fileName,
  documentType,
  documentId,
  canDownloadAuditTrail,
}: {
  logs: FbrSubmissionLog[];
  fileName: string;
  documentType: string;
  documentId: string;
  /** Server-computed: company FBR audit trail switch is on for this user. */
  canDownloadAuditTrail: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const groups = groupFbrHistory(logs);
  if (!groups.length) return null;
  async function loadAuditTrail(): Promise<string | null> {
    const result = await getFbrAuditTrailText(documentType, documentId);
    if (!result.ok) { toast.error(result.message); return null; }
    return result.text;
  }
  async function copyAuditTrail() {
    const text = await loadAuditTrail();
    if (text !== null) await copyInvoiceText(text);
  }
  async function download() {
    const text = await loadAuditTrail();
    if (text === null) return;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `${fileName}_fbr-audit-trail.txt`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="invoice-panel invoice-history">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-medium">FBR history</h2><p className="mt-1 text-xs text-muted-foreground">{groups.length} submission {groups.length === 1 ? "attempt" : "attempts"}</p></div>{canDownloadAuditTrail && <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="invoice-button" onClick={() => void copyAuditTrail()}><Copy className="size-4" />Copy complete audit trail</Button><Button type="button" variant="outline" className="invoice-button" onClick={() => void download()}><Download className="size-4" />Download audit trail</Button></div>}</div>
      <div className="space-y-2">{(showAll ? groups : groups.slice(0, 3)).map((group) => {
        const last = group.logs.at(-1)!;
        const outcome = last.summary.outcome;
        const Icon = outcome === "success" ? CheckCircle2 : outcome === "failed" ? XCircle : outcome === "provisional" ? Clock3 : CircleHelp;
        const label = outcome === "success" ? `${last.summary.phase === "Validate" ? "Validation" : "Submission"} successful` : outcome === "failed" ? "Submission failed" : outcome === "provisional" ? "Saved provisionally" : "Response recorded";
        return <details key={group.attemptNumber} className="invoice-history-attempt rounded-2xl bg-muted/45">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4"><Icon className={`size-4 shrink-0 ${outcome === "success" ? "text-[var(--color-success)]" : outcome === "failed" ? "text-destructive" : "text-muted-foreground"}`} /><div className="min-w-0 flex-1"><p className="text-sm font-medium">{label} <span className="ml-2 text-xs font-normal text-muted-foreground">Attempt {group.attemptNumber}</span></p><time dateTime={group.submittedAt} suppressHydrationWarning className="mt-1 block text-xs text-muted-foreground">{new Date(group.submittedAt).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" })}</time></div><ChevronDown className="size-4 shrink-0 text-muted-foreground" /></summary>
          <div className="space-y-4 border-t border-border/50 px-4 pb-4 pt-4">{group.logs.map(({ log, summary }) => <div key={log.id}>
            <div className="flex flex-wrap items-center gap-2 text-xs"><span className="font-medium">{summary.phase}</span><span className={summary.outcome === "failed" ? "text-destructive" : "text-muted-foreground"}>{summary.outcome === "success" ? "Accepted" : summary.outcome === "failed" ? "Rejected" : summary.outcome === "provisional" ? "Provisional" : "Details available below"}</span></div>
            {summary.errors.map((error, i) => <p key={i} className="mt-2 text-sm text-destructive [overflow-wrap:anywhere]">{error.line && `Item ${error.line}: `}{error.code && `${error.code} · `}{error.message}</p>)}
            <details className="mt-3"><summary className="cursor-pointer text-xs font-medium text-muted-foreground">Technical details</summary><p className="my-3 text-xs text-muted-foreground">HTTP {log.httpStatus || "—"} · {log.submittedAt}</p>
              {[["Request", prettyPayload(log.requestPayload)], ["Response", fbrLogResponseText(log)]].map(([label, text]) => <div key={label} className="mt-3 min-w-0"><div className="mb-2 flex items-center justify-between"><p className="text-xs font-medium">{label}</p><Button type="button" variant="ghost" className="invoice-button" onClick={() => void copyInvoiceText(text)} aria-label={`Copy ${label.toLowerCase()}`}><Copy className="size-3.5" />Copy</Button></div><pre className="scrollbar-hide max-h-64 overflow-auto rounded-xl bg-[var(--color-field)] p-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</pre></div>)}
            </details>
          </div>)}</div>
        </details>;
      })}</div>
      {groups.length > 3 && <Button type="button" variant="ghost" className="invoice-button mt-3" onClick={() => setShowAll(!showAll)}>{showAll ? "Show recent attempts" : `Show all ${groups.length} attempts`}</Button>}
    </section>
  );
}
