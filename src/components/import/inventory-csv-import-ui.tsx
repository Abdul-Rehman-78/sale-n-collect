"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Download } from "lucide-react";
import { AppLink as Link } from "@/components/loading/app-link";
import { Button } from "@/components/ui/button";
import type { CsvImportWizardStep, ImportReviewRow } from "@/components/import/csv-import-wizard-types";
import { cn } from "@/lib/utils";

const STEP_LABELS = ["Upload", "Preview", "Review", "Confirm", "Results"] as const;

/** Five-segment progress track. Finished steps get a check, the current one is bold. */
export function ImportStepTrack({ step }: { step: CsvImportWizardStep }) {
  return (
    <ol
      className="m-0 grid list-none grid-cols-5 gap-2 p-0 sm:gap-2.5"
      aria-label="Import progress"
    >
      {STEP_LABELS.map((label, index) => {
        const n = (index + 1) as CsvImportWizardStep;
        const done = step > n;
        const current = step === n;
        return (
          <li
            key={label}
            aria-current={current ? "step" : undefined}
            className="flex min-w-0 flex-col gap-2.5"
          >
            <span
              className={cn(
                "h-1.5 rounded-full",
                done || current ? "bg-[var(--color-forest)]" : "bg-[var(--color-border-subtle)]",
              )}
            />
            <span
              className={cn(
                "truncate text-[13px]",
                current
                  ? "font-bold text-[var(--color-ink)]"
                  : done
                    ? "font-medium text-[var(--color-forest)]"
                    : "font-medium text-muted-foreground",
              )}
            >
              {done ? (
                <Check className="mr-1 inline size-3.5 align-[-2px]" strokeWidth={2.5} aria-hidden />
              ) : (
                <span className={cn("mr-1.5 tabular-nums", current && "text-[var(--color-forest)]")}>
                  {String(n).padStart(2, "0")}
                </span>
              )}
              <span className="max-sm:sr-only">{label}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function ImportTag({
  tone,
  children,
}: {
  tone: "required" | "optional" | "auto";
  children: string;
}) {
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide",
        tone === "required" && "bg-[var(--color-lavender-soft)] text-[var(--color-ink)]",
        tone === "optional" && "bg-[var(--color-field)] text-muted-foreground",
        tone === "auto" && "bg-[var(--color-lime)] text-[var(--color-ink)]",
      )}
    >
      {children}
    </span>
  );
}

const DEFAULT_TEMPLATE_NOTES = [
  "No SKU on a row? We generate one for you.",
  "Older full exports with extra columns still import.",
  "Edit everything else later in Maintain, then Items.",
];

/** "Your file should look like this": the expected columns plus a few tips. */
export function ImportTemplatePanel({
  headers,
  rows,
  onDownload,
  title = "Your file should look like this",
  requiredHeaders,
  notes = DEFAULT_TEMPLATE_NOTES,
  emptyCellText = "auto-generated",
  scrollable = false,
  numericHeaders = ["rate", "amount"],
}: {
  headers: string[];
  rows: string[][];
  onDownload: () => void;
  title?: string;
  /** Header labels (case-insensitive) marked as required. Defaults to every column except SKU. */
  requiredHeaders?: string[];
  notes?: string[];
  emptyCellText?: string;
  /** Scrollable multi-column table for wider templates like Collections. */
  scrollable?: boolean;
  numericHeaders?: string[];
}) {
  const requiredSet = useMemo(
    () => (requiredHeaders ? new Set(requiredHeaders.map((item) => item.trim().toLowerCase())) : null),
    [requiredHeaders],
  );
  const tagFor = (header: string): "required" | "optional" => {
    const lower = header.trim().toLowerCase();
    if (requiredSet) return requiredSet.has(lower) ? "required" : "optional";
    return lower === "sku" ? "optional" : "required";
  };
  const isNumericHeader = (header: string) => {
    const lower = header.toLowerCase();
    return numericHeaders.some((token) => lower.includes(token));
  };

  return (
    <aside className="flex min-w-0 flex-col gap-4 rounded-[22px] bg-[var(--color-field)]/60 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[17px] font-semibold text-[var(--color-ink)]">{title}</h3>
        <Button
          type="button"
          variant="outline"
          className="h-10 gap-2 rounded-[14px] px-3.5 text-sm font-semibold"
          onClick={onDownload}
        >
          <Download className="size-4" aria-hidden />
          Template
        </Button>
      </div>

      {scrollable ? (
        <div
          role="region"
          aria-label="Expected CSV columns"
          tabIndex={0}
          className="erp-table-scroll overflow-x-auto rounded-2xl border border-[var(--color-border-subtle)] bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]/40"
        >
          <table className="w-max min-w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--color-border-subtle)] bg-[var(--color-field)]">
                {headers.map((header) => (
                  <th
                    key={header}
                    scope="col"
                    className="border-r border-[var(--color-border-subtle)] px-3.5 py-3 text-left align-top font-semibold text-[var(--color-ink)] last:border-r-0"
                  >
                    <div className="flex flex-col items-start gap-1">
                      <span className="whitespace-nowrap">{header}</span>
                      <ImportTag tone={tagFor(header)}>{tagFor(header)}</ImportTag>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-[var(--color-border-subtle)] last:border-b-0">
                  {headers.map((header, col) => {
                    const value = row[col] ?? "";
                    const numeric = isNumericHeader(header);
                    const display = value || emptyCellText;
                    return (
                      <td
                        key={`${header}-${col}`}
                        className={cn(
                          "whitespace-nowrap border-r border-[var(--color-border-subtle)] px-3.5 py-2.5 last:border-r-0",
                          numeric && "text-right tabular-nums",
                          !value && "italic text-muted-foreground",
                        )}
                      >
                        {display}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--color-border-subtle)] bg-card">
          <div className="flex border-b border-[var(--color-border-subtle)] bg-[var(--color-field)]">
            {headers.map((header) => {
              const lower = header.toLowerCase();
              const colFlex = lower.includes("detail") || lower.includes("name")
                ? "flex-[1.6]"
                : lower === "sku"
                  ? "flex-[1.15]"
                  : "flex-[0.85]";
              return (
                <div
                  key={header}
                  className={cn(
                    "flex min-w-0 flex-col items-start gap-1 border-r border-[var(--color-border-subtle)] px-3 py-3 last:border-r-0 sm:px-3.5",
                    colFlex,
                  )}
                >
                  <strong className="w-full truncate text-[13px] font-semibold text-[var(--color-ink)]" title={header}>
                    {header}
                  </strong>
                  <ImportTag tone={tagFor(header)}>{tagFor(header)}</ImportTag>
                </div>
              );
            })}
          </div>
          {rows.map((row, rowIndex) => (
            <div
              key={rowIndex}
              className="flex border-b border-[var(--color-border-subtle)] last:border-b-0"
            >
              {headers.map((header, col) => {
                const value = row[col] ?? "";
                const numeric = isNumericHeader(header);
                const lower = header.toLowerCase();
                const colFlex = lower.includes("detail") || lower.includes("name")
                  ? "flex-[1.6]"
                  : lower === "sku"
                    ? "flex-[1.15]"
                    : "flex-[0.85]";
                const display = value || emptyCellText;
                return (
                  <div
                    key={`${header}-${col}`}
                    className={cn(
                      "flex min-w-0 items-center border-r border-[var(--color-border-subtle)] px-3 py-2.5 text-[13px] last:border-r-0 sm:px-3.5",
                      colFlex,
                      numeric && "justify-end tabular-nums",
                      !value && "italic text-muted-foreground",
                    )}
                  >
                    <span className="truncate" title={display}>
                      {display}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {notes.map((note) => (
          <li key={note} className="flex gap-2.5 text-sm leading-snug text-[var(--color-ink)]/80">
            <Check
              className="mt-0.5 size-[18px] shrink-0 text-[var(--color-forest)]"
              strokeWidth={2.4}
              aria-hidden
            />
            <span>{note}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function StatTile({
  label,
  value,
  caption,
  className,
}: {
  label: string;
  value: number;
  caption: string;
  className: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2.5 rounded-[20px] px-5 py-5", className)}>
      <span className="text-[13px] font-medium">{label}</span>
      <b className="text-[34px] leading-none font-bold tracking-tight tabular-nums">{value}</b>
      <span className="text-[13px] font-medium opacity-80">{caption}</span>
    </div>
  );
}

export type ImportRedesignMode =
  | "clients"
  | "vendors"
  | "items"
  | "inventory"
  | "collections"
  | "recurring_plans"
  | "sale_invoice"
  | "sale_order"
  | "delivery_challan"
  | "sale_quotation"
  | "purchase_invoice"
  | "purchase_order"
  | "goods_receipt";

function isPurchaseDocumentMode(mode: ImportRedesignMode) {
  return mode === "purchase_invoice" || mode === "purchase_order" || mode === "goods_receipt";
}

function isDocumentImportMode(mode: ImportRedesignMode) {
  return (
    mode === "sale_invoice" ||
    mode === "sale_order" ||
    mode === "delivery_challan" ||
    mode === "sale_quotation" ||
    isPurchaseDocumentMode(mode)
  );
}

type ModeCopy = {
  newLabel: string;
  newCaption: string;
  updateCaption: string;
  hasSku: boolean;
  nameColumn: string;
  searchPlaceholder: string;
  defaultCreateReason: string;
  defaultUpdateReason: string;
  confirmTarget: string;
  heroSingular: string;
  heroPlural: string;
  heroLine2: string;
  heroSubtitle: string;
  ctaLabel: string;
  addedCaption: string;
  docSingular?: string;
  docPlural?: string;
};

const MODE_COPY: Record<ImportRedesignMode, ModeCopy> = {
  clients: {
    newLabel: "New clients",
    newCaption: "Added to your directory",
    updateCaption: "Existing clients changed",
    hasSku: false,
    nameColumn: "Client name",
    searchPlaceholder: "Search client name",
    defaultCreateReason: "Will be added to your directory",
    defaultUpdateReason: "Existing client, details updated",
    confirmTarget: "your clients directory",
    heroSingular: "client is",
    heroPlural: "clients are",
    heroLine2: "in your directory",
    heroSubtitle: "They're ready to pick on sale invoices and quotations right now.",
    ctaLabel: "View in Clients",
    addedCaption: "Saved to directory",
  },
  vendors: {
    newLabel: "New vendors",
    newCaption: "Added to your directory",
    updateCaption: "Existing vendors changed",
    hasSku: false,
    nameColumn: "Vendor name",
    searchPlaceholder: "Search vendor name",
    defaultCreateReason: "Will be added to your directory",
    defaultUpdateReason: "Existing vendor, details updated",
    confirmTarget: "your vendors directory",
    heroSingular: "vendor is",
    heroPlural: "vendors are",
    heroLine2: "in your directory",
    heroSubtitle: "They're ready to pick on purchase orders and bills right now.",
    ctaLabel: "View in Vendors",
    addedCaption: "Saved to directory",
  },
  items: {
    newLabel: "New items",
    newCaption: "Added to your catalog",
    updateCaption: "Existing items changed",
    hasSku: true,
    nameColumn: "Item details",
    searchPlaceholder: "Search SKU or item",
    defaultCreateReason: "Will be added to your catalog",
    defaultUpdateReason: "Existing item, details updated",
    confirmTarget: "your catalog",
    heroSingular: "item is",
    heroPlural: "items are",
    heroLine2: "in your catalog",
    heroSubtitle: "They're ready to pick on sale invoices and purchase documents right now.",
    ctaLabel: "View in Items",
    addedCaption: "Saved to catalog",
  },
  inventory: {
    newLabel: "New items",
    newCaption: "Added to your inventory",
    updateCaption: "Existing items are skipped",
    hasSku: true,
    nameColumn: "Item details",
    searchPlaceholder: "Search SKU or item",
    defaultCreateReason: "Will be added to your inventory",
    defaultUpdateReason: "Existing item, details updated",
    confirmTarget: "your inventory catalog",
    heroSingular: "item is",
    heroPlural: "items are",
    heroLine2: "in your inventory",
    heroSubtitle: "They're ready to view and edit in Add/Edit Inventory right now.",
    ctaLabel: "View in Inventory",
    addedCaption: "Saved to inventory",
  },
  collections: {
    newLabel: "New records",
    newCaption: "Added to collections",
    updateCaption: "",
    hasSku: false,
    nameColumn: "Party name",
    searchPlaceholder: "Search party or amount",
    defaultCreateReason: "Will be added to collections",
    defaultUpdateReason: "Existing item, details updated",
    confirmTarget: "collections",
    heroSingular: "receivable is",
    heroPlural: "receivables are",
    heroLine2: "in collections",
    heroSubtitle: "They're ready to invoice, track, and follow up on right now.",
    ctaLabel: "View in Receivables",
    addedCaption: "Saved to collections",
  },
  recurring_plans: {
    newLabel: "New plans",
    newCaption: "Added to recurring invoicing",
    updateCaption: "Existing plans modified",
    hasSku: false,
    nameColumn: "Customer",
    searchPlaceholder: "Search customer, service, or amount",
    defaultCreateReason: "New recurring plan",
    defaultUpdateReason: "Existing plan, details updated",
    confirmTarget: "recurring invoicing",
    heroSingular: "recurring plan is",
    heroPlural: "recurring plans are",
    heroLine2: "saved",
    heroSubtitle: "Active plans are scheduled automatically. Updates apply to future invoices only.",
    ctaLabel: "View in Recurring Invoicing",
    addedCaption: "Saved to recurring plans",
  },
  sale_invoice: {
    newLabel: "Line items",
    newCaption: "Across imported rows",
    updateCaption: "",
    hasSku: false,
    nameColumn: "Client / Details",
    searchPlaceholder: "Search client, NTN, or item",
    defaultCreateReason: "Ready to create draft",
    defaultUpdateReason: "Ready to create draft",
    confirmTarget: "Sale Invoices",
    heroSingular: "sale invoice is",
    heroPlural: "sale invoices are",
    heroLine2: "ready as drafts",
    heroSubtitle: "Open any draft to review lines and taxes, or view them in Sale Invoice.",
    ctaLabel: "View in Sale Invoices",
    addedCaption: "Saved as drafts",
    docSingular: "sale invoice",
    docPlural: "sale invoices",
  },
  sale_order: {
    newLabel: "Line items",
    newCaption: "Across imported rows",
    updateCaption: "",
    hasSku: false,
    nameColumn: "Client / Details",
    searchPlaceholder: "Search client, NTN, or item",
    defaultCreateReason: "Ready to create draft",
    defaultUpdateReason: "Ready to create draft",
    confirmTarget: "Sale Orders",
    heroSingular: "sale order is",
    heroPlural: "sale orders are",
    heroLine2: "ready as drafts",
    heroSubtitle: "Open any draft to review lines and taxes, or view them in Sale Order.",
    ctaLabel: "View in Sale Orders",
    addedCaption: "Saved as drafts",
    docSingular: "sale order",
    docPlural: "sale orders",
  },
  delivery_challan: {
    newLabel: "Line items",
    newCaption: "Across imported rows",
    updateCaption: "",
    hasSku: false,
    nameColumn: "Client / Details",
    searchPlaceholder: "Search client, NTN, or item",
    defaultCreateReason: "Ready to create draft",
    defaultUpdateReason: "Ready to create draft",
    confirmTarget: "Delivery Challans",
    heroSingular: "delivery challan is",
    heroPlural: "delivery challans are",
    heroLine2: "ready as drafts",
    heroSubtitle: "Open any draft to review lines and taxes, or view them in Delivery Challan.",
    ctaLabel: "View in Delivery Challans",
    addedCaption: "Saved as drafts",
    docSingular: "delivery challan",
    docPlural: "delivery challans",
  },
  sale_quotation: {
    newLabel: "Line items",
    newCaption: "Across imported rows",
    updateCaption: "",
    hasSku: false,
    nameColumn: "Client / Details",
    searchPlaceholder: "Search client, NTN, or item",
    defaultCreateReason: "Ready to create draft",
    defaultUpdateReason: "Ready to create draft",
    confirmTarget: "Quotations",
    heroSingular: "quotation is",
    heroPlural: "quotations are",
    heroLine2: "ready as drafts",
    heroSubtitle: "Open any draft to review lines and taxes, or view them in Quotation.",
    ctaLabel: "View in Quotations",
    addedCaption: "Saved as drafts",
    docSingular: "quotation",
    docPlural: "quotations",
  },
  purchase_invoice: {
    newLabel: "Line items",
    newCaption: "Across imported rows",
    updateCaption: "",
    hasSku: false,
    nameColumn: "Vendor / Details",
    searchPlaceholder: "Search vendor, NTN, or item",
    defaultCreateReason: "Ready to create draft",
    defaultUpdateReason: "Ready to create draft",
    confirmTarget: "Purchase Invoices",
    heroSingular: "purchase invoice is",
    heroPlural: "purchase invoices are",
    heroLine2: "ready as drafts",
    heroSubtitle: "Open any draft to review lines and taxes, or view them in Purchase Invoice.",
    ctaLabel: "View in Purchase Invoices",
    addedCaption: "Saved as drafts",
    docSingular: "purchase invoice",
    docPlural: "purchase invoices",
  },
  purchase_order: {
    newLabel: "Line items",
    newCaption: "Across imported rows",
    updateCaption: "",
    hasSku: false,
    nameColumn: "Vendor / Details",
    searchPlaceholder: "Search vendor, NTN, or item",
    defaultCreateReason: "Ready to create draft",
    defaultUpdateReason: "Ready to create draft",
    confirmTarget: "Purchase Orders",
    heroSingular: "purchase order is",
    heroPlural: "purchase orders are",
    heroLine2: "ready as drafts",
    heroSubtitle: "Open any draft to review lines and taxes, or view them in Purchase Order.",
    ctaLabel: "View in Purchase Orders",
    addedCaption: "Saved as drafts",
    docSingular: "purchase order",
    docPlural: "purchase orders",
  },
  goods_receipt: {
    newLabel: "Line items",
    newCaption: "Across imported rows",
    updateCaption: "",
    hasSku: false,
    nameColumn: "Vendor / Details",
    searchPlaceholder: "Search vendor, NTN, or item",
    defaultCreateReason: "Ready to create draft",
    defaultUpdateReason: "Ready to create draft",
    confirmTarget: "Goods Receipts",
    heroSingular: "goods receipt is",
    heroPlural: "goods receipts are",
    heroLine2: "ready as drafts",
    heroSubtitle: "Open any draft to review lines and taxes, or view them in Goods Receipt (GRN).",
    ctaLabel: "View in Goods Receipts",
    addedCaption: "Saved as drafts",
    docSingular: "goods receipt",
    docPlural: "goods receipts",
  },
};

export function ImportStatTiles({
  create,
  update,
  skip,
  warnings = 0,
  mode = "items",
  linesCount,
  newClientsCount,
  readyRowsCount,
}: {
  create: number;
  update: number;
  skip: number;
  warnings?: number;
  mode?: ImportRedesignMode;
  linesCount?: number;
  newClientsCount?: number;
  readyRowsCount?: number;
}) {
  const isCollections = mode === "collections";
  const isRecurring = mode === "recurring_plans";
  const isSales = isDocumentImportMode(mode);
  const isPurchase = isPurchaseDocumentMode(mode);
  const copy = MODE_COPY[mode];
  const salesDocWord = create === 1 ? (copy.docSingular ?? "document") : (copy.docPlural ?? "documents");
  const salesRowCount = readyRowsCount ?? create;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatTile
          label="Ready to import"
          value={create + update}
          caption={
            isSales
              ? `Draft ${salesDocWord}`
              : isCollections
                ? `${create} valid ${create === 1 ? "row" : "rows"}`
                : `${create} new, ${update} updates`
          }
          className="bg-[var(--color-lime)] text-[var(--color-ink)]"
        />
        <StatTile
          label={copy.newLabel}
          value={isSales ? (linesCount ?? create) : create}
          caption={
            isSales
              ? `Across ${salesRowCount} ${salesRowCount === 1 ? "row" : "rows"}`
              : copy.newCaption
          }
          className="bg-[var(--color-lavender-soft)] text-[var(--color-ink)]"
        />
        {isSales ? (
          <StatTile
            label={isPurchase ? "New vendors" : "New clients"}
            value={newClientsCount ?? 0}
            caption={(newClientsCount ?? 0) > 0 ? "Added to directory" : "All matched existing"}
            className="border border-[var(--color-border-subtle)] bg-[var(--color-field)]/60 text-[var(--color-ink)]"
          />
        ) : isCollections ? (
          <StatTile
            label="Warnings"
            value={warnings}
            caption={warnings > 0 ? "Check contact info" : "No contact warnings"}
            className="border border-[var(--color-border-subtle)] bg-[var(--color-field)]/60 text-[var(--color-ink)]"
          />
        ) : (
          <StatTile
            label="Updates"
            value={update}
            caption={copy.updateCaption}
            className="border border-[var(--color-border-subtle)] bg-[var(--color-field)]/60 text-[var(--color-ink)]"
          />
        )}
        <StatTile
          label="Needs a fix"
          value={skip}
          caption="Skipped unless corrected"
          className="bg-[var(--color-ink)] text-[var(--color-on-forest)]"
        />
      </div>
      {isRecurring && warnings > 0 ? (
        <p className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
          {`${warnings} ${warnings === 1 ? "row has a warning" : "rows have warnings"} (such as missing customer contact/FBR details or a plan already billed this month). Review before importing.`}
        </p>
      ) : null}
    </div>
  );
}

type FilterKey = "all" | "create" | "update" | "skip";

function StatusPill({ action, createLabel = "New" }: { action: string; createLabel?: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    create: { label: createLabel, cls: "bg-[var(--color-lavender-soft)] text-[var(--color-ink)]" },
    update: { label: "Update", cls: "bg-[var(--color-lime)] text-[var(--color-ink)]" },
    skip: { label: "Fix needed", cls: "bg-destructive/12 text-destructive" },
  };
  const item = map[action] ?? map.skip;
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", item.cls)}>
      {item.label}
    </span>
  );
}

/** Review table with status pills and filter tabs. Read-only: fix the file and upload again. */
export function ImportReviewTable({
  rows,
  localizeReason,
  mode = "items",
}: {
  rows: ImportReviewRow[];
  localizeReason: (reason: string) => string;
  mode?: ImportRedesignMode;
}) {
  const isCollections = mode === "collections";
  const isRecurring = mode === "recurring_plans";
  const isSales = isDocumentImportMode(mode);
  const copy = MODE_COPY[mode];
  const partyRows = useMemo(
    () => rows.filter((row): row is Extract<ImportReviewRow, { kind: "party_item" }> => row.kind === "party_item"),
    [rows],
  );
  const counts = useMemo(
    () => ({
      all: partyRows.length,
      create: partyRows.filter((r) => r.action === "create").length,
      update: partyRows.filter((r) => r.action === "update").length,
      skip: partyRows.filter((r) => r.action === "skip").length,
    }),
    [partyRows],
  );
  const [filter, setFilter] = useState<FilterKey>(counts.skip > 0 ? "skip" : "all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (filter !== "all" && counts[filter] === 0 && counts.all > 0) {
      setFilter("all");
    }
  }, [filter, counts]);

  const visible = partyRows
    .filter((r) => filter === "all" || r.action === filter)
    .filter((r) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.sku ?? "").toLowerCase().includes(q) ||
        (r.subtitle ?? "").toLowerCase().includes(q) ||
        (r.amount ?? "").toLowerCase().includes(q) ||
        (r.reason ?? "").toLowerCase().includes(q) ||
        (r.warning ?? "").toLowerCase().includes(q)
      );
    });

  const tabs: { key: FilterKey; label: string }[] = isCollections || isSales
    ? [
        { key: "all", label: "All" },
        { key: "create", label: isSales ? "Ready" : "New" },
        { key: "skip", label: "Needs a fix" },
      ]
    : [
        { key: "all", label: "All" },
        { key: "create", label: "New" },
        { key: "update", label: "Updates" },
        { key: "skip", label: "Needs a fix" },
      ];

  const defaultReasonFor = (action: string) => {
    if (action === "update") return copy.defaultUpdateReason;
    return copy.defaultCreateReason;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter rows" className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const on = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setFilter(tab.key)}
                className={cn(
                  "inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors",
                  on
                    ? "bg-[var(--color-ink)] text-[var(--color-on-forest)]"
                    : "text-muted-foreground hover:bg-[var(--color-field)]",
                )}
              >
                {tab.label}
                <i
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs not-italic tabular-nums",
                    on ? "bg-card text-[var(--color-ink)]" : "bg-[var(--color-border-subtle)] text-[var(--color-ink)]",
                  )}
                >
                  {counts[tab.key]}
                </i>
              </button>
            );
          })}
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={copy.searchPlaceholder}
          aria-label="Search rows"
          className="h-11 w-full min-w-0 rounded-[14px] border-0 bg-[var(--color-field)] px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]/40 sm:w-64"
        />
      </div>

      <ul className="max-h-[min(52vh,460px)] divide-y divide-[var(--color-border-subtle)] overflow-y-auto rounded-[18px] border border-[var(--color-border-subtle)] md:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visible.length === 0 ? (
          <li className="px-4 py-8 text-center text-sm text-muted-foreground">No rows match.</li>
        ) : (
          visible.map((row) => (
            <li
              key={`m-${row.key}`}
              className={cn("space-y-1.5 p-3.5 text-sm", row.action === "skip" && "bg-destructive/[0.05]")}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium tabular-nums text-muted-foreground">
                  {isCollections || isRecurring || isSales
                    ? `Row ${row.row}${row.amount ? ` · PKR ${row.amount}` : ""}`
                    : copy.hasSku
                      ? `Row ${row.row} · ${row.sku || "auto-generated"}`
                      : `Row ${row.row}`}
                </span>
                <StatusPill action={row.action} createLabel={isSales ? "Ready" : "New"} />
              </div>
              <p className="min-w-0 break-words font-medium text-[var(--color-ink)]">{row.name || "—"}</p>
              {(isRecurring || isSales) && row.subtitle ? (
                <p className="min-w-0 break-words text-xs text-muted-foreground">{row.subtitle}</p>
              ) : null}
              <p
                className={cn(
                  "min-w-0 break-words text-xs",
                  row.action === "skip"
                    ? "font-medium text-destructive"
                    : isCollections && row.reason
                      ? "font-medium text-amber-700 dark:text-amber-300"
                      : "text-muted-foreground",
                )}
              >
                {row.reason ? localizeReason(row.reason) : defaultReasonFor(row.action)}
              </p>
              {row.warning ? (
                <p className="min-w-0 break-words text-xs font-medium text-amber-700 dark:text-amber-300">
                  {row.warning}
                </p>
              ) : null}
            </li>
          ))
        )}
      </ul>

      <div className="erp-table-scroll hidden max-h-[min(52vh,460px)] overflow-auto rounded-[18px] border border-[var(--color-border-subtle)] md:block">
        <div className="min-w-[640px]">
          <div className="sticky top-0 z-10 flex bg-[var(--color-field)] text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <div className="w-14 shrink-0 px-3.5 py-3">Row</div>
            <div className="w-32 shrink-0 px-3.5 py-3">Status</div>
            {isCollections || isRecurring || isSales ? (
              <>
                <div className="min-w-0 flex-[1.3] px-3.5 py-3">{copy.nameColumn}</div>
                <div className="w-36 shrink-0 px-3.5 py-3 text-right">
                  {isRecurring ? "Monthly (PKR)" : isSales ? "Est. total (PKR)" : "Amount (PKR)"}
                </div>
              </>
            ) : (
              <>
                {copy.hasSku ? <div className="w-36 shrink-0 px-3.5 py-3">SKU</div> : null}
                <div className="min-w-0 flex-[1.3] px-3.5 py-3">{copy.nameColumn}</div>
              </>
            )}
            <div className="min-w-0 flex-[1.5] px-3.5 py-3">What happened</div>
          </div>
          {visible.map((row) => (
            <div
              key={row.key}
              className={cn(
                "flex min-h-14 items-center border-t border-[var(--color-border-subtle)] text-sm",
                row.action === "skip" && "bg-destructive/[0.05]",
              )}
            >
              <div className="w-14 shrink-0 px-3.5 py-2.5 tabular-nums text-muted-foreground">{row.row}</div>
              <div className="w-32 shrink-0 px-3.5 py-2.5">
                <StatusPill action={row.action} createLabel={isSales ? "Ready" : "New"} />
              </div>
              {isCollections || isRecurring || isSales ? (
                <>
                  <div className="min-w-0 flex-[1.3] px-3.5 py-2.5" title={row.name || undefined}>
                    <p className="truncate font-medium text-[var(--color-ink)]">{row.name || "—"}</p>
                    {(isRecurring || isSales) && row.subtitle ? (
                      <p className="truncate text-xs text-muted-foreground" title={row.subtitle}>
                        {row.subtitle}
                      </p>
                    ) : null}
                  </div>
                  <div className="w-36 shrink-0 truncate px-3.5 py-2.5 text-right tabular-nums">
                    {row.amount || "—"}
                  </div>
                </>
              ) : (
                <>
                  {copy.hasSku ? (
                    <div className="w-36 shrink-0 truncate px-3.5 py-2.5 tabular-nums">
                      {row.sku ? row.sku : <span className="text-muted-foreground italic">auto-generated</span>}
                    </div>
                  ) : null}
                  <div className="min-w-0 flex-[1.3] truncate px-3.5 py-2.5">{row.name || "—"}</div>
                </>
              )}
              <div
                className={cn(
                  "min-w-0 flex-[1.5] px-3.5 py-2.5",
                  row.action === "skip"
                    ? "font-medium text-destructive"
                    : isCollections && row.reason
                      ? "font-medium text-amber-700 dark:text-amber-300"
                      : "text-muted-foreground",
                )}
              >
                <p>{row.reason ? localizeReason(row.reason) : defaultReasonFor(row.action)}</p>
                {row.warning ? (
                  <p className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                    {row.warning}
                  </p>
                ) : null}
              </div>
            </div>
          ))}
          {visible.length === 0 ? (
            <p className="border-t border-[var(--color-border-subtle)] px-4 py-8 text-center text-sm text-muted-foreground">
              No rows match.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Confirm step: what is about to happen, in the same tile language. */
export function ImportConfirmSummary({
  create,
  update,
  skip,
  warnings = 0,
  mode = "items",
  linesCount,
  newClientsCount,
  readyRowsCount,
}: {
  create: number;
  update: number;
  skip: number;
  warnings?: number;
  mode?: ImportRedesignMode;
  linesCount?: number;
  newClientsCount?: number;
  readyRowsCount?: number;
}) {
  const isCollections = mode === "collections";
  const isRecurring = mode === "recurring_plans";
  const isSales = isDocumentImportMode(mode);
  const isPurchase = isPurchaseDocumentMode(mode);
  const copy = MODE_COPY[mode];
  const skipCopy = skip > 0 ? `${skip} skipped rows stay out.` : "Nothing is skipped.";
  const docWord = create === 1 ? (copy.docSingular ?? "document") : (copy.docPlural ?? "documents");
  const resolvedLines = linesCount ?? create;
  const lineWord = resolvedLines === 1 ? "line item" : "line items";
  const partySingular = isPurchase ? "vendor" : "client";
  const partyPlural = isPurchase ? "vendors" : "clients";
  const clientCopy =
    isSales && (newClientsCount ?? 0) > 0
      ? ` ${newClientsCount} new ${newClientsCount === 1 ? partySingular : partyPlural} will be added to your directory.`
      : "";
  return (
    <div className="space-y-4">
      <ImportStatTiles
        create={create}
        update={update}
        skip={skip}
        warnings={warnings}
        mode={mode}
        linesCount={linesCount}
        newClientsCount={newClientsCount}
        readyRowsCount={readyRowsCount}
      />
      <p className="text-sm leading-relaxed text-muted-foreground">
        {isSales
          ? `${create} draft ${docWord} (${resolvedLines} ${lineWord}) will be created.${clientCopy} ${skipCopy}`
          : isCollections
            ? `${create} ${create === 1 ? "row" : "rows"} will be saved to collections. ${skipCopy}`
            : isRecurring
              ? `${create} new ${create === 1 ? "plan" : "plans"} will be created${update > 0 ? ` and ${update} existing ${update === 1 ? "plan" : "plans"} will be updated` : ""}. ${skipCopy}`
              : `${create + update} rows will be saved to ${copy.confirmTarget}. ${skipCopy}`}
      </p>
    </div>
  );
}

/** Results: forest hero card plus counts and the skipped list. */
export function ImportResultsHero({
  written,
  skipped,
  lines,
  createdLinks,
  maintainHref,
  onDone,
  onViewItems,
  mode = "items",
  inProgress = false,
}: {
  written: number;
  skipped: number;
  lines?: { key: string; text: string }[];
  createdLinks?: { number: string; href: string; subtitle?: string }[];
  maintainHref?: string;
  onDone: () => void;
  onViewItems?: () => void;
  mode?: ImportRedesignMode;
  inProgress?: boolean;
}) {
  const isCollections = mode === "collections";
  const isRecurring = mode === "recurring_plans";
  const isSales = isDocumentImportMode(mode);
  const copy = MODE_COPY[mode];
  const heroTitle = isCollections && inProgress
    ? `${written} ${written === 1 ? "receivable is" : "receivables are"}\nready to use`
    : `${written} ${written === 1 ? copy.heroSingular : copy.heroPlural}\n${copy.heroLine2}`;
  const [heroLine1, heroLine2] = heroTitle.split("\n");
  const heroSubtitle = isCollections && inProgress
    ? "The rest of your file is still importing in the background."
    : copy.heroSubtitle;

  return (
    <div className="flex flex-wrap items-stretch gap-4 lg:gap-6">
      <div className="flex min-w-0 flex-[1.2_1_320px] flex-col justify-between gap-6 rounded-[22px] bg-[var(--color-forest)] p-6 text-[var(--color-on-forest)] sm:p-9">
        <div className="flex size-14 items-center justify-center rounded-[18px] bg-[var(--color-lime)] text-[var(--color-ink)]">
          <Check className="size-7" strokeWidth={2.6} aria-hidden />
        </div>
        <div className="space-y-2">
          <h3 className="text-3xl leading-tight font-bold tracking-tight sm:text-[40px]">
            {heroLine1}
            <br />
            {heroLine2}
          </h3>
          <p className="max-w-md text-[15px] leading-relaxed opacity-85">
            {heroSubtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {maintainHref && onViewItems ? (
            <Button
              type="button"
              onClick={onViewItems}
              className="h-11 gap-2 rounded-[14px] bg-[var(--color-lime)] px-5 font-semibold text-[var(--color-ink)] hover:bg-[var(--color-lime)]/90"
            >
              {copy.ctaLabel}
              <ArrowRight className="size-[18px]" aria-hidden />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={onDone}
            className="h-11 rounded-[14px] border-white/40 bg-transparent px-5 font-semibold text-[var(--color-on-forest)] hover:bg-white/10 hover:text-[var(--color-on-forest)]"
          >
            Import another file
          </Button>
        </div>
      </div>

      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <StatTile
            label={isSales ? "Created" : isRecurring ? "Saved" : "Added"}
            value={written}
            caption={copy.addedCaption}
            className="bg-[var(--color-lavender-soft)] text-[var(--color-ink)]"
          />
          <StatTile
            label="Skipped"
            value={skipped}
            caption="Left out"
            className="bg-[var(--color-ink)] text-[var(--color-on-forest)]"
          />
        </div>
        <div className="flex flex-1 flex-col gap-3 rounded-[20px] bg-[var(--color-field)]/60 p-5">
          <h3 className="text-base font-semibold text-[var(--color-ink)]">
            {createdLinks !== undefined ? "Created drafts & skipped rows" : "Skipped rows"}
          </h3>
          {(createdLinks && createdLinks.length > 0) || (lines && lines.length > 0) ? (
            <ul className="m-0 max-h-[min(40vh,320px)] list-none divide-y divide-[var(--color-border-subtle)] overflow-y-auto rounded-2xl border border-[var(--color-border-subtle)] bg-card p-0 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {createdLinks?.map((draft) => (
                <li key={draft.number} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <Link
                      href={draft.href}
                      className="font-semibold text-[var(--color-forest)] underline-offset-2 hover:underline"
                    >
                      {draft.number}
                    </Link>
                    {draft.subtitle ? (
                      <p className="truncate text-xs text-muted-foreground">{draft.subtitle}</p>
                    ) : null}
                  </div>
                  <Link
                    href={draft.href}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--color-ink)] hover:underline"
                  >
                    Open
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </li>
              ))}
              {lines?.map((line) => (
                <li
                  key={line.key}
                  className={cn(
                    "px-4 py-3 break-words",
                    createdLinks !== undefined ? "bg-destructive/[0.04] text-destructive" : "text-muted-foreground",
                  )}
                >
                  {line.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {createdLinks !== undefined ? "No drafts were created and no rows were skipped." : "No rows were skipped."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
