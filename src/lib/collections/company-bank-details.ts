/** Company payment instructions, shared by print, preview, and WhatsApp templates. */
export function collectionCompanyBankDetails(bankDetails: string | null | undefined): string {
  return bankDetails?.trim() ?? "";
}

/** Keep account identifiers intact and copyable in both HTML and React previews. */
export function collectionBankDetailParts(details: string): { text: string; bold: boolean }[] {
  // Entered one item per line; printed on one centered line separated by dots.
  const oneLine = details.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join(" · ");
  return oneLine.split(/(\b[A-Z]{2}\d{2}[A-Z0-9]+\b|\b\d{6,}\b)/g).map((text, index) => ({
    text,
    bold: index % 2 === 1,
  }));
}
