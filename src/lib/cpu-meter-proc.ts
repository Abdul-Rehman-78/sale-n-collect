import "server-only";

import { readdirSync, readFileSync } from "node:fs";

/**
 * CPU time (user + system) of a process and every descendant, read from Linux /proc.
 *
 * Headless Chromium runs in child processes, so `process.cpuUsage()` never sees it, yet Vercel
 * bills it as Active CPU. Sampling before and after a render gives the Chromium share.
 * Returns 0 on platforms without /proc (macOS, Windows) and on any read error.
 */

const CLOCK_TICKS_PER_SECOND = 100; // USER_HZ is 100 on every mainstream Linux build.

type ProcStat = { pid: number; ppid: number; ticks: number };

/** Parses /proc/<pid>/stat. The command name is parenthesised and may itself contain spaces or ")". */
export function parseProcStat(raw: string): ProcStat | null {
  const close = raw.lastIndexOf(")");
  if (close < 0) return null;
  const pid = Number.parseInt(raw.slice(0, raw.indexOf(" ")), 10);
  const fields = raw.slice(close + 2).split(" ");
  // fields[0] is state (field 3 of stat): ppid is fields[1], utime [11], stime [12],
  // cutime [13], cstime [14]. cutime/cstime cover children that already exited and were reaped,
  // so they never double count a descendant that is still visible in /proc.
  const ppid = Number.parseInt(fields[1] ?? "", 10);
  const utime = Number.parseInt(fields[11] ?? "", 10);
  const stime = Number.parseInt(fields[12] ?? "", 10);
  const cutime = Number.parseInt(fields[13] ?? "", 10);
  const cstime = Number.parseInt(fields[14] ?? "", 10);
  if (![pid, ppid, utime, stime, cutime, cstime].every(Number.isFinite)) return null;
  return { pid, ppid, ticks: utime + stime + cutime + cstime };
}

export function treeCpuMs(rootPid: number | undefined | null): number {
  if (!rootPid) return 0;
  try {
    const stats: ProcStat[] = [];
    for (const entry of readdirSync("/proc")) {
      if (!/^\d+$/.test(entry)) continue;
      try {
        const parsed = parseProcStat(readFileSync(`/proc/${entry}/stat`, "utf8"));
        if (parsed) stats.push(parsed);
      } catch {
        // The process exited between readdir and read.
      }
    }
    const childrenOf = new Map<number, ProcStat[]>();
    const byPid = new Map<number, ProcStat>();
    for (const stat of stats) {
      byPid.set(stat.pid, stat);
      const siblings = childrenOf.get(stat.ppid);
      if (siblings) siblings.push(stat);
      else childrenOf.set(stat.ppid, [stat]);
    }
    let ticks = 0;
    const stack = [rootPid];
    const seen = new Set<number>();
    while (stack.length) {
      const pid = stack.pop()!;
      if (seen.has(pid)) continue;
      seen.add(pid);
      ticks += byPid.get(pid)?.ticks ?? 0;
      for (const child of childrenOf.get(pid) ?? []) stack.push(child.pid);
    }
    return (ticks * 1000) / CLOCK_TICKS_PER_SECOND;
  } catch {
    return 0;
  }
}
