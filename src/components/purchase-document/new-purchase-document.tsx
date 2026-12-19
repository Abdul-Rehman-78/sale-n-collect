"use client";

import { useEffect, useRef, useState } from "react";
import { loadDocumentEditorLookups } from "@/actions/document-editor-open";
import { SaleInvoiceNewEnter } from "@/components/sale-invoice-new-enter";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import type { DocumentCaps } from "@/lib/permissions/document-caps";
import type { PartyRecord } from "@/actions/parties";
import { PurchaseDocumentWorkspace } from "./purchase-document-workspace";

type LookupPayload = Awaited<ReturnType<typeof loadDocumentEditorLookups>>;

const EMPTY_ITEMS: CatalogItemRecord[] = [];
const EMPTY_PARTIES: PartyRecord[] = [];
const EMPTY_LOCATIONS: LookupPayload["locations"] = [];

export function NewPurchaseDocument({
  type,
  defaultDate,
  documentCaps,
  showGrandTotalInWords,
}: {
  type: string;
  defaultDate: string;
  documentCaps: DocumentCaps;
  showGrandTotalInWords: boolean;
}) {
  const [data, setData] = useState<LookupPayload | null>(null);
  // One request even when React re-runs the effect (StrictMode) before the first reply arrives.
  const inFlight = useRef<Promise<LookupPayload> | null>(null);

  useEffect(() => {
    let cancelled = false;
    // The vendor picker searches the server, so the full vendor list is not loaded.
    inFlight.current ??= loadDocumentEditorLookups({ skipParties: true });
    inFlight.current
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch(() => {
        if (!cancelled) setData({ items: EMPTY_ITEMS, parties: EMPTY_PARTIES, locations: EMPTY_LOCATIONS });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SaleInvoiceNewEnter enabled>
      <PurchaseDocumentWorkspace
        type={type}
        defaultDate={defaultDate}
        items={data?.items ?? EMPTY_ITEMS}
        parties={data?.parties ?? EMPTY_PARTIES}
        locations={data?.locations ?? EMPTY_LOCATIONS}
        documentCaps={documentCaps}
        showGrandTotalInWords={showGrandTotalInWords}
        lookupsReady={data !== null}
      />
    </SaleInvoiceNewEnter>
  );
}
