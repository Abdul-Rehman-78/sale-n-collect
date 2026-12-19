"use client";

import { ChevronDown } from "lucide-react";
import { PartySelectField } from "@/components/party-select-field";
import { DatePickerField } from "@/components/date-picker-field";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldLabel } from "@/components/ui/field";
import type { Party, PurchaseImportReviewedData } from "@/types/database";
import type { PartyRecord } from "@/actions/parties";
import type { PurchaseImportReviewContext } from "./types";

export function ImportDocumentDetails({ context, data, vendors, disabled, onChange, onVendorCreated }: {
  context: PurchaseImportReviewContext; data: PurchaseImportReviewedData; vendors: Party[]; disabled: boolean;
  onChange: (patch: Partial<PurchaseImportReviewedData>) => void; onVendorCreated: (party: PartyRecord) => void;
}) {
  const source = context.import.extractedData;
  const sale = context.module === "sale";
  const partyLabel = sale ? "Customer" : "Vendor";
  return <section className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5" aria-labelledby="details-heading">
    <div className="mb-5 flex items-center justify-between gap-2"><h2 id="details-heading" className="text-base font-medium">{partyLabel} and document details</h2>{source?.documentNumber ? <span className="text-xs text-muted-foreground">PDF no. {source.documentNumber}</span> : null}</div>
    <fieldset disabled={disabled} className="min-w-0 space-y-5">
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div id="import-vendor" className="min-w-0 scroll-mt-4"><PartySelectField kind={sale ? "customer" : "vendor"} label={partyLabel} value={data.partyId || ""} parties={vendors} documentContext={{ type: sale ? context.import.documentType : "import_purchase", id: context.import.id }} disabled={disabled} dropdownClassName="min-h-10 rounded-xl bg-card hover:bg-card data-popup-open:bg-card" onChange={(partyId) => onChange({ partyId })} onPartyCreated={onVendorCreated} />
          {!data.partyId && !disabled && context.vendorSuggestions.length ? <div className="mt-2 space-y-1">{context.vendorSuggestions.map((match) => <button key={match.id} type="button" className="min-h-10 w-full rounded-xl bg-[var(--color-violet-soft)]/30 px-3 py-2 text-left text-xs hover:font-semibold" onClick={() => onChange({ partyId: match.id })}>Use {match.name}<span className="mt-0.5 block text-muted-foreground">{match.reason}</span></button>)}</div> : null}
        </div>
        <Field><FieldLabel htmlFor="import-review-date">Document date</FieldLabel><DatePickerField id="import-review-date" value={data.date} onChange={(date) => onChange({ date })} disabled={disabled} className="h-10 rounded-xl" /></Field>
      </div>
      {source?.vendorName || source?.vendorNtn || source?.vendorAddress ? <div className="rounded-xl bg-[var(--color-field)] px-3.5 py-3 text-xs"><p className="mb-1 text-muted-foreground">{partyLabel} on PDF</p><p className="font-medium">{source.vendorName || "Name not extracted"}</p><p className="mt-1 text-muted-foreground">{[source.vendorNtn && `NTN ${source.vendorNtn}`, source.vendorStrn && `STRN ${source.vendorStrn}`].filter(Boolean).join(" · ")}</p>{source.vendorAddress ? <p className="mt-1 text-muted-foreground">{source.vendorAddress}</p> : null}</div> : null}
      {context.locations.length ? <Field><FieldLabel htmlFor="import-location">Location</FieldLabel><ErpDropdown id="import-location" value={data.locationId || ""} options={[{ value: "", label: "Select location" }, ...context.locations.map((location) => ({ value: location.id, label: location.name }))]} aria-label="Location" disabled={disabled} className="min-h-10 rounded-xl bg-card hover:bg-card data-popup-open:bg-card" onChange={(locationId) => onChange({ locationId: locationId || null })} /></Field> : null}
      <details className="group border-t border-[var(--color-border-subtle)] pt-2"><summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium">References and notes<ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary><div className="grid gap-4 pt-3 sm:grid-cols-2">
        <Field><FieldLabel htmlFor="import-po">PO no.</FieldLabel><Input id="import-po" className="h-10 rounded-xl" value={data.poNo} onChange={(event) => onChange({ poNo: event.target.value })} /></Field>
        <Field><FieldLabel htmlFor="import-challan">Delivery challan</FieldLabel><Input id="import-challan" className="h-10 rounded-xl" value={data.deliveryChallanNo} onChange={(event) => onChange({ deliveryChallanNo: event.target.value })} /></Field>
        <Field className="sm:col-span-2"><FieldLabel htmlFor="import-notes">Notes</FieldLabel><Textarea id="import-notes" className="rounded-xl" rows={2} value={data.notes} onChange={(event) => onChange({ notes: event.target.value })} /></Field>
      </div></details>
    </fieldset>
  </section>;
}
