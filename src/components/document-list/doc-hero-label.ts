import type { MessageKey } from "@/lib/i18n/message-keys";

/** The hero card names what the page counts, not a generic "Total sales". */
const HERO_LABEL_KEY: Record<string, MessageKey> = {
  sale_invoice: "kpi.heroInvoiced",
  sale_invoice_nontax: "kpi.heroInvoiced",
  sale_order: "kpi.heroOrdered",
  purchase_order: "kpi.heroOrdered",
  delivery_challan: "kpi.heroDelivered",
  sale_return: "kpi.heroReturned",
  purchase_return: "kpi.heroReturned",
  purchase_return_nontax: "kpi.heroReturned",
  purchase_invoice: "kpi.heroBilled",
  purchase_invoice_nontax: "kpi.heroBilled",
  goods_receipt: "kpi.heroReceived",
  import_purchase: "kpi.heroImported",
};

export function docHeroLabelKey(type: string): MessageKey | null {
  return HERO_LABEL_KEY[type] ?? null;
}
