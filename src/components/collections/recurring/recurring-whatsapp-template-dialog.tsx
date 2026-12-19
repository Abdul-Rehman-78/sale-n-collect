"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  loadRecurringWhatsAppTemplateSetting,
  saveRecurringWhatsAppTemplateSetting,
} from "@/actions/collections-recurring";
import { ERP_FOREST_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { WhatsAppGlyph } from "@/components/collections/recurring/recurring-invoice-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { RecurringWhatsAppTemplateOption } from "@/lib/collections/recurring/whatsapp-template";
import { reactNodesFromWhatsAppBody } from "@/lib/whatsapp/format-body";
import { cn } from "@/lib/utils";

/** Red PDF file icon, as WhatsApp shows for a PDF attachment. */
function PdfIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 36" aria-hidden="true" className={className}>
      <path d="M3 0h14l11 11v22a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V3a3 3 0 0 1 3-3Z" fill="#E5252A" />
      <path d="M17 0l11 11H20a3 3 0 0 1-3-3V0Z" fill="#fff" fillOpacity=".4" />
      <text x="14" y="28" textAnchor="middle" fontSize="9" fontWeight="700" fontFamily="Arial, sans-serif" fill="#fff">
        PDF
      </text>
    </svg>
  );
}

const SAMPLE: Record<string, string> = {
  party_name: "Ahmed Traders",
  document_label: "Sale invoice",
  document_number: "SI-0024",
  document_date: "11 Nov 2026",
  company_name: "Your Company",
  total_amount: "PKR 150,000",
  due_date: "25 Nov 2026",
  balance_amount: "PKR 150,000",
};

function fillSample(body: string, notice: string): string {
  return body.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (full, key: string) =>
    key === "notice_type" ? notice : (SAMPLE[key] ?? full),
  );
}

/** Pick which approved WhatsApp template carries recurring invoices, with a live preview. */
export function RecurringWhatsAppTemplateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [options, setOptions] = useState<RecurringWhatsAppTemplateOption[]>([]);
  const [saved, setSaved] = useState("");
  const [selected, setSelected] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setLoadFailed(false);
    loadRecurringWhatsAppTemplateSetting()
      .then((res) => {
        if (!alive) return;
        setOptions(res.options);
        setSaved(res.selected);
        setSelected(res.selected);
        setCanManage(res.canManage);
      })
      .catch(() => {
        if (alive) setLoadFailed(true);
        toast.error("Could not load WhatsApp templates.");
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open]);

  const current = options.find((o) => o.id === selected);
  const preview = useMemo(() => (current ? fillSample(current.body, current.id) : ""), [current]);

  async function save() {
    setSaving(true);
    try {
      const res = await saveRecurringWhatsAppTemplateSetting(selected);
      if (res.ok) {
        toast.success(res.message);
        setSaved(selected);
        onClose();
      } else {
        toast.error(res.message);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the template.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent
        dir="ltr"
        lang="en"
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(52rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <div className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:min-h-[32rem] md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden">
          <header className="flex min-h-11 flex-col justify-center px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">
              Recurring WhatsApp template
            </DialogTitle>
            <DialogDescription className="sr-only">Choose the approved template used for recurring invoices.</DialogDescription>
          </header>

          {/* Template list */}
          <aside className="flex flex-col gap-4 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-3 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:p-7">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[#1d2b24]">
                <WhatsAppGlyph className="size-5" />
              </span>
              <p className="text-base font-semibold leading-tight">Choose a template</p>
            </div>
            <div className="flex flex-col gap-2">
              {loading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                </div>
              ) : (
                options.map((option) => {
                  const active = selected === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={!option.approved}
                      onClick={() => option.approved && setSelected(option.id)}
                      aria-pressed={active}
                      className={cn(
                        "flex items-center gap-3 rounded-2xl px-4 py-3 text-start transition-colors",
                        active ? "bg-white text-[#1d2b24]" : "bg-white/10 hover:bg-white/15",
                        !option.approved && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <span className="flex min-w-0 flex-1 flex-col items-start">
                        <span className="flex max-w-full items-center gap-2">
                          <span className="whitespace-nowrap text-[14.5px] font-semibold leading-tight">{option.label}</span>
                          {saved === option.id ? (
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold uppercase leading-none tracking-wide",
                                active ? "bg-[var(--color-forest)] text-white" : "bg-[var(--color-lime)] text-[#1d2b24]",
                              )}
                            >
                              Current
                            </span>
                          ) : null}
                        </span>
                        <span className={cn("mt-1 block max-w-full truncate text-[12px]", active ? "text-[#1d2b24]/65" : "text-white/70")}>
                          {option.metaTemplateName}
                        </span>
                      </span>
                      {!option.approved ? (
                        <XCircle className="size-[18px] shrink-0" aria-label="Not approved" />
                      ) : active ? (
                        <Check className="size-[18px] shrink-0 text-[var(--color-forest)]" strokeWidth={2.6} aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
            <p className="mt-auto text-[12.5px] leading-snug text-white/75">
              Sent for every recurring invoice, manual or automatic. Only approved templates can be chosen.
            </p>
          </aside>

          {/* Preview */}
          <div className="min-h-0 px-6 py-4 max-md:pb-6 md:col-start-2 md:row-start-2 md:overflow-y-auto md:px-8">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold">Preview</p>
              {current ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-semibold",
                    current.approved ? "text-emerald-600" : "text-destructive",
                  )}
                >
                  {current.approved ? <CheckCircle2 className="size-3.5" aria-hidden /> : <XCircle className="size-3.5" aria-hidden />}
                  {current.approved ? "Approved" : "Not approved"}
                </span>
              ) : null}
            </div>
            <div className="rounded-[22px] bg-[var(--color-field)] p-4 md:p-5">
              {current ? (
                <div className="max-w-[26rem] rounded-2xl rounded-tl-md bg-card p-1.5 shadow-sm">
                  <div className="flex items-center gap-2.5 rounded-xl bg-[var(--color-field)] px-3 py-2.5">
                    <PdfIcon className="h-9 w-7 shrink-0" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold">SI-0024.pdf</p>
                      <p className="text-[11px] text-muted-foreground">PDF · invoice attached</p>
                    </div>
                  </div>
                  <p className="whitespace-pre-line break-words px-2.5 pb-1.5 pt-2.5 text-[13.5px] leading-relaxed">
                    {reactNodesFromWhatsAppBody(preview)}
                  </p>
                </div>
              ) : loading ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
                </div>
              ) : (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  {loadFailed ? "Could not load WhatsApp templates. Close and try again." : "Select a template to preview."}
                </p>
              )}
            </div>
            <p className="mt-2.5 text-[12px] text-muted-foreground">Sample values shown. Real invoice details fill in when sent.</p>
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
            <Button
              type="button"
              variant="outline"
              className="h-12 rounded-[14px] px-5 text-[15px] font-semibold"
              onClick={onClose}
              disabled={saving}
            >
              {canManage ? "Cancel" : "Close"}
            </Button>
            {canManage ? (
              <Button
                type="button"
                onClick={save}
                disabled={saving || loading || !selected || selected === saved}
                className={cn(ERP_FOREST_ACTION_BTN, "h-12 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")}
              >
                {saving ? <Loader2 className="size-[18px] animate-spin" aria-hidden /> : <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />}
                Save template
              </Button>
            ) : null}
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
