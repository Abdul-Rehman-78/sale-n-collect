/* Server-safe helpers for sidebar pins. Stored per user in AppSetting, read by the ERP layout on the server. */

export const SIDEBAR_PINS_MAX = 12;

export function sidebarPinsSettingKey(userId: string): string {
  return `sidebar_pins_${userId}`;
}

/** Keep only unique in-app paths, capped at SIDEBAR_PINS_MAX. Anything else is dropped. */
export function sanitizePins(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !entry.startsWith("/") || seen.has(entry)) continue;
    seen.add(entry);
    out.push(entry);
    if (out.length >= SIDEBAR_PINS_MAX) break;
  }
  return out;
}

/** Parse a stored JSON value. Missing or corrupt values mean no pins. */
export function parsePins(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    return sanitizePins(JSON.parse(raw));
  } catch {
    return [];
  }
}
