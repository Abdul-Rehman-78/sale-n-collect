"use client";

import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import { useI18n } from "@/components/language-provider";

const LTR_INPUT_TYPES = new Set(["email", "password", "tel", "number", "url"]);

function resolveInputDir(
  locale: string,
  type: string | undefined,
  explicitDir: React.HTMLAttributes<HTMLInputElement>["dir"],
  dataLtr?: boolean
): React.HTMLAttributes<HTMLInputElement>["dir"] {
  if (explicitDir) return explicitDir;
  if (dataLtr) return "ltr";
  if (type && LTR_INPUT_TYPES.has(type)) return "ltr";
  if (locale === "ur-ar") {
    if (type === "search" || type === "text" || type === undefined) return "rtl";
    return "auto";
  }
  return undefined;
}

function Input({
  className,
  type,
  dir: dirProp,
  ...props
}: React.ComponentProps<"input"> & { "data-ltr"?: boolean }) {
  const { locale } = useI18n();
  const dataLtr = props["data-ltr"] === true;
  const dir = resolveInputDir(locale, type, dirProp, dataLtr);
  const urduRtlField =
    locale === "ur-ar" && dir === "rtl" && (type === "search" || type === "text" || type === undefined);

  return (
    <InputPrimitive
      suppressHydrationWarning
      type={type}
      dir={dir}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-border bg-transparent px-2.5 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-[var(--color-field)] dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        locale === "ur-ar" && "leading-relaxed",
        // Physical right: with dir=rtl, logical `text-end` aligns left (shell stays LTR).
        urduRtlField && "text-right placeholder:text-right",
        className
      )}
      {...props}
    />
  );
}

export { Input };
