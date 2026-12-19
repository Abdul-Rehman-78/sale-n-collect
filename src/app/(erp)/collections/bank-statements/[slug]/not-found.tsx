import Link from "next/link";

export default function BankStatementNotFound() {
  return (
    <div className="erp-english-only-pane mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center" dir="ltr" lang="en">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Bank statement</p>
      <h1 className="text-2xl font-semibold text-[var(--color-ink)]">Statement not found</h1>
      <p className="text-sm text-muted-foreground">
        This bank statement does not exist or may have been deleted.
      </p>
      <Link
        href="/collections/bank-statements"
        className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--color-forest)] px-5 text-sm font-semibold text-white hover:bg-[var(--color-forest)]/90"
      >
        Back to bank statements
      </Link>
    </div>
  );
}
