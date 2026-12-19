"use client";

import { isSro297SaleType } from "@/lib/fbr-constants";
import {
  buildRateIdChangePatch,
  buildSaleTypeChangePatch,
  ratesForSaleType,
} from "@/lib/fbr-sale-type-rate";
import { FormattedNumberInput } from "@/components/formatted-number-input";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { cn } from "@/lib/utils";
import type { LineInput } from "@/actions/documents";

export type FbrEditorData = {
  assignedScenarios: string[];
  isSandbox: boolean;
  provinces: { code: string; name: string }[];
  saleTypeRates: { saleType: string; rateId: string; rateDesc: string }[];
  sroSchedules: { sroId: string; scheduleNo: string }[];
  sroItems: { sroId: string; itemSerialNo: string; description: string }[];
  uoms: { code: string; name: string }[];
};

export function FbrLineFields({
  line,
  fbrData,
  onChange,
  sandboxScenarioActive = false,
  className,
  fieldClassName = "h-7 rounded-xl",
}: {
  line: LineInput;
  index: number;
  fbrData: FbrEditorData;
  onChange: (patch: Partial<LineInput>) => void;
  /** True when a sandbox scenario is selected (HS stays scenario-fixed on the line row). */
  sandboxScenarioActive?: boolean;
  className?: string;
  fieldClassName?: string;
}) {
  const saleTypes = [...new Set(fbrData.saleTypeRates.map((r) => r.saleType))];
  const saleTypeValue = line.saleType || "Goods at Standard Rate (default)";
  const rates = ratesForSaleType(fbrData.saleTypeRates, saleTypeValue);
  const showSro = isSro297SaleType(line.saleType || "");

  const label = "invoice-detail-label";
  const num = (title: string, value: number, key: keyof LineInput) => (
    <label className="flex min-w-0 flex-col">
      <span className={label}>{title}</span>
      <FormattedNumberInput value={value} onChange={(v) => onChange({ [key]: v } as Partial<LineInput>)} className={fieldClassName} />
    </label>
  );
  return (
    <div className={cn("invoice-fbr-groups min-w-0", className)}>
      {sandboxScenarioActive ? (
        <p className="invoice-fbr-note text-destructive [overflow-wrap:anywhere]">
          Sandbox: sale type and tax follow the scenario. HS code on the line is editable; fiscal JSON uses your value (PRAL may return 0052 if HS does not match sale type).
        </p>
      ) : null}
      <section className="invoice-fbr-group">
        <h4 className="invoice-fbr-group__title">Sale type and rate</h4>
        <div className="invoice-fbr-group__grid invoice-fbr-group__grid--2">
          <label className="flex min-w-0 flex-col">
            <span className={label}>Sale type</span>
            <ErpDropdown
              value={saleTypeValue}
              aria-label="Sale type"
              size="sm"
              matchTriggerWidth
              truncateLabel
              className={fieldClassName}
              minMenuWidth={280}
              options={saleTypes.map((st) => ({ value: st, label: st }))}
              onChange={(saleType) =>
                onChange(buildSaleTypeChangePatch(saleType, fbrData.saleTypeRates, line))
              }
            />
          </label>
          <label className="flex min-w-0 flex-col">
            <span className={label}>FBR rate</span>
            <ErpDropdown
              value={line.rateId || ""}
              aria-label="FBR rate"
              size="sm"
              matchTriggerWidth
              truncateLabel
              className={fieldClassName}
              placeholder="Select rate"
              options={[
                { value: "", label: "Select rate" },
                ...rates.map((r) => ({ value: r.rateId, label: r.rateDesc })),
              ]}
              onChange={(rateId) => {
                if (!rateId) {
                  onChange({ rateId: "", rateDesc: "" });
                  return;
                }
                onChange(buildRateIdChangePatch(rateId, rates, line));
              }}
            />
          </label>
          {showSro ? (
            <>
              <label className="flex min-w-0 flex-col">
                <span className={label}>SRO schedule</span>
                <ErpDropdown
                  value={line.sroScheduleNo || ""}
                  aria-label="SRO schedule"
                  size="sm"
                  matchTriggerWidth
                  className={fieldClassName}
                  placeholder="Select"
                  minMenuWidth={160}
                  options={[
                    { value: "", label: "Select" },
                    ...fbrData.sroSchedules.map((s) => ({ value: s.scheduleNo, label: s.scheduleNo })),
                  ]}
                  onChange={(sroScheduleNo) => onChange({ sroScheduleNo })}
                />
              </label>
              <label className="flex min-w-0 flex-col">
                <span className={label}>SRO item</span>
                <ErpDropdown
                  value={line.sroItemSerialNo || ""}
                  aria-label="SRO item"
                  size="sm"
                  matchTriggerWidth
                  truncateLabel
                  className={fieldClassName}
                  placeholder="Select"
                  minMenuWidth={220}
                  options={[
                    { value: "", label: "Select" },
                    ...fbrData.sroItems.map((s) => ({
                      value: s.itemSerialNo,
                      label: `${s.itemSerialNo}${s.description ? ` — ${s.description}` : ""}`,
                    })),
                  ]}
                  onChange={(sroItemSerialNo) => onChange({ sroItemSerialNo })}
                />
              </label>
            </>
          ) : null}
        </div>
      </section>
      <section className="invoice-fbr-group">
        <h4 className="invoice-fbr-group__title">Additional taxes</h4>
        <div className="invoice-fbr-group__grid invoice-fbr-group__grid--4">
          {num("Further tax", line.furtherTax || 0, "furtherTax")}
          {num("Extra tax", line.extraTax || 0, "extraTax")}
          {num("FED payable", line.fedPayable || 0, "fedPayable")}
          {num("ST withheld", line.salesTaxWithheldAtSource || 0, "salesTaxWithheldAtSource")}
        </div>
      </section>
      <section className="invoice-fbr-group">
        <h4 className="invoice-fbr-group__title">Price adjustments</h4>
        <div className="invoice-fbr-group__grid invoice-fbr-group__grid--2">
          {num("Fixed/notified price", line.fixedNotifiedValueOrRetailPrice ?? 0, "fixedNotifiedValueOrRetailPrice")}
          {num("Line discount", line.discount || 0, "discount")}
        </div>
      </section>
    </div>
  );
}
