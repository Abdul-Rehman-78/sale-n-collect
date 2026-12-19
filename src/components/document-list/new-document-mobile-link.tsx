"use client";

import { DocListKpiNewCta } from "@/components/document-list/doc-list-kpi-new-cta";

/** Full-width mobile "New …" action (plus icon on the right), same look as the sale invoice list. */
export function NewDocumentMobileLink({
  href,
  label,
  onBeforeNavigate,
}: {
  href: string;
  label: string;
  onBeforeNavigate?: () => void;
}) {
  return (
    <DocListKpiNewCta
      href={href}
      label={label}
      variant="mobileRow"
      mobileRowLayout="spread"
      onBeforeNavigate={onBeforeNavigate}
    />
  );
}
