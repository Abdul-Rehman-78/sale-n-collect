import { db } from "@/lib/db";

/** Shown wherever a recurring sale invoice is held back until FBR has accepted it. */
export const AWAITING_FBR_LABEL = "Awaiting FBR";

export type FbrGateEntry = { state: "pending" | "failed"; reason: string };

/**
 * Recurring sale invoices that were meant to go to FBR but are not fiscalized yet. Customers must not get these
 * invoices (or payment reminders for them) until FBR accepts them, so senders and queues ask this first.
 * Keyed by receivable id. Receivables that are not from a recurring FBR run are never listed.
 */
export async function awaitingFbrByReceivable(receivableIds: readonly string[]): Promise<Map<string, FbrGateEntry>> {
  const gate = new Map<string, FbrGateEntry>();
  const ids = [...new Set(receivableIds.filter(Boolean))];
  try {
    await collectHeld(ids, gate);
  } catch {
    // Missing recurring tables or a read error must never block billing; the Invoices tab and FBR retry still show the state.
  }
  return gate;
}

async function collectHeld(ids: string[], gate: Map<string, FbrGateEntry>): Promise<void> {
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const runs = await db.recurringBillingRun.findMany({
      where: { receivableId: { in: chunk }, status: "generated", invoiceMode: "sale_invoice" },
    });
    const held = runs.filter((run) => run.documentId && (run.fbrOutcome === "pending_submission" || run.fbrOutcome === "failed"));
    if (!held.length) continue;
    const docs = await db.document.findMany({
      where: { id: { in: held.map((run) => run.documentId as string) } },
      select: "id,fbrStatus,cancelled",
    });
    const docById = new Map(docs.map((doc) => [doc.id, doc]));
    for (const run of held) {
      const doc = docById.get(run.documentId as string);
      if (!doc || doc.cancelled || doc.fbrStatus === "fiscalized" || !run.receivableId) continue;
      gate.set(run.receivableId, {
        state: doc.fbrStatus === "failed" || run.fbrOutcome === "failed" ? "failed" : "pending",
        reason: run.fbrMessage || "FBR has not accepted this invoice yet.",
      });
    }
  }
}

/** Same check for one sale document (used when sending the invoice itself). */
export async function documentAwaitingFbr(documentId: string): Promise<FbrGateEntry | null> {
  const runs = await db.recurringBillingRun.findMany({ where: { documentId, status: "generated" } });
  const held = runs.find((run) => run.fbrOutcome === "pending_submission" || run.fbrOutcome === "failed");
  if (!held) return null;
  const doc = await db.document.findFirst({ where: { id: documentId }, select: "id,fbrStatus,cancelled" });
  if (!doc || doc.cancelled || doc.fbrStatus === "fiscalized") return null;
  return { state: doc.fbrStatus === "failed" || held.fbrOutcome === "failed" ? "failed" : "pending", reason: held.fbrMessage || "FBR has not accepted this invoice yet." };
}
