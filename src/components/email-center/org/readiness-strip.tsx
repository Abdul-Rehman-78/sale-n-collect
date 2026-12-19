"use client";

import { healthToneFor } from "@/components/email-center/ui";
import { cn } from "@/lib/utils";

import { healthStateForLabel, HEALTH_LABEL_KEYS, readinessNeedsSetup, type ReadinessItem } from "./view-model";
import { Pill, useEmailSectionNavigation, useTr } from "./org-primitives";

type Tone = ReturnType<typeof healthToneFor>;

/** Status dot colour. The status word beside it carries the meaning, so colour is never the only cue. */
const DOT_CLASS: Partial<Record<Tone, string>> = {
  ready: "bg-[var(--color-forest)]",
  active: "bg-[var(--color-forest)]",
  warning: "bg-[var(--color-warning-ink)]",
  danger: "bg-destructive",
  pending: "bg-[var(--color-violet-deep)]",
  verifying: "bg-[var(--color-violet-deep)]",
};

function ReadinessChip({ item }: { item: ReadinessItem }) {
  const t = useTr();
  const navigateToSection = useEmailSectionNavigation();
  const tone = healthToneFor(healthStateForLabel(item.label));
  return (
    <div className="flex min-w-0 items-center gap-2 whitespace-nowrap text-sm">
      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT_CLASS[tone] ?? "bg-muted-foreground/40")} />
      <span className="font-medium">{t(item.titleKey)}</span>
      {item.label === "ready" ? (
        <Pill tone="active">{t(HEALTH_LABEL_KEYS[item.label])}</Pill>
      ) : item.label === "not_enabled" ? null : (
        <span className="text-muted-foreground">{t(HEALTH_LABEL_KEYS[item.label])}</span>
      )}
      {readinessNeedsSetup(item.label) ? (
        <button
          type="button"
          onClick={() => navigateToSection(item.anchor)}
          className="font-medium text-[var(--color-violet-deep)] hover:underline"
        >
          {t("emailOrg.common.setUp")}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Readiness checks (Sending, Receiving, Inbound routing, Automation) as one line of status
 * chips. The workspace places it in the app header on desktop and in the body on phones.
 * "Set up" scrolls to the section.
 */
export function ReadinessStrip({ items, className }: { items: ReadinessItem[]; className?: string }) {
  const t = useTr();
  return (
    <div
      role="group"
      aria-label={t("emailOrg.readiness.label")}
      className={cn("flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2", className)}
    >
      {items.map((item) => (
        <ReadinessChip key={item.id} item={item} />
      ))}
    </div>
  );
}
