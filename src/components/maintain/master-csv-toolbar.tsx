"use client";

import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { exportPartyCsv, type PartyCsvKind } from "@/actions/party-csv";
import { downloadTextFile, mapImportErrorMessage } from "@/components/import/csv-import-dialogs";
import { AppLink } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function MasterCsvToolbar({ kind }: { kind: PartyCsvKind }) {
  const { t } = useI18n();
  const importHref =
    kind === "customer" ? "/maintain/import?tab=clients" : "/maintain/import?tab=vendors";

  async function handleExport() {
    const result = await exportPartyCsv(kind);
    if (!result.ok) {
      toast.error(mapImportErrorMessage(result.message, t));
      return;
    }
    downloadTextFile(result.data.csv, result.data.filename);
  }

  return (
    <div className="flex justify-end gap-2">
      <AppLink
        href={importHref}
        className={cn(
          buttonVariants({ variant: "outline" }),
          "cursor-pointer gap-2 shadow-none",
          "size-11 rounded-xl px-0 md:h-10 md:min-h-10 md:w-auto md:px-4",
        )}
        aria-label={`${t("common.import")} CSV`}
      >
        <ArrowDownToLine className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        <span className="hidden md:inline">{t("common.import")}</span>
      </AppLink>
      <Button
        type="button"
        variant="outline"
        className={cn(
          "cursor-pointer gap-2 shadow-none",
          "size-11 rounded-xl px-0 md:h-10 md:min-h-10 md:w-auto md:px-4",
        )}
        aria-label={`${t("common.export")} CSV`}
        onClick={() => void handleExport()}
      >
        <ArrowUpFromLine className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        <span className="hidden md:inline">{t("common.export")}</span>
      </Button>
    </div>
  );
}
