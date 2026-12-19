/** A deep link to one receivable should paint that dialog before the ledger query. */
export function receivablePageMode(receivableId: string | null | undefined): "dialog" | "ledger" {
  return receivableId?.trim() ? "dialog" : "ledger";
}

/** Keep a receivable that already arrived with the page until the URL asks for another. */
export function shouldReuseSeededReceivable(seededId: string | null, urlId: string | null): boolean {
  return Boolean(seededId && urlId && seededId === urlId);
}
