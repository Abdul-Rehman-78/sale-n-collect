import type { CommandSearchScope } from "@/lib/command-search-types";

export const COMMAND_PALETTE_OPEN_EVENT = "jadeedx:command-palette:open";
export const INSIGHTS_COMMAND_EVENT = "jadeedx:insights:command";

export type OpenCommandPaletteDetail = {
  query?: string;
  scope?: CommandSearchScope;
};

export type InsightsCommandAction =
  | "customize"
  | "toggle-mode"
  | "refresh"
  | "reset-layout"
  | "export-report";

export function openCommandPalette(detail: OpenCommandPaletteDetail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<OpenCommandPaletteDetail>(COMMAND_PALETTE_OPEN_EVENT, { detail }));
}

export function dispatchInsightsCommand(action: InsightsCommandAction) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<{ action: InsightsCommandAction }>(INSIGHTS_COMMAND_EVENT, { detail: { action } }));
}
