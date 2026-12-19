import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseProcStat } from "./cpu-meter-proc";

const insert = vi.fn();

vi.mock("next/server", () => ({
  after: (task: () => unknown) => {
    void task();
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    from: (table: string) => ({
      insert: (rows: unknown) => insert(table, rows),
    }),
  }),
}));

async function loadMeter(enabled: boolean) {
  vi.resetModules();
  if (enabled) {
    process.env.CPU_METER = "1";
    process.env.CPU_METER_MIN_CPU_MS = "0";
    process.env.CPU_METER_MIN_WALL_MS = "0";
  } else {
    delete process.env.CPU_METER;
  }
  return import("./cpu-meter");
}

/** Burns roughly `ms` of CPU on the current thread. */
function burn(ms: number) {
  const end = performance.now() + ms;
  let x = 0;
  while (performance.now() < end) x += Math.sqrt(x + 1);
  return x;
}

beforeEach(() => {
  insert.mockReset();
  insert.mockResolvedValue({ error: null });
});

afterEach(() => {
  delete process.env.CPU_METER;
  delete process.env.CPU_METER_MIN_CPU_MS;
  delete process.env.CPU_METER_MIN_WALL_MS;
});

describe("parseProcStat", () => {
  it("sums utime, stime, cutime and cstime and reads the parent pid", () => {
    // pid (comm) state ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt utime stime cutime cstime ...
    const raw = "4242 (chrome) S 100 4242 4242 0 -1 4194560 10 0 0 0 300 120 40 10 20 0 1 0 5 100 50";
    expect(parseProcStat(raw)).toEqual({ pid: 4242, ppid: 100, ticks: 300 + 120 + 40 + 10 });
  });

  it("copes with spaces and parentheses inside the command name", () => {
    const raw = "7 (Web Content (x)) R 3 7 7 0 -1 0 0 0 0 0 11 22 33 44 20 0 1 0 5 100 50";
    expect(parseProcStat(raw)).toEqual({ pid: 7, ppid: 3, ticks: 11 + 22 + 33 + 44 });
  });

  it("returns null for malformed input", () => {
    expect(parseProcStat("garbage")).toBeNull();
    expect(parseProcStat("1 (x) S")).toBeNull();
  });
});

describe("meterCpu disabled", () => {
  it("returns the result and writes nothing", async () => {
    const { meterCpu, cpuMeterEnabled } = await loadMeter(false);
    expect(cpuMeterEnabled()).toBe(false);
    await expect(meterCpu("x", async () => 42)).resolves.toBe(42);
    expect(insert).not.toHaveBeenCalled();
  });

  it("still rethrows errors", async () => {
    const { meterCpu } = await loadMeter(false);
    await expect(
      meterCpu("x", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});

describe("meterCpu enabled", () => {
  it("records CPU, wall time and meta for a busy operation", async () => {
    const { meterCpu } = await loadMeter(true);
    const result = await meterCpu("test:busy", async (handle) => {
      handle.meta.kind = "unit";
      burn(40);
      return "done";
    });
    expect(result).toBe("done");
    await vi.waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    const [table, rows] = insert.mock.calls[0] as [string, Array<Record<string, unknown>>];
    expect(table).toBe("CpuMeterSample");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ label: "test:busy", nested: false, ok: true, peakConcurrent: 1, meta: { kind: "unit" } });
    expect(rows[0].cpuMs as number).toBeGreaterThan(20);
    // process.cpuUsage counts every thread (GC, JIT), so cpuMs can exceed wall time; only the wall time is bounded here.
    expect(rows[0].wallMs as number).toBeGreaterThanOrEqual(35);
  });

  it("adds child CPU reported through the handle", async () => {
    const { meterCpu } = await loadMeter(true);
    await meterCpu("test:child", async (handle) => {
      handle.addChildCpuMs(1500);
      handle.addChildCpuMs(-5);
      handle.addChildCpuMs(Number.NaN);
    });
    await vi.waitFor(() => expect(insert).toHaveBeenCalled());
    const rows = insert.mock.calls[0][1] as Array<Record<string, unknown>>;
    expect(rows[0].childCpuMs).toBe(1500);
  });

  it("marks failures and still rethrows", async () => {
    const { meterCpu } = await loadMeter(true);
    await expect(
      meterCpu("test:fail", async () => {
        throw new Error("nope");
      }),
    ).rejects.toThrow("nope");
    await vi.waitFor(() => expect(insert).toHaveBeenCalled());
    const rows = insert.mock.calls[0][1] as Array<Record<string, unknown>>;
    expect(rows[0]).toMatchObject({ label: "test:fail", ok: false });
  });

  it("flags nested operations without counting them as concurrency", async () => {
    const { meterCpu } = await loadMeter(true);
    await meterCpu("outer", async () => {
      await Promise.all([meterCpu("inner:a", async () => burn(5)), meterCpu("inner:b", async () => burn(5))]);
    });
    await vi.waitFor(() => expect(insert.mock.calls.flatMap((c) => c[1] as unknown[]).length).toBe(3));
    const rows = insert.mock.calls.flatMap((c) => c[1] as Array<Record<string, unknown>>);
    const byLabel = Object.fromEntries(rows.map((r) => [r.label as string, r]));
    expect(byLabel.outer.nested).toBe(false);
    expect(byLabel["inner:a"].nested).toBe(true);
    expect(byLabel["inner:b"].nested).toBe(true);
    // Nested and parallel children of one request are not other requests, so nothing looks concurrent.
    expect(byLabel["inner:a"].peakConcurrent).toBe(1);
    expect(byLabel["inner:b"].peakConcurrent).toBe(1);
    expect(byLabel.outer.peakConcurrent).toBe(1);
  });

  it("skips samples below both thresholds", async () => {
    vi.resetModules();
    process.env.CPU_METER = "1";
    process.env.CPU_METER_MIN_CPU_MS = "10000";
    process.env.CPU_METER_MIN_WALL_MS = "10000";
    const { meterCpu } = await import("./cpu-meter");
    await meterCpu("test:tiny", async () => 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(insert).not.toHaveBeenCalled();
  });

  it("never fails the operation when the write fails", async () => {
    insert.mockRejectedValue(new Error("db down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { meterCpu } = await loadMeter(true);
    await expect(meterCpu("test:write-fail", async () => "ok")).resolves.toBe("ok");
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    warn.mockRestore();
  });
});

describe("meterRoute", () => {
  it("passes arguments through, preserves the response and records the status", async () => {
    const { meterRoute } = await loadMeter(true);
    const handler = meterRoute("api:test GET", async (name: string, count: number) => new Response(`${name}:${count}`, { status: 201 }));
    const response = await handler("a", 2);
    expect(response.status).toBe(201);
    expect(await response.text()).toBe("a:2");
    await vi.waitFor(() => expect(insert).toHaveBeenCalled());
    const rows = insert.mock.calls[0][1] as Array<Record<string, unknown>>;
    expect(rows[0]).toMatchObject({ label: "api:test GET", meta: { status: 201 } });
  });
});

describe("meterCpu light operations", () => {
  it("writes light calls as aggregated rows instead of dropping them", async () => {
    vi.resetModules();
    process.env.CPU_METER = "1";
    process.env.CPU_METER_MIN_CPU_MS = "100000";
    process.env.CPU_METER_MIN_WALL_MS = "100000";
    process.env.CPU_METER_AGGREGATE_MS = "0";
    const { meterCpu } = await import("./cpu-meter");
    await meterCpu("auth:session", async () => 1);
    await meterCpu("auth:session", async () => 2);
    await vi.waitFor(() => expect(insert.mock.calls.length).toBeGreaterThanOrEqual(2));
    const rows = insert.mock.calls.flatMap((c) => c[1] as Array<Record<string, unknown>>);
    expect(rows.every((r) => r.label === "auth:session" && r.calls === 1)).toBe(true);
    expect(rows[0].meta).toMatchObject({ agg: true });
    delete process.env.CPU_METER_AGGREGATE_MS;
  });
});

describe("meterCpu database round trips", () => {
  it("counts Supabase requests under the innermost operation and every parent", async () => {
    const { meterCpu } = await loadMeter(true);
    const { recordDbCall } = await import("./cpu-meter-frames");
    await meterCpu("outer", async () => {
      recordDbCall(3);
      await meterCpu("inner", async () => {
        recordDbCall(2);
      });
    });
    await vi.waitFor(() => expect(insert.mock.calls.flatMap((c) => c[1] as unknown[]).length).toBe(2));
    const rows = insert.mock.calls.flatMap((c) => c[1] as Array<Record<string, unknown>>);
    const byLabel = Object.fromEntries(rows.map((r) => [r.label as string, r]));
    expect(byLabel.inner.meta).toMatchObject({ db: 1 });
    expect(byLabel.outer.meta).toMatchObject({ db: 2 });
  });
});

describe("meterCpu concurrency", () => {
  it("does not treat a nested operation as concurrency", async () => {
    const { meterCpu } = await loadMeter(true);
    await meterCpu("outer", async () => {
      await meterCpu("inner", async () => 1);
    });
    await vi.waitFor(() => expect(insert.mock.calls.flatMap((c) => c[1] as unknown[]).length).toBe(2));
    const rows = insert.mock.calls.flatMap((c) => c[1] as Array<Record<string, unknown>>);
    expect(rows.map((r) => r.peakConcurrent)).toEqual([1, 1]);
  });

  it("marks two overlapping top-level operations as concurrent", async () => {
    const { meterCpu } = await loadMeter(true);
    const gate = new Promise<void>((resolve) => setTimeout(resolve, 20));
    await Promise.all([
      meterCpu("a", async () => gate),
      meterCpu("b", async () => gate),
    ]);
    await vi.waitFor(() => expect(insert.mock.calls.flatMap((c) => c[1] as unknown[]).length).toBe(2));
    const rows = insert.mock.calls.flatMap((c) => c[1] as Array<Record<string, unknown>>);
    expect(rows.every((r) => r.peakConcurrent === 2)).toBe(true);
  });
});

describe("meterCpu idle flush", () => {
  it("writes the pending aggregate window from a timer when no further call arrives", async () => {
    vi.resetModules();
    process.env.CPU_METER = "1";
    process.env.CPU_METER_MIN_CPU_MS = "100000";
    process.env.CPU_METER_MIN_WALL_MS = "100000";
    process.env.CPU_METER_AGGREGATE_MS = "40";
    try {
      const { meterCpu } = await import("./cpu-meter");
      await meterCpu("auth:session", async () => 1);
      expect(insert).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(insert).toHaveBeenCalled());
      const rows = insert.mock.calls.flatMap((c) => c[1] as Array<Record<string, unknown>>);
      expect(rows[0]).toMatchObject({ label: "auth:session", calls: 1, ok: true });
    } finally {
      delete process.env.CPU_METER_AGGREGATE_MS;
    }
  });
});
