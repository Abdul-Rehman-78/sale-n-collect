"use client";

import { useState, useTransition } from "react";
import { runReport, type ReportRow } from "@/actions/reports";
import { pkr } from "@/lib/format";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { DatePickerField } from "@/components/date-picker-field";
import { Input } from "@/components/ui/input";

export function ReportRunner({
  kind,
  title,
  years,
}: {
  kind: string;
  title: string;
  years: { id: string; name: string; startDate: string; endDate: string; isCurrent: boolean }[];
}) {
  const current = years.find((y) => y.isCurrent) || years[0];
  const [fy, setFy] = useState(current?.id || "");
  const [from, setFrom] = useState(current?.startDate || "2025-07-01");
  const [to, setTo] = useState(current?.endDate || "2026-06-30");
  const [view, setView] = useState("detailed");
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [pending, start] = useTransition();

  function generate() {
    start(async () => {
      const data = await runReport(kind, from, to, view);
      setRows(data);
    });
  }

  function csv() {
    if (!rows.length) return;
    const keys = Object.keys(rows[0]);
    const body = [keys.join(","), ...rows.map((r) => keys.map((k) => JSON.stringify(r[k] ?? "")).join(","))].join("\n");
    const blob = new Blob([body], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kind}-report.csv`;
    a.click();
  }

  const keys = rows[0] ? Object.keys(rows[0]) : [];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{title}</h1>
      <FieldGroup className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <Field>
          <FieldLabel htmlFor="fy">Financial Year</FieldLabel>
          <ErpDropdown
            id="fy"
            value={fy}
            aria-label="Financial Year"
            options={years.map((y) => ({ value: y.id, label: y.name }))}
            onChange={(next) => {
              const y = years.find((x) => x.id === next);
              setFy(next);
              if (y) {
                setFrom(y.startDate);
                setTo(y.endDate);
              }
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="from">From</FieldLabel>
          <DatePickerField id="from" value={from} onChange={setFrom} />
        </Field>
        <Field>
          <FieldLabel htmlFor="to">To</FieldLabel>
          <DatePickerField id="to" value={to} onChange={setTo} />
        </Field>
        <Field>
          <FieldLabel>View mode</FieldLabel>
          <div className="flex gap-2">
            <Button type="button" variant={view === "summarized" ? "default" : "outline"} onClick={() => setView("summarized")}>
              Summarized
            </Button>
            <Button type="button" variant={view === "detailed" ? "default" : "outline"} onClick={() => setView("detailed")}>
              Detailed
            </Button>
          </div>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={generate} disabled={pending}>
          Generate Report
        </Button>
        <Button type="button" variant="outline" onClick={csv} disabled={!rows.length}>
          Export CSV
        </Button>
        <Button type="button" variant="outline" onClick={() => window.print()}>
          Print
        </Button>
      </div>
      <div className="erp-table-scroll rounded-xl border">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">Set filters and generate the report.</p>
        ) : (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                {keys.map((k) => (
                  <th key={k} className="p-2 font-medium capitalize">
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t">
                  {keys.map((k) => (
                    <td key={k} className="p-2">
                      {typeof r[k] === "number" ? pkr(Number(r[k])) : String(r[k])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
