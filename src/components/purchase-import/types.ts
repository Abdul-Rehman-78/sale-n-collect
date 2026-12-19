import type { ImportModule } from "@/lib/purchase-import/constants";
import type { Item, Location, Party, PurchaseDocumentImportSummary, PurchaseImportReviewedData } from "@/types/database";

export type PurchaseImportReviewContext = {
  module: ImportModule;
  partyKind: "customer" | "vendor";
  import: PurchaseDocumentImportSummary;
  vendors: Party[];
  items: Item[];
  locations: Location[];
  reviewed: PurchaseImportReviewedData | null;
  vendorSuggestions: { id: string; name: string; reason: string }[];
  duplicate: { importId: string; documentId: string; documentNumber: string } | null;
  permissions: { canSave: boolean; canConfirm: boolean; canRetry: boolean; readOnly: boolean };
  extractionStale: boolean;
};
