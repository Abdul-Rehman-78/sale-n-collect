"use client";

import { useMemo, useState, useTransition } from "react";
import { FileDown } from "lucide-react";
import {
  generateBusinessReportExcel,
  generateBusinessReportPdf,
} from "@/actions/business-report";
import { pickFinancialYearForReport, type ReportPeriodPreset } from "@/lib/analytics/report-period";
import { JadeedXLoader } from "@/components/jadeedx-loader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import type { FinancialYear } from "@/types/database";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  financialYears: FinancialYear[];
  canGenerateReport: boolean;
  canUseAi: boolean;
};

function downloadBase64(base64: string, filename: string, mime: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportExportDialog({
  open,
  onOpenChange,
  financialYears,
  canGenerateReport,
  canUseAi,
}: Props) {
  const defaultFy = pickFinancialYearForReport(financialYears, null);
  const [preset, setPreset] = useState<ReportPeriodPreset>("monthly");
  const [fyId, setFyId] = useState(defaultFy?.id ?? "");
  const [wantPdf, setWantPdf] = useState(true);
  const [wantExcel, setWantExcel] = useState(true);
  const [includeAi, setIncludeAi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const fyOptions = useMemo(
    () => financialYears.map((y) => ({ value: y.id, label: y.name })),
    [financialYears]
  );

  function onGenerate() {
    if (!canGenerateReport) return;
    if (!wantPdf && !wantExcel) {
      setError("Select at least one export format.");
      return;
    }
    if (preset === "yearly" && !fyId) {
      setError("Select a financial year.");
      return;
    }
    setError(null);
    start(async () => {
      try {
        const input = {
          preset,
          fyId: preset === "yearly" ? fyId : undefined,
          includeAi: includeAi && canUseAi,
        };
        if (wantPdf) {
          const pdf = await generateBusinessReportPdf(input);
          downloadBase64(pdf.base64, pdf.filename, "application/pdf");
        }
        if (wantExcel) {
          const xlsx = await generateBusinessReportExcel(input);
          downloadBase64(
            xlsx.base64,
            xlsx.filename,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          );
        }
        onOpenChange(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Report generation failed.");
      }
    });
  }

  if (!canGenerateReport) return null;

  return (
    <>
      {pending ? <JadeedXLoader variant="overlay" messageKey="loading.generatingReport" /> : null}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Generate business report</DialogTitle>
            <DialogDescription>
              Export sales, FBR, and purchase analytics for the selected period as PDF and/or Excel.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel>Period</FieldLabel>
              <ErpDropdown
                value={preset}
                aria-label="Report period"
                options={[
                  { value: "daily", label: "Daily (today)" },
                  { value: "monthly", label: "Monthly (month to date)" },
                  { value: "yearly", label: "Yearly (financial year)" },
                ]}
                onChange={(v) => setPreset(v as ReportPeriodPreset)}
              />
            </Field>
            {preset === "yearly" ? (
              <Field>
                <FieldLabel>Financial year</FieldLabel>
                <ErpDropdown
                  value={fyId}
                  aria-label="Financial year"
                  options={fyOptions}
                  onChange={setFyId}
                />
              </Field>
            ) : null}
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={wantPdf} onCheckedChange={(v) => setWantPdf(Boolean(v))} />
                PDF
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={wantExcel} onCheckedChange={(v) => setWantExcel(Boolean(v))} />
                Excel
              </label>
              {canUseAi ? (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={includeAi} onCheckedChange={(v) => setIncludeAi(Boolean(v))} />
                  Include AI insights
                </label>
              ) : null}
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={onGenerate} disabled={pending}>
              <FileDown className="size-4" aria-hidden />
              Generate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
