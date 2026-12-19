import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDashboardPeriodTransition, DASHBOARD_PERIOD_LOADING_MS } from "./dashboard-period-transition";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("Dashboard period loading", () => {
  it("highlights the selected period immediately and finishes after 450ms", () => {
    const notify = vi.fn();
    const transition = createDashboardPeriodTransition(notify);
    transition.select("daily");
    expect(notify).toHaveBeenLastCalledWith({ period: "daily", pending: true });
    vi.advanceTimersByTime(DASHBOARD_PERIOD_LOADING_MS - 1);
    expect(notify).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(notify).toHaveBeenLastCalledWith({ period: "daily", pending: false });
  });

  it("restarts the timer for a new selection and reveals only the latest period", () => {
    const notify = vi.fn();
    const transition = createDashboardPeriodTransition(notify);
    transition.select("daily");
    vi.advanceTimersByTime(300);
    transition.select("weekly");
    vi.advanceTimersByTime(150);
    expect(notify).toHaveBeenLastCalledWith({ period: "weekly", pending: true });
    vi.advanceTimersByTime(300);
    expect(notify.mock.calls).toEqual([
      [{ period: "daily", pending: true }],
      [{ period: "weekly", pending: true }],
      [{ period: "weekly", pending: false }],
    ]);
  });

  it("ignores the active period without extending an in-progress handoff", () => {
    const notify = vi.fn();
    const transition = createDashboardPeriodTransition(notify);
    transition.select("monthly");
    expect(notify).not.toHaveBeenCalled();
    transition.select("daily");
    vi.advanceTimersByTime(300);
    transition.select("daily");
    vi.advanceTimersByTime(150);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenLastCalledWith({ period: "daily", pending: false });
  });

  it("switches immediately for reduced motion and cancels an older timer", () => {
    const notify = vi.fn();
    const transition = createDashboardPeriodTransition(notify);
    transition.select("daily");
    transition.select("weekly", true);
    expect(notify).toHaveBeenLastCalledWith({ period: "weekly", pending: false });
    vi.advanceTimersByTime(1000);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("ends loading when leaving the Dashboard or enabling reduced motion", () => {
    const notify = vi.fn();
    const transition = createDashboardPeriodTransition(notify);
    transition.select("daily");
    transition.finish();
    expect(notify).toHaveBeenLastCalledWith({ period: "daily", pending: false });
    vi.advanceTimersByTime(1000);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it("does not update an unmounted provider", () => {
    const notify = vi.fn();
    const transition = createDashboardPeriodTransition(notify);
    transition.select("daily");
    transition.dispose();
    vi.advanceTimersByTime(1000);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
