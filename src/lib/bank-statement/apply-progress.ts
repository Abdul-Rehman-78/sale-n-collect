// What the apply overlay shows while a bank statement is being recorded. Pure, so it can be tested.

export type ApplyFeedItem = {
  id: string;
  kind: "payment" | "lane";
  name: string;
  amount: number;
  ok: boolean;
};

export type ApplyProgress = {
  /** `working` while rows are recorded, `finishing` for the last refresh, then `done` or `error`. */
  phase: "working" | "finishing" | "done" | "error";
  rowCount: number;
  creditCount: number;
  /** Credits matched to an existing receivable, and credits that go to the Bank statement lane. */
  matched: number;
  lane: number;
  paid: number;
  laneDone: number;
  /** Credits that could not be recorded, by the step they belong to. */
  failedPayment: number;
  failedLane: number;
  feed: ApplyFeedItem[];
  message: string;
};

export type ApplyStepState = "done" | "active" | "waiting";
export type ApplyStep = { key: string; label: string; detail: string; state: ApplyStepState };

const fmt = (value: number) => Math.round(value).toLocaleString("en-PK");

export function initialApplyProgress(): ApplyProgress {
  return {
    phase: "working", rowCount: 0, creditCount: 0, matched: 0, lane: 0,
    paid: 0, laneDone: 0, failedPayment: 0, failedLane: 0, feed: [], message: "",
  };
}

export const failedTotal = (progress: ApplyProgress) => progress.failedPayment + progress.failedLane;

/** Number of credits handled so far, recorded or failed. */
export function handledCount(progress: ApplyProgress): number {
  return progress.paid + progress.laneDone + failedTotal(progress);
}

export function applyPercent(progress: ApplyProgress): number {
  if (progress.phase === "done") return 100;
  const total = progress.matched + progress.lane;
  const rows = total === 0 ? 1 : Math.min(1, handledCount(progress) / total);
  // Rows are 90% of the work, the final refresh is the rest.
  return Math.round((progress.phase === "finishing" ? 0.9 + 0.05 : rows * 0.9) * 100);
}

export function applySteps(progress: ApplyProgress): ApplyStep[] {
  const finished = progress.phase === "done";
  const finishing = progress.phase === "finishing";
  const paymentsDone = progress.paid + progress.failedPayment >= progress.matched;
  const laneFinished = paymentsDone && (progress.laneDone + progress.failedLane >= progress.lane || finishing || finished);

  const stateOf = (isDone: boolean, isActive: boolean): ApplyStepState => (isDone ? "done" : isActive ? "active" : "waiting");
  const payments = stateOf(paymentsDone || finishing || finished, !paymentsDone && progress.phase === "working");
  const laneState = stateOf(laneFinished, paymentsDone && !laneFinished && progress.phase === "working");

  return [
    { key: "rows", label: "Checking statement rows", detail: `${fmt(progress.rowCount)} rows`, state: "done" },
    {
      key: "match",
      label: "Matching clients",
      detail: `${fmt(progress.matched)} matched · ${fmt(progress.lane)} new`,
      state: "done",
    },
    {
      key: "payments",
      label: "Recording payments",
      detail: progress.matched === 0 ? "None to record" : `${fmt(Math.min(progress.paid, progress.matched))} of ${fmt(progress.matched)}`,
      state: payments,
    },
    {
      key: "lane",
      label: "Adding to the Bank statement lane",
      detail: progress.lane === 0 ? "None to add" : `${fmt(progress.laneDone)} of ${fmt(progress.lane)}`,
      state: laneState,
    },
    {
      key: "refresh",
      label: "Updating Overview and Board",
      detail: finished ? "Done" : finishing ? "Refreshing" : "Waiting",
      state: stateOf(finished, finishing),
    },
  ];
}

export function describeApply(progress: ApplyProgress): { title: string; subtitle: string } {
  if (progress.phase === "error") {
    return { title: "Could not finish applying", subtitle: progress.message || "Something went wrong. Credits already recorded are kept." };
  }
  if (progress.phase === "done") {
    const recorded = progress.paid + progress.laneDone;
    const base = `${fmt(progress.paid)} payments recorded, ${fmt(progress.laneDone)} added to the Bank statement lane.`;
    return {
      title: failedTotal(progress) ? "Applied with problems" : "Bank statement applied",
      subtitle: failedTotal(progress) ? `${base} ${fmt(failedTotal(progress))} need attention.` : recorded ? base : "Nothing needed recording.",
    };
  }
  const active = applySteps(progress).find((step) => step.state === "active");
  return { title: "Applying bank statement", subtitle: active ? `${active.label} · ${active.detail}` : "Starting" };
}
