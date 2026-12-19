/** Client-side guard before FBR API / fiscalize server actions. */
export const FBR_REQUIRES_INTERNET_MESSAGE =
  "Internet connection is required for FBR fiscalization. Reconnect and try again.";

export function isBrowserOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}

export function canReachFbrFromBrowser(): boolean {
  return isBrowserOnline();
}
