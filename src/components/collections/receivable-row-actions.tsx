"use client";

import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import type { ReactNode } from "react";
import { Check, ChevronDown, MoreHorizontal } from "lucide-react";
import type { ReceivableListRow } from "@/actions/collections";
import type { SendChannelMode } from "@/components/document-send/send-channel";
import { isAwaitingPayment } from "@/lib/collections/status";
import { Button } from "@/components/ui/button";
import { InvoiceLoadingMark } from "@/components/loading/invoice-loading-mark";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** Forest CTA styling (collections overview, purchase import Extract). */
export const ERP_FOREST_ACTION_BTN = cn(
  "border-transparent bg-[var(--color-chart-sales)] text-[var(--color-on-forest)] shadow-none",
  "hover:bg-[color-mix(in_oklab,var(--color-chart-sales)_88%,black)]",
  "data-popup-open:bg-[color-mix(in_oklab,var(--color-chart-sales)_88%,black)]",
);

/** Pending Cash List uses the ERP lime primary in dark mode. */
export const RECEIVABLE_WORKSPACE_ACTION_BTN = cn(
  ERP_FOREST_ACTION_BTN,
  "dark:bg-[var(--color-lime)] dark:text-[var(--color-on-forest)] dark:hover:bg-[var(--color-lime-strong)]",
);

/** Forest-accent trigger for collections invoice-type dropdowns. */
export const ERP_FOREST_DROPDOWN = cn(
  "border-[var(--color-chart-sales)] bg-[color-mix(in_oklab,var(--color-chart-sales)_10%,var(--color-field))]",
  "hover:bg-[color-mix(in_oklab,var(--color-chart-sales)_16%,transparent)]",
  "data-popup-open:bg-[color-mix(in_oklab,var(--color-chart-sales)_16%,transparent)]",
);

const MENU_ITEM_CLASS = "cursor-pointer px-3 py-2 hover:font-bold focus:font-bold";

export type ReceivableRowActionHandlers = {
  onView: (row: ReceivableListRow) => void;
  onGenerate: (id: string) => void;
  /** Opens the shared send dialog; the invoice is generated inside it when the bill has none yet. */
  onSend: (row: ReceivableListRow, channel?: SendChannelMode) => void;
  onRecordPayment: (row: ReceivableListRow) => void;
  /** Opens Add to recurring for one client. */
  onRecurring?: (row: ReceivableListRow) => void;
  onEdit: (row: ReceivableListRow) => void;
  onDisputed: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleSelect: (id: string) => void;
  /** Set many rows at once (drag-select). Optional: falls back to onToggleSelect per row. */
  onSetSelections?: (updates: [id: string, selected: boolean][]) => void;
};

export type ReceivableBulkActions = {
  selectedCount: number;
  onBulkGenerate: () => void;
  onBulkMarkPaid: () => void;
  /** Opens Add to recurring for the selected clients. */
  onBulkRecurring?: () => void;
  onClearSelection: () => void;
};

export type ReceivableRowActionCaps = {
  canGenerate: boolean;
  canSend: boolean;
  canRemind: boolean;
  canConfirmPayment: boolean;
  /** Recurring plan creation: needs receivable management and Recurring Invoicing manage. */
  canRecurring?: boolean;
  canManage: boolean;
  canWriteoff: boolean;
  canDelete: boolean;
  role: string;
};

/** A receivable with a live collection invoice is never offered Generate again. */
function hasActiveInvoice(row: ReceivableListRow) {
  return row.invoices.some((invoice) => invoice.status !== "void");
}

function primaryAction(
  row: ReceivableListRow,
  caps: ReceivableRowActionCaps,
  handlers: ReceivableRowActionHandlers,
): { label: string; onClick: () => void } {
  // One primary action: Send. A bill with no invoice yet is generated inside the dialog, which explains it when
  // the user lacks generate rights, so the button does not depend on the list's invoice summary.
  const sendable = caps.canSend && row.outstanding > 0;
  if (row.status === "pending" && sendable) {
    return { label: "Send", onClick: () => handlers.onSend(row) };
  }
  if (row.status === "pending" && caps.canGenerate && !hasActiveInvoice(row)) {
    return { label: "Generate", onClick: () => handlers.onGenerate(row.id) };
  }
  if (row.status === "invoiced" && sendable) {
    return { label: "Send", onClick: () => handlers.onSend(row) };
  }
  if (
    isAwaitingPayment(row) &&
    row.status !== "invoiced" &&
    caps.canConfirmPayment &&
    row.outstanding > 0
  ) {
    return { label: "Mark paid", onClick: () => handlers.onRecordPayment(row) };
  }
  if ((row.status === "sent" || row.status === "in_process") && sendable) {
    return { label: "Send", onClick: () => handlers.onSend(row) };
  }
  // Any other open status (overdue, promised…) still has money outstanding, so Send stays the primary action.
  if (sendable && !["paid", "written_off", "disputed"].includes(row.status)) {
    return { label: "Send", onClick: () => handlers.onSend(row) };
  }
  return { label: "View", onClick: () => handlers.onView(row) };
}

type ReceivableRowActionsProps = {
  row: ReceivableListRow;
  selected: boolean;
  caps: ReceivableRowActionCaps;
  handlers: ReceivableRowActionHandlers;
  bulk: ReceivableBulkActions;
  /** Desktop table vs mobile card layout */
  layout?: "table" | "mobile";
  variant?: "default" | "workspace";
  disabled?: boolean;
  /** The row whose Email action is being prepared. Its button shows the ERP loader mark. */
  sendingRowId?: string | null;
};

export function ReceivableRowActions({
  row,
  selected,
  caps,
  handlers,
  bulk,
  layout = "table",
  variant = "default",
  disabled = false,
  sendingRowId = null,
}: ReceivableRowActionsProps) {
  const primary = primaryAction(row, caps, handlers);
  const preparing = primary.label === "Send" && sendingRowId === row.id;
  const mobile = layout === "mobile";
  const workspace = variant === "workspace";

  const menuItems: ReactNode[] = [];

  if (!workspace && bulk.selectedCount > 0) {
    const n = bulk.selectedCount;
    if (caps.canGenerate) {
      menuItems.push(
        <DropdownMenuItem
          disabled={disabled}
          key="bulk-generate"
          className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
          onClick={bulk.onBulkGenerate}
        >
          Generate invoices ({n})
        </DropdownMenuItem>,
      );
    }
    if (caps.canConfirmPayment) {
      menuItems.push(
        <DropdownMenuItem
          disabled={disabled}
          key="bulk-pay"
          className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
          onClick={bulk.onBulkMarkPaid}
        >
          Mark paid ({n})
        </DropdownMenuItem>,
      );
    }
    if (caps.canRecurring && bulk.onBulkRecurring) {
      menuItems.push(
        <DropdownMenuItem
          disabled={disabled}
          key="bulk-recurring"
          className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
          onClick={bulk.onBulkRecurring}
        >
          Add to recurring ({n})
        </DropdownMenuItem>,
      );
    }
    menuItems.push(
      <DropdownMenuItem
          disabled={disabled}
        key="bulk-clear"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={bulk.onClearSelection}
      >
        Clear selection
      </DropdownMenuItem>,
    );
    if (menuItems.length > 0) {
      menuItems.push(<DropdownMenuSeparator key="sep-bulk" />);
    }
  }

  if (primary.label !== "View") {
    menuItems.push(
      <DropdownMenuItem disabled={disabled} key="view" className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")} onClick={() => handlers.onView(row)}>
        View details
      </DropdownMenuItem>,
    );
  }
  if (caps.canGenerate && !hasActiveInvoice(row)) {
    menuItems.push(
      <DropdownMenuItem
          disabled={disabled}
        key="generate"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={() => handlers.onGenerate(row.id)}
      >
        Generate invoice only
      </DropdownMenuItem>,
    );
  }
  if (caps.canRecurring && handlers.onRecurring) {
    menuItems.push(
      <DropdownMenuItem
        disabled={disabled}
        key="recurring"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={() => handlers.onRecurring?.(row)}
      >
        Add to recurring
      </DropdownMenuItem>,
    );
  }
  if (caps.canSend && row.outstanding > 0) {
    menuItems.push(
      <DropdownMenuItem
        disabled={disabled}
        key="send-email"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={() => handlers.onSend(row, "email")}
      >
        Send by email
      </DropdownMenuItem>,
      WHATSAPP_CHANNEL_ENABLED && <DropdownMenuItem
        disabled={disabled}
        key="send-whatsapp"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={() => handlers.onSend(row, "whatsapp")}
      >
        Send by WhatsApp
      </DropdownMenuItem>,
    );
  }
  if (caps.canConfirmPayment && primary.label !== "Mark paid" && row.outstanding > 0) {
    menuItems.push(
      <DropdownMenuItem
          disabled={disabled}
        key="pay"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={() => handlers.onRecordPayment(row)}
      >
        Mark paid
      </DropdownMenuItem>,
    );
  }
  if (caps.canManage) {
    menuItems.push(
      <DropdownMenuItem disabled={disabled} key="edit" className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")} onClick={() => handlers.onEdit(row)}>
        Edit
      </DropdownMenuItem>,
    );
  }
  if (caps.canWriteoff && caps.role !== "staff") {
    menuItems.push(
      <DropdownMenuItem
          disabled={disabled}
        key="disputed"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={() => handlers.onDisputed(row.id)}
      >
        Mark disputed
      </DropdownMenuItem>,
    );
  }
  if (caps.canDelete) {
    menuItems.push(
      <DropdownMenuItem
          disabled={disabled}
        key="delete"
        variant="destructive"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={() => handlers.onDelete(row.id)}
      >
        Delete
      </DropdownMenuItem>,
    );
  }

  const hasBulk = menuItems.length > 0;
  if (!workspace) {
    if (hasBulk) menuItems.push(<DropdownMenuSeparator key="sep-select" />);
    menuItems.push(
      <DropdownMenuItem
          disabled={disabled}
        key="select"
        className={cn(MENU_ITEM_CLASS, mobile && "min-h-11")}
        onClick={() => handlers.onToggleSelect(row.id)}
      >
        <span className="flex w-full items-center justify-between gap-2">
          {selected ? "Remove from selection" : "Select for bulk"}
          {selected ? <Check className="size-4 text-[var(--color-forest)]" aria-hidden /> : null}
        </span>
      </DropdownMenuItem>,
    );
  }

  return (
    <div
      className={cn(
        "inline-flex items-stretch",
        workspace && "gap-1.5",
        mobile ? "w-full max-md:min-h-11" : "justify-end",
      )}
    >
      <Button
        variant={workspace ? "outline" : "default"}
        size={mobile ? "default" : "sm"}
        className={cn(
          workspace ? "rounded-full shadow-none text-foreground" : [ERP_FOREST_ACTION_BTN, "rounded-r-none border-r border-r-white/25"],
          mobile ? "min-h-11 flex-1" : "min-h-9 min-w-[5.5rem]",
        )}
        render={<button type="button" />}
        onClick={primary.onClick}
        disabled={disabled || preparing}
        aria-busy={preparing || undefined}
      >
        {primary.label === "Send" ? (
          // Both labels share one grid cell, so the button keeps the width of "Preparing…" and the table does not shift.
          <span className="inline-grid">
            <span aria-hidden="true" className="invisible col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5">
              <InvoiceLoadingMark className="size-4 shrink-0" />
              Preparing…
            </span>
            <span className="col-start-1 row-start-1 inline-flex items-center justify-center gap-1.5">
              {preparing ? (
                <>
                  <InvoiceLoadingMark className="size-4 shrink-0" />
                  Preparing…
                </>
              ) : (
                "Send"
              )}
            </span>
          </span>
        ) : workspace && primary.label === "Mark paid" ? "Record payment" : primary.label}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="group/row-actions"
          render={
            <Button
              disabled={disabled}
              variant={workspace ? "ghost" : "default"}
              size={mobile ? "default" : "sm"}
              className={cn(
                workspace ? "rounded-full px-2" : [ERP_FOREST_ACTION_BTN, "rounded-l-none px-2"],
                mobile ? "min-h-11 min-w-11 shrink-0" : "min-h-9 min-w-9",
              )}
              render={<button type="button" />}
              aria-label={`More actions for ${row.referenceNo}`}
            />
          }
        >
          {workspace ? <MoreHorizontal className="size-4" aria-hidden /> : <ChevronDown
            className="size-4 transition-transform duration-200 group-data-popup-open/row-actions:rotate-180"
            aria-hidden
          />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[12.5rem]">
          {menuItems}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
