/**
 * Line Urdu state machine (hooks must use these helpers; do not reimplement):
 *
 * - selectItem(catalog) → applyCatalogItemUrdu (description = item.name, descriptionUr = item.nameUr, replace)
 * - Combobox English edit → clearUrduOnEnglishEdit (descriptionUr cleared; Urdu never in combobox value)
 * - setLineUrdu / non-description patch → preserveUrduOnNonDescriptionPatch
 * - Sandbox scenario line replace → clearUrduForScenario (no fixture Urdu)
 * - mergeSandboxFbrAlignment preserving description → preserve descriptionUr on patch paths
 * - Duplicate qty merge → mergeDuplicateLineUrdu on survivor
 * - Catalog blur / commitLine → catalogBlurUrdu (English description from saved item name; Urdu from line or catalog)
 * - Server reload → trust saved descriptionUr; do not overwrite non-blank line Urdu from catalog on normalize
 */

export type UrduLine = {
  itemId: string;
  description: string;
  descriptionUr?: string;
};

export type UrduCatalogItem = { id: string; name: string; nameUr?: string };

export type UrduSavedCatalogItem = {
  name: string;
  nameUr?: string;
  /** True when the catalog row was created on this blur. */
  isNew?: boolean;
};

export function blankUrdu(value: string | null | undefined): string {
  if (value == null) return "";
  return value.trim();
}

export function applyCatalogItemUrdu(line: UrduLine, item: UrduCatalogItem): UrduLine {
  return {
    ...line,
    itemId: item.id,
    description: item.name,
    descriptionUr: blankUrdu(item.nameUr),
  };
}

export function clearUrduOnEnglishEdit(line: UrduLine, nextDescription: string): UrduLine {
  return {
    ...line,
    description: nextDescription,
    descriptionUr: "",
  };
}

export function preserveUrduOnNonDescriptionPatch(
  line: UrduLine,
  patch: Partial<UrduLine>,
): UrduLine {
  const descriptionUr =
    patch.descriptionUr !== undefined ? blankUrdu(patch.descriptionUr) : blankUrdu(line.descriptionUr);
  return {
    ...line,
    ...patch,
    descriptionUr,
  };
}

export function clearUrduForScenario(line: UrduLine): UrduLine {
  return {
    ...line,
    descriptionUr: "",
  };
}

export function mergeDuplicateLineUrdu(survivor: UrduLine, dropped: UrduLine): string {
  const fromSurvivor = blankUrdu(survivor.descriptionUr);
  if (fromSurvivor) return fromSurvivor;
  return blankUrdu(dropped.descriptionUr);
}

export function catalogBlurUrdu(
  line: UrduLine,
  savedItem: UrduSavedCatalogItem,
): { description: string; descriptionUr: string; itemNameUr: string } {
  const lineUrdu = blankUrdu(line.descriptionUr);
  const savedUrdu = blankUrdu(savedItem.nameUr);
  const descriptionUr = lineUrdu || savedUrdu;

  let itemNameUr = "";
  if (savedItem.isNew) {
    itemNameUr = lineUrdu;
  } else if (!savedUrdu) {
    itemNameUr = lineUrdu;
  }

  return {
    description: savedItem.name,
    descriptionUr,
    itemNameUr,
  };
}
