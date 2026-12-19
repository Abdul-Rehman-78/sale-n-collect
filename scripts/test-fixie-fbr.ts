/**
 * Verify FBR outbound traffic can use Fixie when FIXIE_URL is set.
 * Usage: node --env-file=.env.local ./node_modules/tsx/dist/cli.mjs scripts/test-fixie-fbr.ts
 */
import { FBR_ENDPOINTS } from "../src/lib/fbr-constants";
import { fbrOutboundFetch, isFixieConfigured } from "../src/lib/fbr-http";

async function main() {
  console.log("Fixie FBR connectivity test");
  console.log("=========================");
  console.log(`FIXIE_URL configured: ${isFixieConfigured() ? "yes" : "no"}`);

  if (!isFixieConfigured()) {
    console.log("\nAdd FIXIE_URL to .env.local (copy from Fixie dashboard or run `vercel env pull`).");
    process.exit(1);
  }

  const res = await fbrOutboundFetch(FBR_ENDPOINTS.provinces, {
    headers: { Accept: "application/json" },
  });

  const text = await res.text();
  console.log(`FBR provinces request: HTTP ${res.status}`);
  console.log(text.slice(0, 240) + (text.length > 240 ? "..." : ""));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
