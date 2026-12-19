import { billingPhone } from "@/lib/collections/whatsapp-billing/phone";

const OPEN_BALANCE = 0.005;

/** Outstanding on receivables that belong to Recurring Invoicing plans. */
export function recurringBillingOutstanding(
  rows: readonly { source?: string | null; recurringPlanId?: string | null; outstanding: number }[],
): number {
  return rows.reduce((sum, row) => sum + (row.source === "recurring" || row.recurringPlanId ? row.outstanding : 0), 0);
}

/** A reminder needs permission, an open balance, a valid mobile, and a final collection invoice. */
export function canRemindOnWhatsApp(
  row: {
    outstanding: number;
    contactPhone: string;
    invoiceCount: number;
    doNotMessage?: boolean;
  },
  allowed: boolean,
): boolean {
  if (!allowed || row.doNotMessage) return false;
  if (row.outstanding <= OPEN_BALANCE || row.invoiceCount < 1) return false;
  return billingPhone(row.contactPhone).ok;
}

export function whatsAppRemindHref(receivableId: string, cadence?: "once" | "monthly" | null): string {
  const params = new URLSearchParams();
  void cadence; // Monthly billing lives in Recurring Invoicing; every reminder opens To remind.
  params.set("remind", receivableId);
  return `/collections/whatsapp?${params.toString()}`;
}
