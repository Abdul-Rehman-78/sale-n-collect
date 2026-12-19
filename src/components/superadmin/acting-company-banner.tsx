"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { closeCompanyErp } from "@/actions/platform";
import { useGlobalLoading, useLoadingRouter as useRouter } from "@/components/loading/loading-provider";

/** Floating frosted-glass pill at the bottom of the ERP while the platform superadmin is viewing a company. */
export function ActingCompanyBanner({
  companyName,
  sandboxSaleInvoiceTesting = false,
}: {
  companyName: string;
  /** Superadmin company **Sale invoice** tab while company FBR is on sandbox. */
  sandboxSaleInvoiceTesting?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  useGlobalLoading(pending, "loading.leavingCompany");

  function exit() {
    start(async () => {
      await closeCompanyErp();
      router.push("/superadmin/companies");
    });
  }

  const sessionTooltip = `Viewing ${companyName} as platform superadmin. Changes you make are saved to this company.`;
  const sandboxTooltip =
    "Sandbox testing is active — use PRAL sandbox scenarios on sale invoices here. Company staff invoices stay production-only.";

  return (
    <aside
      aria-label="Superadmin company session"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] print:hidden"
    >
      <div className="erp-acting-company-pill pointer-events-auto flex max-w-full items-center gap-2.5 rounded-full py-1 pe-1 ps-3.5 text-[13px] leading-none text-[var(--color-ink)] sm:gap-3">
        <div className="flex min-w-0 items-center gap-2" title={sessionTooltip}>
          <span
            className="size-1.5 shrink-0 rounded-full bg-amber-500 ring-3 ring-amber-500/20 dark:bg-amber-400 dark:ring-amber-400/20"
            aria-hidden
          />
          <p className="flex min-w-0 items-baseline gap-1.5 truncate">
            <span className="shrink-0 text-[var(--color-ink-2)]">Viewing</span>
            <span className="truncate font-semibold tracking-[-0.01em] text-[var(--color-ink)]">
              {companyName}
            </span>
            <span className="hidden shrink-0 text-[var(--color-ink-2)] sm:inline">
              as superadmin
            </span>
          </p>
          {sandboxSaleInvoiceTesting ? (
            <span
              title={sandboxTooltip}
              className="hidden shrink-0 items-center rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-500/20 dark:bg-amber-400/15 dark:text-amber-200 dark:ring-amber-400/25 md:inline-flex"
            >
              Sandbox
            </span>
          ) : null}
        </div>

        <span
          className="h-3.5 w-px shrink-0 bg-[var(--color-ink)]/10 dark:bg-white/12"
          aria-hidden
        />

        <button
          type="button"
          disabled={pending}
          onClick={exit}
          aria-label={pending ? "Leaving company" : "Exit company"}
          className="relative inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-red-500/10 pe-3 ps-2.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-500/15 transition-[background-color,color,box-shadow,transform] duration-150 ease-out outline-none hover:bg-red-600 hover:text-white hover:ring-red-600 focus-visible:ring-2 focus-visible:ring-red-500/60 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/20 dark:hover:bg-red-500 dark:hover:text-white dark:hover:ring-red-500 after:absolute after:-inset-x-1 after:-inset-y-1.5 after:content-['']"
        >
          <LogOut className="size-3 shrink-0" strokeWidth={2} aria-hidden />
          <span className="sm:hidden">{pending ? "Leaving…" : "Exit"}</span>
          <span className="hidden sm:inline">{pending ? "Leaving…" : "Exit company"}</span>
        </button>
      </div>
    </aside>
  );
}
