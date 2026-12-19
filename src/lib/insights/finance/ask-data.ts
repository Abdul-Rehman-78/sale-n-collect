import { pkr } from "@/lib/format";
import type { FinanceOverviewResponse } from "./types";

export type AskAnswer = { text: string; href?: string };

export function answerFinanceQuestion(question: string, data: FinanceOverviewResponse): AskAnswer {
  const q = question.toLowerCase().trim();

  if (q.includes("owe") && (q.includes("week") || q.includes("next"))) {
    const due = data.kpis.find((k) => k.key === "payable");
    return {
      text: `Outstanding payables (posted PI proxy) are ${due?.valueLabel ?? "n/a"} as of ${new Date(data.asOf).toLocaleString("en-PK")}. Open cash payments at Payments (Cash / Bank) to schedule outflows.`,
      href: "/cash/payments",
    };
  }

  if (q.includes("vendor") && (q.includes("grow") || q.includes("most") || q.includes("top"))) {
    const top = data.topVendors[0];
    if (!top) return { text: "No vendor spend in the current filters." };
    return {
      text: `${top.name} leads purchases at ${top.amountLabel} in this period.`,
      href: top.vendorId ? `/ai?vendor=${encodeURIComponent(top.vendorId)}` : undefined,
    };
  }

  if (q.includes("overdue")) {
    const od = data.kpis.find((k) => k.key === "overdue");
    return {
      text: `Overdue (bills 30+ days) total ${od?.valueLabel ?? "Rs 0"}.`,
      href: "/docs/purchase_invoice",
    };
  }

  if (q.includes("open po") || q.includes("released")) {
    const open = data.kpis.find((k) => k.key === "openPos");
    const list = data.releasedNotReceived;
    const extra = list.length
      ? ` Example: ${list[0].number} (${list[0].vendor}, ${list[0].valueLabel}).`
      : "";
    return {
      text: `${open?.valueLabel ?? "0"} open posted POs without GRN.${extra}`,
      href: "/docs/purchase_order",
    };
  }

  if (q.includes("fbr") || q.includes("fiscal")) {
    if (!data.fbr) return { text: "FBR metrics are not available for your role." };
    return {
      text: `Fiscalization: ${data.fbr.fiscalized} of ${data.fbr.posted} posted eligible (${data.fbr.failed} failed, ${data.fbr.awaiting} awaiting).`,
      href: "/docs/sale_invoice",
    };
  }

  const purchases = data.kpis.find((k) => k.key === "purchases");
  return {
    text: `Purchases in view: ${purchases?.valueLabel ?? "n/a"}. Try chips like overdue, open POs, or top vendor — answers use the same data as the dashboard.`,
  };
}
