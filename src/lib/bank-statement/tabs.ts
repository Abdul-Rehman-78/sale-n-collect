export const BANK_STATEMENT_TABS = ["dashboard", "statements"] as const;
export type BankStatementTab = (typeof BANK_STATEMENT_TABS)[number];

/**
 * Upload and Statements share one page. Old `?tab=upload` links land on Statements,
 * and anything unknown falls back to the dashboard.
 */
export function resolveBankStatementTab(requested: string | null | undefined): BankStatementTab {
  if (requested === "upload") return "statements";
  return BANK_STATEMENT_TABS.find((tab) => tab === requested) ?? "dashboard";
}
