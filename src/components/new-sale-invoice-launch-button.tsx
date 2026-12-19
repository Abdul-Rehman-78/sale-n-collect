"use client";

import { DocListKpiNewCta } from "@/components/document-list/doc-list-kpi-new-cta";
import { docListKpiCtaLabelClass } from "@/components/document-list/doc-list-kpi-cta-label";
import { markSaleInvoiceSheetEnter } from "@/components/sale-invoice-new-enter";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";

const NEW_SALE_INVOICE_HREF = "/docs/sale_invoice/new";

export function NewSaleInvoiceLaunchButton({
  className,
  href = NEW_SALE_INVOICE_HREF,
}: {
  className?: string;
  href?: string;
}) {
  const { t, locale } = useI18n();

  return (
    <DocListKpiNewCta
      href={href}
      label={t("docList.newInvoiceShort")}
      variant="desktopCard"
      onBeforeNavigate={markSaleInvoiceSheetEnter}
      labelClassName={docListKpiCtaLabelClass(locale, "desktopSaleShort")}
      className={cn(
        "gap-2.5 transition-opacity hover:opacity-90 focus-visible:ring-3 focus-visible:ring-ring/50",
        className
      )}
    />
  );
}
