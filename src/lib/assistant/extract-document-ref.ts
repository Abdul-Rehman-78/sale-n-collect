const DOC_NUMBER_RE = /\b((?:SI|PI|PO|GRN|SR|PR)-\d+)\b/i;

export function extractDocumentNumberFromQuestion(question: string): string | null {
  const match = question.trim().match(DOC_NUMBER_RE);
  if (!match) return null;
  return match[1].toUpperCase();
}

export function inferDocumentTypeFromNumber(number: string): string {
  const prefix = number.split("-")[0]?.toUpperCase();
  switch (prefix) {
    case "SI":
      return "sale_invoice";
    case "PI":
      return "purchase_invoice";
    case "PO":
      return "purchase_order";
    case "GRN":
      return "goods_receipt";
    case "SR":
      return "sale_return";
    case "PR":
      return "purchase_return";
    default:
      return "sale_invoice";
  }
}
