/** Route slug for a bank statement: its uploaded file name, URL-encoded. */
export function bankStatementSlug(fileName: string): string {
  return encodeURIComponent(fileName);
}
