"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { GripVertical, Maximize2, Minimize2, Minus, X } from "lucide-react";
import type { ReceivableListRow } from "@/actions/collections";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

const STEP = 15;

type TrayMode = "min" | "normal" | "max";

function clamp(left: number, top: number, panel: HTMLElement | null) {
  const maxLeft = Math.max(0, window.innerWidth - (panel?.offsetWidth ?? 0));
  const maxTop = Math.max(0, window.innerHeight - (panel?.offsetHeight ?? 0));
  return {
    left: Math.max(0, Math.min(left, maxLeft)),
    top: Math.max(0, Math.min(top, maxTop)),
  };
}

export function BulkSelectionTray({
  rows,
  onRemove,
}: {
  rows: ReceivableListRow[];
  onRemove: (id: string) => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const offset = useRef({ x: 0, y: 0 });
  const placed = useRef(false);
  const signature = rows.map((row) => row.id).join("|");
  const [seenSignature, setSeenSignature] = useState(signature);
  const [dragging, setDragging] = useState(false);
  const [closed, setClosed] = useState(false);
  const [mode, setMode] = useState<TrayMode>("normal");
  const [pos, setPos] = useState({ left: 16, top: 96 });

  if (seenSignature !== signature) {
    setSeenSignature(signature);
    if (closed) setClosed(false);
  }

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (!placed.current) {
      placed.current = true;
      setPos(clamp(window.innerWidth - panel.offsetWidth - 16, 96, panel));
    } else {
      setPos((current) => clamp(current.left, current.top, panel));
    }
    const onResize = () => setPos((current) => clamp(current.left, current.top, panel));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [rows.length, mode, closed]);

  if (!rows.length || closed) return null;

  const maximized = mode === "max";

  return (
    <aside
      ref={panelRef}
      className={cn(
        "fixed z-40 overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-card shadow-[0_12px_32px_rgb(16_19_19/12%)] max-md:max-w-[calc(100vw-1.5rem)]",
        mode === "min" && "w-60",
        mode === "normal" && "w-72",
        mode === "max" && "w-80",
      )}
      style={{ left: pos.left, top: pos.top, margin: 0 }}
      aria-label="Selected for bulk"
    >
      <div className="flex items-center gap-1 bg-[#DCD2FB] px-1.5 py-1.5">
        <button
          type="button"
          aria-label="Drag selected leads. Arrow keys move the panel."
          className={cn(
            "flex min-w-0 flex-1 cursor-grab items-center gap-1.5 rounded-lg px-1 py-1 text-left max-md:min-h-11",
            "touch-none select-none [-webkit-user-select:none]",
            dragging && "cursor-grabbing",
          )}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            const panel = panelRef.current;
            if (!panel) return;
            const rect = panel.getBoundingClientRect();
            offset.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
            setDragging(true);
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const panel = panelRef.current;
            if (!panel || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const next = clamp(event.clientX - offset.current.x, event.clientY - offset.current.y, panel);
            panel.style.left = `${next.left}px`;
            panel.style.top = `${next.top}px`;
          }}
          onLostPointerCapture={() => {
            const panel = panelRef.current;
            setDragging(false);
            if (!panel) return;
            const rect = panel.getBoundingClientRect();
            setPos(clamp(rect.left, rect.top, panel));
          }}
          onKeyDown={(event) => {
            const dx = event.key === "ArrowLeft" ? -STEP : event.key === "ArrowRight" ? STEP : 0;
            const dy = event.key === "ArrowUp" ? -STEP : event.key === "ArrowDown" ? STEP : 0;
            if (!dx && !dy) return;
            event.preventDefault();
            setPos((current) => clamp(current.left + dx, current.top + dy, panelRef.current));
          }}
        >
          <GripVertical className="size-3.5 shrink-0 text-[#274B3F]" aria-hidden />
          <span className="truncate text-xs font-semibold text-[#131313]">
            Selected
            <span className="ms-1 tabular-nums font-medium text-[#5E5E5A]">{rows.length}</span>
          </span>
        </button>
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-md text-[#274B3F] hover:bg-white/70 md:size-6"
          aria-label="Minimize"
          onClick={() => setMode("min")}
        >
          <Minus className="size-3.5" aria-hidden />
        </button>
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-md text-[#274B3F] hover:bg-white/70 md:size-6"
          aria-label={maximized ? "Restore" : "Maximize"}
          onClick={() => setMode(maximized ? "normal" : "max")}
        >
          {maximized ? <Minimize2 className="size-3.5" aria-hidden /> : <Maximize2 className="size-3.5" aria-hidden />}
        </button>
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-md text-[#274B3F] hover:bg-white/70 md:size-6"
          aria-label="Close"
          onClick={() => setClosed(true)}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
      {mode === "min" ? null : (
        <ul className={cn("overflow-y-auto", maximized ? "max-h-80" : "max-h-44")}>
          {rows.map((row) => {
            const date = (row.dueDate ?? row.invoiceDate ?? "—").slice(0, 10);
            return (
              <li key={row.id} className="border-t border-[var(--color-border-subtle)] px-2.5 py-1.5">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 truncate text-xs font-medium" title={row.partyName}>
                    {row.partyName}
                  </p>
                  <button
                    type="button"
                    className="inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground md:size-4"
                    aria-label={`Remove ${row.partyName} from selection`}
                    onClick={() => onRemove(row.id)}
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </div>
                <p className="mt-0.5 flex justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                  <span>{pkr(row.amountTotal)}</span>
                  <span>{date}</span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
