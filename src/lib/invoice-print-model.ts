import type { DocumentCopy } from "@/lib/document-locale-copy";
import { DEFAULT_NOTES_LABEL } from "@/lib/print-format-editor";

/** When print format still uses the default English notes heading, swap to Urdu copy. */
export function resolvePrintNotesLabel(notesLabel: string, copy: DocumentCopy): string {
  if (copy.locale === "ur-ar" && notesLabel.trim() === DEFAULT_NOTES_LABEL) {
    return copy.defaultNotesLabel;
  }
  return notesLabel;
}
