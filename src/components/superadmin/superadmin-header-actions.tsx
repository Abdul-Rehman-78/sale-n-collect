"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

const SuperadminHeaderSlotContext = createContext<HTMLElement | null>(null);
const SuperadminHeaderSubrowSlotContext = createContext<HTMLElement | null>(null);

export function SuperadminHeaderSlotProvider({
  slot,
  subrowSlot,
  children,
}: {
  slot: HTMLElement | null;
  subrowSlot?: HTMLElement | null;
  children: ReactNode;
}) {
  return (
    <SuperadminHeaderSlotContext.Provider value={slot}>
      <SuperadminHeaderSubrowSlotContext.Provider value={subrowSlot ?? null}>
        {children}
      </SuperadminHeaderSubrowSlotContext.Provider>
    </SuperadminHeaderSlotContext.Provider>
  );
}

/** Renders page controls into the shell's sticky header slot. */
export function SuperadminHeaderActions({ children }: { children: ReactNode }) {
  const slot = useContext(SuperadminHeaderSlotContext);
  if (!slot) return null;
  return createPortal(children, slot);
}

/** Full-width row under the breadcrumb bar (company detail tabs, etc.). */
export function SuperadminHeaderSubrow({ children }: { children: ReactNode }) {
  const slot = useContext(SuperadminHeaderSubrowSlotContext);
  if (!slot) return null;
  return createPortal(children, slot);
}
