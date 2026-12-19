"use client";

import type { PaymentLogRow } from "@/actions/collections";
import {
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PlatformMobileCardList,
  PlatformTableShell,
} from "@/components/platform/platform-table";
import { pkr } from "@/lib/format";
import { paymentMethodLabel } from "@/lib/collections/payment-method";

export function CollectionsPaymentsWorkspace({ initialPayments }: { initialPayments: PaymentLogRow[] }) {
  return (
    <div className="space-y-4 pb-8">
      <p className="text-sm text-muted-foreground">Confirmed payments against receivables (partial payments stay Under Process until fully paid).</p>

      {!initialPayments.length ? (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-8 text-center text-sm text-muted-foreground">
          No payments recorded yet.
        </div>
      ) : (
        <>
          <div className="hidden md:block">
            <PlatformTableShell aria-label="Collection payments">
              <thead>
                <tr>
                  {["Date", "Reference", "Party", "Amount", "Method", "Txn ref", "Confirmed by"].map((h) => (
                    <th key={h} className={PLATFORM_TABLE_HEAD} scope="col">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {initialPayments.map((p) => (
                  <tr key={p.id} className={PLATFORM_TABLE_ROW}>
                    <td className={PLATFORM_TABLE_CELL}>{p.paidOn}</td>
                    <td className={PLATFORM_TABLE_CELL}>{p.referenceNo}</td>
                    <td className={PLATFORM_TABLE_CELL}>{p.partyName}</td>
                    <td className={`${PLATFORM_TABLE_CELL} tabular-nums`}>{pkr(p.amount)}</td>
                    <td className={PLATFORM_TABLE_CELL}>{paymentMethodLabel(p.method)}</td>
                    <td className={PLATFORM_TABLE_CELL}>{p.reference || "—"}</td>
                    <td className={PLATFORM_TABLE_CELL}>{p.confirmedByName || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </PlatformTableShell>
          </div>
          <PlatformMobileCardList className="md:hidden">
            {initialPayments.map((p) => (
              <article key={p.id} className="space-y-1 p-4">
                <p className="font-medium">{p.partyName}</p>
                <p className="text-xs text-muted-foreground">{p.referenceNo} · {p.paidOn}</p>
                <p className="text-sm tabular-nums">{pkr(p.amount)}</p>
              </article>
            ))}
          </PlatformMobileCardList>
        </>
      )}
    </div>
  );
}
