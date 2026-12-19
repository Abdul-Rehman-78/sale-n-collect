"use client";

import { ArrowDownToLine } from "lucide-react";
import { AppLink } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { isDocumentLineExportType } from "@/lib/document-csv/export";
import { documentImportHref } from "@/lib/purchase-import/constants";
import { cn } from "@/lib/utils";

export function DocumentLineCsvImportButton({
  type,
  className,
  disabled,
}: {
  type: string;
  className?: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const importHref = isDocumentLineExportType(type) ? documentImportHref(type) : null;

  if (!importHref) return null;

  const sharedClassName = cn(
    "invoice-button max-md:size-11 max-md:shrink-0 max-md:rounded-xl max-md:px-0",
    className,
  );

  if (disabled) {
    return (
      <Button
        type="button"
        variant="outline"
        aria-label={t("common.import")}
        className={sharedClassName}
        disabled
      >
        <ArrowDownToLine className="size-4 shrink-0" aria-hidden />
        <span className="hidden md:inline">{t("common.import")}</span>
      </Button>
    );
  }

  return (
    <AppLink
      href={importHref}
      aria-label={t("common.import")}
      className={cn(buttonVariants({ variant: "outline" }), sharedClassName)}
    >
      <ArrowDownToLine className="size-4 shrink-0" aria-hidden />
      <span className="hidden md:inline">{t("common.import")}</span>
    </AppLink>
  );
}
