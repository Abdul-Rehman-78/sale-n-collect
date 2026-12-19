"use client";

import * as React from "react";
import { cn } from "cn";
import { useI18n } from "@/components/language-provider";

function Textarea({ className, dir: dirProp, ...props }: React.ComponentProps<"textarea">) {
  const { locale } = useI18n();
  const dir = dirProp ?? (locale === "ur-ar" ? "auto" : undefined);

  return (
    <textarea
      data-slot="textarea"
      dir={dir}
      className={cn(
        "flex field-sizing-content min-h-16 w-full rounded-lg border border-border bg-transparent px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-[var(--color-field)] dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        locale === "ur-ar" && "leading-relaxed",
        className
      )}
      {...props}
    />
  );
}

export { Textarea };
