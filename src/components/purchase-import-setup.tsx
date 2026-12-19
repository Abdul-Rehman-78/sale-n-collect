import type { ImportModule } from "@/lib/purchase-import/constants";

export function PurchaseImportSetup({
  message,
  module = "purchase",
}: {
  message: string;
  module?: ImportModule;
}) {
  return (
    <div role="alert" className="rounded-[var(--radius-card)] border border-[var(--color-warning-ink)]/30 bg-[var(--color-warning-tint)] p-4 text-sm text-[var(--color-warning-ink)]">
      <p className="font-medium">
        {module === "sale" ? "Sales imports are unavailable" : "Purchase imports are unavailable"}
      </p>
      <p className="mt-1">Your company admin can check the workspace setup. Please try again later.</p>
      {message ? <details className="mt-3 text-xs"><summary className="cursor-pointer">Error details</summary><p className="mt-2 break-words">{message}</p></details> : null}
    </div>
  );
}
