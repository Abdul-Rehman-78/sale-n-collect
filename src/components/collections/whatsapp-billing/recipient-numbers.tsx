"use client";

import { useEffect, useRef, useState } from "react";
import { updateWhatsAppBillingPhone } from "@/actions/whatsapp-billing";
import { Input } from "@/components/ui/input";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { ERP_FORM_FIELD, ERP_FORM_LABEL } from "@/components/ui/erp-form-dialog";
import { cn } from "@/lib/utils";
import { billingPhone } from "@/lib/collections/whatsapp-billing/phone";
import { INVALID_MOBILE_MESSAGE } from "@/lib/phone-pk";
import type { BillingSelectionRow } from "@/lib/collections/whatsapp-billing/types";
import { BillingButton, errorText } from "./billing-ui";
import { NotOnWhatsAppBadge } from "@/components/whatsapp/inbox/not-on-whatsapp-badge";
import { useNotOnWhatsApp } from "@/components/whatsapp/use-not-on-whatsapp";

export function RecipientNumbers({ rows, onReady }: { rows: BillingSelectionRow[]; onReady: (ready: boolean) => void }) {
  const notOnWhatsApp = useNotOnWhatsApp();
  const [saved, setSaved] = useState(() => Object.fromEntries(rows.map(row => [row.id, row.phone ?? ""])));
  const [drafts, setDrafts] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const lock = useRef(false);
  const ready = !saving && rows.every(row => drafts[row.id] === saved[row.id] && billingPhone(saved[row.id]).ok);
  useEffect(() => { onReady(ready); return () => onReady(false); }, [ready, onReady]);
  async function save(row: BillingSelectionRow) {
    if (lock.current) return;
    const phone = drafts[row.id];
    if (!billingPhone(phone).ok) { setErrors(current => ({ ...current, [row.id]: INVALID_MOBILE_MESSAGE })); return; }
    lock.current = true; setSaving(row.id);
    try {
      await updateWhatsAppBillingPhone(row.id, phone, false);
      setSaved(current => ({ ...current, [row.id]: phone }));
      setErrors(current => ({ ...current, [row.id]: "" }));
    } catch (err) { setErrors(current => ({ ...current, [row.id]: errorText(err) })); }
    finally { setSaving(null); lock.current = false; }
  }
  return <section aria-label="Recipient numbers">
    <p className={ERP_FORM_LABEL}>Recipient WhatsApp number{rows.length === 1 ? "" : "s"}</p>
    {/* The focus ring (ring-4) extends 4px outside each field; p-1 keeps it inside the scroll area, and -m-1 keeps the alignment. */}
    <div className={cn("space-y-3", rows.length > 3 && "-m-1 max-h-72 overflow-y-auto p-1 scrollbar-hide")}>{rows.map(row => <div key={row.id}>
      <div className="mb-1.5 flex items-center gap-2.5">
        <PartyAvatar name={row.partyName} phone={row.phone} className="size-7" />
        <label htmlFor={`recipient-phone-${row.id}`} className="min-w-0 flex-1 break-words text-[13px] font-medium">{row.partyName} <span className="text-muted-foreground">· {row.invoiceNo}</span>{notOnWhatsApp(drafts[row.id]) ? <NotOnWhatsAppBadge compact className="ms-2 align-middle" /> : null}</label>
      </div>
      <div className="flex items-center gap-2"><Input id={`recipient-phone-${row.id}`} aria-label={`WhatsApp number for ${row.partyName} · ${row.invoiceNo}`} aria-invalid={Boolean(errors[row.id])} aria-describedby={errors[row.id] ? `recipient-error-${row.id}` : undefined} className={cn(ERP_FORM_FIELD, "min-w-0 flex-1 tabular-nums")} value={drafts[row.id]} disabled={Boolean(saving)} inputMode="tel" autoComplete="tel" placeholder="0300 1234567 or +971 50 123 4567" onChange={event => { setDrafts(current => ({ ...current, [row.id]: event.target.value })); setErrors(current => ({ ...current, [row.id]: "" })); onReady(false); }} />
      {drafts[row.id] !== saved[row.id] ? <BillingButton disabled={Boolean(saving)} onClick={() => void save(row)} className="h-12 rounded-[14px] px-4 text-[13px] font-semibold md:h-12">{saving === row.id ? "Saving…" : "Save number"}</BillingButton> : <span className="px-1 text-xs font-medium text-muted-foreground">Saved</span>}</div>
      {errors[row.id] ? <p id={`recipient-error-${row.id}`} role="alert" className="mt-1.5 text-xs text-destructive">{errors[row.id]}</p> : null}
    </div>)}</div>
    <p role="status" className="mt-2 text-xs text-muted-foreground">{ready ? "Numbers are saved to the invoice contact before sending." : "Save recipient numbers to enable sending."}</p>
  </section>;
}
