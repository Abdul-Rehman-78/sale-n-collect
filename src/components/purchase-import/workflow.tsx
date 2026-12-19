import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function ImportWorkflow({ step, className }: { step: 1 | 2 | 3; className?: string }) {
  return (
    <ol aria-label="Import progress" className={cn("flex w-full items-center rounded-2xl border border-[var(--color-border-subtle)] bg-card p-1.5 text-xs sm:w-auto sm:text-sm", className)}>
      {["Upload", "Review", "Draft"].map((label, index) => (
        <li key={label} className="flex min-w-0 flex-1 items-center sm:flex-none" aria-current={step === index + 1 ? "step" : undefined}>
          {index > 0 ? <span aria-hidden className={cn("mx-1 h-px w-3 shrink-0 sm:mx-2 sm:w-5", step > index ? "bg-[var(--color-violet-deep)]/50" : "bg-[var(--color-border-subtle)]")} /> : null}
          <span className={cn("flex flex-1 items-center justify-center gap-2 rounded-xl px-2 py-2 sm:px-3", step === index + 1 && "bg-[var(--color-violet-soft)]/40")}>
            <span aria-hidden className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", step > index + 1 ? "bg-[var(--color-success-tint)] text-[var(--color-success-ink)]" : step === index + 1 ? "bg-[var(--color-violet-deep)] text-[var(--color-canvas)]" : "bg-[var(--color-field)] text-muted-foreground")}>
              {step > index + 1 ? <Check className="size-3.5" /> : index + 1}
            </span>
            <span className={cn(step === index + 1 ? "font-semibold text-foreground" : "text-muted-foreground")}>{label}<span className="sr-only">{step > index + 1 ? ", completed" : step === index + 1 ? ", current step" : ", upcoming"}</span></span>
          </span>
        </li>
      ))}
    </ol>
  );
}
