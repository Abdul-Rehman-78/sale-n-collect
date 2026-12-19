"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Maximize2, Plus } from "lucide-react";
import { Kpi } from "@/components/ui/kpi";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PartyBulkGrid } from "@/components/maintain/party-bulk-grid";
import { PartyListTable } from "@/components/maintain/party-list-table";
import {
  PartyTabs,
  type PartyCollectionsSummary,
  type PartyFilter,
  type PartyTab,
} from "@/components/maintain/party-workspace-shared";
import { partyIssues } from "@/lib/party-readiness";
import type { PartyCsvKind } from "@/lib/party-csv-headers";

type PartyField = { name: string; label: string };

/** Bill clients (Monthly Rental or Backup Generation): the core columns first, then these in this order. */
const BILL_COLUMN_ORDER = [
  "name",
  "ntn",
  "cnic",
  "registrationType",
  "address",
  "contactName",
  "monthlyRent",
  "meterNo",
  "email",
  "ccEmails",
] as const;

/** Labels for bill columns the form itself does not define. */
const BILL_COLUMN_LABELS: Record<string, string> = {
  name: "Name",
  ntn: "NTN",
  cnic: "CNIC",
  registrationType: "Registration",
  address: "Address",
  contactName: "Contact person",
  monthlyRent: "Monthly rent",
  meterNo: "Meter no./phase",
  email: "Email",
  ccEmails: "CC",
};

/** Puts the bill columns in `BILL_COLUMN_ORDER`; every other column keeps its place after them. */
function orderBillClientColumns(list: PartyField[]): PartyField[] {
  const byName = new Map<string, PartyField>();
  for (const field of list) if (!byName.has(field.name)) byName.set(field.name, field);
  const ordered = BILL_COLUMN_ORDER.map(
    (name) => byName.get(name) ?? { name, label: BILL_COLUMN_LABELS[name] ?? name },
  );
  const orderedNames = new Set<string>(BILL_COLUMN_ORDER);
  const rest = [...byName.values()].filter((field) => !orderedNames.has(field.name));
  return [...ordered, ...rest];
}


/**
 * Clients and Vendors page: title, a data-quality strip, and one card that switches between the directory
 * (list with a side panel that edits in place) and Quick add (the spreadsheet-style entry grid).
 */
export function PartyWorkspace({
  kind,
  label,
  fields,
  rows,
  canCreate,
  canEdit,
  canDelete,
  initialActiveId,
  collectionsSummaryByParty,
  canViewCollections = false,
  rentalBillEnabled = false,
  utilityBillEnabled = false,
  csvActions,
  csvActionsMobile,
}: {
  kind: PartyCsvKind;
  label: string;
  fields: PartyField[];
  rows: Record<string, unknown>[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  initialActiveId?: string | null;
  collectionsSummaryByParty?: Record<string, PartyCollectionsSummary>;
  canViewCollections?: boolean;
  rentalBillEnabled?: boolean;
  /** Electricity bill enabled: clients show Meter No. and Meter type. */
  utilityBillEnabled?: boolean;
  /** Import / Export buttons. */
  csvActions: ReactNode;
  /** Second copy for the phone layout, so one element is never rendered in two places. */
  csvActionsMobile: ReactNode;
}) {
  const showRentalColumns = kind === "customer" && rentalBillEnabled;
  const effectiveFields = useMemo(() => {
    let next = fields;
    if (showRentalColumns) {
      const nameIdx = next.findIndex((field) => field.name === "name");
      const rentalFields: PartyField[] = [{ name: "monthlyRent", label: "Monthly rent" }];
      next =
        nameIdx === -1
          ? [...next, ...rentalFields]
          : [...next.slice(0, nameIdx + 1), ...rentalFields, ...next.slice(nameIdx + 1)];
    }
    // Clients show their email, CC and WhatsApp numbers; each cell lists every entry on hover.
    if (kind === "customer") {
      next = [
        ...next,
        { name: "email", label: "Email" },
        { name: "ccEmails", label: "CC" },
        { name: "whatsapp", label: "WhatsApp" },
      ];
    }
    if (showRentalColumns) return orderBillClientColumns(next);
    return next;
  }, [fields, showRentalColumns, kind]);
  const [tab, setTab] = useState<PartyTab>("directory");
  const [filter, setFilter] = useState<PartyFilter>("all");
  const [quickAddCount, setQuickAddCount] = useState(0);
  const [focusOpen, setFocusOpen] = useState(false);
  const readyLabel = "FBR-ready";

  const stats = useMemo(() => {
    const total = rows.length;
    let registered = 0;
    let ready = 0;
    const provinces = new Map<string, number>();
    for (const row of rows) {
      if (String(row.registrationType ?? "Registered") !== "Unregistered")
        registered += 1;
      if (partyIssues(row).length === 0) ready += 1;
      const province = String(row.province ?? "").trim();
      if (province) provinces.set(province, (provinces.get(province) ?? 0) + 1);
    }
    const regPct = total ? Math.round((registered / total) * 100) : 0;
    const readyPct = total ? Math.round((ready / total) * 100) : 0;
    const top = [...provinces.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    const max = top[0]?.[1] ?? 1;
    return {
      total,
      regPct,
      unregPct: total ? 100 - regPct : 0,
      readyPct,
      attention: total - ready,
      provinces: top.map(([name, count]) => ({
        name,
        count,
        pct: Math.round((count / max) * 100),
      })),
    };
  }, [rows]);

  const tabs = (
    <PartyTabs
      tab={tab}
      onTab={setTab}
      directoryCount={rows.length}
      quickAddCount={quickAddCount}
      showQuickAdd={canCreate}
    />
  );

  const renderActions = (csv: ReactNode) => (
    <div className="flex items-center gap-2.5">
      {csv}
      {canCreate ? (
        <Button
          type="button"
          onClick={() => setTab("quickadd")}
          className="h-10 gap-2 rounded-xl px-4 max-md:h-11"
        >
          <Plus className="size-4" aria-hidden />
          Add {label.toLowerCase()}
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-6" style={{ zoom: 0.9 }}>
      {/* Desktop: actions sit in the main app header. Phones keep them inline. */}
      <AppHeaderSlot>
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            onClick={() => setFocusOpen(true)}
            className="h-10 rounded-full bg-[var(--color-forest)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-forest)]/90"
          >
            <Maximize2 className="size-4" aria-hidden />
            Focus view
          </Button>
          {renderActions(csvActions)}
        </div>
      </AppHeaderSlot>
      <div className="flex justify-end md:hidden">{renderActions(csvActionsMobile)}</div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3">
        <Kpi
          tone="hero"
          label={`${label} on file`}
          value={stats.total.toLocaleString("en-PK")}
          caption={`${stats.regPct}% registered · ${stats.unregPct}% not`}
          visual={{ kind: "progress", value: stats.regPct / 100 }}
        />
        <Kpi
          label={readyLabel}
          value={(stats.total - stats.attention).toLocaleString("en-PK")}
          caption="NTN, province, address valid"
          visual={{ kind: "ring", value: stats.readyPct / 100 }}
        />
        <Kpi
          tone="risk"
          litWhen={stats.attention}
          label="Needs attention"
          value={stats.attention.toLocaleString("en-PK")}
          caption={stats.attention === 1 ? "Record is missing details" : "Records are missing details"}
          visual={{ kind: "progress", value: stats.total ? stats.attention / stats.total : 0 }}
          link={stats.attention > 0 ? "Review" : undefined}
          onClick={
            stats.attention > 0
              ? () => {
                  setFilter("fix");
                  setTab("directory");
                }
              : undefined
          }
        />
        <Kpi
          label="By province"
          value={stats.provinces.reduce((sum, province) => sum + province.count, 0).toLocaleString("en-PK")}
          suffix="with a province"
          caption={stats.provinces.length ? stats.provinces.map((province) => `${province.name} ${province.count}`).join(" · ") : "No provinces on file yet"}
          visual={{ kind: "stack", parts: stats.provinces.map((province, i) => ({ label: province.name, value: province.count, color: ["var(--color-violet-deep)", "#d08a2e", "#b9b7ae"][i] })) }}
        />
      </div>

      {/* Both views stay mounted so rows typed in Quick add survive a switch to the directory. */}
      <div className={tab === "directory" ? "block" : "hidden"}>
        <PartyListTable
          fields={effectiveFields}
          rows={rows}
          kind={kind}
          label={label}
          canEdit={canEdit}
          canDelete={canDelete}
          initialActiveId={initialActiveId}
          collectionsSummaryByParty={collectionsSummaryByParty}
          canViewCollections={canViewCollections}
          rentalBillEnabled={showRentalColumns}
          utilityBillEnabled={kind === "customer" && utilityBillEnabled}
          filter={filter}
          onFilterChange={setFilter}
          tabs={tabs}
        />
      </div>
      {canCreate ? (
        <div className={tab === "quickadd" ? "block" : "hidden"}>
          <PartyBulkGrid
            kind={kind}
            label={label}
            tabs={tabs}
            rentalBillEnabled={showRentalColumns}
            onSavableCount={setQuickAddCount}
          />
        </div>
      ) : null}

      {/* Full-page directory, same layout as the bank statement focus review. */}
      <Dialog open={focusOpen} onOpenChange={setFocusOpen}>
        <DialogContent
          showCloseButton
          className="flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 duration-300 will-change-transform sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-[var(--color-border-subtle)] px-4 py-3 pr-14 md:px-8">
            <DialogTitle className="min-w-0 truncate text-base font-semibold text-[var(--color-ink)]">{label} directory</DialogTitle>
            <span className="shrink-0 text-xs text-muted-foreground">{rows.length.toLocaleString("en-PK")} rows</span>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 pb-4 pt-3 md:px-8">
            <PartyListTable
              fields={effectiveFields}
              rows={rows}
              kind={kind}
              label={label}
              canEdit={canEdit}
              canDelete={canDelete}
              initialActiveId={null}
              collectionsSummaryByParty={collectionsSummaryByParty}
              canViewCollections={canViewCollections}
              rentalBillEnabled={showRentalColumns}
              utilityBillEnabled={kind === "customer" && utilityBillEnabled}
              filter={filter}
              onFilterChange={setFilter}
              tabs={null}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
