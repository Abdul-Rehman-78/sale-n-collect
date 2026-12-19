/**
 * After a save creates a document, move to its page. If the router does not reach that page soon (a slow
 * or stuck server render), load it directly instead of leaving the editor's empty view on screen.
 */
export function openSavedDocumentHref(push: (href: string) => void, href: string, fallbackMs = 12000) {
  if (typeof window === "undefined") {
    push(href);
    return;
  }
  const from = window.location.pathname;
  const targetUrl = new URL(href, window.location.origin);
  if (from === targetUrl.pathname) {
    if (window.location.search !== targetUrl.search) {
      push(href);
    }
    return;
  }
  push(href);
  window.setTimeout(() => {
    if (window.location.pathname === from) window.location.assign(href);
  }, fallbackMs);
}
