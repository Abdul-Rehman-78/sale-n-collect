/** Frozen instants for Asia/Karachi boundary tests (UTC equivalents). */
export const KARACHI_CLOCK = {
  /** 2026-10-22 23:59:59 Asia/Karachi */
  endOfOct22: new Date("2026-10-22T18:59:59.000Z"),
  /** 2026-10-23 00:00:01 Asia/Karachi */
  startOfOct23: new Date("2026-10-22T19:00:01.000Z"),
  /** Default billing SQA "now" — 2026-10-23 morning Karachi */
  defaultNow: new Date("2026-10-23T06:00:00.000Z"),
} as const;
