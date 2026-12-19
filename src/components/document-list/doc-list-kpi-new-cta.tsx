"use client";

import { Plus } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { docListKpiCtaLabelClass } from "@/components/document-list/doc-list-kpi-cta-label";
import { useDocListNewNavigate } from "@/components/document-list/use-doc-list-new-navigate";
import { useI18n } from "@/components/language-provider";
import { isRtlLocale } from "@/lib/i18n/locale";
import { cn } from "@/lib/utils";

function CtaIconWell({ pending }: { pending: boolean }) {
  return (
    <span
      className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10"
      aria-hidden
    >
      {pending ? (
        <Spinner className="size-5" strokeWidth={2.25} />
      ) : (
        <Plus className="size-5" strokeWidth={2.25} />
      )}
    </span>
  );
}

export function DocListKpiNewCta({
  href,
  label,
  variant,
  className,
  labelClassName,
  onBeforeNavigate,
  mobileRowLayout = "spread",
}: {
  href: string;
  label: string;
  variant: "desktopCard" | "mobileRow";
  className?: string;
  /** Overrides default docListKpiCtaLabelClass tier for the label span. */
  labelClassName?: string;
  onBeforeNavigate?: () => void;
  /** mobileRow: icon before label (KPI stack) vs label left / icon right (full-width lists). */
  mobileRowLayout?: "iconStart" | "spread";
}) {
  const { locale } = useI18n();
  const rtl = isRtlLocale(locale);
  const { pending, navigate } = useDocListNewNavigate(href, onBeforeNavigate);

  const defaultLabelClass = docListKpiCtaLabelClass(
    locale,
    variant === "desktopCard" ? "desktopCard" : "mobileRow"
  );

  if (variant === "desktopCard") {
    return (
      <button
        type="button"
        disabled={pending}
        aria-busy={pending}
        onClick={navigate}
        className={cn(
          "col-span-2 flex min-h-28 flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] bg-[var(--color-ink-solid)] px-4 text-center text-[var(--color-on-ink)] xl:col-span-1 xl:min-h-full xl:w-36",
          "cursor-pointer transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-lime)] focus-visible:ring-offset-2",
          "disabled:cursor-wait disabled:opacity-75",
          className
        )}
      >
        <span className="flex size-10 items-center justify-center rounded-full bg-white/10">
          {pending ? (
            <Spinner className="size-5" strokeWidth={2.25} aria-hidden />
          ) : (
            <Plus className="size-5" strokeWidth={2.25} aria-hidden />
          )}
        </span>
        <span className={cn(labelClassName ?? defaultLabelClass)}>{label}</span>
      </button>
    );
  }

  const mobileSpread = mobileRowLayout === "spread";
  const mobileIcon = (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10">
      {pending ? (
        <Spinner className="size-5" strokeWidth={2.25} aria-hidden />
      ) : (
        <Plus className="size-5" strokeWidth={2.25} aria-hidden />
      )}
    </span>
  );

  return (
    <button
      type="button"
      disabled={pending}
      aria-busy={pending}
      dir={rtl ? "rtl" : undefined}
      onClick={navigate}
      className={cn(
        "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[var(--radius-card)] bg-[var(--color-ink-solid)] px-4 text-[var(--color-on-ink)] transition-[transform,opacity] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-lime)] focus-visible:ring-offset-2",
        mobileSpread && "justify-between",
        "disabled:cursor-wait disabled:opacity-75 disabled:active:scale-100",
        className
      )}
    >
      {mobileSpread ? (
        <>
          <span className={cn(labelClassName ?? defaultLabelClass)}>{label}</span>
          {mobileIcon}
        </>
      ) : (
        <>
          <CtaIconWell pending={pending} />
          <span className={cn(labelClassName ?? defaultLabelClass)}>{label}</span>
        </>
      )}
    </button>
  );
}
