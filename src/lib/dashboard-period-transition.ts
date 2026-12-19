import type { DashboardPeriod } from "@/lib/dashboard-metrics";

export const DASHBOARD_PERIOD_LOADING_MS = 450;

export type DashboardPeriodState = {
  period: DashboardPeriod;
  pending: boolean;
};

/** All periods are already loaded; this timer only controls their visual handoff. */
export function createDashboardPeriodTransition(onChange: (state: DashboardPeriodState) => void) {
  let state: DashboardPeriodState = { period: "monthly", pending: false };
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clearTimer() {
    clearTimeout(timer);
    timer = undefined;
  }

  function finish() {
    clearTimer();
    if (!state.pending) return;
    state = { ...state, pending: false };
    onChange(state);
  }

  return {
    select(period: DashboardPeriod, reducedMotion = false) {
      if (period === state.period) return;
      clearTimer();
      state = { period, pending: !reducedMotion };
      onChange(state);
      if (state.pending) timer = setTimeout(finish, DASHBOARD_PERIOD_LOADING_MS);
    },
    finish,
    dispose: clearTimer,
  };
}
