import { FBR_GW_BASE } from "@/lib/fbr-constants";

let fixieDispatcher: import("undici").Dispatcher | null | undefined;

async function getFixieDispatcher() {
  const fixieUrl = process.env.FIXIE_URL?.trim();
  if (!fixieUrl) return undefined;
  if (fixieDispatcher !== undefined) return fixieDispatcher;

  try {
    const { ProxyAgent } = await import("undici");
    fixieDispatcher = new ProxyAgent(fixieUrl);
    return fixieDispatcher;
  } catch {
    fixieDispatcher = null;
    return undefined;
  }
}

function usesFbrGateway(url: string) {
  return url.startsWith(FBR_GW_BASE);
}

function headersToRecord(headers?: HeadersInit): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) {
    const out: Record<string, string> = {};
    headers.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  return { ...headers };
}

async function fbrProxyRequest(url: string, init: RequestInit): Promise<Response> {
  const { request } = await import("undici");
  const dispatcher = await getFixieDispatcher();
  const method = init.method ?? "GET";
  const headers = headersToRecord(init.headers);
  const body =
    typeof init.body === "string"
      ? init.body
      : init.body == null
        ? undefined
        : String(init.body);

  if (body !== undefined) {
    headers["Content-Length"] = String(Buffer.byteLength(body, "utf8"));
  }

  const result = await request(url, {
    method,
    headers,
    body,
    dispatcher: dispatcher ?? undefined,
  });

  const text = await result.body.text();
  const responseHeaders = new Headers();
  for (const [key, value] of Object.entries(result.headers)) {
    if (value === undefined) continue;
    responseHeaders.set(key, Array.isArray(value) ? value.join(", ") : String(value));
  }

  return new Response(text, { status: result.statusCode, headers: responseHeaders });
}

/** Routes FBR gateway requests through Fixie when FIXIE_URL is configured. */
export async function fbrOutboundFetch(url: string, init?: RequestInit): Promise<Response> {
  const options: RequestInit = { ...init, cache: init?.cache ?? "no-store" };

  if (usesFbrGateway(url) && process.env.FIXIE_URL?.trim()) {
    return fbrProxyRequest(url, options);
  }

  return fetch(url, options);
}

export function isFixieConfigured() {
  return Boolean(process.env.FIXIE_URL?.trim());
}
