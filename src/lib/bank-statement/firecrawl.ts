import "server-only";
import { resolvePurchaseImportChain } from "@/lib/llm/config/resolve-purchase-import-chain";
import { createPurchaseImportSourceToken, redactForLogs } from "@/lib/purchase-import/invoke";
import { isPubliclyReachableUrl } from "@/lib/public-url";

export const FIRECRAWL_SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";
export const FIRECRAWL_TIMEOUT_MS = 90_000;

export class BankStatementExtractionError extends Error {}

export const FIRECRAWL_CREDIT_USAGE_URL = "https://api.firecrawl.dev/v2/team/credit-usage";
const CREDIT_CACHE_TTL_MS = 60_000;

export type FirecrawlCredits = {
  /** Credits left in the current billing period. One scraped page uses about one credit. */
  remaining: number;
  planCredits: number | null;
  /** ISO date when the billing period (and the credit count) resets. */
  resetAt: string | null;
};

const creditCache = new Map<string, { at: number; value: FirecrawlCredits | null }>();

/**
 * Remaining Firecrawl credits for the tenant's configured key. Returns null when
 * no key is set or Firecrawl cannot be reached, so the page simply hides the counter.
 */
export async function getFirecrawlCredits(tenantId: string): Promise<FirecrawlCredits | null> {
  const cached = creditCache.get(tenantId);
  if (cached && Date.now() - cached.at < CREDIT_CACHE_TTL_MS) return cached.value;

  let value: FirecrawlCredits | null = null;
  try {
    const chain = await resolvePurchaseImportChain(tenantId, "purchase_import_text");
    const entry = chain.find((candidate) => candidate.provider === "firecrawl");
    const apiKey = entry?.credentials.map((credential) => credential.apiKey?.trim()).find(Boolean);
    if (apiKey) {
      const response = await fetch(FIRECRAWL_CREDIT_USAGE_URL, {
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: "no-store",
        signal: AbortSignal.timeout(2500),
      });
      if (response.ok) {
        const payload = (await response.json()) as {
          data?: { remainingCredits?: unknown; planCredits?: unknown; billingPeriodEnd?: unknown };
        };
        const remaining = payload.data?.remainingCredits;
        if (typeof remaining === "number") {
          value = {
            remaining,
            planCredits: typeof payload.data?.planCredits === "number" ? payload.data.planCredits : null,
            resetAt: typeof payload.data?.billingPeriodEnd === "string" ? payload.data.billingPeriodEnd : null,
          };
        }
      }
    }
  } catch {
    value = null;
  }

  creditCache.set(tenantId, { at: Date.now(), value });
  return value;
}

/**
 * Public URL Firecrawl fetches the PDF from. The signed, use-limited token is the
 * same one purchase imports use; the source route checks the statement's tenant.
 */
export function buildBankStatementSourceUrl(args: { statementId: string; tenantId: string }): string {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const token = createPurchaseImportSourceToken({ importId: args.statementId, tenantId: args.tenantId });
  return `${appUrl}/api/bank-statements/${args.statementId}/source?token=${encodeURIComponent(token)}`;
}

export { isPubliclyReachableUrl };

/** Message for a non-OK Firecrawl answer. A 400 is about the request (usually the URL), not the key. */
export function firecrawlFailureMessage(status: number): string {
  if (status === 401 || status === 403) {
    return "Firecrawl rejected the API key. Check the key under superadmin AI Providers, then upload again.";
  }
  if (status === 402) {
    return "Firecrawl has no credits left on this key. Add credits or a fallback key under superadmin AI Providers.";
  }
  if (status === 429) {
    return "Firecrawl is rate limiting requests. Wait a minute and upload again.";
  }
  if (status === 400) {
    return "Firecrawl could not open the statement link (it returned 400). Firecrawl must reach this app over the internet, so localhost will not work. Set NEXT_PUBLIC_APP_URL to a public address.";
  }
  return `Firecrawl returned ${status}. Try again in a moment.`;
}

/** Sends the stored PDF through Firecrawl and returns its Markdown. Nothing else is inferred here. */
export async function scrapeStatementMarkdown(args: { statementId: string; tenantId: string }): Promise<string> {
  const chain = await resolvePurchaseImportChain(args.tenantId, "purchase_import_text");
  const entry = chain.find((candidate) => candidate.provider === "firecrawl");
  const apiKey = entry?.credentials.map((credential) => credential.apiKey?.trim()).find(Boolean);
  if (!entry || !apiKey) {
    throw new BankStatementExtractionError(
      "Firecrawl is not configured. Add a Firecrawl API key under superadmin AI Providers, then upload again.",
    );
  }

  const sourceUrl = buildBankStatementSourceUrl(args);
  if (!isPubliclyReachableUrl(sourceUrl)) {
    throw new BankStatementExtractionError(
      "Firecrawl cannot read statements from localhost. Set NEXT_PUBLIC_APP_URL to this app's public address (for example a deployed URL or a tunnel), then upload again.",
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FIRECRAWL_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(FIRECRAWL_SCRAPE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url: sourceUrl, formats: [{ type: "markdown" }], onlyMainContent: false }),
      signal: controller.signal,
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    throw new BankStatementExtractionError(
      aborted ? "Firecrawl took too long to read this statement. Try again." : "Could not reach Firecrawl.",
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const detail = redactForLogs(await response.text()).slice(0, 200);
    console.error("[bank-statement] firecrawl failed", response.status, detail);
    throw new BankStatementExtractionError(firecrawlFailureMessage(response.status));
  }

  const payload = (await response.json()) as { success?: boolean; data?: { markdown?: string } };
  const markdown = String(payload?.data?.markdown ?? "").trim();
  if (!markdown) {
    throw new BankStatementExtractionError("Firecrawl returned no text for this PDF. Upload a text-based statement or an Excel export.");
  }
  return markdown;
}
