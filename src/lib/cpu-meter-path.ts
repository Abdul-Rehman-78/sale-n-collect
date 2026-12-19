/**
 * Label suffix for work that reaches `getSession` without any metered root above it (an unmetered page,
 * action or route). It turns the request path into a small, stable set of names so the CPU meter can say
 * which unmetered area the cost came from: ids and long hex or numeric segments collapse to `[id]`, and
 * the result is cut to three segments. Pure so it can be tested without the meter.
 */
const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f-]{27}|[0-9a-f]{16,}|\d+|[A-Z]{1,4}-\d+)$/i;

export function meterPathLabel(pathname: string | null | undefined): string {
  if (!pathname) return "unknown";
  const segments = pathname
    .split("?")[0]!
    .split("/")
    .filter(Boolean)
    .slice(0, 3)
    .map((segment) => (ID_SEGMENT.test(segment) ? "[id]" : segment.slice(0, 40)));
  return `/${segments.join("/")}`;
}
