"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, Eye, EyeOff } from "lucide-react";

import { EmailStatusBadge, healthToneFor } from "@/components/email-center/ui";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { useI18n } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { cn } from "@/lib/utils";

import { HEALTH_LABEL_KEYS, healthStateForLabel, type HealthLabel } from "./view-model";

export type Tr = (key: string, params?: Record<string, string | number>) => string;

/** Typed wrapper around t() for copy keys built from the email view model. */
export function useTr(): Tr {
  const { t } = useI18n();
  return useCallback((key: string, params?: Record<string, string | number>) => t(key as MessageKey, params), [t]);
}

/** Touch targets are 44px below md and the compact desktop height above it. */
export const TOUCH_BUTTON = "min-h-11 md:min-h-8";
export const FIELD_INPUT = "h-11 min-h-11 rounded-xl bg-[var(--color-field)] px-3 text-sm md:h-9 md:min-h-9";
export const FIELD_LABEL = "text-xs font-medium text-muted-foreground";

export type ActionResult = { ok: boolean; message?: string; status?: string };

/**
 * Runs one server action with a full-screen loader, a toast with its outcome
 * and a route refresh so the server view reloads.
 */
export function useEmailAction() {
  const router = useRouter();
  const t = useTr();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (action: () => Promise<ActionResult>, options?: { silent?: boolean; quiet?: boolean }): Promise<ActionResult> => {
      // quiet: no full-screen loader, for actions that show their own inline spinner.
      const overlay = !options?.quiet;
      if (overlay) setBusy(true);
      try {
        const result = await action();
        if (!options?.silent) {
          if (result.ok) {
            if (result.message) toast.success(result.message);
          } else {
            toast.error(result.message ?? t("emailOrg.common.error"));
          }
        }
        router.refresh();
        return result;
      } catch {
        const message = t("emailOrg.common.error");
        toast.error(message);
        return { ok: false, message };
      } finally {
        if (overlay) setBusy(false);
      }
    },
    [router, t],
  );

  const loader = busy ? <JadeedXLoader variant="overlay" kind="action" messageKey="emailOrg.common.saving" /> : null;
  return { busy, run, loader };
}

/** Status badge for a health label. Colour is paired with the text. */
export function HealthBadge({ label }: { label: HealthLabel }) {
  const t = useTr();
  return <EmailStatusBadge tone={healthToneFor(healthStateForLabel(label))} label={t(HEALTH_LABEL_KEYS[label])} />;
}

/** Small neutral or highlighted pill for counts and modes. */
export function Pill({ children, tone = "muted" }: { children: ReactNode; tone?: "active" | "muted" | "success" }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap",
        tone === "active" && "bg-[var(--color-lime)] text-[var(--color-ink-solid)]",
        tone === "success" && "bg-[var(--color-success-soft)] text-[var(--color-success-ink)]",
        tone === "muted" && "bg-[var(--color-field)] text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

export function InlineNotice({ tone, children }: { tone: "error" | "success" | "info"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "min-w-0 break-words rounded-xl px-3 py-2 text-sm",
        tone === "error" && "bg-destructive/10 text-destructive",
        tone === "success" && "bg-[var(--color-success-soft)] text-[var(--color-success-ink)]",
        tone === "info" && "bg-[var(--color-field)] text-muted-foreground",
      )}
    >
      {children}
    </p>
  );
}

/**
 * A secret is never shown back and a blank field never means "keep". The stored
 * state offers Replace or Remove; Replace reveals an input with Keep current.
 * Remove calls onRemove when given (for secrets saved on their own), otherwise it
 * only changes the form state for the parent's save.
 */
export type SecretMode = "stored" | "replace" | "removed";

export function SecretField({
  id,
  label,
  mode,
  onModeChange,
  value,
  onValueChange,
  placeholder,
  disabled,
  inputMode,
  storedLabel,
  onRemove,
  labelAction,
  keepAvailable = true,
}: {
  id: string;
  label: string;
  mode: SecretMode;
  onModeChange: (next: SecretMode) => void;
  value: string;
  onValueChange: (next: string) => void;
  placeholder: string;
  disabled?: boolean;
  inputMode?: "text" | "numeric";
  storedLabel: string;
  onRemove?: () => void;
  /** Optional link or action shown on the label row, right-aligned. */
  labelAction?: ReactNode;
  /** False when there is no saved secret to keep, so the Keep current button is not offered. */
  keepAvailable?: boolean;
}) {
  const t = useTr();
  const [visible, setVisible] = useState(false);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className={FIELD_LABEL}>
          {label}
        </label>
        {labelAction}
      </div>
      {mode === "stored" ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-[var(--color-field)] px-3 py-2">
          <span className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">{storedLabel}</span>
          {disabled ? null : (
            <div className="ms-auto flex flex-wrap gap-1.5">
              <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} onClick={() => onModeChange("replace")}>
                {t("emailOrg.common.replace")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(TOUCH_BUTTON, "text-destructive hover:text-destructive")}
                onClick={() => (onRemove ? onRemove() : onModeChange("removed"))}
              >
                {t("emailOrg.common.remove")}
              </Button>
            </div>
          )}
        </div>
      ) : mode === "removed" ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-[var(--color-field)] px-3 py-2">
          <span className="min-w-0 text-sm text-muted-foreground">{t("emailOrg.common.notSet")}</span>
          {disabled ? null : (
            <Button type="button" variant="outline" size="sm" className={cn("ms-auto", TOUCH_BUTTON)} onClick={() => onModeChange("replace")}>
              {t("emailOrg.common.replace")}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Input
              id={id}
              type={visible ? "text" : "password"}
              autoComplete="new-password"
              inputMode={inputMode}
              value={value}
              disabled={disabled}
              placeholder={placeholder}
              onChange={(event) => onValueChange(event.target.value)}
              className={cn(FIELD_INPUT, "w-full min-w-0 pe-12")}
            />
            <button
              type="button"
              aria-label={visible ? t("emailOrg.common.hideSecret") : t("emailOrg.common.showSecret")}
              aria-pressed={visible}
              disabled={disabled}
              onClick={() => setVisible((current) => !current)}
              className="absolute end-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
          {disabled || !keepAvailable ? null : (
            <Button type="button" variant="outline" size="sm" className={cn("w-fit", TOUCH_BUTTON)} onClick={() => onModeChange("stored")}>
              {t("emailOrg.common.keepCurrent")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Read-only value with a Copy button. The Copy label stays visible on every breakpoint. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const t = useTr();
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(t("emailOrg.common.error"));
    }
  }
  return (
    <div className="min-w-0 space-y-1.5">
      <span className={FIELD_LABEL}>{label}</span>
      <div className="flex min-w-0 items-center gap-2 rounded-xl bg-[var(--color-field)] px-3 py-2">
        <code className="min-w-0 flex-1 text-xs [overflow-wrap:anywhere]">{value}</code>
        <Button type="button" variant="outline" size="sm" className={cn("shrink-0", TOUCH_BUTTON)} onClick={copy}>
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? t("emailOrg.common.copied") : t("emailOrg.common.copy")}
        </Button>
      </div>
    </div>
  );
}

/** Scrolls to a section anchor (readiness "Set up" actions). */
export function scrollToAnchor(anchor: string) {
  if (typeof document === "undefined") return;
  document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** The workspace reveals the containing tab before scrolling to a setup section. */
export const EmailSectionNavigationContext = createContext(scrollToAnchor);

export function useEmailSectionNavigation() {
  return useContext(EmailSectionNavigationContext);
}
