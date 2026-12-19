/**
 * Counts pages in a PDF buffer. The bill is one A4 sheet; a render that spills onto a second
 * page is rejected instead of being printed clipped or shrunk.
 */
export function pdfPageCount(pdf: Uint8Array): number {
  // Page objects are "/Type /Page" (the Pages tree node is "/Type /Pages" and is excluded).
  const text = Buffer.from(pdf).toString("latin1");
  const matches = text.match(/\/Type\s*\/Page(?!s)\b/g);
  return matches ? matches.length : 0;
}
