import { formatBilingualName } from "@/lib/document-locale-copy";

export function partyDropdownOption(
  party: { id: string; name: string; nameUr?: string },
  locale: string,
): { value: string; label: string; endLabel?: string } {
  const bilingual = formatBilingualName(party.name, party.nameUr, locale);
  return {
    value: party.id,
    label: party.name,
    endLabel: bilingual.secondary ?? undefined,
  };
}
