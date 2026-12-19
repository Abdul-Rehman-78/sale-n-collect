const EM_DASH = "—";

export function formatEmptyCell(value: string | number | null | undefined): string {
  if (value == null || value === "") return EM_DASH;
  return String(value);
}
