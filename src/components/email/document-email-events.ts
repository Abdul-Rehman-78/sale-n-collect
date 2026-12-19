/**
 * Tells other parts of the page (the list's "Emailed" badge) that a document email was sent, so they
 * update at once instead of on the next page load.
 */
const EVENT_NAME = "document-email-sent";

type DocumentEmailSentDetail = { documentType: string; documentId: string };

export function announceDocumentEmailSent(documentType: string, documentId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<DocumentEmailSentDetail>(EVENT_NAME, { detail: { documentType, documentId } }));
}

/** Returns an unsubscribe function. */
export function onDocumentEmailSent(listener: (detail: DocumentEmailSentDetail) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handler = (event: Event) => listener((event as CustomEvent<DocumentEmailSentDetail>).detail);
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
