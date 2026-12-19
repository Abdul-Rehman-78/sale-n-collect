"use client";

import { listCompanyBankAccounts } from "@/actions/company-bank-accounts";
import { listCollectionTemplates, type TemplateOption } from "@/actions/collections-invoices";
import type { CompanyBankAccount } from "@/lib/company-bank-accounts";

/**
 * Data the board's dialogs need, loaded ahead of the dialog opening.
 *
 * Server actions from one tab run one after another, so a warm-up must never queue behind or in front of the
 * move itself for long. Callers warm only what the destination column will open: Paid needs bank accounts,
 * Invoice Ready needs templates. A dialog paints from `peek()` at once and still refetches in the background,
 * so a cached value can be a minute stale but is never trusted for a save.
 */
const TTL_MS = 60_000;

function createWarmCache<T>(load: () => Promise<T>) {
  let entry: { at: number; value?: T; promise: Promise<T> } | null = null;
  const fresh = () => entry && Date.now() - entry.at < TTL_MS;
  return {
    /** The last loaded value, if recent enough to paint with. */
    peek(): T | undefined { return fresh() ? entry?.value : undefined; },
    /** Starts a load unless one is running or recent. Never throws. */
    warm(): void { if (!fresh()) void this.get().catch(() => undefined); },
    /** The shared in-flight or recent load; a failed load is forgotten so the next call retries. */
    get(): Promise<T> {
      if (entry && fresh()) return entry.promise;
      const current: { at: number; value?: T; promise: Promise<T> } = { at: Date.now(), promise: Promise.resolve(undefined as T) };
      current.promise = load().then((value) => { current.value = value; return value; }, (error: unknown) => {
        if (entry === current) entry = null;
        throw error;
      });
      entry = current;
      return current.promise;
    },
  };
}

export const bankAccountsWarm = createWarmCache<CompanyBankAccount[]>(() => listCompanyBankAccounts());
export const templatesWarm = createWarmCache<TemplateOption[]>(() => listCollectionTemplates());

/** Warms whatever dropping a card on this column will open. */
export function warmDialogsForColumn(column: string | null | undefined) {
  if (column === "paid") bankAccountsWarm.warm();
  else if (column === "invoiced") templatesWarm.warm();
}
