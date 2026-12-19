"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { useI18n } from "@/components/language-provider";
import { toggleThemeWithAnimation } from "@/lib/theme-transition";
import { cn } from "@/lib/utils";

export function ThemeToggle({
  className,
  compact = false,
  dense = false,
}: {
  className?: string;
  compact?: boolean;
  dense?: boolean;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <div
        className={cn(
          "flex items-center text-sm text-muted-foreground",
          compact
            ? "size-10 shrink-0 justify-center"
            : dense
              ? "h-10 min-h-10 w-full gap-2 rounded-[16px] px-2"
              : "erp-nav-item w-full gap-2.5 px-2.5",
          className
        )}
        aria-hidden
      />
    );
  }

  const isDark = resolvedTheme === "dark";

  async function handleToggle() {
    if (busy) return;
    setBusy(true);
    const nextTheme = isDark ? "light" : "dark";

    await toggleThemeWithAnimation(setTheme, nextTheme, () => setAnimating(true));

    window.setTimeout(() => {
      setAnimating(false);
      setBusy(false);
    }, 180);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={busy}
      className={cn(
        "group flex items-center text-sm text-[var(--color-ink)]/80 transition-[transform,background-color,color] duration-200 select-none active:scale-[0.96] disabled:opacity-80",
        compact
          ? "size-10 shrink-0 justify-center rounded-[16px] hover:bg-[var(--color-field)]"
          : dense
            ? "h-10 min-h-10 w-full justify-start gap-2 rounded-[16px] px-2 text-start hover:bg-card dark:hover:bg-white/[0.08]"
            : "erp-nav-item w-full justify-start gap-2.5 px-2.5 text-start",
        className
      )}
      aria-label={isDark ? t("theme.switchToLight") : t("theme.switchToDark")}
      title={isDark ? t("theme.switchToLight") : t("theme.switchToDark")}
    >
      <span className={cn("relative size-5 shrink-0", animating && "animate-theme-icon")}>
        <Sun
          className={cn(
            "absolute inset-0 size-5 transition-all duration-300 ease-out",
            isDark ? "rotate-0 scale-100 opacity-100" : "rotate-90 scale-0 opacity-0"
          )}
          strokeWidth={1.5}
        />
        <Moon
          className={cn(
            "absolute inset-0 size-5 transition-all duration-300 ease-out",
            isDark ? "-rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100"
          )}
          strokeWidth={1.5}
        />
      </span>
      {!compact ? (
        <span className="truncate leading-none">{isDark ? t("theme.light") : t("theme.dark")}</span>
      ) : null}
    </button>
  );
}
