import type { CSSProperties, ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ErpAsideDivider, ErpAsideFooter } from "@/components/ui/erp-dialog-aside";
import { cn } from "@/lib/utils";
import {
  RECEIVABLE_DETAIL_ASIDE_CLASS,
  RECEIVABLE_DETAIL_BODY_CLASS,
  RECEIVABLE_DETAIL_CLOSE_CLASS,
  RECEIVABLE_DETAIL_CONTENT_CLASS,
  RECEIVABLE_DETAIL_FOOTER_CLASS,
  RECEIVABLE_DETAIL_GRID_CLASS,
  RECEIVABLE_DETAIL_HEADER_CLASS,
} from "./receivable-detail-dialog";

/**
 * Loading state for `ReceivableDetailDialog`. Same frame, header, aside, tabs, sections and footer,
 * with a bone where each value will be, so the dialog fills in without shifting.
 */

const BONE = "erp-ld-bone";
/** Bone on the forest aside (white at low opacity). */
const BONE_LIGHT = "erp-ld-bone-light";
const ICON_BONE = "size-8 shrink-0 rounded-lg bg-[var(--color-field)]";

function Bone({ className, light = false, radius }: { className: string; light?: boolean; radius?: number }) {
  const style: CSSProperties | undefined = radius ? { borderRadius: radius } : undefined;
  return <span className={cn("block", light ? BONE_LIGHT : BONE, className)} style={style} />;
}

/** One detail row: icon tile, label over value. */
function DetailRowSkeleton() {
  return (
    <div className="flex min-h-14 items-center gap-3 py-2.5">
      <span className={ICON_BONE} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Bone className="h-2.5 w-20" />
        <Bone className="h-3.5 w-40" />
      </div>
    </div>
  );
}

/** Titled card of rows, matching `DetailSection`. */
function SectionSkeleton({ rows }: { rows: number }) {
  return (
    <section className="rounded-2xl border border-border px-4">
      <div className="flex h-5 items-center pt-3.5">
        <Bone className="h-3 w-14" />
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: rows }, (_, index) => <DetailRowSkeleton key={index} />)}
      </div>
    </section>
  );
}

function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-border px-4 py-3.5", className)}>{children}</section>;
}

/** Tabs and cards of the right pane as bones. The dialog shows these while another bill loads. */
export function ReceivableDetailBodyBones() {
  return (
    <>
      <div className="grid h-12 w-full shrink-0 grid-cols-3 rounded-2xl bg-[var(--color-field)] p-1">
        <div className="flex items-center justify-center rounded-xl bg-card ring-1 ring-black/5">
          <Bone className="h-3 w-14" />
        </div>
        <div className="flex items-center justify-center">
          <Bone className="h-3 w-12" />
        </div>
        <div className="flex items-center justify-center">
          <Bone className="h-3 w-14" />
        </div>
      </div>

      <div className="scrollbar-hide mt-4 min-h-0 flex-1 space-y-3 overflow-hidden">
        <SectionSkeleton rows={4} />
        <SectionSkeleton rows={3} />
        <Frame>
          <div className="flex h-5 items-center">
            <Bone className="h-3 w-32" />
          </div>
          <div className="mt-2 space-y-2 rounded-xl bg-[var(--color-field)] px-3 py-2.5">
            <Bone className="h-3.5 w-full" />
            <Bone className="h-3.5 w-2/3" />
          </div>
        </Frame>
        <Frame>
          <div className="flex h-5 items-center justify-between">
            <Bone className="h-3 w-20" />
            <Bone className="h-5 w-7" />
          </div>
          <div className="mt-1 flex min-h-14 items-center gap-3 py-2.5">
            <span className={ICON_BONE} />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Bone className="h-3 w-28" />
              <Bone className="h-2.5 w-36" />
            </div>
            <Bone className="h-3.5 w-20" />
          </div>
        </Frame>
      </div>
    </>
  );
}

export function ReceivableDetailSkeleton({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent dir="ltr" lang="en" closeButtonClassName={RECEIVABLE_DETAIL_CLOSE_CLASS} className={RECEIVABLE_DETAIL_CONTENT_CLASS}>
        <div role="status" aria-busy="true" aria-label="Loading receivable" className={RECEIVABLE_DETAIL_GRID_CLASS}>
          <header className={RECEIVABLE_DETAIL_HEADER_CLASS}>
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">Receivable</DialogTitle>
            <DialogDescription className="sr-only">Loading receivable…</DialogDescription>
          </header>

          <aside aria-hidden="true" className={RECEIVABLE_DETAIL_ASIDE_CLASS}>
            <div className="flex items-center gap-3">
              <Bone light className="size-11 shrink-0 rounded-full" />
              <div className="min-w-0 space-y-2">
                <Bone light className="h-4 w-44" />
                <Bone light className="h-2.5 w-24" />
              </div>
            </div>
            <Bone light className="-mt-3 h-3 w-20" />
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3.5">
              <Bone light className="h-3 w-20" />
              <Bone light className="h-4 w-28" />
            </div>
            <div className="space-y-2.5">
              <Bone light className="h-2.5 w-full" radius={999} />
              <div className="flex justify-between gap-3">
                <Bone light className="h-3 w-24" />
                <Bone light className="h-3 w-32" />
              </div>
            </div>
            <ErpAsideFooter>
              <div className="flex items-center gap-2.5">
                <span className="size-2 shrink-0 rounded-full bg-white/60" />
                <Bone light className="h-3.5 w-40" />
              </div>
              <ErpAsideDivider>
                <div className="flex items-center justify-between gap-3">
                  <Bone light className="h-3 w-14" />
                  <Bone light className="h-3.5 w-16" />
                </div>
              </ErpAsideDivider>
            </ErpAsideFooter>
          </aside>

          <div aria-hidden="true" className={RECEIVABLE_DETAIL_BODY_CLASS}>
            <ReceivableDetailBodyBones />
          </div>

          <footer aria-hidden="true" className={RECEIVABLE_DETAIL_FOOTER_CLASS}>
            <div className="flex gap-2.5">
              <Bone className="h-11 min-w-0 flex-1" radius={14} />
              <Bone className="h-11 min-w-0 flex-1" radius={14} />
              <Bone className="h-11 min-w-0 flex-1" radius={14} />
            </div>
            <Bone className="h-12 w-full" radius={14} />
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
