"use client";

import type { ReactNode } from "react";
import type { LineInput } from "@/actions/documents";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import { buildPrintTotals } from "@/lib/document-print";
import { pkr } from "@/lib/format";
import { amountInWordsPkrForLocale } from "@/lib/number-to-words";
import { TaxRegulationPanel, type TaxRegistration } from "./tax-regulation-panel";

export function invoiceTotals(lines: LineInput[], discount: number, taxOn: boolean) {
  return buildPrintTotals(
    lines.map((line) => ({
      ...line,
      amount: line.qty * line.rate,
      taxRate: taxOn ? line.taxRate : 0,
      furtherTax: taxOn ? line.furtherTax : 0,
      extraTax: taxOn ? line.extraTax : 0,
      fedPayable: taxOn ? line.fedPayable : 0,
    })),
    discount,
  );
}

function Amount({ children }: { children: ReactNode }) {
  return <span className="invoice-amount-ltr min-w-0 max-w-full tabular-nums [overflow-wrap:anywhere]">{children}</span>;
}

/** Keep Western digit runs in reading order inside Arabic-script Urdu copy. */
function isolateWesternDigits(text: string): string {
  return text.replace(/\d+/g, (digits) => `\u2066${digits}\u2069`);
}

export function InvoiceTotals({
  lines,
  discount,
  taxOn,
  embedded,
  showAmountInWords,
  mobileTiles,
  documentLabels,
  registration,
}: {
  lines: LineInput[];
  discount: number;
  taxOn: boolean;
  embedded?: boolean;
  showAmountInWords?: boolean;
  mobileTiles?: boolean;
  documentLabels?: boolean;
  registration?: TaxRegistration;
}) {
  const { t, locale, dir } = useI18n();
  const isRtl = dir === "rtl";
  const totals = invoiceTotals(lines, discount, taxOn);
  const amountWords = showAmountInWords ? amountInWordsPkrForLocale(totals.grandTotal, locale) : null;
  const activeLines = lines.filter((line) => line.description.trim() || line.rate > 0);
  const rateSample = activeLines.length ? activeLines : lines;
  const uniqueRates = [...new Set(rateSample.map((line) => Number(line.taxRate) || 0))];
  const salesTaxSummary =
    uniqueRates.length === 1
      ? uniqueRates[0] === 18
        ? "18% standard"
        : uniqueRates[0] === 0
          ? "0% exempt"
          : `${uniqueRates[0]}% rate`
      : "Mixed rates";
  const furtherTaxSummary =
    registration === "Registered"
      ? "0% (exempt)"
      : totals.totalFurtherTax > 0 && totals.subtotalExcludingST > 0
        ? `${Math.round((totals.totalFurtherTax / totals.subtotalExcludingST) * 100)}% applied`
        : "4% applicable";
  const tiles = [
    { label: t("invoice.totals.exclStShort"), value: totals.subtotalExcludingST },
    { label: t("invoice.totals.salesTax"), value: totals.totalSalesTax },
    { label: t("invoice.totals.furtherTax"), value: totals.totalFurtherTax },
  ];
  return (
    <section className={cn("invoice-totals", embedded && "invoice-totals-embedded")} aria-label={t(documentLabels ? "docWorkspace.totalsAria" : "invoice.totals.aria")}>
      <h2 className="text-sm font-medium">{t(documentLabels ? "common.total" : "invoice.totals.title")}</h2>
      {mobileTiles && (
        <dl className="invoice-total-tiles mt-4 grid grid-cols-3 gap-2 text-center md:hidden">
          {tiles.map((tile) => (
            <div key={tile.label} className="invoice-total-tile rounded-xl px-2 py-3">
              <dt className="text-[11px] text-muted-foreground">{tile.label}</dt>
              <dd className="mt-1 text-[13px] font-medium [overflow-wrap:anywhere]">
                <Amount>{pkr(tile.value)}</Amount>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {mobileTiles && totals.totalDiscount > 0 && (
        <p className="mt-3 flex min-w-0 justify-between gap-4 text-sm md:hidden">
          <span className="text-muted-foreground">{t("invoice.totals.discount")}</span>
          <span className="min-w-0 max-w-[65%] text-right"><Amount>−{pkr(totals.totalDiscount)}</Amount></span>
        </p>
      )}
      <dl className={cn("mt-5 space-y-3 text-sm", mobileTiles && "max-md:hidden")}>
        <div className="flex min-w-0 justify-between gap-4">
          <dt className="min-w-0 text-muted-foreground">{t("invoice.totals.exclSt")}</dt>
          <dd className="min-w-0 max-w-[65%] text-right"><Amount>{pkr(totals.subtotalExcludingST)}</Amount></dd>
        </div>
        <div className="flex min-w-0 justify-between gap-4">
          <dt className="min-w-0 text-muted-foreground">{t("invoice.totals.salesTax")}</dt>
          <dd className="min-w-0 max-w-[65%] text-right"><Amount>{pkr(totals.totalSalesTax)}</Amount></dd>
        </div>
        <div className="flex min-w-0 justify-between gap-4">
          <dt className="min-w-0 text-muted-foreground">{t("invoice.totals.furtherTax")}</dt>
          <dd className="min-w-0 max-w-[65%] text-right"><Amount>{pkr(totals.totalFurtherTax)}</Amount></dd>
        </div>
        {totals.totalDiscount > 0 && (
          <div className="flex min-w-0 justify-between gap-4">
            <dt className="min-w-0 text-muted-foreground">{t("invoice.totals.discount")}</dt>
            <dd className="min-w-0 max-w-[65%] text-right"><Amount>−{pkr(totals.totalDiscount)}</Amount></dd>
          </div>
        )}
      </dl>
      <div
        className={cn(
          "invoice-grand-total min-w-0 max-w-full rounded-2xl px-4 py-4",
          isRtl
            ? "invoice-grand-total--rtl flex w-full flex-col items-center text-center"
            : "max-md:text-center",
        )}
        dir={isRtl ? "rtl" : undefined}
        data-invoice-field="grandTotal"
      >
        <p className={cn("text-xs font-medium", isRtl && "w-full text-center")}>{t("invoice.totals.grandTotal")}</p>
        <p className={cn("mt-1 min-w-0 max-w-full text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]", isRtl && "w-full text-center")}>
          <Amount>{pkr(totals.grandTotal)}</Amount>
        </p>
        {amountWords && (
          <p
            className={cn(
              "invoice-amount-words mt-2 break-words text-sm font-normal whitespace-normal text-ink/75",
              isRtl && "w-full text-center",
            )}
            dir={isRtl ? "rtl" : undefined}
            title={amountWords}
          >
            {isRtl ? isolateWesternDigits(amountWords) : amountWords}
          </p>
        )}
      </div>
      {registration && taxOn && !embedded && !documentLabels ? (
        <TaxRegulationPanel
          registration={registration}
          value={totals.subtotalExcludingST}
          salesTax={totals.totalSalesTax}
          furtherTax={totals.totalFurtherTax}
          salesTaxSummary={salesTaxSummary}
          furtherTaxSummary={furtherTaxSummary}
        />
      ) : null}
    </section>
  );
}
