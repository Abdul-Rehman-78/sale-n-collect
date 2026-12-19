"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Loader2, RotateCcw, Save } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { InvoiceTypeSwitcherSlot, useIsActivePrintPanel } from "@/components/print-formats/invoice-type-tabs";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type EditorSection = {
  id: string;
  label: string;
  /** Live one-line state shown under the heading, e.g. "5 of 6 shown". */
  summary?: string;
  content: ReactNode;
  /** Where the preview pane scrolls when the section opens. Defaults to the top. */
  previewFocus?: "top" | "bottom";
};

export type PreviewZoom = number | null;

const ZOOMS: { label: string; value: PreviewZoom }[] = [
  { label: "Fit", value: null },
  { label: "75%", value: 0.75 },
  { label: "100%", value: 1 },
  { label: "125%", value: 1.25 },
];

const JUMPS: { id: string; label: string; at: number }[] = [
  { id: "header", label: "Header", at: 0 },
  { id: "table", label: "Table", at: 0.22 },
  { id: "totals", label: "Totals", at: 0.55 },
  { id: "footer", label: "Footer", at: 1 },
];

/** Segmented control used for Left / Right style choices inside rail sections. */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div className="flex gap-0.5 rounded-xl bg-black/[0.06] p-1 dark:bg-white/10" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-9 flex-1 rounded-lg px-3 text-xs font-semibold transition-colors",
            value === option.value ? "bg-white text-foreground shadow-sm dark:bg-card" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Switch row used inside rail sections. */
export function SwitchRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex min-h-12 items-center gap-3 py-1.5">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {description ? <span className="block text-xs text-muted-foreground">{description}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          checked ? "bg-[var(--color-forest,#0F4D3A)]" : "bg-muted-foreground/60",
        )}
      >
        <span className={cn("absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </button>
    </div>
  );
}

/**
 * Print format editor: a settings rail of collapsible sections beside a live preview. Replaces the chip row and
 * popovers that used to cover the invoice. Below `lg` the rail and the preview share the space behind an
 * Edit / Preview toggle; the preview is mounted once.
 */
export function PrintEditorShell({
  sections,
  topSlot,
  dirty,
  saving,
  onSave,
  onDiscard,
  restore,
  renderPreview,
  showFbrHint = false,
  showJump = false,
}: {
  sections: EditorSection[];
  /** Shown above the sections in the rail (saved format controls). */
  topSlot?: ReactNode;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  /** Bill editors: destructive "restore built-in defaults" action, confirmed before it runs. */
  restore?: { onConfirm: () => void };
  renderPreview: (zoom: number) => ReactNode;
  showFbrHint?: boolean;
  /** Header / Table / Totals / Footer chips that scroll the preview. */
  showJump?: boolean;
}) {
  const { t } = useI18n();
  const [openId, setOpenId] = useState(sections[0]?.id ?? "");
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [zoom, setZoom] = useState<PreviewZoom>(null);
  const [jump, setJump] = useState("header");
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [hintOn, setHintOn] = useState(showFbrHint);
  const paneRef = useRef<HTMLDivElement>(null);
  const [paneWidth, setPaneWidth] = useState(0);

  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const observer = new ResizeObserver(() => setPaneWidth(pane.clientWidth));
    observer.observe(pane);
    setPaneWidth(pane.clientWidth);
    return () => observer.disconnect();
  }, []);
  // "Fit" is a real number so the pane itself is always the scroll area (wheel and touch scroll work everywhere).
  const fitZoom = paneWidth > 0 ? Math.min(1, Math.max(0.3, (paneWidth - 32) / 794)) : 1;
  const effectiveZoom = zoom ?? fitZoom;

  function toggleSection(section: EditorSection) {
    const next = openId === section.id ? "" : section.id;
    setOpenId(next);
    if (next) {
      const pane = paneRef.current;
      if (pane) {
        const bottom = section.previewFocus === "bottom";
        setJump(bottom ? "footer" : "header");
        pane.scrollTo({ top: bottom ? pane.scrollHeight : 0, behavior: "smooth" });
      }
    }
  }

  function jumpTo(id: string, at: number) {
    setJump(id);
    const pane = paneRef.current;
    if (pane) pane.scrollTo({ top: at * Math.max(0, pane.scrollHeight - pane.clientHeight), behavior: "smooth" });
  }

  // Leave-page warning while there are unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const isActivePanel = useIsActivePrintPanel();
  const actions = (
    <>
        {dirty ? (
          <span aria-live="polite" className="inline-flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-600" aria-hidden />
            {t("print.editor.status.unsaved")}
          </span>
        ) : (
          <span aria-live="polite" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden />
            {t("print.editor.status.saved")}
          </span>
        )}
        {restore ? (
          <Button type="button" variant="ghost" className="h-10 min-h-10 gap-2 rounded-full px-4 text-[13px] transition-transform active:scale-[0.96] text-destructive hover:text-destructive" onClick={() => setRestoreOpen(true)} disabled={saving}>
            {t("print.editor.restore")}
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="h-10 min-h-10 gap-2 rounded-full px-4 text-[13px] transition-transform active:scale-[0.96]" onClick={onDiscard} disabled={saving || !dirty}>
          <RotateCcw className="size-4" aria-hidden />
          {t("print.editor.discard")}
        </Button>
        <Button type="button" className="h-10 min-h-10 gap-2 rounded-full px-4 text-[13px] transition-transform active:scale-[0.96]" onClick={onSave} disabled={saving || !dirty}>
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
          {saving ? t("print.editor.saving") : t("print.editor.save")}
        </Button>
    </>
  );

  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card lg:-mt-4 lg:h-[calc(100dvh-var(--erp-header-h)-1.28rem)]">
      {/* One action row: status on the left, actions on the right. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b px-3 py-2.5 sm:px-4">
        <InvoiceTypeSwitcherSlot />
        <div className="ml-auto flex flex-wrap items-center gap-2 md:hidden">{actions}</div>
        {/* Desktop: the same controls live in the main header, left of the bell. */}
        {isActivePanel ? (
          <AppHeaderSlot>
            <div className="flex items-center gap-2">{actions}</div>
          </AppHeaderSlot>
        ) : null}
      </div>

      {/* Phones and tablets: Edit | Preview toggle. */}
      <div className="border-b p-2 lg:hidden">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/[0.06] p-1 dark:bg-white/10" role="group">
          {(["edit", "preview"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={cn(
                "min-h-10 rounded-lg text-sm font-semibold transition-colors",
                mode === value ? "bg-white shadow-sm dark:bg-card" : "text-muted-foreground",
              )}
            >
              {t(value === "edit" ? "print.editor.mode.edit" : "print.editor.mode.preview")}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] lg:min-h-[420px] lg:flex-1 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* Rail */}
        <div className={cn("min-h-0 overflow-y-auto border-border lg:block lg:border-r", mode === "preview" && "hidden")}>
          {topSlot ? <div className="border-b p-3.5">{topSlot}</div> : null}
          {sections.map((section) => {
            const open = openId === section.id;
            return (
              <div key={section.id} className="border-b last:border-b-0">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => toggleSection(section)}
                  className="flex min-h-14 w-full items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{section.label}</span>
                    {section.summary ? <span className="block truncate text-xs text-muted-foreground">{section.summary}</span> : null}
                  </span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
                </button>
                {open ? <div className="px-3.5 pb-4">{section.content}</div> : null}
              </div>
            );
          })}
        </div>

        {/* Preview: always one instance */}
        <div className={cn("relative flex min-h-0 min-w-0 flex-col bg-[#E9E7E1] dark:bg-muted/40 lg:flex", mode === "edit" && "hidden")}>
          <div className="flex flex-wrap items-center gap-2 border-b bg-card/60 px-3 py-2">
            <span className="text-xs font-semibold text-muted-foreground">{t("print.editor.mode.preview")}</span>
            <span className="hidden text-xs text-muted-foreground sm:inline">· A4 · live</span>
            {showJump ? (
              <div className="ml-2 hidden items-center gap-1.5 xl:flex">
                <span className="text-xs text-muted-foreground">Jump to</span>
                {JUMPS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={jump === item.id}
                    onClick={() => jumpTo(item.id, item.at)}
                    className={cn(
                      "min-h-7 rounded-full border px-3 text-xs font-semibold",
                      jump === item.id ? "border-transparent bg-[var(--color-violet-soft,#DAD3F7)] text-foreground" : "bg-card hover:bg-muted/60",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="ml-auto inline-flex gap-0.5 rounded-lg bg-black/[0.06] p-0.5 dark:bg-white/10" role="group" aria-label="Zoom">
              {ZOOMS.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={zoom === option.value}
                  onClick={() => setZoom(option.value)}
                  className={cn(
                    "min-h-8 rounded-md px-2.5 text-xs font-semibold",
                                    zoom === option.value ? "bg-white shadow-sm dark:bg-card" : "text-muted-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div ref={paneRef} className={cn("relative min-h-0 flex-1 overflow-auto", "h-[68dvh] lg:h-auto")}>
            <div key={mode}>{renderPreview(effectiveZoom)}</div>
          </div>
          {hintOn ? (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
              <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-xl bg-foreground py-2 pl-3.5 pr-2 text-xs text-background shadow-lg">
                <span className="min-w-0">{t("print.editor.hint.drag")}</span>
                <button type="button" className="min-h-8 shrink-0 rounded-lg border border-background/40 px-2.5 font-semibold" onClick={() => setHintOn(false)}>
                  {t("print.editor.gotIt")}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {restore ? (
        <ConfirmDialog
          open={restoreOpen}
          onOpenChange={setRestoreOpen}
          title={t("print.editor.restore.title")}
          description={t("print.editor.restore.body")}
          confirmLabel={t("print.editor.restore.confirm")}
          cancelLabel={t("print.editor.restore.cancel")}
          confirmVariant="destructive"
          onConfirm={() => {
            setRestoreOpen(false);
            restore.onConfirm();
          }}
        />
      ) : null}
    </div>
  );
}
