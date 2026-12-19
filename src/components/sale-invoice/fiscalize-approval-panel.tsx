"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Clock3, LockKeyhole, Pencil, Send, Undo2, X } from "lucide-react";
import {
  decideFiscalizeApproval,
  listInvoiceApprovers,
  getInvoiceFiscalizeApproval,
  requestFiscalizeApproval,
  withdrawFiscalizeApproval,
  type InvoiceApprover,
  type InvoiceFiscalizeApproval,
} from "@/actions/fiscalize-approvals";
import { submitSaleInvoiceToFbr, type SaveDocumentResult } from "@/actions/documents";
import { AppLink as Link } from "@/components/loading/app-link";
import { Spinner } from "@/components/ui/spinner";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DEFAULT_AVATAR_STYLE } from "@/lib/avatar-styles";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

type StepKind = "done" | "bad" | "wait" | "now" | "todo" | "locked";
type Step = { label: string; sub: string; kind: StepKind };

const STEP_CIRCLE: Record<StepKind, string> = {
  done: "border-[var(--color-forest)] bg-[var(--color-forest)] text-white",
  bad: "border-red-700 bg-red-700 text-white",
  wait: "border-amber-600 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  now: "border-foreground bg-card text-foreground",
  todo: "border-border bg-card text-muted-foreground",
  locked: "border-dashed border-muted-foreground/60 bg-muted text-muted-foreground",
};

const TONE: Record<string, string> = {
  none: "border-border bg-card",
  pending: "border-amber-300/70 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/20",
  rejected: "border-red-200 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/20",
  approved: "border-green-200 bg-green-50/70 dark:border-green-900/60 dark:bg-green-950/20",
};

function stamp(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Admin avatar (uploaded image, generated face, or initials) for the reviewer picker. */
function ReviewerAvatar({ admin, size }: { admin: InvoiceApprover; size: number }) {
  return (
    <DicebearAvatar
      userId={admin.id}
      avatarStyle={admin.avatarStyle}
      choice={admin.avatar}
      size={size}
      alt=""
      fallbackInitial={admin.name}
      className="shrink-0"
    />
  );
}

/** White placeholder with the same shape as the approval card while its data loads. */
function ApprovalSkeleton() {
  const bar = "rounded-md bg-foreground/[0.08]";
  return (
    <section className="mb-5 flex animate-pulse flex-col gap-6 rounded-[20px] border bg-card p-5 md:p-6" aria-busy="true" aria-label="Loading approval status" data-invoice-snapshot-ignore>
      <div className="flex flex-col md:flex-row">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex gap-3 pb-3 md:flex-1 md:flex-col md:gap-2.5 md:pb-0">
            <div className="flex flex-col items-center md:flex-row">
              {i > 0 && <span className="me-3.5 hidden h-0.5 flex-1 rounded bg-foreground/[0.08] md:block" />}
              <span className="size-[30px] shrink-0 rounded-full bg-foreground/[0.08]" />
              {i < 3 && <span className="ms-3.5 hidden h-0.5 flex-1 rounded bg-foreground/[0.08] md:block" />}
            </div>
            <div className={cn("flex flex-col gap-1.5", i > 0 && i < 3 && "md:items-center", i === 3 && "md:items-end")}>
              <span className={cn("h-4 w-24", bar)} />
              <span className={cn("h-3.5 w-32", bar)} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-8">
        <div className="flex flex-1 flex-col gap-2.5">
          <span className={cn("h-5 w-72 max-w-full", bar)} />
          <span className={cn("h-4 w-full max-w-lg", bar)} />
          <span className={cn("h-4 w-2/3 max-w-sm", bar)} />
        </div>
        <div className="flex w-full flex-col items-center gap-2.5 md:w-[300px]">
          <span className="h-12 w-full rounded-full bg-foreground/[0.08]" />
          <span className={cn("h-3.5 w-40", bar)} />
        </div>
      </div>
    </section>
  );
}

/** Four-step progress: horizontal from md up, vertical on phones. */
function ApprovalStepper({ steps }: { steps: Step[] }) {
  return (
    <ol className="m-0 flex list-none flex-col p-0 md:flex-row">
      {steps.map((step, index) => {
        const first = index === 0;
        const last = index === steps.length - 1;
        const leftDone = steps[index - 1]?.kind === "done";
        const lineBase = "hidden h-0.5 flex-1 rounded md:block";
        return (
          <li key={step.label} className="flex min-w-0 gap-3 md:flex-1 md:flex-col md:gap-2.5">
            <div className="flex flex-col items-center md:flex-row">
              {!first && <span className={cn(lineBase, "me-3.5", leftDone ? "bg-[var(--color-forest)]" : "bg-border")} aria-hidden />}
              <span className={cn("inline-flex size-[30px] shrink-0 items-center justify-center rounded-full border-2", STEP_CIRCLE[step.kind])}>
                {step.kind === "done" && <Check className="size-4" strokeWidth={3} aria-hidden />}
                {step.kind === "bad" && <X className="size-4" strokeWidth={3} aria-hidden />}
                {step.kind === "wait" && <Clock3 className="size-4" aria-hidden />}
                {step.kind === "locked" && <LockKeyhole className="size-3.5" aria-hidden />}
                {step.kind === "now" && <span className="size-2.5 rounded-full bg-current" aria-hidden />}
              </span>
              {!last && (
                <>
                  <span className={cn("min-h-3 w-0.5 flex-1 rounded md:hidden", step.kind === "done" ? "bg-[var(--color-forest)]" : "bg-border")} aria-hidden />
                  <span className={cn(lineBase, "ms-3.5", step.kind === "done" ? "bg-[var(--color-forest)]" : "bg-border")} aria-hidden />
                </>
              )}
            </div>
            <div className={cn("flex min-w-0 flex-col gap-0.5 pb-3 md:pb-0", last && "pb-0", !first && !last && "md:items-center md:text-center", last && "md:items-end md:text-right")}>
              <span className={cn("text-[15px] font-semibold leading-5", (step.kind === "locked" || step.kind === "todo") && "text-muted-foreground")}>{step.label}</span>
              <span className="text-[13px] leading-[18px] text-muted-foreground">{step.sub}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

type Props = {
  documentId: string;
  /** The signed-in user. Decides which side of the request they see (requester or assigned admin). */
  currentUserId?: string | null;
  /** Holders of the fiscalize key send directly. They only see requests waiting on them. */
  canFiscalize: boolean;
  /** Only posted invoices that FBR has not received yet. */
  eligible: boolean;
  disabled?: boolean;
  onSent: (result: SaveDocumentResult) => void;
  onDecided?: () => void;
  /** Tells the page whether this user's latest request is approved, so its Send to FBR button can unlock. */
  onApprovalStatus?: (status: string | null) => void;
  /** Opens the invoice editor, so a rejected invoice can be fixed right from the review card. */
  onEdit?: () => void;
  /** The page is refreshing (for example after saving an edit): buttons show a spinner. */
  loading?: boolean;
  /** Server-loaded data; when present the card renders at once with no fetch. */
  initial?: { approval: InvoiceFiscalizeApproval | null; admins: InvoiceApprover[] } | null;
};

/**
 * Fiscalization approval for one sale invoice.
 * - Requester (staff, or an admin without the fiscalize key): asks an admin, withdraws the request,
 *   sends to FBR once approved, or asks again after a rejection.
 * - Assigned admin: approves or marks not approved. Approving does not send the invoice.
 */
export function FiscalizeApprovalPanel({
  documentId,
  currentUserId,
  canFiscalize,
  eligible,
  disabled,
  onSent,
  onDecided,
  onApprovalStatus,
  onEdit,
  loading = false,
  initial,
}: Props) {
  const { t } = useI18n();
  const hasServerInitial = initial !== undefined && initial !== null;
  const [row, setRow] = useState<InvoiceFiscalizeApproval | null>(initial?.approval ?? null);
  const [admins, setAdmins] = useState<InvoiceApprover[]>(initial?.admins ?? []);
  const [loaded, setLoaded] = useState(hasServerInitial);
  const [syncing, setSyncing] = useState(!hasServerInitial);
  const [open, setOpen] = useState(false);
  const [assignee, setAssignee] = useState(initial?.admins[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [decisionNote, setDecisionNote] = useState("");
  const [pending, start] = useTransition();

  async function reload(alive: () => boolean = () => true) {
    const [approval, approvers] = await Promise.all([getInvoiceFiscalizeApproval(documentId), listInvoiceApprovers()]);
    if (!alive()) return;
    setRow(approval);
    setAdmins(approvers);
    setAssignee((current) => approvers.some((person) => person.id === current) ? current : approvers[0]?.id || "");
    setLoaded(true);
  }

  useEffect(() => {
    if (!eligible) return;
    if (hasServerInitial) {
      setRow(initial.approval ?? null);
      setAdmins(initial.admins ?? []);
      setAssignee((current) =>
        initial.admins.some((person) => person.id === current) ? current : initial.admins[0]?.id || "",
      );
      setLoaded(true);
      setSyncing(false);
      return;
    }
    let alive = true;
    setSyncing(true);
    void reload(() => alive)
      .catch(() => {
        if (alive) toast.error("Could not load approval status.");
      })
      .finally(() => {
        if (alive) setSyncing(false);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligible, documentId, hasServerInitial, initial]);

  const requesterStatus = row && currentUserId && row.requestedBy === currentUserId ? row.status : null;
  useEffect(() => {
    onApprovalStatus?.(requesterStatus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requesterStatus]);

  if (!eligible) return null;
  if (!loaded) return <ApprovalSkeleton />;

  const adminName = (id: string) => admins.find((a) => a.id === id)?.name ?? "a reviewer";
  const status = row?.status;
  const singleApprover = admins.length === 1 ? admins[0] : null;
  const selectedAdmin = admins.find((a) => a.id === assignee) ?? null;
  const isAssignee = Boolean(row && currentUserId && row.status === "pending" && row.assignedTo === currentUserId && canFiscalize);
  const isRequester = Boolean(row && currentUserId && row.requestedBy === currentUserId);

  if (row && row.assignedTo === currentUserId && !isRequester && !canFiscalize) {
    return <Link href={`/approvals/fiscalize/${row.id}`} className="mb-5 inline-flex min-h-11 items-center text-sm font-medium underline">Open review</Link>;
  }

  // Reviewers send directly; only assigned requests need their decision.
  if (canFiscalize && !isAssignee) return null;

  function decide(decision: "approve" | "reject") {
    if (!row) return;
    const approvalId = row.id;
    start(async () => {
      const result = await decideFiscalizeApproval(approvalId, decision, decision === "reject" ? decisionNote : "");
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(decision === "approve" ? "Approved." : "Marked as not approved.");
      setDecisionNote("");
      setRow((current) => current?.id === approvalId ? { ...current, status: decision === "approve" ? "approved" : "rejected", decisionNote: decision === "reject" ? decisionNote.trim() : "" } : current);
      onDecided?.();
      void reload().catch(() => toast.error("Could not refresh the approval status."));
    });
  }

  function withdraw() {
    if (!row) return;
    const approvalId = row.id;
    start(async () => {
      const result = await withdrawFiscalizeApproval(approvalId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Request withdrawn.");
      setRow((current) => current?.id === approvalId ? { ...current, status: "cancelled" } : current);
      onDecided?.();
      void reload().catch(() => toast.error("Could not refresh the approval status."));
    });
  }

  function submitRequest() {
    if (!assignee) {
      toast.error(t("teamAccess.chooseReviewer"));
      return;
    }
    start(async () => {
      const result = await requestFiscalizeApproval(documentId, assignee, note);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Sent for review.");
      setOpen(false);
      setNote("");
      onDecided?.();
      void reload().catch(() => toast.error("Could not refresh the approval status."));
    });
  }

  function sendToFbr() {
    start(async () => {
      const result = await submitSaleInvoiceToFbr(documentId, "online");
      onSent(result);
    });
  }

  // Assigned admin: the request is waiting for their decision.
  if (isAssignee && row) {
    return (
      <section className="invoice-panel mb-5 flex flex-col gap-2" aria-label="Fiscalize approval" data-invoice-snapshot-ignore>
        <p className="text-sm">
          {row.requesterName} asked you to approve sending this invoice to FBR
          {row.note ? `: “${row.note}”` : "."}
        </p>
        <Input
          aria-label="Reason for not approving (optional)"
          placeholder="Reason for the requester if not approving (optional)"
          value={decisionNote}
          maxLength={500}
          onChange={(event) => setDecisionNote(event.target.value)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="invoice-button" disabled={disabled || pending} onClick={() => decide("approve")}>
            Approve
          </Button>
          <Button type="button" variant="outline" className="invoice-button" disabled={disabled || pending} onClick={() => decide("reject")}>
            Not approved
          </Button>
          <Link href={`/approvals/fiscalize/${row.id}`} className="ms-auto text-sm font-medium text-[var(--color-ink)] hover:underline">
            Open review
          </Link>
        </div>
      </section>
    );
  }

  // Requester view: one card with progress, the reviewer's feedback and the single next action.
  const stage = status === "approved" && isRequester ? "approved"
    : status === "pending" && isRequester ? "pending"
    : status === "rejected" && isRequester ? "rejected"
    : "none";
  const reviewerAdmin = admins.find((a) => a.id === row?.assignedTo);
  const reviewer = adminName(row?.assignedTo ?? admins[0]?.id ?? "");
  const sentAt = stamp(row?.createdAt);
  const decidedAt = stamp(row?.decidedAt);
  const steps: Step[] = [
    { label: "Posted", sub: "Ready for review", kind: "done" },
    stage === "none"
      ? { label: "Review", sub: "Not requested yet", kind: "now" }
      : { label: "Review", sub: sentAt ? `Sent ${sentAt}` : "Sent", kind: "done" },
    stage === "pending" ? { label: "Reviewer decision", sub: `Waiting for ${reviewer}`, kind: "wait" }
      : stage === "rejected" ? { label: "Reviewer decision", sub: decidedAt ? `Not approved · ${decidedAt}` : "Not approved", kind: "bad" }
      : stage === "approved" ? { label: "Reviewer decision", sub: `Approved by ${reviewer}`, kind: "done" }
      : { label: "Reviewer decision", sub: "Not started", kind: "todo" },
    stage === "approved"
      ? { label: "Send to FBR", sub: "Ready to send", kind: "now" }
      : { label: "Send to FBR", sub: "Locked until approved", kind: "locked" },
  ];
  const awaitingEdit = stage === "rejected" && !row?.invoiceUpdatedSinceDecision;
  const reviewButtonLabel = status === "rejected" || status === "cancelled" ? "Send for review again" : "Send for review";
  const primary = "inline-flex h-12 items-center justify-center gap-2.5 rounded-full px-6 text-[15px] font-semibold";

  if (status === "used") {
    return <p className="mb-5 text-sm text-muted-foreground" data-invoice-snapshot-ignore>Approved and sent to FBR.</p>;
  }

  return (
    <section
      className={cn("mb-5 flex flex-col gap-6 rounded-[20px] border p-5 md:p-6", TONE[stage])}
      aria-label="Approval status"
      data-invoice-snapshot-ignore
    >
      <ApprovalStepper steps={steps} />

      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-8">
        <div className="flex min-w-0 flex-1 flex-col gap-3.5">
          {stage === "none" && (
            <div className="flex flex-col gap-1.5">
              <span className="text-lg font-semibold leading-6">
                {status === "cancelled" ? "Your last request was cancelled" : "This invoice needs reviewer approval before FBR"}
              </span>
              {!admins.length && <span className="max-w-xl text-sm leading-[21px] text-muted-foreground">{t("teamAccess.noReviewers")}</span>}
            </div>
          )}
          {stage === "pending" && (
            <div className="flex flex-col gap-1.5">
              <span className="text-lg font-semibold leading-6">Waiting for {reviewer}</span>
              <span className="max-w-xl text-sm leading-[21px] text-muted-foreground">
                {sentAt ? `Requested ${sentAt}. ` : ""}You will be notified when there is a decision. Editing the invoice now cancels this request.
              </span>
            </div>
          )}
          {stage === "rejected" && (
            <div className="flex max-w-xl flex-col gap-2.5 rounded-2xl border border-red-200 bg-card px-4 py-3 dark:border-red-900/60">
              <div className="flex items-start gap-3">
                <DicebearAvatar
                  userId={reviewerAdmin?.id ?? row?.assignedTo ?? "admin"}
                  avatarStyle={reviewerAdmin?.avatarStyle ?? DEFAULT_AVATAR_STYLE}
                  choice={reviewerAdmin?.avatar}
                  size={36}
                  alt=""
                  fallbackInitial={reviewer}
                  className="shrink-0"
                />
                <div className="flex min-w-0 flex-col">
                  <span className="text-[13px] leading-[18px] text-muted-foreground">
                    {reviewer} did not approve{decidedAt ? ` · ${decidedAt}` : ""}
                  </span>
                  <span className="text-lg font-semibold leading-6 [overflow-wrap:anywhere]">
                    {row?.decisionNote ? `“${row.decisionNote}”` : "No reason given."}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-red-100 pt-2.5 text-[13px] text-muted-foreground dark:border-red-900/40">
                <span className="font-semibold text-foreground">Next:</span>
                <span className="inline-flex items-center gap-1.5"><span className="inline-flex size-5 items-center justify-center rounded-full bg-foreground text-[11px] font-bold text-background">1</span>Edit the invoice</span>
                <span aria-hidden>→</span>
                <span className="inline-flex items-center gap-1.5"><span className="inline-flex size-5 items-center justify-center rounded-full bg-foreground text-[11px] font-bold text-background">2</span>Send for review again</span>
              </div>
            </div>
          )}
          {stage === "approved" && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-lg font-semibold leading-6">Approved by {reviewer}</span>
              <Button type="button" variant="ghost" className="h-8 px-2 text-sm font-medium text-muted-foreground underline underline-offset-4" disabled={disabled || pending} onClick={withdraw}>
                Cancel approval
              </Button>
            </div>
          )}
        </div>

        <div className="flex w-full shrink-0 flex-col gap-2.5 md:w-[300px]">
          {stage === "none" && (
            <>
              <Button type="button" className={cn(primary, "invoice-button")} disabled={disabled || !admins.length} onClick={() => setOpen(true)}>
                <Send className="size-[18px]" />{reviewButtonLabel}
              </Button>
              {singleApprover && <span className="text-center text-[13px] leading-[18px] text-muted-foreground">Reviewer: {singleApprover.name}</span>}
            </>
          )}
          {stage === "pending" && (
            <>
              <Button type="button" variant="outline" className={cn(primary, "invoice-button")} disabled={disabled || pending} onClick={withdraw}>
                <Undo2 className="size-[18px]" />Withdraw request
              </Button>
              <span className="text-center text-[13px] leading-[18px] text-muted-foreground">Send to FBR is locked while in review</span>
            </>
          )}
          {stage === "rejected" && (
            <>
              <Button type="button" variant={awaitingEdit ? "default" : "outline"} className={cn(primary, "invoice-button")} disabled={disabled || syncing || !onEdit} onClick={() => onEdit?.()}>
                {syncing || loading ? <Spinner className="size-[18px]" /> : <Pencil className="size-[18px]" />}Edit invoice
              </Button>
              <span
                className="block"
                title={awaitingEdit ? "Edit and save the invoice to send it for review again" : undefined}
              >
                <Button
                  type="button"
                  variant={awaitingEdit ? "secondary" : "default"}
                  className={cn(primary, "invoice-button w-full", awaitingEdit && "border-0 bg-foreground/10 text-muted-foreground grayscale")}
                  disabled={disabled || syncing || !admins.length || awaitingEdit}
                  onClick={() => setOpen(true)}
                >
                  {syncing || loading ? <Spinner className="size-[18px]" /> : <Send className="size-[18px]" />}{reviewButtonLabel}
                </Button>
              </span>
            </>
          )}
          {stage === "approved" && (
            <>
              <Button type="button" className={cn(primary, "invoice-button")} disabled={disabled || pending} onClick={sendToFbr}>
                <Send className="size-[18px]" />Send to FBR
              </Button>
            </>
          )}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send for review</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {singleApprover ? (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
                <ReviewerAvatar admin={singleApprover} size={36} />
                <div className="flex min-w-0 flex-col">
                  <span className="text-xs text-muted-foreground">Reviewer</span>
                  <span className="truncate text-sm font-semibold">{singleApprover.name}</span>
                </div>
              </div>
            ) : (
              <ErpDropdown
                aria-label="Approver"
                size="lg"
                value={assignee}
                onChange={setAssignee}
                options={admins.map((a) => ({ value: a.id, label: a.name, leadingIcon: <ReviewerAvatar admin={a} size={32} /> }))}
                placeholder={t("teamAccess.chooseReviewer")}
                leadingIcon={selectedAdmin ? <ReviewerAvatar admin={selectedAdmin} size={28} /> : undefined}
                matchTriggerWidth
              />
            )}
            <Input
              aria-label="Note for the reviewer"
              placeholder="Note (optional)"
              className="h-11"
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" className="h-10" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" className="h-10" disabled={pending || !assignee} onClick={submitRequest}>Send request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
