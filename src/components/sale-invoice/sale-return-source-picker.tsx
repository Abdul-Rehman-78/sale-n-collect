"use client";

import { useEffect, useState } from "react";
import { listReturnableSaleInvoices, type ReturnableSaleInvoice } from "@/actions/sale-return-sources";
import { useI18n } from "@/components/language-provider";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldLabel } from "@/components/ui/field";
import { pkr } from "@/lib/format";

/**
 * Picks the posted sale invoice a return reverses. Choosing one links the return to it and fills the
 * original FBR invoice number, so the return's FBR debit note cites the right invoice.
 */
export function SaleReturnSourcePicker({
  partyId,
  sourceId,
  onChange,
}: {
  partyId: string;
  sourceId: string;
  onChange: (patch: { sourceId: string; invoiceRefNo: string }) => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<ReturnableSaleInvoice[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    listReturnableSaleInvoices(partyId)
      .then((result) => {
        if (!cancelled) setRows(result);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [partyId]);

  const selected = rows?.find((row) => row.id === sourceId);

  return (
    <Field className="invoice-reference-field">
      <FieldLabel>{t("docWorkspace.originalInvoice")}</FieldLabel>
      <ErpDropdown
        value={sourceId}
        aria-label={t("docWorkspace.originalInvoice")}
        className="invoice-control"
        loading={rows === null}
        truncateLabel
        placeholder={t("docWorkspace.pickOriginalInvoice")}
        options={(rows ?? []).map((row) => ({
          value: row.id,
          label: `${row.number} · ${row.date} · ${pkr(row.grandTotal)}`,
        }))}
        onChange={(id) => {
          const row = rows?.find((candidate) => candidate.id === id);
          onChange({ sourceId: id, invoiceRefNo: row?.fbrInvoiceNumber || "" });
        }}
      />
      {selected && !selected.fbrInvoiceNumber ? (
        <p className="text-xs text-muted-foreground">{t("docWorkspace.originalNoFbr")}</p>
      ) : null}
    </Field>
  );
}
