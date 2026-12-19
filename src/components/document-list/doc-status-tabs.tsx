"use client";

export type DocStatusTabId = "all" | "posted" | "draft" | "cancelled" | "fiscalized" | "failed";

/** The list filters each tab applies. Tabs never combine status and FBR. */
export const DOC_STATUS_TAB_FILTERS: Record<DocStatusTabId, { status: string; fbr: string }> = {
  all: { status: "all", fbr: "all" },
  posted: { status: "posted", fbr: "all" },
  draft: { status: "draft", fbr: "all" },
  cancelled: { status: "cancelled", fbr: "all" },
  fiscalized: { status: "all", fbr: "fiscalized" },
  failed: { status: "all", fbr: "failed" },
};

/** The tab whose filters equal the current ones, or null when the combination has no tab. */
export function activeDocStatusTab(status: string, fbr: string): DocStatusTabId | null {
  const ids = Object.keys(DOC_STATUS_TAB_FILTERS) as DocStatusTabId[];
  return ids.find((id) => DOC_STATUS_TAB_FILTERS[id].status === status && DOC_STATUS_TAB_FILTERS[id].fbr === fbr) ?? null;
}

/** A status filter with its row count; shown as a stat card in the list overview. */
export type DocStatusTab = { id: DocStatusTabId; label: string; count: number };
