"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { exportCollectionBoard } from "@/actions/collection-board-export";
import { BOARD_EXPORT_PERIODS, type BoardExportFormat, type BoardExportPeriod } from "@/lib/collections/board-export";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const FORMATS: { value: BoardExportFormat; label: string; Icon: typeof FileText }[] = [
  { value: "xlsx", label: "Excel", Icon: FileSpreadsheet },
  { value: "pdf", label: "PDF", Icon: FileText },
];

function download(base64: string, filename: string, mime: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function BoardExportDialog({ open, stages, onClose }: { open: boolean; stages: { key: string; label: string }[]; onClose: () => void }) {
  const [format, setFormat] = useState<BoardExportFormat>("xlsx");
  const [period, setPeriod] = useState<BoardExportPeriod>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [allStages, setAllStages] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function run() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const res = await exportCollectionBoard({ format, period, from, to, stages: allStages ? undefined : [...picked] });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      download(res.base64, res.filename, res.mime);
      toast.success(`Exported ${res.count.toLocaleString("en-PK")} receivable${res.count === 1 ? "" : "s"} to ${format === "pdf" ? "PDF" : "Excel"}.`);
      onClose();
    } catch {
      toast.error("Could not export the board. Please try again.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
      <DialogContent
        dir="ltr"
        lang="en"
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(30rem,calc(100vw-2rem))] max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]"
      >
        <DialogHeader className="shrink-0 gap-1.5 px-6 pb-1 pt-5 pe-16 md:px-8 md:pt-7">
          <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">Export board</DialogTitle>
          <DialogDescription>Download every stage of the Collection Board for a timeline.</DialogDescription>
        </DialogHeader>

        <div className="scrollbar-hide flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pb-2 pt-5 md:px-8">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Format</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Export format">
              {FORMATS.map(({ value, label, Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={format === value}
                  onClick={() => setFormat(value)}
                  className={cn(
                    "flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors",
                    format === value ? "border-primary bg-primary/10 text-foreground" : "border-[var(--color-control-border)] text-muted-foreground hover:bg-muted",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Timeline</span>
            <ErpDropdown
              value={period}
              aria-label="Export timeline"
              options={BOARD_EXPORT_PERIODS.map((p) => ({ value: p.value, label: p.label }))}
              onChange={(next) => setPeriod(next as BoardExportPeriod)}
              className="min-h-11"
              popupClassName="[&_[role=option]]:min-h-11"
            />
            <p className="text-xs text-muted-foreground">Receivables are placed on the timeline by invoice date.</p>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Columns</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Board columns to export">
              {[{ all: true, label: "All columns" }, { all: false, label: "Choose columns" }].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="radio"
                  aria-checked={allStages === option.all}
                  onClick={() => setAllStages(option.all)}
                  className={cn(
                    "flex min-h-11 items-center justify-center rounded-xl border px-3 text-sm font-medium transition-colors",
                    allStages === option.all ? "border-primary bg-primary/10 text-foreground" : "border-[var(--color-control-border)] text-muted-foreground hover:bg-muted",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {!allStages ? (
              <ul className="scrollbar-hide grid max-h-44 grid-cols-2 gap-x-3 gap-y-1 overflow-y-auto rounded-xl border border-[var(--color-control-border)] p-2">
                {stages.map((stage) => (
                  <li key={stage.key}>
                    <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm hover:bg-muted">
                      <Checkbox
                        checked={picked.has(stage.key)}
                        onCheckedChange={(checked) => setPicked((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(stage.key); else next.delete(stage.key);
                          return next;
                        })}
                      />
                      <span className="truncate">{stage.label}</span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {period === "custom" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                From
                <Input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="min-h-11" />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                To
                <Input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="min-h-11" />
              </label>
            </div>
          ) : null}
        </div>

        <DialogFooter className="shrink-0 flex-row justify-end gap-2 px-6 pb-5 pt-4 md:px-8 md:pb-7">
          <Button type="button" variant="outline" className="min-h-11 rounded-xl" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="button" className="min-h-11 rounded-xl" disabled={busy || (period === "custom" && (!from || !to)) || (!allStages && picked.size === 0)} onClick={run}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {busy ? "Preparing…" : `Export ${format === "pdf" ? "PDF" : "Excel"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
