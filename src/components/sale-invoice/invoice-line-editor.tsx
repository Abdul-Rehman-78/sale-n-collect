"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Copy, Plus, Trash2 } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HsCodeInput } from "@/components/hs-code/hs-code-input";
import { ItemLineCombobox } from "@/components/item-line-combobox";
import { FormattedNumberInput } from "@/components/formatted-number-input";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { FbrLineFields } from "@/components/fbr-line-fields";
import { isExemptSaleType } from "@/lib/fbr-sale-type-rate";
import { cn } from "@/lib/utils";
import { CUSTOM_ITEM_ID, lineUomOptions } from "@/lib/documents";
import { pkr, formatNumber, parseFormattedNumber } from "@/lib/format";
import type { FbrValidationIssue } from "@/lib/fbr-validation";
import { useI18n } from "@/components/language-provider";
import { clearUrduOnEnglishEdit } from "@/lib/document-line-urdu";
import {
  catalogItemStockOnHand,
  invoiceStockRemainingAfterLines,
} from "@/lib/catalog-qty-pricing";
import { InvoiceLineUrduField } from "@/components/sale-invoice/invoice-line-urdu-field";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { MAX_DOCUMENT_INPUT_INTEGER_DIGITS, limitIntegerDigits } from "@/lib/document-number-limits";
import { documentValidationMessage } from "@/lib/i18n/document-validation-copy";
import type { SaleInvoiceWorkspaceProps } from "./types";
import type { useSaleInvoiceForm } from "./use-sale-invoice-form";
import "./invoice-editor-redesign.css";

/** Item, quantity, rate, tax and amount. HS code, unit and the FBR fields sit in the line details panel. */
const LINE_COL_KEYS: MessageKey[] = [
  "invoice.col.item",
  "invoice.col.qty",
  "invoice.col.rate",
  "invoice.col.tax",
  "invoice.col.valueExSt",
];

type Form = ReturnType<typeof useSaleInvoiceForm>;

export function QuantityInput({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  const [text, setText] = useState<string | null>(null);
  return <div className="invoice-quantity">
    <input type="text" inputMode="decimal" value={text ?? (formatNumber(value) || "0")} aria-label={label} autoComplete="off"
      onChange={(event) => {
        const raw = event.target.value.replace(/[^\d.,]/g, "").replace(/,/g, "");
        const [whole = "", ...fractionParts] = raw.split(".");
        const integerDigits = limitIntegerDigits(whole, MAX_DOCUMENT_INPUT_INTEGER_DIGITS);
        const fraction = fractionParts.length ? `.${fractionParts.join("").replace(/\D/g, "")}` : "";
        const next = `${integerDigits}${fraction}`;
        setText(next);
        onChange(parseFormattedNumber(next));
      }} onBlur={() => setText(null)} />
  </div>;
}

export function InvoiceLineEditor({ form, fbrData, issues, expanded, onExpand, showStockRemaining, lookupsLoading = false, onDuplicateLine, salesStyle = false }: {
  form: Form; fbrData: SaleInvoiceWorkspaceProps["fbrEditorData"]; issues: FbrValidationIssue[]; expanded: string | null; onExpand: (id: string | null) => void;
  /** Sale invoice compose only: show catalog stock minus line qty before post/review. */
  showStockRemaining?: boolean;
  /** Catalog items are still loading. The item menu stays closed instead of looking empty. */
  lookupsLoading?: boolean;
  /** Purchase documents: copy this row to a new line directly underneath. */
  onDuplicateLine?: (clientId: string) => void;
  /** Apply the sales module's centered, bold line headings. */
  salesStyle?: boolean;
}) {
  const { t, locale } = useI18n();
  const uoms = lineUomOptions(fbrData?.uoms);
  const itemCountLabel =
    form.values.lines.length === 1
      ? t("invoice.itemCountOne")
      : t("invoice.itemCount", { count: String(form.values.lines.length) });
  function fieldIssue(index: number, field: string) { return issues.find((issue) => issue.lineIndex === index && issue.field === field); }
  const stockLineInputs = useMemo(
    () => form.values.lines.map((line) => ({ itemId: line.itemId, qty: line.qty })),
    [form.values.lines],
  );
  return <section className={cn("invoice-panel invoice-items-panel invoice-line-container", onDuplicateLine && "invoice-line-container--duplicate", salesStyle && "invoice-line-editor--sales")} aria-labelledby="invoice-items-heading">
    <div className="flex items-center justify-between gap-4 px-5 py-5 sm:px-6"><h2 id="invoice-items-heading" className="text-base font-medium">{t("invoice.lineItems")}</h2><span className="text-xs text-muted-foreground">{itemCountLabel}</span></div>
    <div className="invoice-line-head invoice-line-grid" aria-hidden="true">{LINE_COL_KEYS.map((key, i) => <span key={key} className={cn(i === 0 && "invoice-line-item-ltr", i === LINE_COL_KEYS.length - 1 && "invoice-line-value-head")}>{t(key)}</span>)}<span aria-hidden /></div>
    <div className="divide-y divide-border/60">{form.values.lines.map((line, index) => {
      const catalogItem = form.catalogItems.find((item) => item.id === line.itemId);
      const stockOnHand = catalogItem ? catalogItemStockOnHand(catalogItem) : null;
      const stockRemaining =
        showStockRemaining &&
        stockOnHand != null &&
        line.itemId &&
        line.itemId !== CUSTOM_ITEM_ID
          ? invoiceStockRemainingAfterLines(stockOnHand, stockLineInputs, line.itemId)
          : null;
      const detailsOpen = expanded === line.clientId;
      const descriptionIssue = fieldIssue(index, "productDescription");
      const errorText = (field: string) => {
        const issue = fieldIssue(index, field);
        return issue ? <p className="invoice-field-error">{documentValidationMessage(issue, t)}</p> : null;
      };
      const hsPending = Boolean(form.isHsCodeLookupPending?.(line.clientId));
      const hsIssue = fieldIssue(index, "hsCode");
      const hsLabel = hsPending
        ? t("invoice.checking")
        : line.hsCode
          ? `HS ${line.hsCode}`
          : line.description
            ? t("invoice.hsNeeded")
            : t("invoice.hsAutoFill");
      const hsWarn = Boolean(hsIssue) || (!line.hsCode && Boolean(line.description) && !hsPending);
      const uomCode = line.uomCode || "pcs";
      const uomLabel = uoms.find((u) => u.code === uomCode)?.label ?? uomCode;
      const toggleDetails = () => onExpand(detailsOpen ? null : line.clientId);
      return <article key={line.clientId} className="invoice-edit-row" data-invoice-line={line.clientId}>
        <div className="invoice-line-grid">
          <div className={`invoice-line-field invoice-line-mobile-cell invoice-line-item-cell min-w-0 ${descriptionIssue ? "invoice-invalid" : ""}`} data-invoice-field={`lines.${index}.productDescription`}>
            <label className="invoice-mobile-label">{t("invoice.col.item")}</label>
            <div className="flex w-full min-w-0 flex-col">
            <ItemLineCombobox value={line.itemCode && line.description ? `${line.itemCode} · ${line.description}` : line.description}
              items={form.catalogItems} loading={lookupsLoading} aria-label={`Item ${index + 1}`} placeholder={t("invoice.itemPlaceholder")} enableQuickAdd documentContext={form.documentContext} inputClassName="invoice-line-input" defaultTaxRate={line.taxRate} defaultHsCode={line.hsCode} defaultSaleRate={line.rate}
              onItemCreated={form.addCatalogItem}               onSelectItem={(id) => form.selectItem(line.clientId, id)} onCommit={() => { form.runHsCodeLookup?.(line.clientId); form.scheduleHsCodeLookup(line.clientId); void form.commitLine(line.clientId); }}
              onDescriptionChange={(value) => {
                const [code, ...descriptionParts] = value.includes(" · ") ? value.split(" · ") : ["", value];
                const nextDescription = descriptionParts.join(" · ");
                const cleared = clearUrduOnEnglishEdit(
                  {
                    itemId: line.itemId,
                    description: line.description,
                    descriptionUr: line.descriptionUr,
                  },
                  nextDescription,
                );
                form.updateLine(line.clientId, {
                  ...cleared,
                  itemId: CUSTOM_ITEM_ID,
                  itemCode: code.trim(),
                  // Typed text is no longer the catalog item, so its item-number setting must not carry over.
                  showItemNumber: false,
                });
                form.noteHsDescriptionChange(line.clientId);
                form.scheduleHsCodeLookup(line.clientId);
              }} />
            <InvoiceLineUrduField
              locale={locale}
              description={line.description}
              descriptionUr={line.descriptionUr}
              onSetUrdu={(text) => form.setLineUrdu(line.clientId, text)}
            />
            </div>
            {descriptionIssue && <p className="invoice-field-error">{descriptionIssue.message}</p>}
            {hsIssue && !detailsOpen ? errorText("hsCode") : null}
            {!detailsOpen ? errorText("uoM") : null}
          </div>
          <div className={`invoice-line-field invoice-line-mobile-cell invoice-qty-field ${fieldIssue(index, "qty") ? "invoice-invalid" : ""}`} data-invoice-field={`lines.${index}.qty`}>
            <label className="invoice-mobile-label">{t("invoice.quantity")}</label>
            <div className="invoice-qty-cell">
              <QuantityInput value={line.qty} label={`${t("invoice.quantity")} ${index + 1}`} onChange={(qty) => form.updateLine(line.clientId, { qty })} />
              {stockRemaining != null ? (
                <p
                  className={cn(
                    "invoice-stock-remaining",
                    stockRemaining < 0 ? "invoice-stock-remaining--over" : undefined,
                  )}
                >
                  {stockRemaining < 0
                    ? t("invoice.stockOver", { count: formatNumber(Math.abs(stockRemaining)) })
                    : t("invoice.stockLeft", { count: formatNumber(stockRemaining) })}
                </p>
              ) : null}
            </div>
            {errorText("qty")}
          </div>
          <div className={`invoice-line-field invoice-line-mobile-cell ${fieldIssue(index, "rate") ? "invoice-invalid" : ""}`} data-invoice-field={`lines.${index}.rate`}><label className="invoice-mobile-label">{t("invoice.col.rate")}</label><FormattedNumberInput allowDecimals data-ltr aria-label={`${t("invoice.col.rate")} ${index + 1}`} placeholder="0" value={line.rate} maxDigits={MAX_DOCUMENT_INPUT_INTEGER_DIGITS} onChange={(rate) => form.updateLine(line.clientId, { rate })} className="invoice-line-input invoice-amount-ltr" />{errorText("rate")}</div>
          <div className={`invoice-line-field invoice-line-mobile-cell invoice-tax-field ${fieldIssue(index, "taxRate") ? "invoice-invalid" : ""}`} data-invoice-field={`lines.${index}.taxRate`}><label className="invoice-mobile-label">{t("invoice.col.tax")}</label>{isExemptSaleType(line.saleType) || !form.taxOn ? <Input data-ltr className="invoice-line-input invoice-amount-ltr" value="0" readOnly aria-label={`Tax percentage item ${index + 1}`} /> : <FormattedNumberInput data-ltr showZero placeholder="0" aria-label={`Tax percentage item ${index + 1}`} value={line.taxRate} onChange={(taxRate) => form.updateLine(line.clientId, { taxRate, rateDesc: `${taxRate}%` })} className="invoice-line-input invoice-amount-ltr" />}{errorText("taxRate")}</div>
          <div className="invoice-line-value invoice-line-mobile-cell"><span className="invoice-mobile-label">{t("invoice.col.valueExSt")}</span><span className="invoice-amount-ltr text-sm font-medium tabular-nums">{pkr(line.qty * line.rate)}</span></div>
          <div className="invoice-line-actions">
            {onDuplicateLine ? (
              <Button type="button" variant="ghost" className="invoice-duplicate-line invoice-button" aria-label={t("invoice.duplicateLine", { n: String(index + 1) })} title={t("invoice.duplicateLine", { n: String(index + 1) })} onClick={() => onDuplicateLine(line.clientId)}>
                <Copy className="size-4" />
              </Button>
            ) : null}
            <Button type="button" variant="ghost" className="invoice-remove-line invoice-button text-destructive hover:bg-destructive/10 hover:text-destructive disabled:text-muted-foreground disabled:hover:bg-transparent" aria-label={t("invoice.removeItem", { n: String(index + 1) })} disabled={form.values.lines.length === 1} onClick={() => form.removeLine(line.clientId)}><Trash2 className="size-4" /></Button>
          </div>

            <div className="invoice-line-chips invoice-line-item-ltr">
            <button type="button" className={cn("invoice-chip", hsWarn && "invoice-chip--warn")} aria-expanded={detailsOpen} aria-controls={`${line.clientId}-fbr`} data-invoice-field={`lines.${index}.fbr`} onClick={toggleDetails}>
              {hsPending ? <Spinner className="size-3 shrink-0" /> : null}{hsLabel}
            </button>
            <span className="invoice-chip invoice-chip--static">{uomLabel}</span>
            {fbrData ? <span className="invoice-chip invoice-chip--static invoice-chip--sale-type" title={line.saleType}>{line.saleType}</span> : null}
            <button type="button" className="invoice-chip-link" aria-expanded={detailsOpen} aria-controls={`${line.clientId}-fbr`} onClick={toggleDetails}>
              {detailsOpen ? t("invoice.hideLineDetails") : fbrData ? t("invoice.fbrDetails") : t("invoice.lineDetails")}
              <ChevronDown className={`size-3.5 transition-transform ${detailsOpen ? "rotate-180" : ""}`} aria-hidden />
            </button>
          </div>
        </div>
        {detailsOpen && <div id={`${line.clientId}-fbr`} className="invoice-line-details">
          <h4 className="invoice-fbr-group__title">Product</h4>
          <div className="invoice-line-details__basics">
            <div className={`invoice-detail-field ${hsIssue ? "invoice-invalid" : ""}`} data-invoice-field={`lines.${index}.hsCode`}>
              <label className="invoice-detail-label" htmlFor={`${line.clientId}-hs`}>{t("invoice.col.hs")}</label>
              <div className="relative min-w-0">
                <HsCodeInput
                  id={`${line.clientId}-hs`}
                  data-ltr
                  aria-label={`HS code item ${index + 1}`}
                  itemName={line.description}
                  onPickOption={(option) => {
                    form.markLineHsCodeManual(line.clientId);
                    form.updateLine(line.clientId, { hsCode: option.hsCode });
                  }}
                  inputMode="decimal"
                  value={line.hsCode}
                  onChange={(e) => {
                    form.markLineHsCodeManual(line.clientId);
                    form.updateLine(line.clientId, { hsCode: e.target.value.replace(/[^\d.]/g, "").slice(0, 12) });
                  }}
                  className={cn("invoice-line-input invoice-amount-ltr", hsPending && "text-transparent caret-transparent")}
                  placeholder={hsPending ? "" : "0000.0000"}
                  aria-busy={hsPending || undefined}
                  aria-invalid={Boolean(hsIssue)}
                />
                {hsPending ? (
                  <div
                    className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 rounded-[inherit] bg-[var(--color-field)]"
                    aria-hidden
                  >
                    <Spinner className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="text-[11px] text-muted-foreground">{t("invoice.checking")}</span>
                  </div>
                ) : null}
              </div>
              {errorText("hsCode")}
            </div>
            <div className="invoice-detail-field" data-invoice-field={`lines.${index}.uoM`}>
              <label className="invoice-detail-label">{t("invoice.col.uom")}</label>
              <ErpDropdown value={uomCode} aria-label={`Unit item ${index + 1}`} className="invoice-uom" size="sm" options={uoms.map((u) => ({ value: u.code, label: u.label }))} onChange={(value) => form.updateLine(line.clientId, { uomCode: value })} />
              {errorText("uoM")}
            </div>
          </div>
          {fbrData && <div className="invoice-fbr-fields mt-5">{issues.filter((issue) => issue.lineIndex === index && !["productDescription", "hsCode", "qty", "rate", "taxRate", "uoM"].includes(issue.field || "")).map((issue, i) => <p key={i} className="invoice-field-error px-4 pt-3">{issue.message}</p>)}<FbrLineFields line={line} index={index} fbrData={fbrData} className="invoice-fbr-line-fields" fieldClassName="invoice-fbr-control" sandboxScenarioActive={fbrData.isSandbox && Boolean(form.values.scenarioId)} onChange={(patch) => form.updateLine(line.clientId, form.taxOn ? patch : { ...patch, taxRate: 0, rateDesc: "0%" })} /></div>}
        </div>}
      </article>;
    })}</div>
    <div className="border-t border-border/60 px-5 py-4 sm:px-6"><Button type="button" variant="outline" className="invoice-button invoice-add-line" onClick={() => { const id = form.addLine(); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-invoice-line="${id}"] input`)?.focus()); }}><Plus className="size-4 max-md:hidden" />{t("invoice.addLine")}<Plus className="hidden size-4 max-md:block" aria-hidden /></Button></div>
  </section>;
}
