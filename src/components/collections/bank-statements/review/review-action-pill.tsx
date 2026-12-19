"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, LoaderCircle } from "lucide-react";
import { amountText } from "@/components/collections/bank-statements/review/review-summary";

/**
 * The floating pill that appears over the table once rows are ticked: how many, the money they hold,
 * and the actions that apply to them. It is draggable, like the approval pill it replaces while it shows.
 */
export function ReviewActionPill({
  count,
  creditSum,
  suggestionCount,
  moving,
  moved,
  canApply,
  canAccept,
  reduceMotion,
  onClear,
  onAcceptSuggestions,
  onMove,
  onViewBoard,
}: {
  count: number;
  creditSum: number;
  suggestionCount: number;
  moving: boolean;
  moved: boolean;
  canApply: boolean;
  canAccept: boolean;
  reduceMotion: boolean | null;
  onClear: () => void;
  onAcceptSuggestions: () => void;
  onMove: () => void;
  onViewBoard: () => void;
}) {
  const ease = [0.2, 0.8, 0.2, 1] as const;
  return (
    <AnimatePresence>
      {count > 0 ? (
        <motion.div
          key="bulk-bar"
          initial={reduceMotion ? false : { opacity: 0, scale: 0.9, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 16 }}
          transition={{
            opacity: { duration: reduceMotion ? 0 : 0.2 },
            scale: { duration: reduceMotion ? 0 : 0.28, ease },
            y: { duration: reduceMotion ? 0 : 0.28, ease },
          }}
          className="pointer-events-none sticky bottom-3 z-[60] flex justify-center pt-2 will-change-transform"
        >
          {/* Framer Motion moves the pill on the compositor, so dragging does not re-render the table. */}
          <motion.div
            role="toolbar"
            aria-label="Actions for selected rows"
            drag
            dragMomentum={false}
            dragElastic={0.1}
            className="pointer-events-auto flex max-w-[calc(100vw-1.5rem)] cursor-grab touch-none select-none flex-wrap items-center gap-x-3.5 gap-y-1 rounded-[28px] bg-[#141413] py-2 pl-5 pr-2 text-sm text-white shadow-[0_14px_36px_rgba(20,32,26,0.32)] active:cursor-grabbing"
          >
            <span className="font-semibold tabular-nums">{count} selected</span>
            {creditSum > 0 ? <span className="text-[13px] tabular-nums text-white/70">Cr {amountText(creditSum)}</span> : null}
            <button type="button" onClick={onClear} className="min-h-10 rounded-lg px-2 text-white underline-offset-2 hover:underline">
              Clear
            </button>
            {suggestionCount > 0 ? (
              <button
                type="button"
                onClick={onAcceptSuggestions}
                disabled={!canAccept}
                className="min-h-10 rounded-full bg-[var(--color-lavender-soft)] px-4 font-semibold text-[#2F2377] transition-colors hover:bg-[var(--color-lavender-soft)]/85 disabled:opacity-50"
              >
                Accept {suggestionCount} {suggestionCount === 1 ? "suggestion" : "suggestions"}
              </button>
            ) : null}
            <button
              type="button"
              onClick={moved ? onViewBoard : onMove}
              disabled={!canApply || moving}
              aria-busy={moving}
              className="inline-flex min-h-10 min-w-36 items-center justify-center rounded-full bg-white px-5 font-semibold text-[#141413] transition-colors hover:bg-white/90 disabled:cursor-default disabled:bg-white/85"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={moved ? "done" : moving ? "busy" : "idle"}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: reduceMotion ? 0 : 0.18 }}
                  className="inline-flex items-center gap-1.5"
                >
                  {moved ? <Check className="size-4 text-emerald-700" aria-hidden /> : null}
                  {moving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
                  {moved ? "View on board" : moving ? "Moving…" : "Move to board"}
                </motion.span>
              </AnimatePresence>
            </button>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
