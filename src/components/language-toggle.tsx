"use client";

import { useState } from "react";
import { Check, Languages } from "lucide-react";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { useI18n } from "@/components/language-provider";
import {
  APP_LOCALES,
  LOCALE_NATIVE_LABELS,
  isRtlLocale,
} from "@/lib/i18n/locale";
import { cn } from "@/lib/utils";

export function LanguageToggle({
  className,
  compact = false,
  dense = false,
}: {
  className?: string;
  compact?: boolean;
  dense?: boolean;
}) {
  const { locale, setLocale, switching, t } = useI18n();
  const rtl = isRtlLocale(locale);
  const [open, setOpen] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const currentLabel = LOCALE_NATIVE_LABELS[locale];

  return (
    <MenuPrimitive.Root open={open} onOpenChange={setOpen} disabled={switching}>
      <MenuPrimitive.Trigger
        type="button"
        disabled={switching}
        suppressHydrationWarning
        className={cn(
          "group flex items-center text-sm text-[var(--color-ink)]/80 transition-[transform,background-color,color] duration-200 select-none active:scale-[0.96] disabled:opacity-80",
          compact
            ? "size-10 shrink-0 justify-center rounded-[16px] hover:bg-[var(--color-field)]"
            : dense
              ? "h-10 min-h-10 w-full justify-start gap-2 rounded-[16px] px-2 text-start hover:bg-card dark:hover:bg-white/[0.08]"
              : "erp-nav-item w-full justify-start gap-2.5 px-2.5 text-start",
          className
        )}
        aria-label={t("language.switch")}
        title={t("language.switch")}
      >
        <Languages className="size-5 shrink-0" strokeWidth={1.5} />
        {!compact ? (
          <span
            dir="auto"
            className={cn(
              "min-w-0 truncate leading-5",
              locale === "ur-ar" && "font-['Noto_Naskh_Arabic']"
            )}
          >
            {currentLabel}
          </span>
        ) : null}
      </MenuPrimitive.Trigger>

      <MenuPrimitive.Portal>
        <MenuPrimitive.Positioner
          side={compact ? (rtl ? "left" : "right") : "top"}
          align="start"
          sideOffset={8}
          className="isolate z-[60] outline-none"
        >
          <MenuPrimitive.Popup
            role="menu"
            aria-label={t("language.title")}
            className="erp-dropdown-popup scrollbar-hide min-w-44 origin-(--transform-origin) overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg outline-none data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            {APP_LOCALES.map((value, index) => {
              const isSelected = value === locale;
              const label = LOCALE_NATIVE_LABELS[value];
              return (
                <MenuPrimitive.Item
                  key={value}
                  onMouseEnter={() => setHoveredIndex(index)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onClick={() => {
                    setLocale(value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full cursor-default items-center justify-between gap-2 px-4 py-2.5 text-sm text-start outline-none transition-colors duration-200",
                    "hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground",
                    isSelected && "bg-accent/80 text-accent-foreground",
                    index !== APP_LOCALES.length - 1 && "border-b border-border/60"
                  )}
                >
                  <span
                    dir={value === "ur-ar" ? "rtl" : "ltr"}
                    className={cn(
                      "min-w-0 leading-snug transition-[font-weight] duration-100",
                      value === "ur-ar" && "font-['Noto_Naskh_Arabic']",
                      hoveredIndex === index ? "font-bold" : isSelected ? "font-semibold" : "font-normal"
                    )}
                  >
                    {label}
                  </span>
                  {isSelected ? <Check className="size-4 shrink-0" strokeWidth={1.75} /> : null}
                </MenuPrimitive.Item>
              );
            })}
          </MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}
