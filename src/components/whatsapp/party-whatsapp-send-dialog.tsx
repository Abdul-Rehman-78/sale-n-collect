"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  loadPartyWhatsAppSheetAction,
  sendPartyWhatsAppDocumentsAction,
} from "@/actions/party-whatsapp-send";
import { useI18n } from "@/components/language-provider";
import { cn } from "cn";
import { WhatsAppChatPreview } from "@/components/superadmin/templates/whatsapp-chat-preview";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { parsePkMobile } from "@/lib/phone-pk";
import { PARTY_DOCUMENT_SEND_LIMIT } from "@/lib/whatsapp/party-document-rules";
import type {
  PartyDocumentSendStatus,
  PartyWhatsAppBlock,
  PartyWhatsAppSheet,
} from "@/lib/whatsapp/party-document-rules";
import { fillPartyDocumentBody } from "@/lib/whatsapp/templates";
import { NotOnWhatsAppNotice } from "@/components/whatsapp/inbox/not-on-whatsapp-badge";
import { useNotOnWhatsApp } from "@/components/whatsapp/use-not-on-whatsapp";

const BLOCK_KEYS: Record<PartyWhatsAppBlock, MessageKey> = {
  not_approved: "partyWhatsapp.notApproved",
  company_not_ready: "partyWhatsapp.notReady",
  disabled: "partyWhatsapp.disabled",
  unconfigured: "partyWhatsapp.unconfigured",
};

function isSheet(value: PartyWhatsAppSheet | { ok: false; message: string }): value is PartyWhatsAppSheet {
  return "documents" in value;
}

export function PartyWhatsAppSendButton({
  partyId,
  partyName,
}: {
  partyId: string;
  partyName: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<PartyWhatsAppSheet | null>(null);
  const [phone, setPhone] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, { status: PartyDocumentSendStatus; message?: string }>>({});
  const [capNote, setCapNote] = useState(false);
  const [pending, start] = useTransition();

  const notOnWhatsApp = useNotOnWhatsApp(Boolean(sheet))(phone);
  const phoneState = parsePkMobile(phone);
  const phoneReady = phoneState.ok && !phoneState.blank;
  const focused = sheet?.documents.find((row) => row.id === focusedId) ?? sheet?.documents.find((row) => selected.includes(row.id)) ?? sheet?.documents[0];
  const preview = useMemo(() => {
    if (!sheet || !focused) return "";
    return fillPartyDocumentBody({
      partyName: sheet.partyName,
      partyKind: sheet.partyKind,
      documentLabel: focused.label,
      documentNumber: focused.number,
      documentDate: focused.dateLabel,
      companyName: sheet.companyName,
      totalAmount: focused.totalLabel,
      dueDate: sheet.dueDate,
      balanceAmount: sheet.balanceAmount,
    });
  }, [sheet, focused]);

  async function openSheet() {
    setOpen(true);
    setLoading(true);
    setLoadError(null);
    setResults({});
    setCapNote(false);
    const loaded = await loadPartyWhatsAppSheetAction(partyId);
    setLoading(false);
    if (!isSheet(loaded)) {
      toast.error(loaded.message);
      setLoadError(loaded.message);
      setSheet(null);
      return;
    }
    setSheet(loaded);
    setPhone(loaded.phone);
    const first = loaded.documents[0]?.id ?? null;
    setSelected(first ? [first] : []);
    setFocusedId(first);
  }

  function toggle(id: string) {
    setFocusedId(id);
    if (selected.includes(id)) {
      setSelected(selected.filter((item) => item !== id));
      setCapNote(false);
      return;
    }
    if (selected.length >= PARTY_DOCUMENT_SEND_LIMIT) {
      setCapNote(true);
      return;
    }
    setCapNote(false);
    setSelected([...selected, id]);
  }

  function send() {
    if (!sheet || !phoneReady) return;
    start(async () => {
      const result = await sendPartyWhatsAppDocumentsAction({
        partyId: sheet.partyId,
        phone,
        documentIds: selected,
      });
      if (!result.ok) {
        toast.error(result.code ? t(BLOCK_KEYS[result.code]) : result.message);
        if (result.code) setSheet({ ...sheet, sendBlocked: result.code, sendBlockedReason: result.message });
        return;
      }
      const next: Record<string, { status: PartyDocumentSendStatus; message?: string }> = {};
      for (const row of result.results) next[row.documentId] = { status: row.status, message: row.message };
      setResults(next);
    });
  }

  const blocked = sheet?.sendBlocked ? t(BLOCK_KEYS[sheet.sendBlocked]) : null;
  const statusLabel: Record<PartyDocumentSendStatus, string> = {
    sent: t("partyWhatsapp.sent"),
    failed: t("partyWhatsapp.failed"),
    skipped: t("partyWhatsapp.skipped"),
  };

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11 whitespace-nowrap" onClick={() => void openSheet()}>
        {t("partyWhatsapp.action")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className={cn(
            "!flex min-h-0 flex-col gap-0 overflow-hidden p-0",
            "max-md:fixed max-md:inset-0 max-md:h-dvh max-md:max-h-dvh max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none",
            "md:max-h-[min(90vh,860px)] md:w-[min(100vw-2rem,60rem)] md:max-w-[60rem]",
          )}
        >
          <DialogHeader className="shrink-0 gap-1 border-b px-4 py-4 pe-12">
            <DialogTitle>{t("partyWhatsapp.title")}</DialogTitle>
            <p className="text-sm text-muted-foreground">{partyName}</p>
          </DialogHeader>
          {loading ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">{t("partyWhatsapp.loading")}</p>
          ) : loadError || !sheet ? (
            <p className="px-4 py-6 text-sm text-rose-600" role="alert">{loadError ?? t("partyWhatsapp.empty")}</p>
          ) : (
            <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-4 py-4 md:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)] md:overflow-hidden">
              <div className="flex min-h-0 flex-col gap-4">
                <Field>
                  <FieldLabel htmlFor={`party-whatsapp-phone-${partyId}`}>{t("partyWhatsapp.phone")}</FieldLabel>
                  <Input
                    id={`party-whatsapp-phone-${partyId}`}
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    inputMode="tel"
                    autoComplete="tel"
                    className="h-11 min-h-11"
                  />
                  {!phoneState.ok ? <p className="text-sm text-rose-600">{phoneState.message}</p> : null}
                  {notOnWhatsApp ? <NotOnWhatsAppNotice className="mt-2" /> : null}
                </Field>
                {blocked ? <p className="text-sm text-rose-600" role="alert">{blocked}</p> : null}
                {capNote ? <p className="text-sm text-muted-foreground">{t("partyWhatsapp.cap")}</p> : null}
                {sheet.documents.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("partyWhatsapp.empty")}</p>
                ) : (
                  <ul className="divide-y divide-[var(--color-border-subtle)] overflow-y-auto rounded-2xl bg-card md:min-h-0 md:flex-1">
                    {sheet.documents.map((row) => {
                      const result = results[row.id];
                      const checked = selected.includes(row.id);
                      const active = focused?.id === row.id;
                      return (
                        <li key={row.id} className={active ? "bg-muted/70" : undefined}>
                          <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-3">
                            <input
                              type="checkbox"
                              className="mt-1 size-4"
                              checked={checked}
                              onChange={() => toggle(row.id)}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium">{row.label} {row.number}</span>
                              <span className="block text-xs text-muted-foreground">{row.dateLabel} · {row.totalLabel}</span>
                              {result ? (
                                <span
                                  className={cn(
                                    "mt-1 block text-xs",
                                    result.status === "sent" && "text-emerald-700",
                                    result.status === "failed" && "text-rose-600",
                                    result.status === "skipped" && "text-muted-foreground",
                                  )}
                                >
                                  {statusLabel[result.status]}
                                  {result.message ? ` — ${result.message}` : ""}
                                </span>
                              ) : null}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <div className="min-w-0 md:overflow-y-auto">
                <p className="mb-2 text-xs font-medium text-muted-foreground">{t("partyWhatsapp.preview")}</p>
                {focused ? (
                  <WhatsAppChatPreview bodyText={preview} buttons={[]} businessName={sheet.companyName || "Amekit Sales and Collect"} documentFileName={focused.fileName} />
                ) : null}
              </div>
            </div>
          )}
          <DialogFooter className="mx-0 mb-0 shrink-0 gap-2 rounded-none border-t px-4 py-4 max-md:!flex-col-reverse md:!flex-row md:justify-end">
            <Button type="button" variant="outline" className="min-h-11 w-full md:w-auto" onClick={() => setOpen(false)}>
              {t("partyWhatsapp.close")}
            </Button>
            <Button
              type="button"
              className="min-h-11 w-full md:w-auto"
              disabled={pending || !sheet || !phoneReady || selected.length === 0 || Boolean(sheet.sendBlocked)}
              onClick={send}
            >
              {pending ? t("partyWhatsapp.sending") : `${t("partyWhatsapp.send")} · ${selected.length} ${t("partyWhatsapp.selected")}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
