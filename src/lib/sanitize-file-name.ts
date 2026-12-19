/**
 * Strips CR/LF, control characters, quotes, and backslashes so a user-supplied
 * file name is safe to store and to echo back in a Content-Disposition header.
 */
export function sanitizeFileName(name: string, fallback = "document"): string {
  const cleaned = (name || "")
    .replace(/[\r\n\x00-\x1f\x7f]/g, "")
    .replace(/["\\]/g, "")
    .replace(/\.+$/, "")
    .trim();
  return cleaned || fallback;
}

/**
 * RFC 5987 percent-encoding for the `filename*` extended parameter: encodeURIComponent
 * covers most reserved bytes, but the attribute's own grammar also excludes a handful
 * of characters (`!'()*`) that encodeURIComponent leaves untouched.
 */
function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*!]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Builds a full `Content-Disposition` header value that is always safe to pass to
 * `Headers`/`Response` (ASCII-only `filename=`), while still preserving non-Latin1
 * names (Urdu/Arabic party names, etc.) for browsers via the `filename*` (RFC 5987)
 * parameter. The `Headers` constructor throws a TypeError for any non-ISO-8859-1
 * byte in a header value, so a plain `filename="${sanitizeFileName(name)}"` is not
 * safe on its own once names can contain non-Latin1 characters.
 */
export function contentDispositionHeaderValue(
  disposition: "inline" | "attachment",
  name: string,
  fallback = "document",
): string {
  const safe = sanitizeFileName(name, fallback);
  const asciiFallback = sanitizeFileName(safe.replace(/[^\x20-\x7e]/g, "_"), fallback);
  if (asciiFallback === safe) return `${disposition}; filename="${safe}"`;
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodeRfc5987(safe)}`;
}
