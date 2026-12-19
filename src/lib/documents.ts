export const CUSTOM_ITEM_ID = "__custom__";

export const LINE_UOM_OPTIONS = ["pcs", "kg", "ltr"] as const;
export const DEFAULT_LINE_UOM = "pcs";

const UOM_SHORT: Record<string, string> = {
  pcs: "pcs",
  kg: "kg",
  kgs: "kg",
  mts: "mts",
  ctn: "ctn",
  ltr: "ltr",
  liter: "ltr",
  litres: "ltr",
};

/** Short label for invoice line UOM dropdown (pcs, kg, …). Full FBR name is still sent in API payload. */
export function shortUomLabel(code: string, fullName?: string) {
  const normalized = normalizeUomCode(code, fullName);
  if (UOM_SHORT[normalized]) return UOM_SHORT[normalized];
  return normalized || "pcs";
}

export function normalizeUomCode(code: string, fullName?: string) {
  const c = code.trim().toLowerCase();
  if (c) return UOM_SHORT[c] ? c : c.slice(0, 4);
  const name = (fullName || "").toLowerCase();
  if (name.includes("kilogram")) return "kg";
  if (name.includes("metric ton")) return "mts";
  if (name.includes("liter") || name.includes("litre")) return "ltr";
  if (name.includes("piece") || name.includes("unit") || name.includes("number")) return "pcs";
  return DEFAULT_LINE_UOM;
}

export function lineUomOptions(fbrUoms?: { code: string; name: string }[]) {
  if (fbrUoms?.length) {
    const seen = new Set<string>();
    return fbrUoms
      .map((u) => {
        const code = normalizeUomCode(u.code, u.name);
        return { code, label: shortUomLabel(code, u.name) };
      })
      .filter((u) => {
        if (seen.has(u.code)) return false;
        seen.add(u.code);
        return true;
      });
  }
  return LINE_UOM_OPTIONS.map((code) => ({ code, label: code }));
}

export function isCatalogLine(itemId: string, catalogIds: Set<string>) {
  return Boolean(itemId && itemId !== CUSTOM_ITEM_ID && catalogIds.has(itemId));
}
