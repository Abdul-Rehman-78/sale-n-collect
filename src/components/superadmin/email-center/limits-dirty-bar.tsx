"use client";

import { Button } from "@/components/ui/button";
import { EMAIL_BUTTON } from "@/components/superadmin/email-center/ui";

/**
 * Save bar for the org Limits editor. It appears only while the draft differs from the
 * saved policy, and it stays pinned to the bottom of the viewport so the operator can
 * save or discard from anywhere in a long form. Ported from SalesFlow's dirty bar.
 */
export function LimitsDirtyBar({
  label,
  saveLabel,
  discardLabel,
  saving,
  saveDisabled,
  onSave,
  onDiscard,
}: {
  label: string;
  saveLabel: string;
  discardLabel: string;
  saving: boolean;
  saveDisabled: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-3 border-t border-[var(--color-border-subtle)] bg-card p-4 pb-6 shadow-[0_-8px_24px_rgba(27,27,24,0.08)] sm:flex-row sm:items-center sm:justify-between md:inset-x-auto md:bottom-6 md:left-1/2 md:w-[min(44rem,calc(100vw-3rem))] md:-translate-x-1/2 md:rounded-[var(--radius-card)] md:border md:p-3 md:shadow-lg"
    >
      <p className="text-sm font-medium text-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" className={EMAIL_BUTTON} disabled={saving} onClick={onDiscard}>
          {discardLabel}
        </Button>
        <Button
          type="button"
          className={EMAIL_BUTTON}
          disabled={saving || saveDisabled}
          aria-busy={saving}
          onClick={onSave}
        >
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}
