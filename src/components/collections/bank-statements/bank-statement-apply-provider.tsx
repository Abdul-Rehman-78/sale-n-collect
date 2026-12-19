"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  applyBankStatementBatch,
  finishBankStatementApply,
  prepareBankStatementApply,
} from "@/actions/bank-statements";
import {
  BankStatementApplyBubble,
  BankStatementApplyProgress,
} from "@/components/collections/bank-statements/bank-statement-apply-progress";
import { initialApplyProgress, type ApplyProgress } from "@/lib/bank-statement/apply-progress";

export type ApplyRun = {
  statementId: string;
  fileName: string;
  startedAt: number;
  minimized: boolean;
  progress: ApplyProgress;
};

type StartArgs = { statementId: string; fileName: string; acknowledge: boolean };

type ApplyContextValue = {
  run: ApplyRun | null;
  /** True while a statement is being applied. */
  running: boolean;
  start: (args: StartArgs) => Promise<void>;
  minimize: () => void;
  expand: () => void;
  close: () => void;
};

const idle: ApplyContextValue = {
  run: null,
  running: false,
  start: async () => undefined,
  minimize: () => undefined,
  expand: () => undefined,
  close: () => undefined,
};

const ApplyContext = createContext<ApplyContextValue>(idle);

export const useBankStatementApply = () => useContext(ApplyContext);

const isRunning = (run: ApplyRun | null) => run !== null && (run.progress.phase === "working" || run.progress.phase === "finishing");

/**
 * Applies a bank statement from one place in the ERP layout, so the work carries on while the person
 * opens other pages. The card can be minimized to a draggable circle. Closing the tab pauses it; credits
 * already recorded are kept and applying again records only what is left.
 */
export function BankStatementApplyProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [run, setRun] = useState<ApplyRun | null>(null);
  const runningRef = useRef(false);
  const minimizedRef = useRef(false);
  const running = isRunning(run);

  const patch = useCallback((change: (progress: ApplyProgress) => ApplyProgress) => {
    setRun((current) => (current ? { ...current, progress: change(current.progress) } : current));
  }, []);

  const start = useCallback(
    async ({ statementId, fileName, acknowledge }: StartArgs) => {
      if (runningRef.current) return;
      runningRef.current = true;
      minimizedRef.current = false;
      setRun({ statementId, fileName, startedAt: Date.now(), minimized: false, progress: initialApplyProgress() });

      try {
        const plan = await prepareBankStatementApply(statementId, { acknowledgeFailedChecks: acknowledge });
        if (!plan.ok) {
          setRun(null);
          toast.error(plan.message);
          router.refresh();
          return;
        }
        const matched = plan.rows.filter((row) => row.kind === "payment").length;
        patch((p) => ({ ...p, rowCount: plan.rowCount, creditCount: plan.creditCount, matched, lane: plan.rows.length - matched }));

        // Matched credits go through the normal payment path (a few at a time); lane credits are written in bulk.
        const batches: string[][] = [];
        for (let at = 0; at < plan.rows.length; ) {
          const kind = plan.rows[at]!.kind;
          const size = kind === "lane" ? 25 : 5;
          const ids: string[] = [];
          while (at < plan.rows.length && plan.rows[at]!.kind === kind && ids.length < size) ids.push(plan.rows[at++]!.id);
          batches.push(ids);
        }
        for (const ids of batches) {
          const batch = await applyBankStatementBatch(statementId, ids);
          if (!batch.ok) throw new Error(batch.message || "Could not record credits.");
          patch((p) => {
            const next = { ...p, feed: [...p.feed] };
            for (const result of batch.results) {
              next.feed.push({ id: result.id, kind: result.kind, name: result.clientName || "Bank credit", amount: result.amount, ok: result.ok });
              if (result.ok && result.kind === "payment") next.paid += 1;
              else if (result.ok) next.laneDone += 1;
              else if (result.kind === "payment") next.failedPayment += 1;
              else next.failedLane += 1;
            }
            return next;
          });
        }

        patch((p) => ({ ...p, phase: "finishing" }));
        const finished = await finishBankStatementApply(statementId);
        patch((p) => ({ ...p, phase: "done", message: finished.message }));
        if (minimizedRef.current) {
          if (finished.ok) toast.success(`${fileName} applied`);
          else toast.error(finished.message);
        }
        router.refresh();
      } catch (error) {
        patch((p) => ({ ...p, phase: "error", message: error instanceof Error ? error.message : "Something went wrong." }));
        if (minimizedRef.current) toast.error("Applying the bank statement stopped. Open it to see why.");
        router.refresh();
      } finally {
        runningRef.current = false;
      }
    },
    [patch, router],
  );

  const minimize = useCallback(() => {
    minimizedRef.current = true;
    setRun((current) => (current ? { ...current, minimized: true } : current));
  }, []);
  const expand = useCallback(() => {
    minimizedRef.current = false;
    setRun((current) => (current ? { ...current, minimized: false } : current));
  }, []);
  const close = useCallback(() => {
    if (runningRef.current) return;
    minimizedRef.current = false;
    setRun(null);
  }, []);

  // Closing or reloading the tab pauses the work, so ask before it happens.
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const value = useMemo<ApplyContextValue>(
    () => ({ run, running, start, minimize, expand, close }),
    [run, running, start, minimize, expand, close],
  );

  return (
    <ApplyContext.Provider value={value}>
      {children}
      {run && !run.minimized ? (
        <BankStatementApplyProgress
          progress={run.progress}
          startedAt={run.startedAt}
          fileName={run.fileName}
          onMinimize={running ? minimize : undefined}
          onClose={close}
        />
      ) : null}
      {run && run.minimized ? <BankStatementApplyBubble progress={run.progress} fileName={run.fileName} onExpand={expand} /> : null}
    </ApplyContext.Provider>
  );
}
