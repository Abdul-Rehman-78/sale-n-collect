/**
 * Attachment name for a billing PDF: the document name first (like "Rental_bill"), then the
 * invoice number and party, so the file says what was sent. Pure, so the message preview and the
 * real send produce the same name.
 */
export function billingDocumentFileName(documentLabel: string, documentNumber: string, partyName: string): string {
  const safeLabel = documentLabel.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 40) || "Document";
  const safeNumber = documentNumber.replace(/[^\w\-]+/g, "").slice(0, 40) || "invoice";
  const safeParty = partyName.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 40) || "party";
  return `${safeLabel}_${safeNumber}_${safeParty}.pdf`;
}
