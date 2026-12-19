"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { saveReceivableMissingDetails } from "@/actions/collections";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ReceivableListRow } from "@/actions/collections";
import { ATTENTION_FIELD_LABEL, attentionFields, type AttentionField } from "@/lib/collections/attention";
import { ERP_FOREST_ACTION_BTN } from "./receivable-row-actions";
import { cn } from "@/lib/utils";
import { PartyAvatar } from "./party-avatar";
import { formatDisplayPhoneInput } from "@/lib/phone";

export type MissingDetailsTarget = {
  id: string;
  referenceNo: string;
  partyName: string;
  sourceDocumentNo: string;
  missing: AttentionField[];
};

/** The dialog target for a row, or null when nothing is missing. */
export function missingDetailsTargetFor(row: ReceivableListRow): MissingDetailsTarget {
  return {
    id: row.id,
    referenceNo: row.referenceNo,
    partyName: row.partyName,
    sourceDocumentNo: row.sourceDocumentNo ?? "",
    missing: attentionFields(row),
  };
}

/** Asks for only the details a linked receivable is missing. Saves to the receivable, never to the party. */
export function ReceivableMissingDetailsDialog({
  target,
  onOpenChange,
  onSaved,
}: {
  target: MissingDetailsTarget | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const missing = target?.missing ?? [];

  useEffect(() => {
    setEmail("");
    setPhone("");
    setError(null);
  }, [target?.id]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!target) return;
    setError(null);
    const payload: { id: string; contactEmail?: string; contactPhone?: string } = { id: target.id };
    if (missing.includes("email")) payload.contactEmail = email;
    if (missing.includes("phone")) payload.contactPhone = phone;
    setSaving(true);
    try {
      const result = await saveReceivableMissingDetails(payload);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success(result.message);
      onSaved();
      onOpenChange(false);
    } catch {
      setError("Could not save the details. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const FIELD = "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";
  const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(open) => {
        if (!open) {
          setError(null);
          setEmail("");
          setPhone("");
        }
        onOpenChange(open);
      }}
    >
      <DialogContent
        dir="ltr"
        lang="en"
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className="md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(42rem,calc(100vw-2rem))] max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]"
      >
        <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[264px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
          <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">Add missing details</DialogTitle>
            <DialogDescription className="sr-only">Add the details this receivable is missing.</DialogDescription>
          </header>

          <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
            <div className="flex items-center gap-3">
              <PartyAvatar name={target?.partyName ?? ""} className="size-12 shrink-0" />
              <div className="min-w-0">
                <p className="break-words text-base font-semibold leading-tight">{target?.partyName}</p>
                <p className="mt-0.5 text-[13px] tabular-nums text-white/80">{target?.referenceNo}</p>
              </div>
            </div>
            {target?.sourceDocumentNo ? (
              <div className="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3.5">
                <span className="text-[13.5px] text-white/85">From</span>
                <span className="text-sm font-semibold tabular-nums">{target.sourceDocumentNo}</span>
              </div>
            ) : null}
            <div className="md:mt-auto">
              <p className="mb-2.5 text-[13px] text-white/80">Missing</p>
              <ul className="flex flex-col gap-2">
                {missing.map((field) => (
                  <li key={field} className="flex items-center gap-2.5 text-[13.5px]">
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#ffd479]" />
                    {ATTENTION_FIELD_LABEL[field]}
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <form id="receivable-missing-details-form" onSubmit={submit} className="scrollbar-hide flex min-h-0 flex-col gap-5 px-6 py-5 md:col-start-2 md:row-start-2 md:overflow-y-auto md:px-8 md:pb-2 md:pt-6">
            {missing.includes("email") ? (
              <label className="block">
                <span className={LABEL}>{ATTENTION_FIELD_LABEL.email}</span>
                <Input type="email" inputMode="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className={FIELD} required placeholder="client@example.com" />
              </label>
            ) : null}
            {missing.includes("phone") ? (
              <label className="block">
                <span className={LABEL}>{ATTENTION_FIELD_LABEL.phone}</span>
                <Input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(formatDisplayPhoneInput(event.target.value))} className={FIELD} required placeholder="03xx xxxxxxx" />
              </label>
            ) : null}
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          </form>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
            <Button type="button" variant="outline" className="h-12 rounded-[14px] px-5 text-[15px] font-semibold" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" form="receivable-missing-details-form" className={cn(ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")} disabled={saving || !missing.length}>
              {saving ? "Saving…" : "Save details"}
            </Button>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
