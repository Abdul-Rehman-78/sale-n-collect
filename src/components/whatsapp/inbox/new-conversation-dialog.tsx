"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Check, Loader2, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { useI18n } from "@/components/language-provider";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatDisplayPhoneInput, isValidPhone } from "@/lib/phone";
import { parsePkMobile } from "@/lib/phone-pk";
import { NotOnWhatsAppNotice } from "@/components/whatsapp/inbox/not-on-whatsapp-badge";
import { cn } from "@/lib/utils";

export type InboxContactOption = { id: string; name: string; phone: string };

const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";
const FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";

export function NewConversationDialog({
  open,
  busy,
  contacts,
  contactsLoading,
  onClose,
  onOpen,
}: {
  open: boolean;
  busy: boolean;
  contacts: InboxContactOption[];
  contactsLoading: boolean;
  onClose: () => void;
  onOpen: (phone: string, partyId?: string) => Promise<void>;
}) {
  const { t, dir } = useI18n();
  const phoneId = useId();
  const helpId = useId();
  const contactId = useId();
  const [phone, setPhone] = useState("");
  const [partyId, setPartyId] = useState("");
  const [touched, setTouched] = useState(false);
  const [unreachable, setUnreachable] = useState<Set<string>>(() => new Set());
  const contactOptions = useMemo(
    () => contacts.map((contact) => ({ value: contact.id, label: `${contact.name} · ${contact.phone}` })),
    [contacts],
  );
  const linked = partyId ? contacts.find((contact) => contact.id === partyId) : undefined;
  const hasPhone = Boolean(phone.trim());
  const valid = hasPhone && isValidPhone(phone);
  const showInvalid = touched && hasPhone && !valid;
  const typedDigits = useMemo(() => {
    const parsed = valid ? parsePkMobile(phone) : null;
    return parsed && parsed.ok && !parsed.blank ? parsed.e164.replace(/\D/g, "") : "";
  }, [phone, valid]);
  const notOnWhatsApp = Boolean(typedDigits) && unreachable.has(typedDigits);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch("/api/whatsapp/inbox/unreachable", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : []))
      .then((rows: unknown) => {
        if (Array.isArray(rows)) setUnreachable(new Set(rows.filter((row): row is string => typeof row === "string")));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [open]);
  const submit = () => {
    setTouched(true);
    if (busy || !valid) return;
    void onOpen(phone, partyId || undefined);
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value && !busy) onClose(); }}>
      <DialogContent
        dir={dir}
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted active:scale-[0.96] transition-transform max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] border-0 bg-card p-0 shadow-2xl sm:max-w-[min(30rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <header className="flex shrink-0 flex-col gap-3 px-6 pb-4 pt-4 pe-16 md:pt-6">
          <span aria-hidden="true" className="mx-auto h-1.5 w-10 rounded-full bg-border md:hidden" />
          <div className="flex items-center gap-3.5">
            <span
              aria-hidden="true"
              className="size-9 shrink-0 bg-[var(--color-forest)] dark:bg-[var(--color-lime)]"
              style={{
                mask: 'url("/branding/whatsapp-mono.svg") center / contain no-repeat',
                WebkitMask: 'url("/branding/whatsapp-mono.svg") center / contain no-repeat',
              }}
            />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">{t("inbox.new")}</DialogTitle>
            <DialogDescription className="sr-only">{t("inbox.newHint")}</DialogDescription>
          </div>
        </header>

        <div className="scrollbar-hide flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-6 pb-5 pt-1">
          <div>
            <label htmlFor={contactId} className={LABEL}>{t("inbox.savedContact")}</label>
            <ErpDropdown
              id={contactId}
              value={partyId}
              loading={contactsLoading}
              options={contactOptions}
              searchable
              searchPlaceholder={t("inbox.searchContacts")}
              matchTriggerWidth
              size="md"
              className="h-12 rounded-[14px] border-border bg-[var(--color-field)] px-3.5 text-[15px] font-medium"
              onChange={(id) => {
                setPartyId(id);
                setTouched(false);
                setPhone(formatDisplayPhoneInput(contacts.find((contact) => contact.id === id)?.phone ?? ""));
              }}
              placeholder={t("inbox.contact")}
            />
          </div>

          <div role="separator" aria-label={t("inbox.orLabel")} className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
            {t("inbox.orLabel")}
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
          </div>

          <div>
            <label htmlFor={phoneId} className={LABEL}>{t("inbox.phone")}</label>
            <div className="relative">
              <Phone aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" strokeWidth={1.8} />
              <Input
                id={phoneId}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                dir="ltr"
                value={phone}
                aria-invalid={showInvalid || undefined}
                aria-describedby={helpId}
                onChange={(event) => { setPartyId(""); setPhone(formatDisplayPhoneInput(event.target.value)); }}
                onBlur={() => setTouched(true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submit();
                  }
                }}
                placeholder="+92 300 1234567"
                className={cn(FIELD, "ps-11 tabular-nums", showInvalid && "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20")}
              />
            </div>
            <p id={helpId} role={showInvalid ? "alert" : undefined} className={cn("mt-2 flex items-center gap-1.5 text-[12.5px] leading-snug", showInvalid ? "font-medium text-destructive" : "text-muted-foreground")}>
              {linked && !showInvalid ? (
                <>
                  <Check className="size-3.5 shrink-0 text-[var(--color-forest)] dark:text-[var(--color-lime)]" strokeWidth={2.6} aria-hidden="true" />
                  <span className="min-w-0 truncate">{t("inbox.linkedTo")} <span className="font-semibold text-foreground">{linked.name}</span></span>
                </>
              ) : showInvalid ? t("inbox.numberInvalid") : t("inbox.numberHelp")}
            </p>
            {notOnWhatsApp && <NotOnWhatsAppNotice className="mt-3" />}
          </div>
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 md:pb-6">
          <Button variant="outline" className="h-12 rounded-[14px] px-5 text-[15px] font-semibold" onClick={onClose} disabled={busy}>
            {t("inbox.cancel")}
          </Button>
          <Button
            className="h-12 rounded-[14px] bg-[var(--color-forest)] px-5 text-[15px] font-semibold text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90 max-md:flex-1"
            disabled={busy || !valid}
            onClick={submit}
          >
            {busy ? <Loader2 className="size-[18px] animate-spin" aria-hidden="true" /> : null}
            {t("inbox.open")}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
