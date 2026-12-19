"use client";

import { PartyAvatar } from "@/components/collections/party-avatar";
import { useMemo, useState } from "react";
import { AppLink as Link } from "@/components/loading/app-link";
import { Button } from "@/components/ui/button";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { Plus } from "lucide-react";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList, PlatformTableEmptyRow } from "@/components/platform/platform-table";
import {
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  CollectionsStatusPill,
  CollectionsTableBodyShell,
  CollectionsTablePagination,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { documentHref, documentPrintHref } from "@/lib/document-routes";
import { formatDocumentListDate, formatDocumentListTotal } from "@/lib/document-list-display";
import { cn } from "@/lib/utils";
import type { DocumentListRow } from "@/actions/documents";
import type { DocumentCaps } from "@/lib/permissions/document-caps";

/** Ink "New" action, same look as the other document list New buttons. */
const NEW_QUOTATION_CTA_CLASS =
  "inline-flex min-h-11 items-center justify-between gap-3 rounded-[var(--radius-card)] bg-[var(--color-ink-solid)] px-5 text-sm font-semibold text-[var(--color-on-ink)] transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-lime)] focus-visible:ring-offset-2";

function QuotationStatus({ status }: { status: string }) {
  const tone = status === "posted" ? "success" : status === "cancelled" ? "muted" : "warning";
  const label = status === "cancelled" ? "Cancelled" : status === "posted" ? "Posted" : "Draft";
  return <CollectionsStatusPill label={label} tone={tone} />;
}

export function SalesQuotationList({ rows, canCreate = true }: { rows: DocumentListRow[]; canCreate?: Pick<DocumentCaps, "create">["create"] }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState("25");
  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    return value ? rows.filter((row) => `${row.number} ${row.partyName}`.toLowerCase().includes(value)) : rows;
  }, [query, rows]);
  const pageSizeNumber = Number(pageSize) || 25;
  const maxPage = Math.max(1, Math.ceil(filtered.length / pageSizeNumber));
  const currentPage = Math.min(page, maxPage);
  const pageRows = filtered.slice((currentPage - 1) * pageSizeNumber, currentPage * pageSizeNumber);
  const newHref = "/docs/sale_quotation/new";
  return (
    <div className="erp-english-only-pane erp-main-safe-bottom space-y-4 pb-8" dir="ltr" lang="en">
      <h1 className="sr-only">Quotations</h1>
      {canCreate ? (
        <>
          <AppHeaderSlot>
            <Link href={newHref} className={NEW_QUOTATION_CTA_CLASS}>
              New quotation
              <Plus className="size-5" strokeWidth={2.25} aria-hidden />
            </Link>
          </AppHeaderSlot>
          <div className="flex md:hidden">
            <Link href={newHref} className={cn(NEW_QUOTATION_CTA_CLASS, "w-full")}>
              New quotation
              <Plus className="size-5" strokeWidth={2.25} aria-hidden />
            </Link>
          </div>
        </>
      ) : null}

      <section className="min-w-0">
        <CollectionsTableStickyBar>
          <div className="flex flex-wrap items-center gap-2">
            <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
              <PlatformSearchField
                value={query}
                onChange={(value) => {
                  setQuery(value);
                  setPage(1);
                }}
                placeholder="Search quotations…"
                aria-label="Search quotations or customers"
                inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
              />
            </div>
          </div>
        </CollectionsTableStickyBar>

        {!rows.length ? (
          <CollectionsTableStateBox className="px-5 py-16 text-center">
            <p className="font-medium">No quotations yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Create your first customer quotation.</p>
            {canCreate ? (
              <Button nativeButton={false} render={<Link href={newHref} />} variant="outline" className="mt-4 min-h-11 rounded-[12px]">
                New quotation
              </Button>
            ) : null}
          </CollectionsTableStateBox>
        ) : (
          <>
            <CollectionsTableBodyShell minWidth={720} ariaLabel="Sales quotations">
              <thead className={COLLECTIONS_TABLE_THEAD}>
                <tr>
                  <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "px-4")}>No</th>
                  <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Customer</th>
                  <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Quotation date</th>
                  <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Valid until</th>
                  <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Total</th>
                  <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Status</th>
                  <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.length === 0 ? (
                  <PlatformTableEmptyRow colSpan={7}>No quotations match your search.</PlatformTableEmptyRow>
                ) : (
                  pageRows.map((row) => (
                    <tr key={row.id} className={collectionsTableRowClass(false)}>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap px-4")}>
                        <Link href={documentHref("sale_quotation", row)} className="font-medium hover:underline">
                          {row.number}
                        </Link>
                      </td>
                      <td className={COLLECTIONS_TABLE_CELL}><span className="flex min-w-0 items-center gap-2.5"><PartyAvatar name={row.partyName} phone={row.partyPhone} className="size-8" /><span className="truncate">{row.partyName}</span></span></td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap tabular-nums text-muted-foreground")}>
                        {formatDocumentListDate(row.date)}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap tabular-nums text-muted-foreground")}>
                        {row.dueDate ? formatDocumentListDate(row.dueDate) : "—"}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap text-right font-medium tabular-nums")}>
                        {formatDocumentListTotal(row.grandTotal)}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <QuotationStatus status={row.status} />
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button nativeButton={false} render={<Link href={documentHref("sale_quotation", row)} />} size="sm" variant="outline" className="rounded-[10px]">
                            Open
                          </Button>
                          <Button nativeButton={false} render={<Link href={documentPrintHref("sale_quotation", row)} target="_blank" rel="noopener noreferrer" />} size="sm" variant="ghost" className="rounded-[10px]">
                            Print
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </CollectionsTableBodyShell>

            <PlatformMobileCardList className="rounded-t-none border-t-0">
              {pageRows.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground text-pretty">No quotations match your search.</p>
              ) : (
                pageRows.map((row) => (
                  <article key={row.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={documentHref("sale_quotation", row)} className="font-medium hover:underline">
                          {row.number}
                        </Link>
                        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm"><PartyAvatar name={row.partyName} phone={row.partyPhone} className="size-5" /><span className="truncate">{row.partyName}</span></p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatDocumentListDate(row.date)} · Valid until {row.dueDate ? formatDocumentListDate(row.dueDate) : "—"}
                        </p>
                      </div>
                      <QuotationStatus status={row.status} />
                    </div>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">Total</span>
                      <span className="font-semibold tabular-nums">{formatDocumentListTotal(row.grandTotal)}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button nativeButton={false} render={<Link href={documentHref("sale_quotation", row)} />} size="sm" variant="outline" className="min-h-10 rounded-[12px]">
                        Open
                      </Button>
                      <Button nativeButton={false} render={<Link href={documentPrintHref("sale_quotation", row)} target="_blank" rel="noopener noreferrer" />} size="sm" variant="outline" className="min-h-10 rounded-[12px]">
                        Print
                      </Button>
                    </div>
                  </article>
                ))
              )}
            </PlatformMobileCardList>

            <CollectionsTablePagination
              page={currentPage}
              pageSize={pageSizeNumber}
              total={filtered.length}
              onPage={setPage}
              onPageSize={(value) => {
                setPageSize(value);
                setPage(1);
              }}
            />
          </>
        )}
      </section>
    </div>
  );
}
