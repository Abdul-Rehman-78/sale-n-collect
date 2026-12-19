"use client";

import { createContext, useContext, useEffect } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";

/** DOM node of the page action slot inside the AppShell main header (null until mounted). */
export const AppHeaderSlotContext = createContext<HTMLElement | null>(null);

/** DOM node right after the last breadcrumb segment in the AppShell main header (desktop only). */
export const AppHeaderTitleSlotContext = createContext<HTMLElement | null>(null);
export const AppHeaderReferenceContext = createContext<((value: { pathname: string; reference: string } | null) => void) | null>(null);

/** Replace a document URL's opaque ID with its human-readable number in the shell. */
export function useAppHeaderReference(reference?: string | null) {
  const setReference = useContext(AppHeaderReferenceContext);
  const pathname = usePathname();
  useEffect(() => {
    if (!setReference || !reference) return;
    setReference({ pathname, reference });
    return () => setReference(null);
  }, [pathname, reference, setReference]);
}

/**
 * Renders children into the main app header (desktop by default; Items also uses it on mobile).
 * Renders nothing until the slot exists, so pages can drop it in without knowing the layout.
 */
export function AppHeaderSlot({ children }: { children: React.ReactNode }) {
  const target = useContext(AppHeaderSlotContext);
  if (!target) return null;
  return createPortal(children, target);
}

/** Renders children inline after the breadcrumb title (e.g. document status badges). */
export function AppHeaderTitleSlot({ children }: { children: React.ReactNode }) {
  const target = useContext(AppHeaderTitleSlotContext);
  if (!target) return null;
  return createPortal(children, target);
}
