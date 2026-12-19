"use client";

import { ArrowUpRight, Plus } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { useDocListNewNavigate } from "@/components/document-list/use-doc-list-new-navigate";
import { cn } from "@/lib/utils";

/** Desktop "New …" card in the list overview: ink surface that floods lime from the plus well on hover. */
export function NewDocumentCard({
  href,
  label,
  hint,
  onBeforeNavigate,
  className,
}: {
  href: string;
  label: string;
  hint?: string;
  onBeforeNavigate?: () => void;
  className?: string;
}) {
  const { pending, navigate } = useDocListNewNavigate(href, onBeforeNavigate);
  return (
    <button
      type="button"
      disabled={pending}
      aria-busy={pending}
      onClick={navigate}
      className={cn(
        "group relative isolate flex h-[141px] cursor-pointer flex-col justify-between overflow-hidden rounded-[var(--radius-card)] bg-[var(--color-ink-solid)] p-5 text-start text-[var(--color-on-ink)] [transform:translateZ(0)]",
        "transition-[background-color] duration-0 delay-0 hover:bg-[var(--color-lime)] hover:delay-[220ms] focus-visible:bg-[var(--color-lime)] focus-visible:delay-[220ms]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-lime)] focus-visible:ring-offset-2",
        "disabled:cursor-wait disabled:opacity-80",
        className
      )}
    >
      {/* Lime flood: GPU-composited circle centered on the plus well, clipped cleanly by the card's composited radius. */}
      <span
        aria-hidden
        className="pointer-events-none absolute start-5 top-5 size-12 rounded-full bg-[var(--color-lime)] transition-transform duration-[350ms] ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none group-hover:scale-[18] group-focus-visible:scale-[18]"
      />
      <span className="relative flex items-start justify-between">
        <span className="relative grid size-12 place-items-center rounded-full text-[#14201a] transition-[rotate,color] duration-[350ms] ease-[cubic-bezier(0.4,0,0.2,1)] group-hover:rotate-90 group-hover:text-[var(--color-lime)] group-focus-visible:rotate-90 group-focus-visible:text-[var(--color-lime)]">
          {/* Dark disc grows inside the lime flood, so no colour is ever blended through grey. */}
          <span
            aria-hidden
            className="absolute inset-0 scale-0 rounded-full bg-[var(--color-ink-solid)] transition-[scale] duration-[350ms] ease-[cubic-bezier(0.4,0,0.2,1)] group-hover:scale-100 group-focus-visible:scale-100"
          />
          <span className="relative">
            {pending ? <Spinner className="size-5" strokeWidth={2.5} aria-hidden /> : <Plus className="size-6" strokeWidth={2.5} aria-hidden />}
          </span>
        </span>
        <ArrowUpRight
          className="size-5 text-white/60 transition-[translate,color] duration-[350ms] ease-[cubic-bezier(0.4,0,0.2,1)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#14201a] rtl:-scale-x-100"
          strokeWidth={1.75}
          aria-hidden
        />
      </span>
      <span className="relative flex flex-col gap-1">
        <span className="text-xl font-semibold leading-tight tracking-[-0.01em] transition-colors duration-[350ms] ease-[cubic-bezier(0.4,0,0.2,1)] group-hover:text-[#14201a]">{label}</span>
        {hint ? (
          <span className="text-xs leading-snug text-white/70 transition-colors duration-[350ms] ease-[cubic-bezier(0.4,0,0.2,1)] text-pretty group-hover:text-[#14201a]/75">{hint}</span>
        ) : null}
      </span>
    </button>
  );
}
