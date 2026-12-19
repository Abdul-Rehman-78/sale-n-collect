import { contentDispositionHeaderValue } from "@/lib/sanitize-file-name";

/**
 * Streams stored media through our own origin with HTTP Range support.
 *
 * Browsers fetch audio/video progressively with Range requests (seeking,
 * buffering after pause), and in-app PDF/text viewers require a same-origin
 * inline response so iframe CSP/X-Frame-Options and fetch() work cleanly.
 * Redirecting to a short-lived signed storage URL breaks both.
 */
export async function proxyMediaRange(
  request: Request,
  signedUrl: string,
  mime: string,
  fetchImpl: typeof fetch = fetch,
  filename?: string,
): Promise<Response> {
  const range = request.headers.get("range");
  const upstream = await fetchImpl(signedUrl, {
    headers: range ? { range } : {},
    signal: AbortSignal.timeout(60_000),
  });
  if (upstream.status === 416) {
    return new Response(null, {
      status: 416,
      headers: { "content-range": upstream.headers.get("content-range") ?? "bytes */*" },
    });
  }
  if (!upstream.ok && upstream.status !== 206) {
    return new Response(null, { status: upstream.status === 404 ? 404 : 502 });
  }
  const headers = new Headers({
    "content-type": mime,
    "accept-ranges": "bytes",
    // Signed URLs are per-user and short-lived; keep the response private.
    "cache-control": "private, max-age=3600",
    "content-disposition": filename?.trim()
      ? contentDispositionHeaderValue("inline", filename.trim())
      : "inline",
    "x-content-type-options": "nosniff",
  });
  for (const name of ["content-length", "content-range"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}
