import { normalizeRequestPathname } from "@/lib/pathname";

/**
 * Routes whose copy is English-only and must stay LTR even when locale is ur-ar.
 * The public sign-in flow and legal pages are translated (EN, Roman Urdu, Urdu), so they follow the locale.
 */
const DOCUMENT_LTR_PREFIXES = [
  "/add-inventory",
  "/maintain/import",
  "/collections",
] as const;

export const DOCUMENT_LTR_PREFIXES_FOR_SCRIPT: readonly string[] = DOCUMENT_LTR_PREFIXES;

function matchesPrefix(path: string, prefix: string) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Routes that force `html dir=ltr` (English layout) regardless of Urdu locale cookie. */
export function shouldForceDocumentLtr(pathname: string): boolean {
  const path = normalizeRequestPathname(pathname);
  return DOCUMENT_LTR_PREFIXES.some((prefix) => matchesPrefix(path, prefix));
}

/** In-app routes with English-only copy (nav/breadcrumb), not public auth. */
export function isEnglishOnlyErpRoute(pathname: string): boolean {
  const path = normalizeRequestPathname(pathname);
  if (path === "/add-inventory" || path.startsWith("/add-inventory/")) return true;
  if (path === "/maintain/import" || path.startsWith("/maintain/import/")) return true;
  return path === "/collections" || path.startsWith("/collections/");
}
