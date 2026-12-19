"use client";

import { AppLink as Link } from "@/components/loading/app-link";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { FileText, Printer } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Lets a page (sale invoice, sales/purchase document workspaces) place small actions
 * into the app shell's mobile top bar, next to the menu button. Desktop never renders these slots.
 */
export const MobileHeaderActionsContext = createContext<((node: ReactNode) => void) | null>(null);

export function useSetMobileHeaderActions() {
  return useContext(MobileHeaderActionsContext);
}

const ICON_BUTTON = "invoice-button !size-10 !px-0 !rounded-xl shrink-0";

function MobileDocumentIconActions({
  printHref,
  pdfHref,
  pdfLabel,
}: {
  printHref: string;
  pdfHref: string;
  pdfLabel: string;
}) {
  return (
    <>
      <Link href={printHref} aria-label="Print" title="Print" className={cn(buttonVariants({ variant: "outline" }), ICON_BUTTON)}>
        <Printer className="size-4" aria-hidden />
      </Link>
      <a
        href={pdfHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={pdfLabel}
        title={pdfLabel}
        className={cn(buttonVariants({ variant: "outline" }), ICON_BUTTON)}
      >
        <FileText className="size-4" aria-hidden />
      </a>
    </>
  );
}

/**
 * Registers the mobile Print and View PDF icon buttons in the app bar while `enabled`.
 * Cleared automatically on unmount or when disabled (e.g. edit mode).
 */
export function useMobileDocumentHeaderActions({
  enabled,
  printHref,
  pdfHref,
  pdfLabel = "View invoice PDF",
}: {
  enabled: boolean;
  printHref: string | null;
  pdfHref: string | null;
  pdfLabel?: string;
}) {
  const setActions = useSetMobileHeaderActions();
  useEffect(() => {
    if (!setActions || !enabled || !printHref || !pdfHref) return;
    setActions(<MobileDocumentIconActions printHref={printHref} pdfHref={pdfHref} pdfLabel={pdfLabel} />);
    return () => setActions(null);
  }, [setActions, enabled, printHref, pdfHref, pdfLabel]);
}
