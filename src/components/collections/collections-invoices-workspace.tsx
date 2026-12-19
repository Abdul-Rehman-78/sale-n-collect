"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  listCollectionDispatchLog,
  listCollectionInvoices,
  retryCollectionDispatch,
  voidCollectionInvoice,
  type CollectionInvoiceRow,
  type DispatchLogRow,
} from "@/actions/collections-invoices";
import { SendInvoiceDialog, type SendInvoiceTarget } from "@/components/collections/send-invoice-dialog";
import { Button } from "@/components/ui/button";
import {
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
  PlatformMobileCardList,
  PlatformStatusLabel,
  PlatformTableShell,
} from "@/components/platform/platform-table";
import { pkr } from "@/lib/format";

export function CollectionsInvoicesWorkspace({
  initialInvoices,
  initialDispatchLog,
  canSend,
  canVoid,
}: {
  initialInvoices: CollectionInvoiceRow[];
  initialDispatchLog: DispatchLogRow[];
  canSend: boolean;
  canVoid: boolean;
}) {
  const [invoices, setInvoices] = useState(initialInvoices);
  const [log, setLog] = useState(initialDispatchLog);
  const [sendTarget, setSendTarget] = useState<SendInvoiceTarget | null>(null);
  const [pending, startTransition] = useTransition();

  function refresh() {
    startTransition(async () => {
      const [inv, disp] = await Promise.all([listCollectionInvoices(), listCollectionDispatchLog()]);
      setInvoices(inv);
      setLog(disp);
    });
  }

  function openSend(row: CollectionInvoiceRow) {
    setSendTarget({
      invoiceId: row.id,
      invoiceNo: row.invoiceNo,
      partyName: row.partyName,
      contactEmail: "",
      contactPhone: "",
    });
  }

  return (
    <div className="space-y-8 pb-8">
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Invoices</h2>
        {!invoices.length ? (
          <p className="text-sm text-muted-foreground">Generate invoices from the Pending Cash List or Collection Board.</p>
        ) : (
          <PlatformTableShell aria-label="Collection invoices">
            <thead>
              <tr>
                {["No", "Party", "Type", "Total", "Status", "Issue", "Last send", ""].map((h) => (
                  <th key={h} className={PLATFORM_TABLE_HEAD} scope="col">{h || <span className="sr-only">Actions</span>}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {invoices.map((row) => (
                <tr key={row.id} className={PLATFORM_TABLE_ROW}>
                  <td className={PLATFORM_TABLE_CELL}>
                    <a
                      href={`/api/collections/invoices/${row.id}/pdf`}
                      className="font-medium hover:underline"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {row.invoiceNo}
                    </a>
                  </td>
                  <td className={PLATFORM_TABLE_CELL}>{row.partyName}</td>
                  <td className={PLATFORM_TABLE_CELL}>{row.type}</td>
                  <td className={`${PLATFORM_TABLE_CELL} tabular-nums`}>{pkr(row.total)}</td>
                  <td className={PLATFORM_TABLE_CELL}>
                    <PlatformStatusLabel
                      label={row.mergedIntoId ? "Merged" : row.status}
                      variant={row.mergedIntoId || row.status === "void" ? "muted" : "success"}
                      icon="dot"
                    />
                  </td>
                  <td className={PLATFORM_TABLE_CELL}>{row.issueDate}</td>
                  <td className={PLATFORM_TABLE_CELL}>
                    {row.lastDispatch
                      ? `${row.lastDispatch.channel} · ${row.lastDispatch.status}`
                      : "—"}
                  </td>
                  <td className={PLATFORM_TABLE_CELL}>
                    <div className="flex flex-wrap gap-1">
                      {canSend && row.status !== "void" && !row.mergedIntoId ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => openSend(row)}>Send</Button>
                      ) : null}
                      {canVoid && row.status !== "void" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={pending}
                          onClick={() => {
                            startTransition(async () => {
                              const res = await voidCollectionInvoice(row.id);
                              if (res.ok) {
                                toast.success(res.message);
                                refresh();
                              } else toast.error(res.message);
                            });
                          }}
                        >
                          Void
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </PlatformTableShell>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Dispatch log</h2>
        <PlatformMobileCardList className="md:hidden">
          {log.map((l) => (
            <article key={l.id} className="space-y-1 p-4 text-sm">
              <p className="font-medium">{l.invoiceNo}</p>
              <p className="text-muted-foreground">{l.channel} → {l.recipient}</p>
              <PlatformStatusLabel label={l.status} variant={l.status === "failed" ? "danger" : "success"} icon="dot" />
            </article>
          ))}
        </PlatformMobileCardList>
        <div className="hidden md:block">
          <PlatformTableShell aria-label="Dispatch log">
            <thead>
              <tr>
                {["Invoice", "Receivable", "Channel", "Recipient", "Status", ""].map((h) => (
                  <th key={h} className={PLATFORM_TABLE_HEAD} scope="col">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {log.map((l) => (
                <tr key={l.id} className={PLATFORM_TABLE_ROW}>
                  <td className={PLATFORM_TABLE_CELL}>{l.invoiceNo}</td>
                  <td className={PLATFORM_TABLE_CELL}>{l.receivableRef}</td>
                  <td className={PLATFORM_TABLE_CELL}>{l.channel}</td>
                  <td className={PLATFORM_TABLE_CELL}>{l.recipient}</td>
                  <td className={PLATFORM_TABLE_CELL}>
                    <PlatformStatusLabel
                      label={l.error ? `${l.status}: ${l.error}` : l.status}
                      variant={l.status === "failed" ? "danger" : "success"}
                      icon={l.status === "failed" ? "alert" : "check"}
                    />
                  </td>
                  <td className={PLATFORM_TABLE_CELL}>
                    {canSend && l.status === "failed" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => {
                          startTransition(async () => {
                            const res = await retryCollectionDispatch(l.id);
                            if (res.ok) {
                              toast.success(res.message);
                              refresh();
                            } else toast.error(res.message);
                          });
                        }}
                      >
                        Retry
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </PlatformTableShell>
        </div>
      </section>

      <SendInvoiceDialog
        open={Boolean(sendTarget)}
        onOpenChange={(open) => !open && setSendTarget(null)}
        target={sendTarget}
        onDone={refresh}
      />
    </div>
  );
}
