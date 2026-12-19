import { normalizeFbrRegNo } from "@/lib/fbr-registration";
import type { ExtractionResult } from "@/lib/purchase-import/extraction-result";
import type { Item, Party } from "@/types/database";

export function vendorSuggestionsFromExtraction(
  extracted: ExtractionResult | null | undefined,
  vendors: Party[],
  partyNoun: "vendor" | "customer" = "vendor",
): { id: string; name: string; reason: string }[] {
  if (!extracted) return [];
  const out: { id: string; name: string; reason: string }[] = [];
  const seen = new Set<string>();

  const reg = normalizeFbrRegNo(extracted.vendorNtn || "");
  if (reg) {
    const match = vendors.find((v) => normalizeFbrRegNo(v.ntn || v.cnic || "") === reg);
    if (match && !seen.has(match.id)) {
      seen.add(match.id);
      out.push({ id: match.id, name: match.name, reason: "Matching NTN/CNIC" });
    }
  }

  const name = extracted.vendorName?.trim().toLowerCase();
  if (name) {
    const match = vendors.find((v) => v.name.trim().toLowerCase() === name);
    if (match && !seen.has(match.id)) {
      seen.add(match.id);
      out.push({ id: match.id, name: match.name, reason: `Exact ${partyNoun} name` });
    }
  }

  return out;
}

export function catalogSuggestionsForLine(
  line: { itemCode?: string; description?: string },
  items: Item[]
): { id: string; name: string; sku: string; reason: string }[] {
  const out: { id: string; name: string; sku: string; reason: string }[] = [];
  const code = line.itemCode?.trim().toLowerCase();
  if (code) {
    const match = items.find((i) => (i.sku || "").trim().toLowerCase() === code);
    if (match) {
      out.push({ id: match.id, name: match.name, sku: match.sku, reason: "Exact item code" });
      return out;
    }
  }
  const desc = line.description?.trim().toLowerCase();
  if (desc) {
    const match = items.find((i) => i.name.trim().toLowerCase() === desc);
    if (match) {
      out.push({ id: match.id, name: match.name, sku: match.sku, reason: "Exact catalog name" });
    }
  }
  return out;
}
