import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ExtractedPurchaseDocument } from "@/types/database";
import { isSaleImportType, type DocumentImportType } from "@/lib/purchase-import/constants";
import {
  PURCHASE_IMPORT_PROVIDER_ATTEMPT_MS,
  PURCHASE_IMPORT_SOURCE_TOKEN_TTL_SEC,
  PURCHASE_IMPORT_VISION_MAX_PAGES,
} from "@/lib/purchase-import/constants";
import type { PurchaseImportReadMode } from "@/lib/purchase-import/extraction-result";
import {
  PURCHASE_IMPORT_PDF_MIME,
  isPurchaseImportImageMime,
} from "@/lib/purchase-import/constants";
import type { PurchaseImportChainEntry } from "@/lib/llm/config/llm-provider-fields";
import { isPubliclyReachableUrl } from "@/lib/public-url";
import {
  buildCloudflareWorkersAiRunUrl,
  ensureCloudflareMetaModelAgreement,
  extractCloudflareWorkersAiText,
} from "@/lib/purchase-import/cloudflare-workers-ai";

/** @deprecated Use `PurchaseImportChainEntry`. */
export type ResolvedPurchaseImportChainEntry = PurchaseImportChainEntry;

function credentialApiKey(
  entry: PurchaseImportChainEntry,
  credentialIndex: number
): string | undefined {
  return entry.credentials[credentialIndex]?.apiKey?.trim();
}

function credentialCloudflare(
  entry: PurchaseImportChainEntry,
  credentialIndex: number
): { accountId: string; apiToken: string } {
  const cred = entry.credentials[credentialIndex];
  const accountId = cred?.accountId?.trim();
  const apiToken = cred?.apiToken?.trim();
  if (!accountId || !apiToken) {
    throw new ProviderAttemptError("Cloudflare Workers AI credential missing", 0);
  }
  return { accountId, apiToken };
}

export type PurchaseImportSourceContext = {
  importId: string;
  tenantId: string;
};

type SourceTokenPayload = PurchaseImportSourceContext & { exp: number; jti: string };

export class ProviderAttemptError extends Error {
  status: number;
  retryableGateway: boolean;
  rateLimited: boolean;

  constructor(message: string, status: number, opts?: { retryableGateway?: boolean; rateLimited?: boolean }) {
    super(message);
    this.status = status;
    this.retryableGateway = Boolean(opts?.retryableGateway);
    this.rateLimited = Boolean(opts?.rateLimited);
  }
}

function signingSecret(): string | null {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < 32) return null;
  return secret;
}

export function createPurchaseImportSourceToken(context: PurchaseImportSourceContext): string {
  const secret = signingSecret();
  if (!secret) {
    throw new Error("SESSION_SECRET must be set to sign purchase import PDF URLs.");
  }
  const exp = Math.floor(Date.now() / 1000) + PURCHASE_IMPORT_SOURCE_TOKEN_TTL_SEC;
  const body = Buffer.from(JSON.stringify({ ...context, exp }), "utf8").toString("base64url");
  const jti = createHmac("sha256", secret).update(`${body}`).digest("base64url").slice(0, 32);
  const bodyWithJti = Buffer.from(JSON.stringify({ ...context, exp, jti }), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(bodyWithJti).digest("base64url");
  return `${bodyWithJti}.${sig}`;
}

export function verifyPurchaseImportSourceToken(token: string): SourceTokenPayload | null {
  const trimmed = token.trim();
  const dot = trimmed.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = trimmed.slice(0, dot);
  const sig = trimmed.slice(dot + 1);
  const secret = signingSecret();
  if (!secret) return null;

  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  try {
    const a = Buffer.from(sig, "base64url");
    const b = Buffer.from(expected, "base64url");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SourceTokenPayload;
    if (!payload?.importId || !payload?.tenantId || typeof payload.exp !== "number") return null;
    if (!payload.jti) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function buildPurchaseImportSourceUrl(context: PurchaseImportSourceContext): string {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const token = createPurchaseImportSourceToken(context);
  return `${appUrl}/api/purchase-imports/${context.importId}/source?token=${encodeURIComponent(token)}`;
}

export function redactForLogs(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/(api[_-]?key=)[^&\s]+/gi, "$1[redacted]")
    .replace(/"apiKey"\s*:\s*"[^"]+"/gi, '"apiKey":"[redacted]"')
    .slice(0, 500);
}

export function sanitizeProviderErrorMessage(raw: string): string {
  const redacted = redactForLogs(raw);
  if (!redacted.trim()) return "Provider request failed";
  return redacted.length > 200 ? `${redacted.slice(0, 200)}…` : redacted;
}

function isRateLimited(status: number, body: string) {
  if (status === 429) return true;
  return /rate limit|quota|too many requests|resource exhausted/i.test(body);
}

function isRetryableGateway(status: number) {
  return status === 502 || status === 503 || status === 504;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function docTypeLabel(type: DocumentImportType) {
  if (type === "purchase_order") return "purchase order";
  if (type === "goods_receipt") return "goods receipt note (GRN)";
  if (type === "purchase_invoice") return "purchase invoice";
  if (type === "sale_quotation") return "sale quotation";
  if (type === "sale_order") return "sale order";
  if (type === "delivery_challan") return "delivery challan";
  return "sale invoice";
}

export function extractionSchemaHint(type: DocumentImportType) {
  return `{
  "vendorName": "string",
  "vendorNtn": "string",
  "vendorStrn": "string",
  "vendorAddress": "string",
  "documentNumber": "string",
  "documentDate": "YYYY-MM-DD",
  "dueDate": "YYYY-MM-DD or empty",
  "poNumber": "string",
  "deliveryChallan": "string",
  "notes": "string",
  "subtotal": number,
  "taxAmount": number,
  "discount": number,
  "grandTotal": number,
  "lines": [
    {
      "description": "string",
      "itemCode": "string",
      "hsCode": "string",
      "uomCode": "pcs|kg|etc",
      "qty": number,
      "rate": number,
      "taxRate": number,
      "amount": number
    }
  ]
}`;
}

export function firecrawlJsonSchema() {
  return {
    type: "object",
    properties: {
      vendorName: { type: "string" },
      vendorNtn: { type: "string" },
      vendorStrn: { type: "string" },
      vendorAddress: { type: "string" },
      documentNumber: { type: "string" },
      documentDate: { type: "string" },
      dueDate: { type: "string" },
      poNumber: { type: "string" },
      deliveryChallan: { type: "string" },
      notes: { type: "string" },
      subtotal: { type: "number" },
      taxAmount: { type: "number" },
      discount: { type: "number" },
      grandTotal: { type: "number" },
      lines: {
        type: "array",
        items: {
          type: "object",
          properties: {
            description: { type: "string" },
            itemCode: { type: "string" },
            hsCode: { type: "string" },
            uomCode: { type: "string" },
            qty: { type: "number" },
            rate: { type: "number" },
            taxRate: { type: "number" },
            amount: { type: "number" },
          },
        },
      },
    },
  };
}

function buildExtractionPrompt(type: DocumentImportType, pageCount: number, readMode: PurchaseImportReadMode) {
  const pageNote =
    pageCount > PURCHASE_IMPORT_VISION_MAX_PAGES && readMode === "vision"
      ? `\nRead only the first ${PURCHASE_IMPORT_VISION_MAX_PAGES} pages of the PDF.`
      : "";
  const sales = isSaleImportType(type);
  const partyRule = sales
    ? "- The counterparty is the customer (buyer), not the seller. Put the customer name, NTN, STRN, and address in vendorName, vendorNtn, vendorStrn, and vendorAddress."
    : "- The counterparty is the vendor (seller). Put the vendor name, NTN, STRN, and address in vendorName, vendorNtn, vendorStrn, and vendorAddress.";
  const focus = sales
    ? "- For a quotation or sale order focus on offered quantities and rates; for a delivery challan on delivered quantities; for a sale invoice on billed amounts and tax."
    : "- For GRN focus on received quantities; for PO on ordered quantities; for purchase invoice on billed amounts and tax.";
  return `You are extracting structured ERP data from a Pakistani ${docTypeLabel(type)} PDF.
Return data matching this schema:
${extractionSchemaHint(type)}

Rules:
- Use ISO date format YYYY-MM-DD when possible.
- Numbers must be numeric, not strings.
- Include every line item you can read.
- If a field is missing, use empty string for text and 0 for numbers.
- Do not invent placeholder line descriptions.
${partyRule}
${focus}${pageNote}`;
}

export function parseJsonPayload(text: string): Partial<ExtractedPurchaseDocument> | null {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  try {
    return JSON.parse(candidate) as Partial<ExtractedPurchaseDocument>;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as Partial<ExtractedPurchaseDocument>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs = PURCHASE_IMPORT_PROVIDER_ATTEMPT_MS
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readResponseError(response: Response) {
  const text = await response.text();
  return sanitizeProviderErrorMessage(text);
}

export type ProviderInvokeResult = {
  partial: Partial<ExtractedPurchaseDocument>;
  markdown?: string;
};

async function invokeFirecrawl(
  entry: ResolvedPurchaseImportChainEntry,
  credentialIndex: number,
  sourceUrl: string,
  documentType: DocumentImportType
): Promise<ProviderInvokeResult> {
  const apiKey = credentialApiKey(entry, credentialIndex);
  if (!apiKey) throw new ProviderAttemptError("Firecrawl credential missing", 0);
  // Firecrawl fetches the PDF from its cloud, so localhost links fail. Skip to the next provider.
  if (!isPubliclyReachableUrl(sourceUrl)) {
    throw new ProviderAttemptError(
      "Firecrawl cannot read localhost links. Set NEXT_PUBLIC_APP_URL to a public address.",
      0,
    );
  }

  const response = await fetchWithTimeout("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url: sourceUrl,
      // v2: formats are objects; the json format carries its own prompt and schema.
      // PDF parsing is on by default in v2 (parsers), so no parsePDF flag is sent.
      formats: [
        {
          type: "json",
          prompt: buildExtractionPrompt(documentType, 0, "text"),
          schema: firecrawlJsonSchema(),
        },
        { type: "markdown" },
      ],
      onlyMainContent: false,
    }),
  });

  if (!response.ok) {
    const message = await readResponseError(response);
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      throw new ProviderAttemptError(message, response.status);
    }
    throw new ProviderAttemptError(message, response.status, {
      rateLimited: isRateLimited(response.status, message),
      retryableGateway: isRetryableGateway(response.status),
    });
  }

  const payload = await response.json();
  const extracted =
    payload?.data?.json ||
    payload?.data?.llm_extraction ||
    payload?.data?.extract ||
    payload?.json ||
    null;

  if (!extracted || typeof extracted !== "object") {
    throw new ProviderAttemptError("Firecrawl returned no structured JSON", 0);
  }

  const markdown = String(payload?.data?.markdown || "").trim();
  return {
    partial: {
      ...(extracted as Partial<ExtractedPurchaseDocument>),
      extractionSource: "firecrawl",
      firecrawlMarkdown: markdown || undefined,
    },
    markdown,
  };
}

async function invokeGeminiText(
  entry: ResolvedPurchaseImportChainEntry,
  credentialIndex: number,
  layoutText: string,
  documentType: DocumentImportType
): Promise<ProviderInvokeResult> {
  const apiKey = credentialApiKey(entry, credentialIndex);
  const model = entry.model || "gemini-2.0-flash";
  if (!apiKey) throw new ProviderAttemptError("Gemini credential missing", 0);

  const response = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `${buildExtractionPrompt(documentType, 0, "text")}\n\nDocument text (layout sorted):\n${layoutText}\n\nReturn ONLY valid JSON.`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    }
  );

  if (!response.ok) {
    const message = await readResponseError(response);
    throw new ProviderAttemptError(message, response.status, {
      rateLimited: isRateLimited(response.status, message),
      retryableGateway: isRetryableGateway(response.status),
    });
  }

  const payload = await response.json();
  const text =
    payload?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
  const parsed = parseJsonPayload(text);
  if (!parsed) throw new ProviderAttemptError("Gemini returned unreadable JSON", 0);

  return { partial: { ...parsed, extractionSource: "gemini" } };
}

function visionInlineMime(sourceMimeType: string): string {
  if (isPurchaseImportImageMime(sourceMimeType)) {
    return sourceMimeType;
  }
  return PURCHASE_IMPORT_PDF_MIME;
}

async function invokeGeminiVision(
  entry: ResolvedPurchaseImportChainEntry,
  credentialIndex: number,
  fileBytes: Buffer,
  documentType: DocumentImportType,
  pageCount: number,
  sourceMimeType: string,
): Promise<ProviderInvokeResult> {
  const apiKey = credentialApiKey(entry, credentialIndex);
  const model = entry.model || "gemini-2.0-flash";
  if (!apiKey) throw new ProviderAttemptError("Gemini credential missing", 0);

  const base64 = fileBytes.toString("base64");
  const response = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { inline_data: { mime_type: visionInlineMime(sourceMimeType), data: base64 } },
              {
                text: `${buildExtractionPrompt(documentType, pageCount, "vision")}\n\nReturn ONLY valid JSON.`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    }
  );

  if (!response.ok) {
    const message = await readResponseError(response);
    throw new ProviderAttemptError(message, response.status, {
      rateLimited: isRateLimited(response.status, message),
      retryableGateway: isRetryableGateway(response.status),
    });
  }

  const payload = await response.json();
  const text =
    payload?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
  const parsed = parseJsonPayload(text);
  if (!parsed) throw new ProviderAttemptError("Gemini returned unreadable JSON", 0);

  return { partial: { ...parsed, extractionSource: "gemini" } };
}

async function invokeOpenAiText(
  entry: ResolvedPurchaseImportChainEntry,
  credentialIndex: number,
  layoutText: string,
  documentType: DocumentImportType
): Promise<ProviderInvokeResult> {
  const apiKey = credentialApiKey(entry, credentialIndex);
  const model = entry.model || "gpt-4.1-mini";
  if (!apiKey) throw new ProviderAttemptError("OpenAI credential missing", 0);

  const response = await fetchWithTimeout("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `${buildExtractionPrompt(documentType, 0, "text")}\n\nDocument text (layout sorted):\n${layoutText}`,
            },
          ],
        },
      ],
      text: {
        format: { type: "json_object" },
      },
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const message = await readResponseError(response);
    throw new ProviderAttemptError(message, response.status, {
      rateLimited: isRateLimited(response.status, message),
      retryableGateway: isRetryableGateway(response.status),
    });
  }

  const payload = await response.json();
  const text = extractOpenAiResponseText(payload);
  const parsed = parseJsonPayload(text);
  if (!parsed) throw new ProviderAttemptError("OpenAI returned unreadable JSON", 0);

  return { partial: { ...parsed } };
}

async function invokeOpenAiVision(
  entry: ResolvedPurchaseImportChainEntry,
  credentialIndex: number,
  fileBytes: Buffer,
  documentType: DocumentImportType,
  pageCount: number,
  sourceMimeType: string,
): Promise<ProviderInvokeResult> {
  const apiKey = credentialApiKey(entry, credentialIndex);
  const model = entry.model || "gpt-4.1-mini";
  if (!apiKey) throw new ProviderAttemptError("OpenAI credential missing", 0);

  const base64 = fileBytes.toString("base64");
  const mime = visionInlineMime(sourceMimeType);
  const isImage = isPurchaseImportImageMime(mime);
  const visionContent = isImage
    ? [
        {
          type: "input_image",
          image_url: `data:${mime};base64,${base64}`,
        },
        {
          type: "input_text",
          text: buildExtractionPrompt(documentType, pageCount, "vision"),
        },
      ]
    : [
        {
          type: "input_file",
          filename: "purchase.pdf",
          file_data: `data:${mime};base64,${base64}`,
        },
        {
          type: "input_text",
          text: buildExtractionPrompt(documentType, pageCount, "vision"),
        },
      ];

  const response = await fetchWithTimeout("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "user",
          content: visionContent,
        },
      ],
      text: {
        format: { type: "json_object" },
      },
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const message = await readResponseError(response);
    throw new ProviderAttemptError(message, response.status, {
      rateLimited: isRateLimited(response.status, message),
      retryableGateway: isRetryableGateway(response.status),
    });
  }

  const payload = await response.json();
  const text = extractOpenAiResponseText(payload);
  const parsed = parseJsonPayload(text);
  if (!parsed) throw new ProviderAttemptError("OpenAI returned unreadable JSON", 0);

  return { partial: { ...parsed } };
}

async function invokeCloudflareWorkersAi(
  entry: ResolvedPurchaseImportChainEntry,
  credentialIndex: number,
  args: ProviderInvokeArgs,
): Promise<ProviderInvokeResult> {
  const model =
    entry.model?.trim() || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const { accountId, apiToken } = credentialCloudflare(entry, credentialIndex);
  const prompt = buildExtractionPrompt(args.documentType, args.pageCount, args.readMode);
  const isVision = args.readMode === "vision";
  const isImage = isPurchaseImportImageMime(args.sourceMimeType);

  if (isVision) {
    await ensureCloudflareMetaModelAgreement(model, { accountId, apiToken });
  }

  let userContent: unknown;
  if (isVision && isImage) {
    const base64 = args.fileBytes.toString("base64");
    userContent = [
      { type: "text", text: `${prompt}\n\nReturn ONLY valid JSON.` },
      {
        type: "image_url",
        image_url: { url: `data:${args.sourceMimeType};base64,${base64}` },
      },
    ];
  } else if (isVision && !args.layoutText.trim()) {
    throw new ProviderAttemptError(
      "Cloudflare Workers AI vision needs a scan or photo; use Gemini or OpenAI for PDF vision",
      0,
    );
  } else {
    const documentBody = args.layoutText.trim()
      ? `\n\nDocument text (layout sorted):\n${args.layoutText}`
      : "";
    userContent = `${prompt}${documentBody}\n\nReturn ONLY valid JSON.`;
  }

  const url = buildCloudflareWorkersAiRunUrl(accountId, model);
  const response = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: [{ role: "user", content: userContent }],
      max_tokens: 4096,
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const message = await readResponseError(response);
    throw new ProviderAttemptError(message, response.status, {
      rateLimited: isRateLimited(response.status, message),
      retryableGateway: isRetryableGateway(response.status),
    });
  }

  const payload = await response.json();
  const text = extractCloudflareWorkersAiText(payload);
  const parsed = parseJsonPayload(text);
  if (!parsed) {
    throw new ProviderAttemptError("Cloudflare Workers AI returned unreadable JSON", 0);
  }

  return { partial: { ...parsed, extractionSource: "cloudflare_workers_ai" } };
}

function extractOpenAiResponseText(payload: {
  output_text?: string;
  output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
}) {
  if (payload.output_text) return payload.output_text;
  const chunks: string[] = [];
  for (const item of payload.output ?? []) {
    for (const part of item.content ?? []) {
      if (part.type === "output_text" && part.text) chunks.push(part.text);
    }
  }
  return chunks.join("");
}

export type ProviderInvokeArgs = {
  readMode: PurchaseImportReadMode;
  documentType: DocumentImportType;
  fileBytes: Buffer;
  sourceMimeType: string;
  layoutText: string;
  pageCount: number;
  sourceUrl: string;
};

async function invokeProviderAttempt(
  entry: ResolvedPurchaseImportChainEntry,
  credentialIndex: number,
  args: ProviderInvokeArgs
): Promise<ProviderInvokeResult> {
  const provider = entry.provider;
  if (args.readMode === "text") {
    if (provider === "firecrawl") {
      return invokeFirecrawl(entry, credentialIndex, args.sourceUrl, args.documentType);
    }
    if (provider === "gemini") {
      return invokeGeminiText(entry, credentialIndex, args.layoutText, args.documentType);
    }
    if (provider === "openai") {
      return invokeOpenAiText(entry, credentialIndex, args.layoutText, args.documentType);
    }
    if (provider === "cloudflare_workers_ai") {
      return invokeCloudflareWorkersAi(entry, credentialIndex, args);
    }
  } else {
    if (provider === "gemini") {
      return invokeGeminiVision(
        entry,
        credentialIndex,
        args.fileBytes,
        args.documentType,
        args.pageCount,
        args.sourceMimeType,
      );
    }
    if (provider === "openai") {
      return invokeOpenAiVision(
        entry,
        credentialIndex,
        args.fileBytes,
        args.documentType,
        args.pageCount,
        args.sourceMimeType,
      );
    }
    if (provider === "cloudflare_workers_ai") {
      return invokeCloudflareWorkersAi(entry, credentialIndex, args);
    }
  }
  throw new ProviderAttemptError(`No purchase-import adapter for provider ${provider}`, 0);
}

export async function runPurchaseImportProviderChain(
  chain: ResolvedPurchaseImportChainEntry[],
  args: ProviderInvokeArgs
): Promise<{ provider: string; result: ProviderInvokeResult }> {
  let lastError: Error | null = null;

  for (const entry of chain) {
    for (let credentialIndex = 0; credentialIndex < entry.credentials.length; credentialIndex++) {
      let gatewayRetried = false;
      while (true) {
        try {
          const result = await invokeProviderAttempt(entry, credentialIndex, args);
          return { provider: entry.provider, result };
        } catch (err) {
          const attempt =
            err instanceof ProviderAttemptError
              ? err
              : new ProviderAttemptError(err instanceof Error ? err.message : "Provider failed", 0);

          lastError = attempt;
          console.error(
            "[purchase-import]",
            redactForLogs(`${entry.provider}#${credentialIndex}: ${attempt.message}`)
          );

          if (attempt.rateLimited) {
            break;
          }
          if (attempt.retryableGateway && !gatewayRetried) {
            gatewayRetried = true;
            await sleep(1500);
            continue;
          }
          break;
        }
      }
    }
  }

  throw lastError ?? new Error("All extraction providers failed");
}
