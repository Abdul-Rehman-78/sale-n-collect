"use client";

import { useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import { approvePlatformRequest } from "@/actions/platform";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";

export function ApprovalDecisionDialog({ request, onClose }: { request: { id: string; title: string; companyName: string; status: "approved" | "rejected" } | null; onClose: () => void }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const rejecting = request?.status === "rejected";
  return <Dialog open={Boolean(request)} onOpenChange={(open) => { if (!open && !pending) onClose(); }}><DialogContent className="flex max-h-[100dvh] w-full max-w-full flex-col overflow-y-auto rounded-none border-0 p-6 sm:max-h-[calc(100dvh-2rem)] sm:max-w-lg sm:rounded-3xl sm:border" showCloseButton={!pending}><DialogHeader><DialogTitle>{rejecting ? "Reject request" : "Approve request"}</DialogTitle><DialogDescription>{request?.title} · {request?.companyName}</DialogDescription></DialogHeader><form noValidate className="space-y-5" onSubmit={(event) => {
    event.preventDefault(); if (!request) return;
    if (rejecting && !note.trim()) { setError("Enter a reason so the company can correct its request."); noteRef.current?.focus(); return; }
    start(async () => {
      try {
        const result = await approvePlatformRequest(request.id, request.status, note);
        if (!result.ok) { setError(result.message); return; }
        toast.success(rejecting ? "Request rejected with feedback" : "Request approved"); onClose(); router.refresh({ feedback: "silent" });
      } catch { setError("The decision could not be saved. Try again."); }
    });
  }}><Field data-invalid={Boolean(error)}><FieldLabel htmlFor="review-note">{rejecting ? "Reason for rejection" : "Reviewer note"}{!rejecting && <span className="font-normal text-muted-foreground">Optional</span>}</FieldLabel><Textarea ref={noteRef} id="review-note" value={note} onChange={(event) => { setNote(event.target.value); setError(""); }} disabled={pending} rows={4} className="min-h-28 rounded-xl bg-[var(--color-field)] p-3" aria-invalid={Boolean(error)} aria-describedby={error ? "review-note-error" : undefined} />{error && <FieldError id="review-note-error">{error}</FieldError>}</Field><p className="text-xs leading-relaxed text-muted-foreground">The company will see this decision and your note. Approval records the review; configuration changes are handled separately.</p><DialogFooter className="gap-2"><Button type="button" variant="outline" className="min-h-11 px-4" disabled={pending} onClick={onClose}>Cancel</Button><Button type="submit" variant={rejecting ? "destructive" : "default"} className="min-h-11 px-4" disabled={pending}>{pending ? "Saving…" : rejecting ? "Reject request" : "Approve request"}</Button></DialogFooter></form></DialogContent></Dialog>;
}
