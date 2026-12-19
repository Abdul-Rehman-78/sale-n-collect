"use client";

import { useEffect, useState } from "react";
import { getSaleDocumentChain, type DocumentChain } from "@/actions/document-chain";
import { AppLink as Link } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import { documentHref } from "@/lib/document-routes";
import { getLocalizedDocumentTitle } from "@/lib/i18n/breadcrumb";

const inFlightChains = new Map<string, Promise<DocumentChain>>();

function loadDocumentChain(documentId: string): Promise<DocumentChain> {
  const existing = inFlightChains.get(documentId);
  if (existing) return existing;
  const req = getSaleDocumentChain(documentId).finally(() => {
    inFlightChains.delete(documentId);
  });
  inFlightChains.set(documentId, req);
  return req;
}

/** Shows where a sales document came from and what was converted from it. Renders nothing when there is no chain. */
export function DocumentChainLinks({
  documentId,
  initialChain,
}: {
  documentId: string;
  initialChain?: DocumentChain | null;
}) {
  const { t } = useI18n();
  const hasServerChain = initialChain !== undefined;
  const [chain, setChain] = useState<DocumentChain | null>(initialChain ?? null);

  useEffect(() => {
    if (hasServerChain) {
      setChain(initialChain ?? null);
      return;
    }
    let cancelled = false;
    loadDocumentChain(documentId)
      .then((result) => {
        if (!cancelled) setChain(result);
      })
      .catch(() => {
        // The chain row is supporting information; a failure should not block the document.
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, hasServerChain, initialChain]);

  if (!chain || (!chain.source && chain.children.length === 0)) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" data-invoice-snapshot-ignore>
      {chain.source ? (
        <Link
          href={documentHref(chain.source.type, chain.source)}
          className="inline-flex min-h-9 items-center rounded-full border border-[var(--color-border-subtle)] bg-card px-3 font-medium hover:bg-[var(--color-field)]"
        >
          {t("docWorkspace.createdFrom", {
            doc: `${getLocalizedDocumentTitle(chain.source.type, t)} ${chain.source.number}`,
          })}
        </Link>
      ) : null}
      {chain.children.map((child) => (
        <Link
          key={child.id}
          href={documentHref(child.type, child)}
          className="inline-flex min-h-9 items-center rounded-full border border-[var(--color-border-subtle)] bg-card px-3 font-medium hover:bg-[var(--color-field)]"
        >
          {t("docWorkspace.convertedTo", {
            doc: `${getLocalizedDocumentTitle(child.type, t)} ${child.number}${child.cancelled ? " (cancelled)" : ""}`,
          })}
        </Link>
      ))}
    </div>
  );
}
