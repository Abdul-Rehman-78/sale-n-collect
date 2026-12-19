export const IMPORT_RATE_LIMIT = 20;
export const IMPORT_RATE_WINDOW_MS = 60_000;

export function takeImportSlot(stamps: number[], now: number, max = IMPORT_RATE_LIMIT, windowMs = IMPORT_RATE_WINDOW_MS) {
  const recent = stamps.filter((stamp) => now - stamp < windowMs);
  if (recent.length >= max) return { ok: false as const, stamps: recent };
  return { ok: true as const, stamps: [...recent, now] };
}
