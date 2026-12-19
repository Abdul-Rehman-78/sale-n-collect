/**
 * Pure keyboard movement for the tablist in EmailSegmentedControl (ARIA tabs pattern).
 */

export type SegmentDirection = "ltr" | "rtl";

/**
 * Returns the index to move to for a key press, or null when the key is not a
 * navigation key or no enabled option exists. Movement wraps around and skips
 * disabled options. Home and End jump to the first and last enabled option.
 */
export function nextSegmentIndex(options: {
  current: number;
  key: string;
  disabled?: readonly boolean[];
  count: number;
  dir?: SegmentDirection;
}): number | null {
  const { current, key, count, disabled = [], dir = "ltr" } = options;
  if (count <= 0) return null;

  const isEnabled = (index: number) => !disabled[index];
  const enabledIndexes = Array.from({ length: count }, (_, i) => i).filter(isEnabled);
  if (enabledIndexes.length === 0) return null;

  if (key === "Home") return enabledIndexes[0];
  if (key === "End") return enabledIndexes[enabledIndexes.length - 1];

  let step: 1 | -1 | 0 = 0;
  if (key === "ArrowDown") step = 1;
  else if (key === "ArrowUp") step = -1;
  else if (key === "ArrowRight") step = dir === "rtl" ? -1 : 1;
  else if (key === "ArrowLeft") step = dir === "rtl" ? 1 : -1;
  if (step === 0) return null;

  const start = ((current % count) + count) % count;
  for (let offset = 1; offset <= count; offset++) {
    const candidate = (((start + step * offset) % count) + count) % count;
    if (isEnabled(candidate)) return candidate;
  }
  return null;
}
