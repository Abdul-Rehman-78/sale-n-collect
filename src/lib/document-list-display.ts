import type { TFunction } from "@/lib/i18n/types";

export function formatDocumentListDate(iso: string) {
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-PK", { day: "numeric", month: "short" });
}

export function formatDocumentListTotal(amount: number) {
  const formatted = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(amount || 0);
  return `Rs ${formatted}`;
}

export function documentListStatusText(status: string, t: TFunction) {
  if (status === "posted") return t("common.posted");
  if (status === "cancelled") return t("common.cancelled");
  return status || t("common.draft");
}

export function documentListFbrStatusText(status: string, t: TFunction) {
  if (status === "fiscalized") return t("common.fiscalized");
  if (status === "failed") return t("common.failed");
  return status || "—";
}
