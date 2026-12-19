import { collectionFlyerMarkup } from "@/lib/collections/flyer-sheet";
import {
  renderCollectionInvoiceHtmlCore,
  type CollectionInvoicePrintData,
} from "@/lib/collections/invoice-html-core";

export type { CollectionInvoicePrintData };

/** Collection invoice HTML for print, PDF, email and WhatsApp, including the assigned page-2 flyer. */
export function renderCollectionInvoiceHtml(data: CollectionInvoicePrintData): string {
  return renderCollectionInvoiceHtmlCore(data, collectionFlyerMarkup(data.flyer));
}
